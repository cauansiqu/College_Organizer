import { useMemo, useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { fonts, type ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import { formatPercentage, getAssignmentPercentage, parseScore } from '../utils/grades';
import type { Assignment } from '../types';

type Props = {
  assignment: Assignment;
  onSave: (earned: number | null, possible: number | null) => Promise<void>; // throws if the save fails
};

// One assignment in a past semester: only its score can be edited. Saves on
// blur or Enter and shows problems inline, like the rows on the Grades tab.
export default function PastAssignmentRow({ assignment, onSave }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [earned, setEarned] = useState(assignment.pointsEarned?.toString() ?? '');
  const [possible, setPossible] = useState(assignment.pointsPossible?.toString() ?? '');
  const [error, setError] = useState<string | null>(null);
  const percentage = getAssignmentPercentage(assignment);

  async function commit() {
    const score = parseScore(earned, possible);
    setError(score.kind === 'error' ? score.message : null);
    // Incomplete usually means the user is moving between the two boxes
    if (score.kind === 'error' || score.kind === 'incomplete') return;

    const nextEarned = score.kind === 'ok' ? score.earned : null;
    const nextPossible = score.kind === 'ok' ? score.possible : null;
    // Tapping in and out without a change shouldn't write anything
    if (nextEarned === assignment.pointsEarned && nextPossible === assignment.pointsPossible) return;

    try {
      await onSave(nextEarned, nextPossible);
    } catch (e) {
      // Keep what was typed so it can be retried
      setError(`Couldn't save: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Text style={styles.title} numberOfLines={1}>{assignment.title}</Text>
        <TextInput
          style={styles.input}
          value={earned}
          onChangeText={setEarned}
          onBlur={commit}
          onSubmitEditing={commit}
          placeholder="—"
          placeholderTextColor={colors.muted}
          keyboardType="numeric"
          accessibilityLabel={`Points earned for ${assignment.title}`}
        />
        <Text style={styles.slash}>/</Text>
        <TextInput
          style={styles.input}
          value={possible}
          onChangeText={setPossible}
          onBlur={commit}
          onSubmitEditing={commit}
          placeholder="—"
          placeholderTextColor={colors.muted}
          keyboardType="numeric"
          accessibilityLabel={`Points possible for ${assignment.title}`}
        />
        <Text style={styles.percent}>
          {percentage != null ? formatPercentage(percentage) : 'ungraded'}
        </Text>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1, fontSize: 14, color: colors.slate },
  input: {
    width: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 6,
    paddingVertical: 4, paddingHorizontal: 6, fontSize: 13, textAlign: 'center',
    backgroundColor: colors.paper, color: colors.slate,
  },
  slash: { fontSize: 13, color: colors.muted },
  percent: { width: 62, fontSize: 12, fontFamily: fonts.mono, textAlign: 'right', color: colors.muted },
  error: { fontSize: 11, color: colors.danger },
});
