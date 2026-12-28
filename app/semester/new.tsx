import { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, StyleSheet,
} from 'react-native';
import { router } from 'expo-router';
import DatePickerField from '../../components/DatePickerField';
import { type ThemeColors } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import {
  ensureCurrentSemester, getCalendarConnections, getSemesterData, startNewSemester,
  syncMoodleNow,
} from '../../storage/storage';
import { notify } from '../../utils/alerts';
import { isAssignmentGraded } from '../../utils/grades';
import { semesterTerm, syncWaitText, termLabel } from '../../utils/moodle';
import { SEMESTER_NAME_MAX, semesterFormError, suggestNextTermName } from '../../utils/semesters';

type Unscored = { id: string; name: string; count: number };

export default function NewSemesterScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [loading, setLoading] = useState(true);
  const [currentName, setCurrentName] = useState('');
  const [unscored, setUnscored] = useState<Unscored[]>([]);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  // Term of the connected Moodle link, e.g. "fall-2026". null = not connected.
  const [moodleTerm, setMoodleTerm] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const current = await ensureCurrentSemester();
        const { courses, assignments } = await getSemesterData(current.id);
        setCurrentName(current.name);
        setName(suggestNextTermName(current.name));
        setUnscored(
          courses
            .map(c => ({
              id: c.id,
              name: c.code || c.name,
              count: assignments.filter(a => a.courseId === c.id && !isAssignmentGraded(a)).length,
            }))
            .filter(c => c.count > 0),
        );
      } catch (e) {
        notify('Could not load your semester', e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Separate from the load above: the note is only a reminder, so a failure
  // here must not get in the way of the form.
  useEffect(() => {
    getCalendarConnections()
      .then(list => setMoodleTerm(list.find(c => c.provider === 'moodle')?.term ?? null))
      .catch(e => console.warn('Could not load calendar connections:', e));
  }, []);

  // A link for the new semester couldn't sync until now. Never throws: the
  // semester has already started, so a sync problem must not look like it failed.
  async function syncIfMatching(): Promise<string | null> {
    if (!moodleTerm || semesterTerm(name) !== moodleTerm) return null;
    const where = 'Use Sync now in Settings → Connected calendars.';
    try {
      const wait = await syncMoodleNow();
      return wait > 0 ? `${syncWaitText(wait)} ${where}` : null;
    } catch {
      return where;
    }
  }

  async function handleStart() {
    const problem = semesterFormError(name, startDate, endDate);
    if (problem) {
      notify('Check the semester', problem);
      return;
    }
    setSaving(true);
    try {
      await startNewSemester(name, startDate || null, endDate || null);
      const syncNote = await syncIfMatching();
      // Back to the tabs. They reload on focus, so they show the new semester.
      router.dismissTo('/');
      if (syncNote) notify('Moodle is not synced yet', syncNote);
    } catch (e) {
      notify('Could not start the semester', e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <Text style={styles.fieldLabel}>Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="e.g. Spring 2027"
          placeholderTextColor={colors.muted}
          maxLength={SEMESTER_NAME_MAX}
        />
        <DatePickerField label="Start date (optional)" value={startDate} onChange={setStartDate} clearable />
        <DatePickerField label="End date (optional)" value={endDate} onChange={setEndDate} clearable />
      </View>

      {unscored.length > 0 && (
        <View style={styles.warning}>
          <Text style={styles.warningTitle}>Some work still has no score</Text>
          {unscored.map(c => (
            <Text key={c.id} style={styles.warningText}>
              {c.name}: {c.count} assignment{c.count === 1 ? '' : 's'}
            </Text>
          ))}
          <Text style={styles.warningText}>You can still add scores later in Past semesters.</Text>
        </View>
      )}

      {/* Each semester has its own Moodle site, so the old link won't follow */}
      {moodleTerm && semesterTerm(name) !== moodleTerm && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            Your Moodle link is for {termLabel(moodleTerm)}. Paste your new semester&apos;s link in
            Settings → Connected calendars.
          </Text>
        </View>
      )}

      <Text style={styles.note}>
        {currentName ? `${currentName} moves` : 'Your current semester moves'} to Past semesters, and
        your tabs start empty. You can&apos;t switch back in the app.
      </Text>

      <Pressable
        onPress={handleStart}
        disabled={saving}
        style={({ pressed }) => [styles.button, (pressed || saving) && styles.dimmed]}
      >
        <Text style={styles.buttonText}>{saving ? 'Please wait…' : 'Start new semester'}</Text>
      </Pressable>
    </ScrollView>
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
    backgroundColor: colors.card, borderRadius: 10, padding: 12, paddingBottom: 0,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  fieldLabel: { fontSize: 14, color: colors.fieldLabel, marginBottom: 8 },
  input: {
    borderWidth: 1, borderColor: colors.fieldBorder, borderRadius: 10, padding: 12, fontSize: 15,
    marginBottom: 12, backgroundColor: colors.fieldBg, color: colors.inputText,
  },
  warning: { backgroundColor: colors.warningBg, borderRadius: 10, padding: 12, gap: 4 },
  warningTitle: { fontSize: 14, fontWeight: '600', color: colors.warningText },
  warningText: { fontSize: 13, color: colors.warningText },
  note: { fontSize: 13, lineHeight: 19, color: colors.muted, marginHorizontal: 4 },
  button: { backgroundColor: colors.primary, borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  buttonText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
});
