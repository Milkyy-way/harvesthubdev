import type { ReactNode } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { DealDemo, PodDemo } from '../tour/Demos';

// "How it works" pages (2026-12-05): group deals and neighborhood pods, one
// version for customers and one for farms, with the same moving examples as
// the tour. Everything here is how the app already works; no numbers are
// promised except the ones the app enforces.

export type LearnTopic = 'deals' | 'pods';
export type LearnAudience = 'customer' | 'farmer';

type Page = {
  title: string;
  lead: string;
  demo: ReactNode;
  steps: { title: string; body: string }[];
  note?: string;
  action: { label: string; href: Href };
};

const PAGES: Record<LearnAudience, Record<LearnTopic, Page>> = {
  customer: {
    deals: {
      title: 'How group deals work',
      lead: 'Farms lower the price when enough customers buy together. The farm sells more at once, and you pay less.',
      demo: <DealDemo />,
      steps: [
        {
          title: 'A farm starts a deal',
          body: 'It sets the deal price, the fewest customers it needs, and how long joining stays open.',
        },
        {
          title: 'Join for free',
          body: 'Choose how many you want and save a card. Nothing is charged yet.',
        },
        {
          title: 'The deal is on',
          body: 'Once the minimum joins, the lower price is locked in for everyone. Until then you can leave any time. Friends and neighbors can keep joining until it’s full.',
        },
        {
          title: 'Pay and collect',
          body: 'When joining closes, you pay the deal price. Then pick it up, or get it delivered, on the ready day.',
        },
        {
          title: 'If too few join',
          body: 'Nobody is charged. Some farms then offer Harvest Pass members the food at the regular price, and it’s up to you.',
        },
      ],
      note: 'Harvest Pass members see new deals a day before everyone else.',
      action: { label: 'See group deals', href: '/(customer)/deals' as Href },
    },
    pods: {
      title: 'How neighborhood pods work',
      lead: 'Neighbors share one drop point and one delivery day, so the delivery fee is split instead of everyone paying it in full.',
      demo: <PodDemo />,
      steps: [
        {
          title: 'Start or join a pod',
          body: 'A pod is 3 to 8 Harvest Pass members who share one drop point. Start one and invite neighbors with a code, or join with the code a neighbor sends you.',
        },
        {
          title: 'One drop point',
          body: 'The pod has one place everyone can reach, like a porch or a building lobby, and one delivery day. Collect orders with cold items within 2 hours of delivery.',
        },
        {
          title: 'Order on your own',
          body: 'Each member orders and pays for their own food before orders close, from any farm that delivers to the pod. The pod screen shows which farms members are ordering from.',
        },
        {
          title: 'Share the delivery',
          body: 'Members who order from the same farm for the same time share one delivery, and its fee is split evenly between them. You never pay more than the farm’s regular delivery fee.',
        },
      ],
      note: 'Pods are part of Harvest Pass.',
      action: { label: 'Open pods', href: '/(customer)/pods' as Href },
    },
  },
  farmer: {
    deals: {
      title: 'How group deals work',
      lead: 'Sell more at once. You offer a lower price, and it goes ahead only when enough customers join.',
      demo: <DealDemo />,
      steps: [
        {
          title: 'You set it up',
          body: 'Pick a product, how much each customer gets, the deal price, and the fewest and most customers you want.',
        },
        {
          title: 'Stock is set aside',
          body: 'Enough for the most customers is held from your stock while the deal is open, so it can’t be sold twice.',
        },
        {
          title: 'Customers join',
          body: 'Harvest Pass members see it a day early, then everyone nearby. Once the minimum joins, the deal is on and those customers are locked in.',
        },
        {
          title: 'Orders and pay',
          body: 'When joining closes, customers are charged and the orders arrive in your Orders tab like any other. You’re paid the deal price, less HarvestHub’s 10% commission.',
        },
        {
          title: 'If too few join',
          body: 'Nobody is charged and the stock goes back on sale. You can choose to offer Harvest Pass members your regular price instead.',
        },
      ],
      action: { label: 'Start a group deal', href: '/(farmer)/deals/new' as Href },
    },
    pods: {
      title: 'How neighborhood pods work',
      lead: 'Neighbors order together to one drop point on one day. One stop for you instead of several.',
      demo: <PodDemo />,
      steps: [
        {
          title: 'Turn on pod delivery',
          body: 'In Delivery settings, switch on Deliver to pods and set your fee for a drop point. Delivery has to be on too.',
        },
        {
          title: 'Pods order from you',
          body: 'A pod is 3 to 8 Harvest Pass members who share one drop point. Each one orders and pays on their own before your orders close.',
        },
        {
          title: 'One delivery',
          body: 'You bring all of the pod’s orders to its drop point on your delivery day.',
        },
        {
          title: 'The fee is shared',
          body: 'Your drop-point fee can be up to 1.5 times your regular delivery fee. It’s split evenly between the members who ordered, and no member pays more than your regular delivery fee.',
        },
      ],
      action: { label: 'Delivery settings', href: '/(farmer)/delivery-settings' as Href },
    },
  },
};

export function HowItWorksPage({ audience, topic }: { audience: LearnAudience; topic: string | undefined }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const page = PAGES[audience][topic === 'pods' ? 'pods' : 'deals'];

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable style={styles.back} onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialIcons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>How it works</Text>
        <View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}>
        <Text style={styles.title} accessibilityRole="header">
          {page.title}
        </Text>
        <Text style={styles.lead}>{page.lead}</Text>
        {page.demo}
        <View style={styles.steps}>
          {page.steps.map((step, i) => (
            <View key={step.title} style={styles.step}>
              <View style={styles.number}>
                <Text style={styles.numberText}>{i + 1}</Text>
              </View>
              <View style={styles.stepText}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepBody}>{step.body}</Text>
              </View>
            </View>
          ))}
        </View>
        {page.note ? (
          <View style={styles.note}>
            <MaterialIcons name="star" size={18} color={colors.accent} />
            <Text style={styles.noteText}>{page.note}</Text>
          </View>
        ) : null}
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={() => router.dismissTo(page.action.href)}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>{page.action.label}</Text>
        </Pressable>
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
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  title: { fontFamily: fonts.headlineBold, fontSize: 26, lineHeight: 32, color: colors.text },
  lead: { fontSize: 15, lineHeight: 21, color: colors.text, marginTop: spacing.xs },
  steps: { marginTop: spacing.lg, gap: spacing.md },
  step: { flexDirection: 'row', gap: spacing.md },
  number: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  numberText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  stepText: { flex: 1 },
  stepTitle: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  stepBody: { fontSize: 14, lineHeight: 20, color: colors.text, marginTop: 2 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.tint,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  noteText: { flex: 1, fontSize: 13.5, lineHeight: 19, fontWeight: '600', color: colors.primaryDark },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  pressed: { opacity: 0.85 },
  buttonText: { color: colors.white, fontSize: 15, fontWeight: '700' },
});
