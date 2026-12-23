import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import PastAssignmentRow from '../../components/PastAssignmentRow';
import SemesterEditSheet from '../../components/SemesterEditSheet';
import { fonts, type ThemeColors } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import {
  getSemesterData, getSemesters, setOfficialGrade, updateAssignmentScore, updateSemester,
  type SemesterData,
} from '../../storage/storage';
import { notify } from '../../utils/alerts';
import { formatDateRange } from '../../utils/dates';
import { calculatedLetter, formatPercentage, summarizeCourse } from '../../utils/grades';
import { countedCredits, courseLetter, formatGpa, semesterGpa } from '../../utils/semesters';
import type { Course, Semester, SemesterFields } from '../../types';

const OFFICIAL_GRADES: Course['officialGrade'][] = [null, 'A', 'B', 'C', 'D', 'F'];

// A finished semester. Only scores, official grades and the semester's own
// name/dates can change here, so there are no add, delete or rename controls
// for courses, assignments or categories.
export default function PastSemesterScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { id } = useLocalSearchParams<{ id: string }>();

  const [loading, setLoading] = useState(true);
  const [semester, setSemester] = useState<Semester | null>(null);
  const [data, setData] = useState<SemesterData>({ courses: [], assignments: [], categories: [] });
  const [openCourseId, setOpenCourseId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // The current semester is edited in the tabs, never here
        const found = (await getSemesters()).find(s => s.id === id && !s.isCurrent) ?? null;
        const loaded = found ? await getSemesterData(found.id) : null;
        if (!active) return;
        setSemester(found);
        if (loaded) setData(loaded);
      } catch (e) {
        if (active) notify('Could not load semester', e instanceof Error ? e.message : String(e));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [id]);

  async function handleSaveSemester(fields: SemesterFields) {
    if (!semester) return;
    await updateSemester(semester.id, fields);
    setSemester({ ...semester, ...fields });
    setSheetOpen(false);
  }

  async function handleSaveScore(assignmentId: string, earned: number | null, possible: number | null) {
    await updateAssignmentScore(assignmentId, earned, possible);
    setData(prev => ({
      ...prev,
      assignments: prev.assignments.map(a =>
        a.id === assignmentId ? { ...a, pointsEarned: earned, pointsPossible: possible } : a),
    }));
  }

  async function handleOfficialGrade(courseId: string, grade: Course['officialGrade']) {
    try {
      await setOfficialGrade(courseId, grade);
      setData(prev => ({
        ...prev,
        courses: prev.courses.map(c => (c.id === courseId ? { ...c, officialGrade: grade } : c)),
      }));
    } catch (e) {
      notify('Could not save grade', e instanceof Error ? e.message : String(e));
    }
  }

  if (loading || !semester) {
    return (
      <View style={[styles.container, styles.center]}>
        {loading
          ? <ActivityIndicator color={colors.text} />
          : <Text style={styles.muted}>Past semester not found.</Text>}
      </View>
    );
  }

  // Recomputed every render, so an edited score updates the GPA right away
  const rows = data.courses.map(course => {
    const assignments = data.assignments
      .filter(a => a.courseId === course.id)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const categories = data.categories.filter(c => c.courseId === course.id);
    return {
      course,
      assignments,
      result: summarizeCourse(assignments, categories),
      letter: courseLetter(course, calculatedLetter(course, assignments, categories)),
    };
  });
  const gpaCourses = rows.map(r => ({ credits: r.course.credits, letter: r.letter }));

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Name, dates and GPA; tap to edit name/dates */}
        <Pressable
          onPress={() => setSheetOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Edit semester name and dates"
          style={({ pressed }) => [styles.card, styles.header, pressed && styles.pressed]}
        >
          <View style={styles.flex}>
            <View style={styles.titleLine}>
              <Text style={styles.title} numberOfLines={1}>{semester.name}</Text>
              <Ionicons name="pencil" size={13} color={colors.muted} />
            </View>
            <Text style={styles.muted}>{formatDateRange(semester.startDate, semester.endDate)}</Text>
          </View>
          <View style={styles.gpaBlock}>
            <Text style={styles.gpa}>{formatGpa(semesterGpa(gpaCourses))}</Text>
            <Text style={styles.muted}>GPA · {countedCredits(gpaCourses)} credits</Text>
          </View>
        </Pressable>

        {rows.length === 0 && <Text style={styles.muted}>This semester has no courses.</Text>}

        {rows.length > 0 && (
          <View style={styles.card}>
            {rows.map(({ course, assignments, result, letter }, i) => {
              const open = openCourseId === course.id;
              return (
                <View key={course.id}>
                  {i > 0 && <View style={styles.divider} />}
                  <Pressable
                    onPress={() => setOpenCourseId(open ? null : course.id)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <View style={[styles.dot, { backgroundColor: course.color || colors.muted }]} />
                    <View style={styles.flex}>
                      <Text style={styles.courseName} numberOfLines={1}>{course.name}</Text>
                      <Text style={styles.muted}>
                        {course.credits} credit{course.credits === 1 ? '' : 's'}
                        {course.officialGrade ? ' · official grade' : ''}
                      </Text>
                    </View>
                    <Text style={styles.percent}>
                      {result.percentage != null ? formatPercentage(result.percentage) : '—'}
                    </Text>
                    <Text style={styles.letter}>{letter ?? '—'}</Text>
                    <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.muted} />
                  </Pressable>

                  {open && (
                    <View style={styles.body}>
                      <Text style={styles.muted}>Official grade (replaces the calculated letter)</Text>
                      <View style={styles.pillRow}>
                        {OFFICIAL_GRADES.map(g => {
                          const selected = course.officialGrade === g;
                          return (
                            <Pressable
                              key={g ?? 'none'}
                              onPress={() => handleOfficialGrade(course.id, g)}
                              accessibilityRole="button"
                              accessibilityState={{ selected }}
                              style={[styles.pill, selected && styles.pillActive]}
                            >
                              <Text style={[styles.pillText, selected && styles.pillTextActive]}>
                                {g ?? 'None'}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      {assignments.length === 0 && <Text style={styles.muted}>No assignments.</Text>}
                      {assignments.map(a => (
                        <PastAssignmentRow
                          key={a.id}
                          assignment={a}
                          onSave={(earned, possible) => handleSaveScore(a.id, earned, possible)}
                        />
                      ))}
                      {/* Same warning as the Grades tab */}
                      {result.uncategorizedGradedCount > 0 && (
                        <Text style={styles.warning}>
                          {result.uncategorizedGradedCount} graded without a category, not counted
                          toward the percentage.
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <SemesterEditSheet
        visible={sheetOpen}
        semester={semester}
        onCancel={() => setSheetOpen(false)}
        onSave={handleSaveSemester}
      />
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { justifyContent: 'center', alignItems: 'center' },
  flex: { flex: 1, gap: 2 },
  // Same width cap and spacing as Settings
  content: {
    paddingHorizontal: 10, paddingVertical: 16, gap: 18,
    width: '100%', maxWidth: 640, alignSelf: 'center',
  },
  card: {
    backgroundColor: colors.card, borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    overflow: 'hidden',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 18, fontFamily: fonts.display, color: colors.slate, flexShrink: 1 },
  muted: { fontSize: 12, color: colors.muted },
  gpaBlock: { alignItems: 'flex-end', gap: 2 },
  gpa: { fontSize: 24, fontFamily: fonts.mono, fontWeight: '700', color: colors.slate },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  courseName: { fontSize: 14, color: colors.slate },
  percent: { fontSize: 13, fontFamily: fonts.mono, color: colors.muted },
  letter: {
    width: 20, fontSize: 15, fontFamily: fonts.mono, fontWeight: '700',
    color: colors.slate, textAlign: 'center',
  },
  body: { paddingHorizontal: 12, paddingBottom: 14, gap: 10 },
  // Same pills as Profile's graduation picker
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14,
    borderWidth: 1, borderColor: colors.muted,
  },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 13, color: colors.muted },
  pillTextActive: { color: colors.onPrimary },
  warning: { fontSize: 11, color: colors.danger },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 12 },
  pressed: { opacity: 0.7 },
});
