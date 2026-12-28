import { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import type { ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import { announceAccountDeleted } from '../lib/authIntent';
import { cancelAllReminders } from '../lib/notifications';
import { supabase } from '../lib/supabase';
import { deleteMyAccount } from '../storage/storage';
import { notify } from '../utils/alerts';

const CONFIRM_WORD = 'DELETE';

const WHAT_GOES = [
  'Courses, assignments and grades',
  'Semesters, including past ones',
  'Your profile and photo',
  'Your connected calendar links',
  'Your preferences',
];

export default function DeleteAccountScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Settings hides this from demo visitors, but they could type the address.
  // The database refuses them too.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user.is_anonymous) router.replace('/settings');
    });
  }, []);

  const canDelete = typed === CONFIRM_WORD && !deleting;

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/settings');
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteMyAccount();
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      notify('Could not delete account', `Your account is still here. Please try again.\n\n${reason}`);
      setDeleting(false);
      return;
    }

    // The account is gone. Nothing below may stop the sign-out.
    try {
      await cancelAllReminders();
    } catch (e) {
      console.warn('Could not cancel reminders:', e);
    }
    announceAccountDeleted();
    // 'local' clears this device first, so it works even if the server
    // answers that the user no longer exists. The root layout then swaps to
    // the login screen.
    await supabase.auth.signOut({ scope: 'local' });
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.warning}>
        <Text style={styles.warningTitle}>This can&apos;t be undone.</Text>
        <Text style={styles.warningText}>Deleting your account permanently removes:</Text>
        {WHAT_GOES.map(item => (
          <Text key={item} style={styles.warningText}>•  {item}</Text>
        ))}
      </View>

      <Pressable onPress={() => router.push('/export')} accessibilityRole="link">
        <Text style={styles.link}>Want a copy first? Export your assignments</Text>
      </Pressable>

      <View>
        <Text style={styles.label}>Type {CONFIRM_WORD} to confirm</Text>
        <TextInput
          style={styles.input}
          value={typed}
          onChangeText={setTyped}
          accessibilityLabel={`Type ${CONFIRM_WORD} to confirm`}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!deleting}
        />
      </View>

      <Pressable
        onPress={handleDelete}
        disabled={!canDelete}
        accessibilityRole="button"
        style={[styles.button, styles.deleteBtn, !canDelete && styles.disabled]}
      >
        <Text style={styles.deleteText}>{deleting ? 'Deleting…' : 'Delete my account'}</Text>
      </Pressable>
      <Pressable
        onPress={goBack}
        disabled={deleting}
        accessibilityRole="button"
        style={[styles.button, styles.cancelBtn, deleting && styles.disabled]}
      >
        <Text style={styles.cancelText}>Cancel</Text>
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
  warning: {
    backgroundColor: colors.dangerBg, borderRadius: 10, padding: 14, gap: 6,
    borderWidth: 1, borderColor: colors.danger,
  },
  warningTitle: { fontSize: 15, fontWeight: '700', color: colors.dangerIcon },
  warningText: { fontSize: 14, lineHeight: 20, color: colors.slate },
  link: { fontSize: 14, fontWeight: '500', color: colors.infoText, marginLeft: 4 },
  label: { fontSize: 12, color: colors.muted, marginBottom: 6, marginLeft: 4 },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    padding: 12, fontSize: 15, backgroundColor: colors.card, color: colors.slate,
  },
  button: { borderRadius: 10, padding: 14, alignItems: 'center' },
  // Fixed darker red: white text on colors.danger is too low in contrast
  deleteBtn: { backgroundColor: '#B3372B' },
  deleteText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  cancelBtn: { borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.slate, fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
