import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import {
  View, Text, Pressable, ScrollView, Switch, StyleSheet, Linking, Platform, Image,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import type { Session } from '@supabase/supabase-js';
import { fonts, type ThemeColors } from '../constants/theme';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { usePreferences } from '../lib/preferences';
import { useShowWorkShifts } from '../lib/showWorkShifts';
import { consumeSignupRequest, requestSignup } from '../lib/authIntent';
import { notify } from '../utils/alerts';
import {
  ensureCurrentSemester, getAvatarUrl, getCalendarConnections, getCourses, getPlannerMeta,
  getProfile, updateSemester,
} from '../storage/storage';
import { initials, profileSummary } from '../utils/profile';
import { formatDateRange } from '../utils/dates';
import { connectionLabel, termLabel } from '../utils/moodle';
import { CLASSES_MAX_HOURS, SHIFTS_MAX_HOURS, syncStatus } from '../utils/plan';
import { cutoffsLabel, type WeekStart } from '../utils/preferences';
import GradeThresholdsModal from '../components/GradeThresholdsModal';
import SegmentedControl from '../components/SegmentedControl';
import SemesterEditSheet from '../components/SemesterEditSheet';
import type { CalendarConnection, Profile, Semester, SemesterFields } from '../types';

type IconName = ComponentProps<typeof Ionicons>['name'];

const FEEDBACK_EMAIL = 'college.organizer.app@gmail.com';
const FEEDBACK_SUBJECT = 'College Organizer feedback';
const SOURCE_URL = 'https://github.com/cauansiqu/College_Organizer';

const THEME_OPTIONS: { mode: ThemeMode; label: string }[] = [
  { mode: 'system', label: 'System' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

const WEEK_START_OPTIONS: { value: WeekStart; label: string }[] = [
  { value: 'sun', label: 'Sun' },
  { value: 'mon', label: 'Mon' },
];

type SyncStatus = ReturnType<typeof syncStatus>;

// undefined while loading, null when not connected
type MoodleState = CalendarConnection | null | 'failed' | undefined;

// app.json "version" via expo-constants; a dash if it's ever missing.
const APP_VERSION = Constants.expoConfig?.version ?? '—';

export default function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [showShifts, setShowShifts] = useShowWorkShifts();

  // The root layout only renders this screen when signed in, so the stored
  // session is already there; reading it here avoids threading it through.
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
  }, []);

  const { weekStart, setWeekStart, defaultCutoffs, setDefaultCutoffs } = usePreferences();
  const [cutoffsOpen, setCutoffsOpen] = useState(false);
  // Memoized because the popup refills its boxes whenever this object changes
  const cutoffsOwner = useMemo(
    () => ({ name: 'Default for new courses', ...defaultCutoffs }),
    [defaultCutoffs],
  );

  const [appearanceOpen, setAppearanceOpen] = useState(false);

  const isDemo = !!session?.user.is_anonymous;
  const email = session?.user.email ?? '';

  // Profile for the account card. Reloaded every time Settings is focused,
  // so edits made on the Profile screen show up on the way back. Demo
  // visitors keep the demo card and never load a profile.
  const [profile, setProfile] = useState<Profile | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const summary = profileSummary(profile);

  useFocusEffect(
    useCallback(() => {
      if (!session || session.user.is_anonymous) return;
      let active = true; // ignore results if the screen lost focus meanwhile
      (async () => {
        try {
          const p = await getProfile();
          const url = p?.avatarPath ? await getAvatarUrl(p.avatarPath) : null;
          if (!active) return;
          setProfile(p);
          setAvatarUrl(url);
        } catch (e) {
          console.warn('Could not load profile:', e);
        }
      })();
      return () => { active = false; };
    }, [session]),
  );

  // Current semester row. Separate from the profile load because demo
  // visitors have semesters too.
  const [semester, setSemester] = useState<Semester | null>(null);
  const [courseCount, setCourseCount] = useState(0);
  const [semesterSheetOpen, setSemesterSheetOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const [current, courses] = await Promise.all([ensureCurrentSemester(), getCourses()]);
          if (!active) return;
          setSemester(current);
          setCourseCount(courses.length);
        } catch (e) {
          console.warn('Could not load semester:', e);
        }
      })();
      return () => { active = false; };
    }, []),
  );

  const [moodle, setMoodle] = useState<MoodleState>();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const connections = await getCalendarConnections();
          if (active) setMoodle(connections.find(c => c.provider === 'moodle') ?? null);
        } catch (e) {
          console.warn('Could not load calendar connections:', e);
          // Not null: "Not connected" would look like the link is gone
          if (active) setMoodle('failed');
        }
      })();
      return () => { active = false; };
    }, []),
  );

  // How fresh the planner's data is. null hides the section: accounts that
  // don't use the planner have no planner_meta row.
  const [sync, setSync] = useState<{ classes: SyncStatus; shifts: SyncStatus } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const meta = await getPlannerMeta();
          if (!active) return;
          const now = new Date();
          setSync(meta && {
            classes: syncStatus(meta.courseworkSyncedAt, now, CLASSES_MAX_HOURS),
            shifts: syncStatus(meta.slingSyncedAt, now, SHIFTS_MAX_HOURS),
          });
        } catch (e) {
          console.warn('Could not load planner sync times:', e);
        }
      })();
      return () => { active = false; };
    }, []),
  );

  async function handleSaveSemester(fields: SemesterFields) {
    if (!semester) return;
    await updateSemester(semester.id, fields);
    setSemester({ ...semester, ...fields });
    setSemesterSheetOpen(false);
  }

  const currentThemeLabel = THEME_OPTIONS.find(o => o.mode === mode)?.label ?? 'System';

  // Same sign-out Home used before. No navigation needed on success:
  // app/_layout.tsx listens to onAuthStateChange and swaps to the login screen.
  async function handleSignOut() {
    const { error } = await supabase.auth.signOut();
    if (error) notify('Sign out failed', error.message);
  }

  // Demo → sign-up: flag the auth screen to open in sign-up mode, then sign out.
  async function handleCreateAccount() {
    requestSignup();
    const { error } = await supabase.auth.signOut();
    if (error) {
      // Clear the flag so a later normal sign-out doesn't land on sign-up
      consumeSignupRequest();
      notify('Sign out failed', error.message);
    }
  }

  async function openUrl(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      notify('Could not open link', url);
    }
  }

  // Wait for the session before choosing between the demo and account layouts,
  // so a demo visitor never sees a flash of the signed-in version.
  if (!session) return <View style={styles.container} />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {isDemo ? (
        // --- Demo visitor card ---
        <View style={styles.demoCard}>
          <Text style={styles.demoTitle}>You&apos;re using the demo</Text>
          <Text style={styles.demoText}>
            You can&apos;t get back to this sample data after you leave. Create a free account with
            your @siue.edu email to keep your own.
          </Text>
          <Pressable
            onPress={handleCreateAccount}
            style={({ pressed }) => [styles.demoBtn, pressed && styles.pressed]}
          >
            <Text style={styles.demoBtnText}>Create an account</Text>
          </Pressable>
        </View>
      ) : (
        // --- Account card: photo or initials, name (or email), summary → Profile ---
        <Pressable
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          style={({ pressed }) => [styles.card, styles.accountCard, pressed && styles.pressed]}
        >
          <View style={styles.avatar}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarText}>{initials(profile?.fullName, email)}</Text>
            )}
          </View>
          <View style={styles.accountText}>
            <Text style={styles.accountName} numberOfLines={1}>
              {profile?.fullName || email}
            </Text>
            {!!summary && <Text style={styles.accountSummary} numberOfLines={1}>{summary}</Text>}
          </View>
          <Ionicons name="chevron-forward" size={14} color={colors.muted} />
        </Pressable>
      )}

      {/* --- Semester --- */}
      <Section label="Semester" styles={styles}>
        <Row
          icon="school"
          iconBg={colors.primary}
          label={semester?.name ?? 'Current semester'}
          sublabel={semester
            ? `${formatDateRange(semester.startDate, semester.endDate)} · ${courseCount} course${courseCount === 1 ? '' : 's'}`
            : undefined}
          styles={styles}
          colors={colors}
          onPress={() => { if (semester) setSemesterSheetOpen(true); }}
          right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
        />
        <Divider styles={styles} />
        <Row
          icon="add"
          iconBg={colors.amber}
          label="Start new semester"
          styles={styles}
          colors={colors}
          onPress={() => router.push('/semester/new')}
          right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
        />
        <Divider styles={styles} />
        <Row
          icon="time"
          iconBg={colors.muted}
          label="Past semesters"
          styles={styles}
          colors={colors}
          onPress={() => router.push('/semester/past')}
          right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
        />
      </Section>
      <SemesterEditSheet
        visible={semesterSheetOpen}
        semester={semester}
        onCancel={() => setSemesterSheetOpen(false)}
        onSave={handleSaveSemester}
      />

      {/* --- Connected calendars --- */}
      <Section label="Connected calendars" styles={styles}>
        {isDemo ? (
          <Row
            icon="link"
            iconBg={colors.primary}
            label="Create an account to connect your calendars"
            styles={styles}
            colors={colors}
            onPress={handleCreateAccount}
            right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
          />
        ) : (
          <>
            <Row
              icon="link"
              iconBg={colors.primary}
              label="Moodle (CS)"
              sublabel={moodle && moodle !== 'failed'
                ? `Connected${moodle.term ? ` · ${termLabel(moodle.term)}` : ''}`
                : undefined}
              styles={styles}
              colors={colors}
              onPress={() => router.push('/connect-moodle')}
              right={
                <>
                  <MoodleValue moodle={moodle} styles={styles} />
                  <Ionicons name="chevron-forward" size={14} color={colors.muted} />
                </>
              }
            />
            <Divider styles={styles} />
            <Row
              icon="link"
              iconBg={colors.muted}
              label="Blackboard"
              styles={styles}
              colors={colors}
              right={<Text style={styles.value}>Coming later</Text>}
            />
          </>
        )}
      </Section>

      {/* --- Preferences --- */}
      <Section label="Preferences" styles={styles}>
        <Row
          icon="contrast"
          iconBg={colors.primary}
          label="Appearance"
          styles={styles}
          colors={colors}
          onPress={() => setAppearanceOpen(o => !o)}
          right={
            <>
              <Text style={styles.value}>{currentThemeLabel}</Text>
              <Ionicons
                name={appearanceOpen ? 'chevron-down' : 'chevron-forward'}
                size={14}
                color={colors.muted}
              />
            </>
          }
        />
        {/* Expanded System / Light / Dark choices */}
        {appearanceOpen &&
          THEME_OPTIONS.map(opt => (
            <View key={opt.mode}>
              <Divider styles={styles} />
              <Pressable
                onPress={() => {
                  setMode(opt.mode);
                  setAppearanceOpen(false);
                }}
                style={({ pressed }) => [styles.row, styles.subRow, pressed && styles.pressed]}
              >
                <Text style={styles.label}>{opt.label}</Text>
                {mode === opt.mode && <Ionicons name="checkmark" size={16} color={colors.slate} />}
              </Pressable>
            </View>
          ))}
        <Divider styles={styles} />
        <Row
          icon="calendar"
          iconBg={colors.primary}
          label="Week starts on"
          styles={styles}
          colors={colors}
          right={
            <SegmentedControl
              label="Week starts on"
              options={WEEK_START_OPTIONS}
              value={weekStart}
              onChange={setWeekStart}
            />
          }
        />
        <Divider styles={styles} />
        <Row
          icon="ribbon"
          iconBg={colors.muted}
          label="Default grade cutoffs"
          sublabel={cutoffsLabel(defaultCutoffs)}
          styles={styles}
          colors={colors}
          onPress={() => setCutoffsOpen(true)}
          right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
        />
        <Divider styles={styles} />
        <Row
          icon="briefcase"
          iconBg={colors.amber}
          label="Show work shifts"
          styles={styles}
          colors={colors}
          right={
            <Switch
              value={showShifts}
              onValueChange={setShowShifts}
              trackColor={{
                // Web: a lighter track under a solid thumb of the same blue
                // ("80" = 50% alpha on the theme color). Native keeps the solid track.
                true: Platform.OS === 'web' ? `${colors.infoText}80` : colors.infoText,
                false: colors.border,
              }}
              thumbColor={colors.card}
              {...webSwitchThumb(colors)}
            />
          }
        />
      </Section>

      <GradeThresholdsModal
        visible={cutoffsOpen}
        course={cutoffsOwner}
        forDefaults
        onCancel={() => setCutoffsOpen(false)}
        onSave={cutoffs => {
          setDefaultCutoffs(cutoffs);
          setCutoffsOpen(false);
        }}
      />

      {/* --- Data --- */}
      <Section label="Data" styles={styles}>
        <Row
          icon="download"
          iconBg={colors.primary}
          label="Export assignments"
          styles={styles}
          colors={colors}
          onPress={() => router.push('/export')}
          right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
        />
      </Section>

      {/* --- Planner sync --- */}
      {sync && (
        <Section label="Planner sync" styles={styles}>
          <Row
            icon="book"
            iconBg={colors.primary}
            label="Classes"
            styles={styles}
            colors={colors}
            right={<SyncValue status={sync.classes} styles={styles} />}
          />
          <Divider styles={styles} />
          <Row
            icon="briefcase"
            iconBg={colors.amber}
            label="Work shifts"
            styles={styles}
            colors={colors}
            right={<SyncValue status={sync.shifts} styles={styles} />}
          />
        </Section>
      )}

      {/* --- About --- */}
      <Section label="About" styles={styles}>
        {!isDemo && (
          <>
            <Row
              icon="mail"
              iconBg={colors.muted}
              label="Send feedback"
              styles={styles}
              colors={colors}
              onPress={() =>
                openUrl(`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(FEEDBACK_SUBJECT)}`)
              }
              right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
            />
            <Divider styles={styles} />
          </>
        )}
        <Row
          icon="lock-closed"
          iconBg={colors.muted}
          label="Privacy"
          styles={styles}
          colors={colors}
          onPress={() => router.push('/privacy')}
          right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
        />
        <Divider styles={styles} />
        <Row
          icon="logo-github"
          iconBg={colors.muted}
          label="Source code"
          styles={styles}
          colors={colors}
          onPress={() => openUrl(SOURCE_URL)}
          right={<Ionicons name="chevron-forward" size={14} color={colors.muted} />}
        />
        <Divider styles={styles} />
        <Row
          icon="information-circle"
          iconBg={colors.muted}
          label="Version"
          styles={styles}
          colors={colors}
          right={<Text style={styles.value}>{APP_VERSION}</Text>}
        />
      </Section>

      {/* --- Sign out / Leave demo, and Delete account --- */}
      <View style={styles.card}>
        <Pressable
          onPress={handleSignOut}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, styles.signOutRow, pressed && styles.pressed]}
        >
          <Text style={styles.signOutText}>{isDemo ? 'Leave demo' : 'Sign out'}</Text>
        </Pressable>
        {!isDemo && (
          <>
            <Divider styles={styles} />
            <Pressable
              onPress={() => router.push('/delete-account')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, styles.signOutRow, pressed && styles.pressed]}
            >
              <Text style={styles.signOutText}>Delete account</Text>
            </Pressable>
          </>
        )}
      </View>
    </ScrollView>
  );
}

// react-native-web ignores thumbColor while the switch is on and paints its
// own teal default (#009688) unless given `activeThumbColor`, a web-only prop
// missing from React Native's types, hence the untyped spread object.
function webSwitchThumb(colors: ThemeColors): object {
  return Platform.OS === 'web' ? { activeThumbColor: colors.infoText } : {};
}

type Styles = ReturnType<typeof makeStyles>;

// A muted label with a rounded card of rows under it.
function Section({ label, styles, children }: { label: string; styles: Styles; children: ReactNode }) {
  return (
    <View>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

// One settings row: colored icon square, label, and a right-side value/control.
// Pressable only when onPress is given.
function Row({
  icon, iconBg, label, sublabel, right, onPress, styles, colors,
}: {
  icon: IconName;
  iconBg: string;
  label: string;
  sublabel?: string; // small muted line under the label
  right?: ReactNode;
  onPress?: () => void;
  styles: Styles;
  colors: ThemeColors;
}) {
  const content = (
    <>
      <View style={[styles.iconSquare, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={13} color={colors.headerText} />
      </View>
      {sublabel ? (
        <View style={styles.labelBlock}>
          <Text style={styles.accountName} numberOfLines={1}>{label}</Text>
          <Text style={styles.accountSummary}>{sublabel}</Text>
        </View>
      ) : (
        <Text style={styles.label}>{label}</Text>
      )}
      <View style={styles.right}>{right}</View>
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

// A sync time, in amber with a hint once it's overdue
function SyncValue({ status, styles }: { status: SyncStatus; styles: Styles }) {
  return (
    <Text style={[styles.value, status.late && styles.valueLate]}>
      {status.label}{status.late ? ' · check the planner' : ''}
    </Text>
  );
}

// Right side of the Moodle row. Nothing while loading, so "Not connected"
// never flashes for someone who is connected.
function MoodleValue({ moodle, styles }: { moodle: MoodleState; styles: Styles }) {
  if (moodle === undefined) return null;
  if (moodle === null) return <Text style={styles.value}>Not connected</Text>;
  if (moodle === 'failed') return <Text style={styles.value}>Could not load</Text>;
  const { label, problem } = connectionLabel(moodle);
  return <Text style={[styles.value, problem && styles.valueLate]}>{label}</Text>;
}

function Divider({ styles }: { styles: Styles }) {
  return <View style={styles.divider} />;
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  // Capped width so rows don't stretch across a wide desktop window
  content: {
    paddingHorizontal: 10, paddingVertical: 16, gap: 18,
    width: '100%', maxWidth: 640, alignSelf: 'center',
  },
  card: {
    backgroundColor: colors.card, borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    overflow: 'hidden',
  },
  sectionLabel: { fontSize: 12, color: colors.muted, marginBottom: 6, marginLeft: 4 },
  row: {
    minHeight: 36, flexDirection: 'row', alignItems: 'center',
    gap: 10, paddingHorizontal: 12, paddingVertical: 6,
  },
  // Appearance choices sit indented under their parent row
  subRow: { paddingLeft: 42, justifyContent: 'space-between' },
  iconSquare: {
    width: 20, height: 20, borderRadius: 5,
    alignItems: 'center', justifyContent: 'center',
  },
  label: { flex: 1, fontSize: 14, color: colors.slate },
  labelBlock: { flex: 1, gap: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  value: { fontSize: 14, color: colors.muted },
  valueLate: { color: colors.warning },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 42 },
  pressed: { opacity: 0.7 },

  accountCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  avatar: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: colors.amber,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  avatarImage: { width: 32, height: 32 },
  avatarText: { fontSize: 13, fontWeight: '700', color: colors.onAccent },
  accountText: { flex: 1, gap: 2 },
  accountName: { fontSize: 14, color: colors.slate },
  accountSummary: { fontSize: 12, color: colors.muted },

  demoCard: { backgroundColor: colors.primary, borderRadius: 10, padding: 16, gap: 8 },
  demoTitle: { fontSize: 18, fontFamily: fonts.display, color: colors.headerText },
  // Same translucent paper tone the auth screen uses for text on navy
  demoText: { fontSize: 13, lineHeight: 19, color: 'rgba(247,244,236,0.65)' },
  demoBtn: {
    marginTop: 6, backgroundColor: colors.amber, borderRadius: 8,
    paddingVertical: 10, alignItems: 'center',
  },
  demoBtnText: { fontSize: 14, fontWeight: '600', color: colors.onAccent },

  signOutRow: { justifyContent: 'center' },
  signOutText: { fontSize: 14, fontWeight: '500', color: colors.danger },
});
