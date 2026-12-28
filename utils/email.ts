// Who may create an account. The real check is on the server
// (hook_siue_only_signup in supabase/migrations); this copy only lets people
// see the message before submitting. Keep both in step.

export const SIUE_ONLY_MESSAGE =
    "Use your @siue.edu email. College Organizer is only for SIUE students right now.";

// Exactly one @ and nothing after siue.edu, so subdomains (mail.siue.edu) and
// look-alikes (notsiue.edu, siue.edu.evil.com) don't count.
export function isSiueEmail(email: string): boolean {
    return /^[^@\s]+@siue\.edu$/.test(email.trim().toLowerCase());
}
