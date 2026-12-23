import { useCallback, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { fonts, type ThemeColors } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { getSemesterData, getSemesters } from '../../storage/storage';
import { notify } from '../../utils/alerts';
import { formatDateRange } from '../../utils/dates';
import { calculatedLetter } from '../../utils/grades';
import {
  countedCredits, courseLetter, cumulativeGpa, formatGpa, semesterGpa, type GpaCourse,
} from '../../utils/semesters';
import type { Semester } from '../../types';

type PastSemester = { semester: Semester; gpaCourses: GpaCourse[] };

export default function PastSemestersScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [past, setPast] = useState<PastSemester[] | null>(null); // null = still loading

  // Reload on focus so scores edited inside a semester update the GPA here
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const semesters = (await getSemesters()).filter(s => !s.isCurrent);
          const loaded = await Promise.all(
            semesters.map(async semester => {
              const { courses, assignments, categories } = await getSemesterData(semester.id);
              const gpaCourses = courses.map(c => ({
                credits: c.credits,
                letter: courseLetter(c, calculatedLetter(c, assignments, categories)),
              }));
              return { semester, gpaCourses };
            }),
          );
          if (active) setPast(loaded);
        } catch (e) {
          if (!active) return;
          setPast(prev => prev ?? []);
          notify('Could not load past semesters', e instanceof Error ? e.message : String(e));
        }
      })();
      return () => { active = false; };
    }, []),
  );

  if (!past) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  if (past.length === 0) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.emptyText}>No past semesters yet.</Text>
        <Text style={styles.emptySubText}>
          When you start a new semester, the old one is kept here.
        </Text>
      </View>
    );
  }

  const all = past.map(p => p.gpaCourses);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={[styles.card, styles.summary]}>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>{formatGpa(cumulativeGpa(all))}</Text>
          {/* "in app": terms from before this app aren't tracked */}
          <Text style={styles.statLabel}>Cumulative GPA (in app)</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>{countedCredits(all.flat())}</Text>
          <Text style={styles.statLabel}>Total credits</Text>
        </View>
      </View>

      <View style={styles.card}>
        {past.map(({ semester, gpaCourses }, i) => (
          <View key={semester.id}>
            {i > 0 && <View style={styles.divider} />}
            <Pressable
              onPress={() => router.push({ pathname: '/semester/[id]', params: { id: semester.id } })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={1}>{semester.name}</Text>
                <Text style={styles.sub}>
                  {formatDateRange(semester.startDate, semester.endDate)} · {gpaCourses.length}{' '}
                  course{gpaCourses.length === 1 ? '' : 's'}
                </Text>
              </View>
              <Text style={styles.gpa}>{formatGpa(semesterGpa(gpaCourses))}</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.muted} />
            </Pressable>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyText: { fontSize: 18, fontFamily: fonts.display, color: colors.slate },
  emptySubText: { fontSize: 14, color: colors.muted, marginTop: 6, textAlign: 'center' },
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
  summary: { flexDirection: 'row', paddingVertical: 16 },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statNumber: { fontSize: 26, fontFamily: fonts.mono, fontWeight: '700', color: colors.slate },
  statLabel: { fontSize: 12, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: 14, color: colors.slate },
  sub: { fontSize: 12, color: colors.muted },
  gpa: { fontSize: 15, fontFamily: fonts.mono, color: colors.slate },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 12 },
  pressed: { opacity: 0.7 },
});
