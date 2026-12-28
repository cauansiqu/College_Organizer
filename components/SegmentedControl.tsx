import { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { type ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';

type Props<T extends string> = {
  label: string; // read by screen readers; not shown
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

// A row of choices where exactly one is picked, e.g. Sun | Mon
export default function SegmentedControl<T extends string>({
  label, options, value, onChange,
}: Props<T>) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => { if (!selected) onChange(option.value); }}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            style={[styles.segment, selected && styles.segmentSelected]}
          >
            <Text style={[styles.text, selected && styles.textSelected]} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  track: {
    flexDirection: 'row', backgroundColor: colors.paper, borderRadius: 8, padding: 2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  // Grow to fill a wide parent, but shrink to the text inside a settings row
  segment: {
    flexGrow: 1, flexShrink: 1, alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 6,
  },
  segmentSelected: { backgroundColor: colors.primary },
  text: { fontSize: 13, color: colors.slate },
  textSelected: { color: colors.onPrimary, fontWeight: '600' },
});
