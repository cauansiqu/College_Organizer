import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, StyleSheet, Linking,
} from 'react-native';
import { router } from 'expo-router';
import type { ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  disconnectCalendar, getCalendarConnections, getCurrentSemester, setMoodleLink,
  syncMoodleNow,
} from '../storage/storage';
import type { CalendarConnection } from '../types';
import { confirmDestructive, notify } from '../utils/alerts';
import {
  connectionLabel, foundLabel, lastSyncedText, moodleSite, parseMoodleLink, semesterProblem,
  semesterTerm, syncWaitText, termLabel,
} from '../utils/moodle';

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function ConnectMoodleScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0); // "Try again" bumps this to reload
  const [connection, setConnection] = useState<CalendarConnection | null>(null);
  const [semesterName, setSemesterName] = useState('');
  // The pasted link lives only here, and only until it's saved. Never log it
  // or pass it to another screen: it works like a password.
  const [link, setLink] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        // Settings hides this from demo visitors, but they could type the
        // address. The database refuses them too.
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.is_anonymous) {
          router.replace('/settings');
          return;
        }
        const [connections, semester] = await Promise.all([
          getCalendarConnections(), getCurrentSemester(),
        ]);
        setConnection(connections.find(c => c.provider === 'moodle') ?? null);
        setSemesterName(semester?.name ?? '');
        setLoadError('');
      } catch (e) {
        setLoadError(reasonOf(e));
      }
      setLoading(false);
    })();
  }, [attempt]);

  async function handleSync() {
    setBusy(true);
    setSyncing(true);
    try {
      const wait = await syncMoodleNow();
      if (wait > 0) notify('Just synced', syncWaitText(wait));
      const connections = await getCalendarConnections();
      setConnection(connections.find(c => c.provider === 'moodle') ?? null);
    } catch (e) {
      notify('Could not sync', reasonOf(e));
    } finally {
      setSyncing(false);
      setBusy(false);
    }
  }

  async function handleSave() {
    const parsed = parseMoodleLink(link);
    if (!parsed.ok) {
      notify('Check your link', parsed.message);
      return;
    }
    setBusy(true);
    try {
      await setMoodleLink(parsed.url);
      setLink('');
      setReplacing(false);
      // A saved link always starts over (see set_moodle_link), so there's no
      // need to ask the server again
      setConnection({
        provider: 'moodle', term: parsed.term, lastStatus: 'never',
        lastSyncedAt: null, lastError: null, lastItemCount: null, lastCourseCount: null,
      });
    } catch (e) {
      notify('Could not save your link', reasonOf(e));
      setBusy(false);
      return;
    }
    // Separate from saving: if this fails, the link is still saved
    await handleSync();
  }

  function handleDisconnect() {
    confirmDestructive(
      'Disconnect Moodle?',
      'Your link is deleted. Assignments already synced stay in the app.',
      'Disconnect',
      async () => {
        setBusy(true);
        try {
          await disconnectCalendar('moodle');
          setConnection(null);
        } catch (e) {
          notify('Could not disconnect', reasonOf(e));
        } finally {
          setBusy(false);
        }
      },
    );
  }

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  // Don't fall through to the connect form: it would look like the link is gone
  if (loadError) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.warning}>
          <Text style={styles.warningTitle}>Could not load your calendars</Text>
          <Text style={styles.warningText}>{loadError}</Text>
        </View>
        <Pressable
          onPress={() => { setLoading(true); setAttempt(n => n + 1); }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, styles.primaryBtn, pressed && styles.dimmed]}
        >
          <Text style={styles.primaryText}>Try again</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {connection && (
        <ConnectionStatus connection={connection} semesterName={semesterName} styles={styles} />
      )}

      {!connection || replacing ? (
        <>
          <Steps site={moodleSite(semesterName)} styles={styles} />
          <TextInput
            style={styles.input}
            value={link}
            onChangeText={setLink}
            placeholder="Paste your Moodle calendar link"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Moodle calendar link"
            // The link is a secret: keep it out of autofill history and away
            // from spell checkers, which can send text to a server
            autoComplete="off"
            autoCorrect={false}
            spellCheck={false}
            autoCapitalize="none"
            editable={!busy}
          />
          <Pressable
            onPress={handleSave}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, styles.primaryBtn, (pressed || busy) && styles.dimmed]}
          >
            <Text style={styles.primaryText}>
              {busy ? 'Connecting…' : connection ? 'Save new link' : 'Connect'}
            </Text>
          </Pressable>
          {connection && (
            <Pressable
              onPress={() => { setLink(''); setReplacing(false); }}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.outlineBtn, (pressed || busy) && styles.dimmed]}
            >
              <Text style={styles.outlineText}>Cancel</Text>
            </Pressable>
          )}
          <Text style={styles.note}>
            The link only shares your Moodle calendar. It can&apos;t log in as you. We never ask for
            your password.
          </Text>
        </>
      ) : (
        <>
          <Text style={styles.note}>Syncs every 6 hours. New courses are added for you.</Text>
          <Pressable
            onPress={handleSync}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, styles.primaryBtn, (pressed || busy) && styles.dimmed]}
          >
            <Text style={styles.primaryText}>{syncing ? 'Syncing…' : 'Sync now'}</Text>
          </Pressable>
          <Pressable
            onPress={() => setReplacing(true)}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, styles.outlineBtn, (pressed || busy) && styles.dimmed]}
          >
            <Text style={styles.outlineText}>Replace link</Text>
          </Pressable>
          <Pressable
            onPress={handleDisconnect}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, styles.outlineBtn, (pressed || busy) && styles.dimmed]}
          >
            <Text style={styles.dangerText}>Disconnect</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// What the last sync did, plus anything the user should act on
function ConnectionStatus({ connection, semesterName, styles }: {
  connection: CalendarConnection; semesterName: string; styles: Styles;
}) {
  const status = connectionLabel(connection);
  const linkTerm = connection.term ? termLabel(connection.term) : '—';
  const currentTerm = semesterTerm(semesterName);
  // A custom semester name can't be compared, so it gets no note
  const wrongSemester = currentTerm !== null && currentTerm !== connection.term;
  // The last sync may have said the same thing already
  const alreadySaid = connection.lastStatus === 'error' && !!connection.term
    && connection.lastError === semesterProblem(connection.term, semesterName);

  const rows = [
    { label: 'Status', value: status.label, problem: status.problem },
    { label: 'Semester', value: linkTerm },
    { label: 'Last synced', value: lastSyncedText(connection.lastSyncedAt) },
    { label: 'Found', value: foundLabel(connection) },
  ];

  return (
    <>
      <View style={styles.card}>
        {rows.map((row, i) => (
          <View key={row.label} style={[styles.row, i > 0 && styles.rowBorder]}>
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={[styles.rowValue, row.problem && styles.rowProblem]}>{row.value}</Text>
          </View>
        ))}
      </View>

      {connection.lastStatus === 'error' && !!connection.lastError && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>{connection.lastError}</Text>
        </View>
      )}
      {wrongSemester && !alreadySaid && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            This link is for {linkTerm}, but your current semester is {semesterName}. Paste the new
            semester&apos;s link to get its deadlines.
          </Text>
        </View>
      )}
    </>
  );
}

// How to find the link. The bold words match Moodle's own buttons.
function Steps({ site, styles }: { site: string; styles: Styles }) {
  async function openSite() {
    try {
      await Linking.openURL(site);
    } catch {
      notify('Could not open link', site);
    }
  }

  return (
    <View style={[styles.card, styles.steps]}>
      <Step n={1} styles={styles}>
        Open{' '}
        <Text style={styles.link} onPress={openSite} accessibilityRole="link">
          {site.replace('https://', '')}
        </Text>
        {' '}and log in.
      </Step>
      <Step n={2} styles={styles}>
        Go to Calendar, then <Text style={styles.bold}>Import or export calendars</Text>.
      </Step>
      <Step n={3} styles={styles}>
        Press <Text style={styles.bold}>Export calendar</Text> and pick any options.
      </Step>
      <Step n={4} styles={styles}>
        Press <Text style={styles.bold}>Get calendar URL</Text>, then copy the link.
      </Step>
      <Step n={5} styles={styles}>Paste it here.</Step>
    </View>
  );
}

function Step({ n, styles, children }: { n: number; styles: Styles; children: ReactNode }) {
  return (
    <View style={styles.step}>
      <Text style={styles.stepText}>{n}.</Text>
      <Text style={[styles.stepText, styles.stepBody]}>{children}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { justifyContent: 'center', alignItems: 'center' },
  // Same width cap and spacing as Settings
  content: {
    paddingHorizontal: 10, paddingVertical: 16, gap: 18,
    width: '100%', maxWidth: 640, alignSelf: 'center',
  },
  card: {
    backgroundColor: colors.card, borderRadius: 10, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    gap: 12, paddingHorizontal: 12, paddingVertical: 10,
  },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowLabel: { fontSize: 14, color: colors.slate },
  rowValue: { flexShrink: 1, fontSize: 14, color: colors.muted, textAlign: 'right' },
  rowProblem: { color: colors.warning },
  steps: { padding: 12, gap: 8 },
  step: { flexDirection: 'row', gap: 8 },
  stepText: { fontSize: 14, lineHeight: 20, color: colors.slate },
  stepBody: { flex: 1 },
  bold: { fontWeight: '600' },
  link: { color: colors.infoText, fontWeight: '500' },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    padding: 12, fontSize: 15, backgroundColor: colors.card, color: colors.slate,
  },
  note: { fontSize: 13, lineHeight: 19, color: colors.muted, marginHorizontal: 4 },
  warning: { backgroundColor: colors.warningBg, borderRadius: 10, padding: 12, gap: 4 },
  warningTitle: { fontSize: 14, fontWeight: '600', color: colors.warningText },
  warningText: { fontSize: 13, lineHeight: 19, color: colors.warningText },
  button: { borderRadius: 10, padding: 14, alignItems: 'center' },
  primaryBtn: { backgroundColor: colors.primary },
  primaryText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  outlineBtn: { borderWidth: 1, borderColor: colors.border },
  outlineText: { color: colors.slate, fontSize: 15, fontWeight: '600' },
  dangerText: { color: colors.danger, fontSize: 15, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
});
