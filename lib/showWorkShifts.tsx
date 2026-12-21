import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Per-device "Show work shifts" preference. Changed on the Settings screen,
// read by the Assignments calendar. A context (like ThemeContext) rather than
// a plain hook so both screens share one value: flipping it in Settings
// updates the calendar right away, without a reload.

const STORAGE_KEY = 'showWorkShifts';

// Same guard as ThemeContext / lib/supabase.ts: no `window` during Expo
// Router's Node pre-render, and AsyncStorage's web build would crash on it
// (CLAUDE.md gotcha #5).
const isServerRender = Platform.OS === 'web' && typeof window === 'undefined';

type ShowWorkShiftsValue = [boolean, (show: boolean) => void];

const ShowWorkShiftsContext = createContext<ShowWorkShiftsValue | null>(null);

export function ShowWorkShiftsProvider({ children }: { children: ReactNode }) {
  const [show, setShowState] = useState(true); // default: on

  // Load the saved choice once. Anything unexpected (or an error) keeps the
  // default of "on".
  useEffect(() => {
    if (isServerRender) return;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved === 'false') setShowState(false);
      } catch (e) {
        console.warn('Could not load work-shift preference:', e);
      }
    })();
  }, []);

  const value = useMemo<ShowWorkShiftsValue>(
    () => [
      show,
      (next: boolean) => {
        setShowState(next);
        // Fire-and-forget, like the theme: if saving fails, the choice still
        // applies for this session; it just won't survive a restart.
        AsyncStorage.setItem(STORAGE_KEY, String(next)).catch(e =>
          console.warn('Could not save work-shift preference:', e),
        );
      },
    ],
    [show],
  );

  return <ShowWorkShiftsContext.Provider value={value}>{children}</ShowWorkShiftsContext.Provider>;
}

// Same [show, setShow] shape as before, so callers didn't need to change.
export function useShowWorkShifts(): ShowWorkShiftsValue {
  const ctx = useContext(ShowWorkShiftsContext);
  if (!ctx) throw new Error('useShowWorkShifts() must be used inside <ShowWorkShiftsProvider>');
  return ctx;
}
