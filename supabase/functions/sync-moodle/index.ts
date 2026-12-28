// Fetches students' Moodle calendars and updates their assignments.
//   - pg_cron, every 6 hours: "x-cron-secret" header, syncs everyone
//   - "Sync now" in the app: the user's own token, syncs only that user
//
// A calendar link works like a password. Never log or return a link or a raw
// error: fetch errors contain the full address.
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { buildItems, parseFeed } from "./feed.ts";
import { semesterProblem, termLabel } from "./terms.ts";

const FETCH_TIMEOUT_MS = 15_000;
const MAX_FEED_BYTES = 2 * 1024 * 1024;
const AT_ONCE = 8;
// No new group after this long. A group takes up to 75 seconds, and the free
// plan stops a function at 150.
const START_LIMIT_MS = 60_000;

const NO_ANSWER = "Moodle didn't answer. The app will try again at the next sync.";
const UNREADABLE = "Moodle sent something the app couldn't read. The app will try again at the next sync.";
const NOT_ACCEPTED =
    "Moodle didn't accept your link. This can happen after a password change. Copy a new link from Moodle and paste it here.";

// Any website may call this: every call must prove who it is, and there are no
// cookies to misuse
const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};

// One row from sync_claim_links
type Link = {
    user_id: string;
    url: string | null;
    term: string;
    link_updated_at: string; // kept as text: a JS Date would drop the microseconds
    semester_id: string | null;
    semester_name: string | null;
    wait_seconds: number;
};
type Outcome = "ok" | "error" | "ignored";
type Fetched = { bytes: Uint8Array } | { error: string };

// Supabase provides these. The second key name is the older kind.
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
);

function reply(body: unknown, status = 200): Response {
    return Response.json(body, { status, headers: CORS });
}

async function claimLinks(userId: string | null, cronSecret: string | null): Promise<Link[] | "refused"> {
    const { data, error } = await db.rpc("sync_claim_links", {
        p_user_id: userId, p_cron_secret: cronSecret,
    });
    if (error?.message === "Not allowed") return "refused";
    if (error) throw new Error(`claim failed (${error.code})`);
    return data as Link[];
}

async function fetchFeed(url: string, term: string): Promise<Fetched> {
    try {
        const res = await fetch(url, {
            redirect: "manual", // never followed, so the link can't be sent elsewhere
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), // covers the body too
        });
        if (res.status !== 200 || !res.body) {
            await res.body?.cancel();
            if (res.status === 404) {
                return {
                    error: `Moodle's ${termLabel(term)} site isn't available. Check that your link is for the right semester.`,
                };
            }
            return { error: res.status >= 500 ? NO_ANSWER : UNREADABLE };
        }

        const chunks: Uint8Array[] = [];
        let size = 0;
        for await (const chunk of res.body) {
            size += chunk.length;
            if (size > MAX_FEED_BYTES) return { error: UNREADABLE }; // leaving the loop stops the download
            chunks.push(chunk);
        }
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const chunk of chunks) {
            bytes.set(chunk, at);
            at += chunk.length;
        }
        return { bytes };
    } catch {
        // The error itself is dropped on purpose: it contains the link
        return { error: NO_ANSWER };
    }
}

// Syncs one claimed link. testFeed replaces the download (see handleCron).
async function syncLink(link: Link, testFeed?: string): Promise<Outcome> {
    let problem = semesterProblem(link.term, link.semester_name);
    let result: ReturnType<typeof buildItems> | null = null;

    if (!problem) {
        const fetched: Fetched = testFeed === undefined
            ? await fetchFeed(link.url!, link.term)
            : { bytes: new TextEncoder().encode(testFeed) };
        if ("error" in fetched) {
            problem = fetched.error;
        } else {
            const events = parseFeed(fetched.bytes);
            if (events) {
                result = buildItems(events, new Date());
            } else {
                // Moodle answers a bad token with a normal page and this text
                const start = new TextDecoder().decode(fetched.bytes.subarray(0, 300));
                problem = /invalid authentication/i.test(start) ? NOT_ACCEPTED : UNREADABLE;
            }
        }
    }

    const { data, error } = await db.rpc("sync_save_result", {
        p_user_id: link.user_id,
        p_link_updated_at: link.link_updated_at,
        p_semester_id: link.semester_id,
        p_error: problem,
        p_items: result?.items ?? [],
        p_feed_ids: result?.feedIds ?? [],
    });
    if (error) throw new Error(`save failed (${error.code})`);
    if (data === "ignored") return "ignored";
    return problem ? "error" : "ok";
}

async function syncEveryone(cronSecret: string): Promise<Response> {
    const started = Date.now();
    const counts = { ok: 0, error: 0, ignored: 0, failed: 0 };

    while (Date.now() - started < START_LIMIT_MS) {
        const links = await claimLinks(null, cronSecret);
        if (links === "refused") return reply({ error: "Not allowed" }, 401);
        if (links.length === 0) break;

        // A few workers share the list. One user's failure only adds to a count.
        const worker = async () => {
            for (let link = links.pop(); link; link = links.pop()) {
                try {
                    counts[await syncLink(link)]++;
                } catch (e) {
                    counts.failed++;
                    console.error("one user failed:", safeMessage(e));
                }
            }
        };
        await Promise.all(Array.from({ length: AT_ONCE }, worker));
    }
    console.log("sync finished:", JSON.stringify(counts));
    return reply(counts);
}

async function handleCron(req: Request, cronSecret: string): Promise<Response> {
    const body = await req.json().catch(() => ({}));
    if (body?.test_user_id === undefined && body?.test_feed === undefined) {
        return await syncEveryone(cronSecret);
    }

    // Test mode: a made-up feed instead of a download. It needs the cron secret,
    // which only the database has, and a link with an all-zero token, so it can
    // never change a real connection.
    if (typeof body.test_user_id !== "string" || typeof body.test_feed !== "string") {
        return reply({ error: "Bad request" }, 400);
    }
    const links = await claimLinks(body.test_user_id, cronSecret);
    if (links === "refused") return reply({ error: "Not allowed" }, 401);
    if (!links[0]?.url?.includes(`&authtoken=${"0".repeat(40)}&`)) {
        return reply({ error: "Not a test link" }, 400);
    }
    return reply({ result: await syncLink(links[0], body.test_feed) });
}

async function handleUser(req: Request): Promise<Response> {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Not allowed" }, 401);
    // Asks the server, so an expired token or a deleted user is refused. The
    // user id comes only from here, never from the request.
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user || data.user.is_anonymous) return reply({ error: "Not allowed" }, 401);

    const links = await claimLinks(data.user.id, null);
    if (links === "refused") return reply({ error: "Not allowed" }, 401);
    if (links.length === 0) return reply({ status: "not_connected" });
    if (!links[0].url) return reply({ status: "wait", wait_seconds: links[0].wait_seconds });
    await syncLink(links[0]);
    // The app reads how it went from get_calendar_connections
    return reply({ status: "done" });
}

// Only messages written in this file. Anything else could contain a link.
function safeMessage(e: unknown): string {
    const message = e instanceof Error ? e.message : "";
    return /^(claim|save) failed \(\w*\)$/.test(message) ? message : "unexpected error";
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method !== "POST") return reply({ error: "Use POST" }, 405);
    try {
        const cronSecret = req.headers.get("x-cron-secret");
        return cronSecret ? await handleCron(req, cronSecret) : await handleUser(req);
    } catch (e) {
        console.error("sync failed:", safeMessage(e));
        return reply({ error: "Something went wrong" }, 500);
    }
});
