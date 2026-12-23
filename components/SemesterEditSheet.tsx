import { useMemo, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Modal, StyleSheet, useWindowDimensions,
} from 'react-native';
import DatePickerField from './DatePickerField';
import { fonts, type ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import { notify } from '../utils/alerts';
import { SEMESTER_NAME_MAX, semesterFormError } from '../utils/semesters';
import type { Semester, SemesterFields } from '../types';

type Props = {
  visible: boolean;
  semester: Semester | null;
  onCancel: () => void;
  onSave: (fields: SemesterFields) => Promise<void>; // throws if the save fails
};

// Edit a semester's name and optional dates. Used for the current semester
// (Settings) and for past ones.
export default function SemesterEditSheet({ visible, semester, onCancel, onSave }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const isWide = width >= 700;

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(''); // '' = not set, as DatePickerField expects
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);

  // Refill the form each time the sheet opens. Compared during render
  // instead of in an effect, same as AssignmentFormModal.
  const [seenVisible, setSeenVisible] = useState(false);
  if (visible !== seenVisible) {
    setSeenVisible(visible);
    if (visible && semester) {
      setName(semester.name);
      setStartDate(semester.startDate ?? '');
      setEndDate(semester.endDate ?? '');
    }
  }

  async function handleSave() {
    const problem = semesterFormError(name, startDate, endDate);
    if (problem) {
      notify('Check the semester', problem);
      return;
    }
    setSaving(true);
    try {
      await onSave({ name: name.trim(), startDate: startDate || null, endDate: endDate || null });
    } catch (e) {
      notify('Could not save semester', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCancel}>
      <View style={[styles.overlay, isWide && styles.overlayWide]}>
        <View style={[styles.box, isWide && styles.boxWide]}>
          <Text style={styles.title}>Edit Semester</Text>
          <TextInput
            style={styles.input}
            placeholder="Name (e.g. Fall 2026)"
            placeholderTextColor={colors.muted}
            value={name}
            onChangeText={setName}
            maxLength={SEMESTER_NAME_MAX}
          />
          <DatePickerField label="Start date (optional):" value={startDate} onChange={setStartDate} clearable />
          <DatePickerField label="End date (optional):" value={endDate} onChange={setEndDate} clearable />
          <View style={styles.buttons}>
            <TouchableOpacity onPress={onCancel} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              style={[styles.saveBtn, saving && { opacity: 0.5 }]}
            >
              <Text style={styles.saveText}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  overlayWide: { justifyContent: 'center' },
  box: {
    backgroundColor: colors.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 24, paddingBottom: 40,
  },
  boxWide: { maxWidth: 520, width: '100%', alignSelf: 'center', borderRadius: 20, paddingBottom: 24 },
  title: { fontSize: 19, fontFamily: fonts.display, marginBottom: 16, color: colors.slate },
  input: {
    borderWidth: 1, borderColor: colors.fieldBorder, borderRadius: 10, padding: 12, fontSize: 15,
    marginBottom: 12, backgroundColor: colors.fieldBg, color: colors.inputText,
  },
  buttons: { flexDirection: 'row', gap: 12, marginTop: 8 },
  cancelBtn: {
    flex: 1, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center',
  },
  cancelText: { color: colors.muted, fontSize: 15 },
  saveBtn: { flex: 1, padding: 14, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center' },
  saveText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
});
