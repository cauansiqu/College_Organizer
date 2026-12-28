import { useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { fonts, type ThemeColors } from '../../constants/theme';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import { notify } from '../../utils/alerts';

// Where the links in our emails land (/auth/confirm?token_hash=...&type=...).
//
// SIUE's email scanner opens every link seconds after it arrives. Supabase's
// default links are used up by that, so ours come here instead, and the token
// is only spent when a person presses the button. NEVER call verifyOtp() on
// load. The links themselves are set in Supabase's dashboard (email templates).

const MIN_PASSWORD_LENGTH = 8; // same as Profile

type Step =
  | 'confirm'      // came from an email, waiting for the button
  | 'newPassword'  // reset link confirmed, choosing a new password
  | 'request'      // asking for an email (Forgot password, or a bad link)
  | 'sent';

export default function ConfirmScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const params = useLocalSearchParams<{ token_hash?: string; type?: string }>();
  // 'email' covers sign-up and magic links
  const isRecovery = params.type === 'recovery';

  const [step, setStep] = useState<Step>(params.token_hash ? 'confirm' : 'request');
  // No token on a sign-up link means it was cut off, which is also a bad link
  const [badLink, setBadLink] = useState(!params.token_hash && !isRecovery);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);

  const goHome = () => router.replace('/');

  async function handleConfirm() {
    if (!params.token_hash) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: params.token_hash,
        type: isRecovery ? 'recovery' : 'email',
      });
      if (!error) {
        // Signed in now: the root layout has the new session
        if (isRecovery) setStep('newPassword');
        else goHome();
      } else if (isAuthRetryableFetchError(error)) {
        // Offline or server trouble: the link is still good, so keep the button
        notify('Could not confirm', 'Check your connection and try again.');
      } else {
        setBadLink(true);
        setStep('request');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSend() {
    const address = email.trim();
    if (!address) {
      notify('Missing info', 'Please enter your email.');
      return;
    }
    setBusy(true);
    try {
      const { error } = isRecovery
        ? await supabase.auth.resetPasswordForEmail(address)
        : await supabase.auth.resend({ type: 'signup', email: address });
      if (error) notify('Could not send the link', error.message);
      else setStep('sent');
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePassword() {
    if (password.length < MIN_PASSWORD_LENGTH) {
      notify('Password too short', `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== repeat) {
      notify("Passwords don't match", 'Type the same new password in both fields.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        notify('Could not change password', error.message);
        return;
      }
      notify('Password changed');
      goHome();
    } finally {
      setBusy(false);
    }
  }

  const { title, text } = getCopy(step, isRecovery, badLink, email.trim());

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{title}</Text>
        </View>
        <View style={styles.body}>
          <Text style={styles.text}>{text}</Text>

          {step === 'confirm' && (
            <Button label="Confirm" busy={busy} onPress={handleConfirm} styles={styles} />
          )}

          {step === 'request' && (
            <>
              <TextInput
                style={styles.input}
                placeholder="Email"
                placeholderTextColor={colors.muted}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
              />
              <Button
                label={badLink ? 'Send a new link' : 'Send link'}
                busy={busy}
                onPress={handleSend}
                styles={styles}
              />
            </>
          )}

          {step === 'newPassword' && (
            <>
              <TextInput
                style={styles.input}
                placeholder="New password"
                placeholderTextColor={colors.muted}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="Confirm new password"
                placeholderTextColor={colors.muted}
                value={repeat}
                onChangeText={setRepeat}
                secureTextEntry
                autoCapitalize="none"
              />
              <Button label="Save password" busy={busy} onPress={handleSavePassword} styles={styles} />
            </>
          )}

          {step === 'sent' ? (
            <Button label="Back to Log In" busy={false} onPress={goHome} styles={styles} />
          ) : step !== 'newPassword' && (
            <Pressable onPress={goHome} accessibilityRole="button">
              <Text style={styles.backText}>Back to Log In</Text>
            </Pressable>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

// The heading and explanation for each step
function getCopy(step: Step, isRecovery: boolean, badLink: boolean, email: string) {
  if (step === 'confirm') {
    return isRecovery
      ? { title: 'Reset your password', text: 'Press the button, then choose a new password.' }
      : {
          title: 'Confirm your email',
          text: 'Press the button to finish signing in to College Organizer.',
        };
  }
  if (step === 'newPassword') {
    return {
      title: 'Choose a new password',
      text: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (step === 'sent') {
    // "If": Supabase doesn't reveal whether an address has an account
    return {
      title: 'Check your email',
      text: `If ${email} needs a link, it's on the way. Didn't get it? Check your Junk folder and mark it as Not junk.`,
    };
  }
  if (!badLink) {
    return {
      title: 'Reset your password',
      text: "Enter your email and we'll send you a link to choose a new password.",
    };
  }
  return {
    title: "This link doesn't work anymore",
    text: isRecovery
      ? "It expired or was already used. Enter your email and we'll send a new link."
      : "It expired or was already used. If you already confirmed your email, just log in. Otherwise, enter your email and we'll send a new link.",
  };
}

type Styles = ReturnType<typeof makeStyles>;

function Button({
  label, busy, onPress, styles,
}: {
  label: string;
  busy: boolean;
  onPress: () => void;
  styles: Styles;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={[styles.button, busy && styles.disabled]}
    >
      <Text style={styles.buttonText}>{busy ? 'Please wait…' : label}</Text>
    </Pressable>
  );
}

// Same card look as the login screen
const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.paper },
  container: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: {
    width: '100%', maxWidth: 380, borderRadius: 14, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  header: { backgroundColor: colors.headerBg, paddingVertical: 28, paddingHorizontal: 24 },
  headerTitle: {
    fontSize: 20, fontFamily: fonts.display, color: colors.headerText, textAlign: 'center',
  },
  body: { padding: 24, gap: 12 },
  text: { fontSize: 14, lineHeight: 20, color: colors.slate },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    padding: 12, fontSize: 15, backgroundColor: colors.paper, color: colors.slate,
  },
  button: { backgroundColor: colors.primary, padding: 14, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  backText: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 4 },
});
