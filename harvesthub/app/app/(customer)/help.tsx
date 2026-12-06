import { View, Text, ScrollView, Pressable, StyleSheet, Linking } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { SettingsRow } from '../../components/customer/SettingsRow';
import { SUPPORT_EMAIL } from '../../constants/support';
import { HowItWorksSteps } from '../../components/customer/HowItWorksCard';

// A short "how it works" video (2026-12-02): the owner records it and sets
// EXPO_PUBLIC_HELP_VIDEO_URL (a YouTube or other link) in the EAS environment.
// Until then the row doesn't show.
const HELP_VIDEO_URL = process.env.EXPO_PUBLIC_HELP_VIDEO_URL ?? '';

// How HarvestHub works, where to sort out an order, and support (UX pass
// 2026-12-01: the note to the owner that was here showed to customers). No
// FAQ answers are invented: everything here is how the app already works.

export default function HelpScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable style={styles.back} onPress={() => router.back()} hitSlop={12}>
          <MaterialIcons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Help</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>How HarvestHub works</Text>
        <View style={styles.note}>
          <HowItWorksSteps />
        </View>
        {HELP_VIDEO_URL ? (
          <SettingsRow
            icon="play-circle-outline"
            label="Watch how it works"
            caption="A short video: ordering, picking a time, and collecting with your code"
            onPress={() => Linking.openURL(HELP_VIDEO_URL)}
          />
        ) : null}
        <SettingsRow
          icon="tour"
          label="Show me around again"
          caption="The quick tour: finding food, group deals, pods and Harvest Pass"
          onPress={() => router.navigate({ pathname: '/(customer)/(tabs)', params: { tour: String(Date.now()) } })}
        />
        <SettingsRow
          icon="groups"
          label="How group deals work"
          caption="Buy together with other customers and pay less"
          onPress={() => router.push('/(customer)/learn/deals' as Href)}
        />
        <SettingsRow
          icon="home-work"
          label="How neighborhood pods work"
          caption="Share one delivery with your neighbors"
          onPress={() => router.push('/(customer)/learn/pods' as Href)}
        />

        <Text style={styles.sectionTitle}>A problem with an order?</Text>
        <SettingsRow
          icon="receipt-long"
          label="Go to your orders"
          caption="Open the order to cancel it, see your pickup code, or report a problem"
          onPress={() => router.navigate('/(customer)/(tabs)/orders')}
        />
        <SettingsRow
          icon="mail-outline"
          label="Contact support"
          caption={SUPPORT_EMAIL}
          onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: fonts.headline, fontSize: 17, color: colors.text },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  sectionTitle: { fontFamily: fonts.headline, fontSize: 20, color: colors.text, marginTop: spacing.md, marginBottom: spacing.sm },
  note: { backgroundColor: colors.tint, borderRadius: radius.lg, padding: spacing.md },
});
