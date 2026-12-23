import { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, Pressable, ScrollView, Image, ActivityIndicator, StyleSheet,
} from 'react-native';
import { Stack } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import type { Session } from '@supabase/supabase-js';
import type { ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  getAvatarUrl, getProfile, removeAvatar, saveProfile, uploadAvatar,
} from '../storage/storage';
import {
  GRADUATION_SEASONS, graduationYears, initials, parseGraduationTerm,
} from '../utils/profile';
import { confirmDestructive, notify } from '../utils/alerts';

const MIN_PASSWORD_LENGTH = 8;

type Season = (typeof GRADUATION_SEASONS)[number];

export default function ProfileScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  // Form fields (saved with the header's Save button)
  const [fullName, setFullName] = useState('');
  const [school, setSchool] = useState('');
  const [major, setMajor] = useState('');
  const [season, setSeason] = useState<Season | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Photo (saved immediately on change/remove, not with Save)
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Change-password form
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const years = useMemo(() => graduationYears(), []);

  // Load the session (for the email) and the saved profile once
  useEffect(() => {
    (async () => {
      try {
        const [{ data }, profile] = await Promise.all([supabase.auth.getSession(), getProfile()]);
        setSession(data.session);
        if (profile) {
          setFullName(profile.fullName ?? '');
          setSchool(profile.school ?? '');
          setMajor(profile.major ?? '');
          const term = parseGraduationTerm(profile.graduationTerm);
          setSeason(term.season);
          setYear(term.year);
          setAvatarPath(profile.avatarPath);
          if (profile.avatarPath) setAvatarUrl(await getAvatarUrl(profile.avatarPath));
        }
      } catch (e) {
        notify('Could not load profile', e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // A graduation term needs both halves; one alone is treated as "not set"
  const graduationTerm = season && year ? `${season} ${year}` : null;

  async function handleSave() {
    if ((season && !year) || (!season && year)) {
      notify('Graduation incomplete', 'Pick both a term and a year, or choose None.');
      return;
    }
    setSaving(true);
    try {
      await saveProfile({ fullName, school, major, graduationTerm });
      notify('Profile saved');
    } catch (e) {
      notify('Could not save profile', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePhoto() {
    // Square crop on iOS/Android; the web picker has no crop step, so
    // uploadAvatar() also crops to a centered square before resizing.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    if (result.canceled || !result.assets?.[0]) return;

    setPhotoBusy(true);
    try {
      const path = await uploadAvatar(result.assets[0].uri);
      setAvatarPath(path);
      setAvatarUrl(await getAvatarUrl(path));
    } catch (e) {
      notify('Could not upload photo', e instanceof Error ? e.message : String(e));
    } finally {
      setPhotoBusy(false);
    }
  }

  function handleRemovePhoto() {
    confirmDestructive('Remove photo?', 'Your initials will show instead.', 'Remove', async () => {
      setPhotoBusy(true);
      try {
        await removeAvatar();
        setAvatarPath(null);
        setAvatarUrl(null);
      } catch (e) {
        notify('Could not remove photo', e instanceof Error ? e.message : String(e));
      } finally {
        setPhotoBusy(false);
      }
    });
  }

  async function handleChangePassword() {
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      notify('Password too short', `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      notify("Passwords don't match", 'Type the same new password in both fields.');
      return;
    }
    setChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        // Supabase's own message (e.g. same as old password, too weak)
        notify('Could not change password', error.message);
        return;
      }
      notify('Password changed');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOpen(false);
    } finally {
      setChangingPassword(false);
    }
  }

  const email = session?.user.email ?? '';
  const verified = !!session?.user.email_confirmed_at;

  return (
    <>
      {/* Save lives in the header; defined here because it needs the form state */}
      <Stack.Screen
        options={{
          headerRight: () =>
            saving ? (
              <ActivityIndicator color={colors.headerText} style={styles.headerAction} />
            ) : (
              <Pressable
                onPress={handleSave}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel="Save profile"
                hitSlop={10}
                style={styles.headerAction}
              >
                <Text style={styles.headerSave}>Save</Text>
              </Pressable>
            ),
        }}
      />

      {loading ? (
        <View style={[styles.container, styles.center]}>
          <ActivityIndicator color={colors.text} />
        </View>
      ) : (
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {/* --- Photo --- */}
          <View style={styles.avatarBlock}>
            <View style={styles.avatar}>
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText}>{initials(fullName, email)}</Text>
              )}
              {photoBusy && (
                <View style={styles.avatarOverlay}>
                  <ActivityIndicator color={colors.headerText} />
                </View>
              )}
            </View>
            <View style={styles.photoActions}>
              <Pressable onPress={handleChangePhoto} disabled={photoBusy} hitSlop={6}>
                <Text style={[styles.link, photoBusy && styles.disabled]}>Change photo</Text>
              </Pressable>
              {avatarPath && (
                <Pressable onPress={handleRemovePhoto} disabled={photoBusy} hitSlop={6}>
                  <Text style={[styles.linkDanger, photoBusy && styles.disabled]}>Remove photo</Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* --- Details --- */}
          <View>
            <Text style={styles.sectionLabel}>Details</Text>
            <View style={styles.card}>
              <Field label="Name" value={fullName} onChange={setFullName} styles={styles} colors={colors} />
              <View style={styles.divider} />
              <Field label="School" value={school} onChange={setSchool} styles={styles} colors={colors} />
              <View style={styles.divider} />
              <Field label="Major" value={major} onChange={setMajor} styles={styles} colors={colors} />
              <View style={styles.divider} />

              {/* Graduation: term + year pills, or None */}
              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>Graduation</Text>
                <View style={styles.pillRow}>
                  <Pill
                    label="None"
                    selected={!season && !year}
                    onPress={() => { setSeason(null); setYear(null); }}
                    styles={styles}
                  />
                  {GRADUATION_SEASONS.map(s => (
                    <Pill key={s} label={s} selected={season === s} onPress={() => setSeason(s)} styles={styles} />
                  ))}
                </View>
                <View style={styles.pillRow}>
                  {years.map(y => (
                    <Pill key={y} label={String(y)} selected={year === y} onPress={() => setYear(y)} styles={styles} />
                  ))}
                </View>
              </View>
            </View>
          </View>

          {/* --- Account --- */}
          <View>
            <Text style={styles.sectionLabel}>Account</Text>
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>Email</Text>
                <Text style={styles.value} numberOfLines={1}>{email}</Text>
                {verified && <Text style={styles.badge}>Verified</Text>}
              </View>
              <View style={styles.divider} />
              <Pressable
                onPress={() => setPasswordOpen(o => !o)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                {/* flex: 1 pushes the chevron to the right edge */}
                <Text style={[styles.rowLabel, { flex: 1 }]}>Change password</Text>
                <Ionicons
                  name={passwordOpen ? 'chevron-down' : 'chevron-forward'}
                  size={14}
                  color={colors.muted}
                />
              </Pressable>
              {passwordOpen && (
                <View style={styles.passwordForm}>
                  <TextInput
                    style={styles.input}
                    placeholder={`New password (at least ${MIN_PASSWORD_LENGTH} characters)`}
                    placeholderTextColor={colors.muted}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Confirm new password"
                    placeholderTextColor={colors.muted}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry
                    autoCapitalize="none"
                  />
                  <Pressable
                    onPress={handleChangePassword}
                    disabled={changingPassword}
                    style={[styles.button, changingPassword && styles.disabled]}
                  >
                    <Text style={styles.buttonText}>
                      {changingPassword ? 'Please wait…' : 'Update password'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      )}
    </>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// A labeled single-line text field inside a card
function Field({
  label, value, onChange, styles, colors,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  styles: Styles;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.fieldBlock}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.fieldInput}
        value={value}
        onChangeText={onChange}
        placeholder={`Add ${label.toLowerCase()}`}
        placeholderTextColor={colors.muted}
      />
    </View>
  );
}

// A selectable pill, same look as the old Appearance picker on Home
function Pill({
  label, selected, onPress, styles,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  styles: Styles;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.pill, selected && styles.pillActive]}>
      <Text style={[styles.pillText, selected && styles.pillTextActive]}>{label}</Text>
    </Pressable>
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
  headerAction: { marginRight: 16 },
  headerSave: { color: colors.headerText, fontSize: 16, fontWeight: '600' },

  avatarBlock: { alignItems: 'center', gap: 10 },
  avatar: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: colors.amber,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  avatarImage: { width: 72, height: 72 },
  avatarText: { fontSize: 26, fontWeight: '700', color: colors.onAccent },
  avatarOverlay: {
    // Covers the circle while a photo uploads (absoluteFillObject is gone from SDK 58's types)
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  photoActions: { flexDirection: 'row', gap: 18 },
  link: { fontSize: 14, color: colors.infoText, fontWeight: '500' },
  linkDanger: { fontSize: 14, color: colors.danger, fontWeight: '500' },
  disabled: { opacity: 0.5 },

  sectionLabel: { fontSize: 12, color: colors.muted, marginBottom: 6, marginLeft: 4 },
  card: {
    backgroundColor: colors.card, borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 12 },
  row: {
    minHeight: 40, flexDirection: 'row', alignItems: 'center',
    gap: 10, paddingHorizontal: 12, paddingVertical: 8,
  },
  rowLabel: { fontSize: 14, color: colors.slate },
  value: { flex: 1, fontSize: 14, color: colors.muted, textAlign: 'right' },
  badge: {
    fontSize: 11, color: colors.success, fontWeight: '600',
    borderWidth: 1, borderColor: colors.success, borderRadius: 4,
    paddingHorizontal: 6, paddingVertical: 1,
  },
  pressed: { opacity: 0.7 },

  fieldBlock: { paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  fieldLabel: { fontSize: 12, color: colors.muted },
  fieldInput: { fontSize: 15, color: colors.slate, paddingVertical: 4 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  pill: {
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14,
    borderWidth: 1, borderColor: colors.muted,
  },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 13, color: colors.muted },
  pillTextActive: { color: colors.onPrimary },

  passwordForm: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    padding: 10, fontSize: 15, backgroundColor: colors.paper, color: colors.slate,
  },
  button: {
    backgroundColor: colors.primary, borderRadius: 8,
    paddingVertical: 10, alignItems: 'center',
  },
  buttonText: { color: colors.onPrimary, fontSize: 14, fontWeight: '600' },
});
