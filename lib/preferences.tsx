import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { notify } from '../utils/alerts';
import type { GradeThresholds } from '../utils/grades';
import { cutoffsToMetadata, parseCutoffs, parseWeekStart, type WeekStart } from '../utils/preferences';

// Preferences that follow the account between devices. Saved in Supabase's
// user_metadata, so they need no table. updateUser() only changes the keys it
// is given, so demo_seeded (also in there) is never touched.

type PreferenceKey = 'week_start' | 'default_cutoffs';

type PreferencesValue = {
  weekStart: WeekStart;
  setWeekStart: (value: WeekStart) => void;
  defaultCutoffs: GradeThresholds;
  setDefaultCutoffs: (value: GradeThresholds) => void;
};

// A choice that's showing but not saved yet. The user id stops it from
// leaking into another account after a sign-out.
type Pending = { userId: string; saveId: number; value: unknown };

const PreferencesContext = createContext<PreferencesValue | null>(null);

const updatedAt = (user: User) => Date.parse(user.updated_at ?? '') || 0;

// `user` comes from the root layout's session, so this needs no auth listener
export function PreferencesProvider({ user, children }: { user: User | null; children: ReactNode }) {
  const userId = user?.id;

  // The session's copy of the user can be up to an hour old (it only updates
  // on a token refresh), so ask the server once per launch. Otherwise a change
  // made on the phone would take that long to reach the laptop.
  const [fetched, setFetched] = useState<User | null>(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase.auth.getUser()
      .then(({ data }) => { if (active && data.user) setFetched(data.user); })
      .catch(e => console.warn('Could not refresh preferences:', e));
    return () => { active = false; };
  }, [userId]);

  // Whichever copy is newer: saving a preference updates the session's
  const latest =
    user && fetched?.id === user.id && updatedAt(fetched) > updatedAt(user) ? fetched : user;
  const metadata = latest?.user_metadata;

  const [pending, setPending] = useState<Partial<Record<PreferenceKey, Pending>>>({});
  const queue = useRef<Promise<void>>(Promise.resolve());
  const lastSaveId = useRef(0);

  // Shows the value right away and saves it in the background. Dropping the
  // pending value afterwards reveals the session's: the new one if the save
  // worked, the old one if it didn't (that's the rollback).
  const save = useCallback((key: PreferenceKey, value: unknown) => {
    if (!userId) return;
    const saveId = ++lastSaveId.current;
    setPending(p => ({ ...p, [key]: { userId, saveId, value } }));

    // One at a time, so quick taps can't reach the server out of order
    queue.current = queue.current.then(async () => {
      let problem: string | null = null;
      try {
        const { error } = await supabase.auth.updateUser({ data: { [key]: value } });
        if (error) problem = error.message;
      } catch (e) {
        problem = e instanceof Error ? e.message : String(e);
      }
      // Leave it alone if a newer choice for this key is still waiting
      setPending(p => (p[key]?.saveId === saveId ? { ...p, [key]: undefined } : p));
      if (problem) notify('Could not save preference', problem);
    });
  }, [userId]);

  const current = (key: PreferenceKey): unknown => {
    const waiting = pending[key];
    return waiting && waiting.userId === userId ? waiting.value : metadata?.[key];
  };
  const rawWeekStart = current('week_start');
  // As text, so a token refresh (same numbers, new object) doesn't count as a
  // change. Otherwise it would refill the cutoffs popup while someone types.
  const cutoffsJson = JSON.stringify(current('default_cutoffs') ?? null);

  const value = useMemo<PreferencesValue>(
    () => ({
      weekStart: parseWeekStart(rawWeekStart),
      setWeekStart: next => save('week_start', next),
      defaultCutoffs: parseCutoffs(JSON.parse(cutoffsJson)),
      setDefaultCutoffs: next => save('default_cutoffs', cutoffsToMetadata(next)),
    }),
    [rawWeekStart, cutoffsJson, save],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences() must be used inside <PreferencesProvider>');
  return ctx;
}
