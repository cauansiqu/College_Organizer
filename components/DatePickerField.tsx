import { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Platform, TextInput, StyleSheet } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { type ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import { toLocalISODate } from '../utils/dates';

type Props = {
  value: string;           // ISO date string e.g. "2025-12-01"
  onChange: (date: string) => void;
  label?: string;
  // Lets the date be emptied again (onChange gets ''). Off by default because
  // assignments always need a due date.
  clearable?: boolean;
};

// Converts "YYYY-MM-DD" → a readable label e.g. "Dec 1, 2025"
function toDisplayLabel(dateStr: string): string {
  if (!dateStr) return 'Pick a date';
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day); // month is 0-indexed
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// "YYYY-MM-DD" (stored) → "MM-DD-YYYY" (what the web textbox shows)
function toMDY(isoStr: string): string {
  if (!isoStr) return '';
  const [year, month, day] = isoStr.split('-');
  if (!year || !month || !day) return '';
  return `${month}-${day}-${year}`;
}

// "MM-DD-YYYY" (what the user typed) → "YYYY-MM-DD" (what gets stored)
// Returns null if what's typed isn't a complete, valid-looking date yet.
function fromMDY(mdyStr: string): string | null {
  const match = mdyStr.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return null;
  const [, month, day, year] = match;
  return `${year}-${month}-${day}`;
}

export default function DatePickerField({ value, onChange, label, clearable = false }: Props) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [show, setShow] = useState(false);

  // What's currently typed in the web textbox. Kept separate from `value`
  // so half-typed dates (like "12-0") don't get lost or rejected.
  const [webText, setWebText] = useState(() => toMDY(value));

  // If `value` changes from outside (e.g. opening Edit on a different
  // assignment), keep the textbox showing the right thing. Compared against
  // the last-seen value during render — React's endorsed alternative to an
  // effect for deriving state from a prop — instead of updating it after
  // the fact in an effect.
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) {
    setSeenValue(value);
    setWebText(toMDY(value));
  }

  // Parse stored string back into a Date for the picker
  const dateValue = value ? new Date(value + 'T12:00:00') : new Date();

  // Web: just use a plain text input since native picker doesn't work in browsers
  if (Platform.OS === 'web') {
    return (
      <View style={styles.container}>
        {label && <Text style={styles.label}>{label}</Text>}
        <TextInput
          style={styles.input}
          placeholder="MM-DD-YYYY"
          value={webText}
          onChangeText={(text) => {
            setWebText(text);           // always show exactly what they typed
            const iso = fromMDY(text);  // try to convert it
            if (iso) onChange(iso);     // only save upward once it's a full valid date
            else if (clearable && !text.trim()) onChange('');
          }}
        />
      </View>
    );
  }

  // iOS and Android: use the native date picker
  return (
    <View style={styles.container}>
      {label && <Text style={styles.label}>{label}</Text>}

      {/* Button that shows the currently selected date */}
      <TouchableOpacity style={styles.button} onPress={() => setShow(true)}>
        <Text style={styles.buttonText}>📅 {toDisplayLabel(value)}</Text>
      </TouchableOpacity>

      {clearable && !!value && (
        <TouchableOpacity onPress={() => onChange('')} hitSlop={6} style={styles.clear}>
          <Text style={styles.clearText}>Clear date</Text>
        </TouchableOpacity>
      )}

      {/* The actual date picker — only rendered when open */}
      {show && (
        <DateTimePicker
          value={dateValue}
          mode="date"
          display="default"
          // iOS: match the app theme. (Android's dialog follows the native
          // app theme, which ThemeContext sets via Appearance.setColorScheme.)
          themeVariant={scheme}
          onValueChange={(_event, selectedDate) => {
            setShow(false); // close after picking on Android
            // Must use the LOCAL calendar day: for a new assignment the picked
            // Date carries the current time, and toISOString() would convert
            // to UTC and save tomorrow's date on US evenings (gotcha #2).
            onChange(toLocalISODate(selectedDate));
          }}
          // Cancel is handled separately: the library's old onChange fired on
          // cancel too (with the original value), which silently saved today's
          // date on a new assignment. onDismiss only closes the picker.
          onDismiss={() => setShow(false)}
        />
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { marginBottom: 12 },
  label: { fontSize: 14, color: colors.fieldLabel, marginBottom: 8 },
  button: {
    borderWidth: 1, borderColor: colors.fieldBorder, borderRadius: 10,
    padding: 12, backgroundColor: colors.fieldBg,
  },
  buttonText: { fontSize: 15, color: colors.fieldText },
  clear: { alignSelf: 'flex-start', marginTop: 6 },
  clearText: { fontSize: 13, color: colors.infoText },
  input: {
    borderWidth: 1, borderColor: colors.fieldBorder, borderRadius: 10,
    padding: 12, fontSize: 15, backgroundColor: colors.fieldBg,
    color: colors.inputText,
  },
});
