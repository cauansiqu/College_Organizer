import { useCallback, useMemo, useState } from 'react';
import {
  View, Text, Pressable, ScrollView, Switch, ActivityIndicator, StyleSheet, Platform,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { type ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import SegmentedControl from '../components/SegmentedControl';
import { saveTextFile } from '../lib/saveFile';
import {
  ensureCurrentSemester, getAllSemestersData, getAssignments, getCourses,
} from '../storage/storage';
import { notify } from '../utils/alerts';
import { buildExportRows, exportFileName, toCsv, toIcs, type ExportRow } from '../utils/export';

type Format = 'csv' | 'ics';
type Scope = 'current' | 'all';

const FORMAT_OPTIONS: { value: Format; label: string }[] = [
  { value: 'csv', label: 'Spreadsheet (CSV)' },
  { value: 'ics', label: 'Calendar (.ics)' },
];

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function ExportScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [format, setFormat] = useState<Format>('csv');
  const [scope, setScope] = useState<Scope>('current');
  const [includeCompleted, setIncludeCompleted] = useState(true);
  const [semesterName, setSemesterName] = useState('');
  // Loaded rows per scope; missing = not loaded yet
  const [rows, setRows] = useState<Partial<Record<Scope, ExportRow[]>>>({});
  const [exporting, setExporting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const [semester, courses, assignments] = await Promise.all([
            ensureCurrentSemester(), getCourses(), getAssignments(),
          ]);
          if (!active) return;
          setSemesterName(semester.name);
          setRows(prev => ({ ...prev, current: buildExportRows([semester], courses, assignments) }));
        } catch (e) {
          if (active) notify('Could not load assignments', errorText(e));
        }
      })();
      return () => { active = false; };
    }, []),
  );

  // Every semester is only loaded once someone asks for it
  async function handleScope(next: Scope) {
    setScope(next);
    if (next !== 'all' || rows.all) return;
    try {
      const { semesters, courses, assignments } = await getAllSemestersData();
      setRows(prev => ({ ...prev, all: buildExportRows(semesters, courses, assignments) }));
    } catch (e) {
      setScope('current'); // so choosing "All" again retries
      notify('Could not load all semesters', errorText(e));
    }
  }

  const loaded = rows[scope];
  const selected = (loaded ?? []).filter(r => includeCompleted || !r.assignment.completed);
  const count = selected.length;
  const disabled = !loaded || count === 0 || exporting;

  async function handleExport() {
    setExporting(true);
    try {
      const text = format === 'csv' ? toCsv(selected) : toIcs(selected, new Date());
      const name = exportFileName(scope === 'all' ? 'all semesters' : semesterName, format);
      await saveTextFile(name, text, format);
    } catch (e) {
      notify('Export failed', errorText(e));
    } finally {
      setExporting(false);
    }
  }

  const scopeOptions: { value: Scope; label: string }[] = [
    { value: 'current', label: semesterName ? `${semesterName} (current)` : 'Current semester' },
    { value: 'all', label: 'All semesters' },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.sectionLabel}>Format</Text>
        <SegmentedControl label="Format" options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
        {format === 'ics' && (
          <Text style={styles.note}>
            Your Moodle deadlines may already be in your Google Calendar from the planner, so
            importing there can show them twice.
          </Text>
        )}
      </View>

      <View>
        <Text style={styles.sectionLabel}>Which assignments</Text>
        <SegmentedControl label="Which assignments" options={scopeOptions} value={scope} onChange={handleScope} />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Include completed</Text>
        <Switch
          value={includeCompleted}
          onValueChange={setIncludeCompleted}
          accessibilityLabel="Include completed"
          trackColor={{
            true: Platform.OS === 'web' ? `${colors.infoText}80` : colors.infoText,
            false: colors.border,
          }}
          thumbColor={colors.card}
          // Web-only prop missing from React Native's types; see Settings
          {...(Platform.OS === 'web' ? { activeThumbColor: colors.infoText } as object : {})}
        />
      </View>

      <Pressable
        onPress={handleExport}
        disabled={disabled}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dimmed]}
      >
        {loaded ? (
          <Text style={styles.buttonText}>
            {count === 0 ? 'Nothing to export' : `Export ${count} assignment${count === 1 ? '' : 's'}`}
          </Text>
        ) : (
          <ActivityIndicator color={colors.onPrimary} />
        )}
      </Pressable>
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  // Same width cap and spacing as Settings
  content: {
    paddingHorizontal: 10, paddingVertical: 16, gap: 18,
    width: '100%', maxWidth: 640, alignSelf: 'center',
  },
  sectionLabel: { fontSize: 12, color: colors.muted, marginBottom: 6, marginLeft: 4 },
  note: { fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 8, marginHorizontal: 4 },
  card: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.card, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  label: { fontSize: 14, color: colors.slate },
  button: { backgroundColor: colors.primary, borderRadius: 10, padding: 14, alignItems: 'center' },
  dimmed: { opacity: 0.6 },
  buttonText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
});
