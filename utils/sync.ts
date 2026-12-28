import type { Assignment } from '../types';

// An assignment is "synced" when a feed (Moodle, Blackboard, a syllabus
// import) owns it. Missing source = created in the app = manual.
// Synced assignments get their title, due date and course locked in the UI,
// because the next sync would overwrite (or duplicate) any edit to those.
export function isSynced(a: Pick<Assignment, 'source'>): boolean {
  return !!a.source && a.source !== 'manual';
}

// The question to ask before deleting an assignment. The Moodle sync remembers
// deleted items (see remember_dismissed_item in supabase/migrations), so those
// get told it's for good.
export function deleteConfirmation(
  a: Pick<Assignment, 'title' | 'source'> | undefined,
): { title: string; message: string } {
  if (a?.source === 'moodle') {
    return {
      title: `Delete "${a.title}"?`,
      message: "This came from Moodle. Once deleted, it won't be added back by the next sync.",
    };
  }
  return { title: 'Delete Assignment', message: 'Are you sure?' };
}

// Small note shown on synced assignments, e.g. "Synced from Moodle".
// Returns null for manual assignments so callers can render it conditionally.
export function syncLabel(a: Pick<Assignment, 'source'>): string | null {
  switch (a.source) {
    case 'moodle': return 'Synced from Moodle';
    case 'blackboard': return 'Synced from Blackboard';
    case 'syllabus': return 'Imported from syllabus';
    default: return null;
  }
}
