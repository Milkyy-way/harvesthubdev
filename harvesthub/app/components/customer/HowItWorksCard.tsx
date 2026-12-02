import { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';

type Step = { icon: React.ComponentProps<typeof MaterialIcons>['name']; title: string; body: string };

// The three things a first-time shopper needs to know (UX pass 2026-12-01).
// Shared by Home (until the first order) and Help.
export const HOW_IT_WORKS: Step[] = [
  {
    icon: 'storefront',
    title: 'Order from farms near you',
    body: 'Add what you like from one farm or several, then check out.',
  },
  {
    icon: 'inventory-2',
    title: 'The farm packs it',
    body: "We'll tell you when it's ready. Pickup orders get a 4-digit code.",
  },
  {
    icon: 'shopping-basket',
    title: 'Pick it up, or get it delivered',
    body: 'Show your code at the farm. Some farms also deliver.',
  },
];

// Hidden for the rest of the session once dismissed (in memory on purpose:
// it's only shown until the first order anyway).
let dismissed = false;

export function HowItWorksSteps() {
  return (
    <View style={styles.steps}>
      {HOW_IT_WORKS.map((step, i) => (
        <View key={step.title} style={styles.step}>
          <View style={styles.badge}>
            <MaterialIcons name={step.icon} size={18} color={colors.primary} />
            <Text style={styles.number}>{i + 1}</Text>
          </View>
          <View style={styles.stepText}>
            <Text style={styles.stepTitle}>{step.title}</Text>
            <Text style={styles.stepBody}>{step.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

// Home, for someone who hasn't ordered yet.
export function HowItWorksCard() {
  const [hidden, setHidden] = useState(dismissed);
  if (hidden) return null;

  const hide = () => {
    dismissed = true;
    setHidden(true);
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>How HarvestHub works</Text>
        <Pressable onPress={hide} hitSlop={10} accessibilityRole="button" accessibilityLabel="Hide how HarvestHub works">
          <MaterialIcons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      <HowItWorksSteps />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.tint,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  title: { fontFamily: fonts.headlineBold, fontSize: 19, color: colors.primaryDark },
  steps: { gap: spacing.md },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  badge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: colors.primary,
    color: colors.white,
    fontSize: 10.5,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 17,
    overflow: 'hidden',
  },
  stepText: { flex: 1 },
  stepTitle: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  stepBody: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 1 },
});
