// Builds the text of exported files. Pure functions only: loading the data is
// storage.ts's job and saving the file is lib/saveFile.ts's. The ".ts" in the
// imports lets Node's test runner load this file.
import type { Assignment, Course, Semester } from "../types";
import { formatPercentage, getAssignmentPercentage } from "./grades.ts";
import { addDays, clockTime } from "./plan.ts";

const CRLF = "\r\n"; // required by RFC 5545, and what Excel writes for CSV

export type ExportRow = {
    assignment: Assignment;
    course: Course | null;      // null when the assignment has no course
    semesterName: string;       // "" when there's no course
};

// Joins each assignment to its course and semester, earliest due date first
export function buildExportRows(
    semesters: Semester[],
    courses: Course[],
    assignments: Assignment[],
): ExportRow[] {
    const semesterNames = new Map(semesters.map((s) => [s.id, s.name]));
    const courseById = new Map(courses.map((c) => [c.id, c]));
    return assignments
        .map((assignment) => {
            const course = courseById.get(assignment.courseId) ?? null;
            return {
                assignment,
                course,
                semesterName: semesterNames.get(course?.semesterId ?? "") ?? "",
            };
        })
        .sort((x, y) =>
            x.assignment.dueDate.localeCompare(y.assignment.dueDate) ||
            x.assignment.title.localeCompare(y.assignment.title));
}

// "college-organizer-spring-2027.csv". Accents are simplified and anything
// else unsafe in a file name becomes a dash.
export function exportFileName(label: string, extension: "csv" | "ics"): string {
    const slug = label
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return `college-organizer-${slug || "semester"}.${extension}`;
}

// --- CSV ---

const UTF8_BOM = "\uFEFF"; // without it Excel garbles accents and emoji

const CSV_COLUMNS = [
    "Semester", "Course code", "Course", "Title", "Type", "Due date", "Due time", "Priority",
    "Completed", "Points earned", "Points possible", "Percentage", "Notes",
];

function csvCell(value: string | number | null | undefined): string {
    if (value == null) return "";
    if (typeof value === "number") return String(value);
    // A cell starting with one of these can run as a formula when the file is
    // opened, and synced titles come from outside the app. The apostrophe
    // makes the spreadsheet treat it as plain text.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: ExportRow[]): string {
    const lines = rows.map(({ assignment: a, course, semesterName }) => {
        const percentage = getAssignmentPercentage(a);
        return [
            semesterName,
            course?.code,
            course?.name,
            a.title,
            a.itemType,
            a.dueDate.slice(0, 10), // kept as YYYY-MM-DD so the column sorts
            a.dueAt ? clockTime(a.dueAt) : "",
            a.priority,
            a.completed ? "Yes" : "No",
            a.pointsEarned,
            a.pointsPossible,
            percentage == null ? "" : formatPercentage(percentage),
            a.notes,
        ].map(csvCell).join(",");
    });
    return UTF8_BOM + [CSV_COLUMNS.join(","), ...lines].join(CRLF) + CRLF;
}

// --- Calendar (.ics, RFC 5545) ---

const TIMED_EVENT_MS = 30 * 60 * 1000;
const MAX_LINE_OCTETS = 75;

function icsText(value: string): string {
    return value
        .replace(/\\/g, "\\\\") // first, so it doesn't escape the ones added below
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r\n|\r|\n/g, "\\n");
}

// An instant as UTC, e.g. "20270305T055900Z". toISOString() is right here
// because this is a real moment, not a calendar day.
function icsUtc(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "");
}

function utf8Length(char: string): number {
    const code = char.codePointAt(0) as number;
    if (code < 0x80) return 1;
    if (code < 0x800) return 2;
    return code < 0x10000 ? 3 : 4;
}

// Splits a long line into pieces of at most 75 bytes, where each
// continuation starts with a space. The limit is in bytes, not characters,
// and for...of walks whole code points, so an emoji is never cut in half.
function foldLine(line: string): string {
    let folded = "";
    let octets = 0;
    for (const char of line) {
        const size = utf8Length(char);
        if (octets + size > MAX_LINE_OCTETS) {
            folded += `${CRLF} `;
            octets = 1; // the leading space counts
        }
        folded += char;
        octets += size;
    }
    return folded;
}

function icsEvent({ assignment: a, course }: ExportRow, stamp: string): string[] {
    const courseLabel = course ? course.code || course.name : "";
    const summary = courseLabel ? `Due: ${courseLabel} · ${a.title}` : `Due: ${a.title}`;

    let when: string[];
    if (a.dueAt) {
        const end = new Date(a.dueAt);
        when = [
            `DTSTART:${icsUtc(new Date(end.getTime() - TIMED_EVENT_MS))}`,
            `DTEND:${icsUtc(end)}`,
        ];
    } else {
        // All-day. DTEND is exclusive, so it's the next day.
        const day = a.dueDate.slice(0, 10);
        when = [
            `DTSTART;VALUE=DATE:${day.replace(/-/g, "")}`,
            `DTEND;VALUE=DATE:${addDays(day, 1).replace(/-/g, "")}`,
        ];
    }

    return [
        "BEGIN:VEVENT",
        // Stable, so importing again updates the event instead of copying it
        `UID:${a.id}@college-organizer`,
        `DTSTAMP:${stamp}`,
        ...when,
        `SUMMARY:${icsText(summary)}`,
        "END:VEVENT",
    ];
}

// `now` is passed in so tests get the same output every time
export function toIcs(rows: ExportRow[], now: Date): string {
    const stamp = icsUtc(now);
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//College Organizer//Assignments//EN",
        ...rows.flatMap((row) => icsEvent(row, stamp)),
        "END:VCALENDAR",
    ].map(foldLine).join(CRLF) + CRLF;
}
