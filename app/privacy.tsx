import { useMemo } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Linking } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ThemeColors } from '../constants/theme';
import { useTheme } from '../context/ThemeContext';
import { notify } from '../utils/alerts';

const CONTACT_EMAIL = 'college.organizer.app@gmail.com';

// Keep this true: update it when the app starts storing or sharing anything new
const SECTIONS: { title: string; points: string[] }[] = [
  {
    title: 'What we store',
    points: [
      'Your email, and your password in scrambled (hashed) form. Nobody can read it, including me.',
      'What you add: courses, assignments, grades, semesters, and your profile and photo if you fill them in.',
      'Your preferences, like which day your week starts on.',
      "If you connect Moodle, your calendar link, so the app can read your deadlines, and which synced items you deleted, so they don't come back. Disconnect deletes the link.",
      'Basic sign-in records, like the time, IP address and browser, and page speed measurements for the website.',
    ],
  },
  {
    title: 'What we never ask for',
    points: [
      'Your SIUE password. Make a different one for this app.',
      "Your Moodle or Blackboard password. A Moodle calendar link lets the app read the events in your Moodle calendar, including any you added yourself. It can't log in as you.",
    ],
  },
  {
    title: 'Who can see it',
    points: [
      'In the app, only you can see your data.',
      "I'm the developer, and I can access the database to fix problems. I don't look at or share anyone's data.",
      'Supabase stores the data, Vercel hosts the website and Gmail sends the emails. They handle it only to run the app.',
    ],
  },
  {
    title: 'Deleting your data',
    points: [
      'Go to Settings, then Delete account. It removes your account, everything you added and your photo right away. Our hosting services may keep technical logs for a short time.',
      'Demo accounts are deleted automatically, usually within two weeks.',
    ],
  },
];

// Public: works signed out too (see the root layout)
export default function PrivacyScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  async function emailUs() {
    try {
      await Linking.openURL(`mailto:${CONTACT_EMAIL}`);
    } catch {
      notify('Could not open link', CONTACT_EMAIL);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* The header is navy even when signed out, so the icons must be light */}
      <StatusBar style="light" />
      <Text style={styles.intro}>
        College Organizer is a student project. It isn&apos;t an official SIUE service.
      </Text>

      {SECTIONS.map(section => (
        <View key={section.title}>
          <Text style={styles.sectionLabel}>{section.title}</Text>
          <View style={styles.card}>
            {section.points.map(point => (
              <View key={point} style={styles.point}>
                <Text style={styles.text}>•</Text>
                <Text style={[styles.text, styles.pointText]}>{point}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}

      <View>
        <Text style={styles.sectionLabel}>Questions</Text>
        <View style={styles.card}>
          <Text style={styles.text}>
            Email{' '}
            <Text style={styles.link} onPress={emailUs} accessibilityRole="link">{CONTACT_EMAIL}</Text>.
          </Text>
        </View>
      </View>

      {/* Opened straight from a link there's no back arrow, so offer a way in */}
      {!router.canGoBack() && (
        <Pressable onPress={() => router.replace('/')} accessibilityRole="button">
          <Text style={[styles.link, styles.home]}>Go to College Organizer</Text>
        </Pressable>
      )}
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
  intro: { fontSize: 14, lineHeight: 20, color: colors.muted, marginHorizontal: 4 },
  sectionLabel: { fontSize: 12, color: colors.muted, marginBottom: 6, marginLeft: 4 },
  card: {
    backgroundColor: colors.card, borderRadius: 10, padding: 12, gap: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  point: { flexDirection: 'row', gap: 8 },
  pointText: { flex: 1 },
  text: { fontSize: 14, lineHeight: 20, color: colors.slate },
  link: { color: colors.infoText, fontWeight: '500' },
  home: { fontSize: 14, textAlign: 'center' },
});
