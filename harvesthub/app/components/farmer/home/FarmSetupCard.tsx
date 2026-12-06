import { forwardRef } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import type { FarmSetup } from '../../../types/farmer';

// "Get your farm ready" on a new farm's Home (2026-12-05): three things to do
// before the first order and two optional ways to sell more. Each one ticks
// itself off from what's really there (the server's `setup`). Once the three
// are done the farm can hide the card; it goes away by itself when all five are.

type Item = {
  key: keyof FarmSetup;
  title: string;
  body: string;
  href: Href;
  optional?: boolean;
  learn?: { label: string; href: Href };
};

const ITEMS: Item[] = [
  {
    key: 'product',
    title: 'Add your first product',
    body: 'Customers can see your farm once it has something to sell.',
    href: '/(farmer)/product/new' as Href,
  },
  {
    key: 'pickup_hours',
    title: 'Set your pickup hours',
    body: 'Customers choose a pickup time from your hours when they order.',
    href: '/(farmer)/pickup-settings' as Href,
  },
  {
    key: 'profile',
    title: 'Add a farm photo and story',
    body: 'Customers like to see who grows their food and how.',
    href: '/(farmer)/farm-profile' as Href,
  },
  {
    key: 'delivery',
    title: 'Offer delivery',
    body: 'Deliver to homes nearby, or to neighborhood pods: one stop for several customers.',
    href: '/(farmer)/delivery-settings' as Href,
    optional: true,
    learn: { label: 'How pods work', href: '/(farmer)/learn/pods' as Href },
  },
  {
    key: 'deal',
    title: 'Start a group deal',
    body: 'A lower price that goes ahead when enough customers join. Sell more at once.',
    href: '/(farmer)/deals/new' as Href,
    optional: true,
    learn: { label: 'How group deals work', href: '/(farmer)/learn/deals' as Href },
  },
];

const NEEDED = ITEMS.filter((i) => !i.optional);

export function setupDone(setup: FarmSetup): { ready: boolean; all: boolean } {
  return { ready: NEEDED.every((i) => setup[i.key]), all: ITEMS.every((i) => setup[i.key]) };
}

type Props = { setup: FarmSetup; onHide: () => void };

export const FarmSetupCard = forwardRef<View, Props>(function FarmSetupCard({ setup, onHide }, ref) {
  const router = useRouter();
  const doneNeeded = NEEDED.filter((i) => setup[i.key]).length;
  const { ready } = setupDone(setup);

  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View style={styles.headRow}>
        <View style={styles.flex1}>
          <Text style={styles.title}>{ready ? 'Your farm is ready' : 'Get your farm ready'}</Text>
          <Text style={styles.subtitle}>
            {ready
              ? 'Customers can order from you. Two more ways to sell more, when you’re ready:'
              : `${doneNeeded} of ${NEEDED.length} done before your first order`}
          </Text>
        </View>
        {ready ? (
          <Pressable onPress={onHide} hitSlop={10} accessibilityRole="button">
            <Text style={styles.hide}>Hide</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(doneNeeded / NEEDED.length) * 100}%` }]} />
      </View>

      {ITEMS.filter((item) => !ready || item.optional).map((item) => {
        const done = setup[item.key];
        return (
          <Pressable
            key={item.key}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            onPress={() => router.push(item.href)}
            accessibilityRole="button"
            accessibilityState={{ checked: done }}
          >
            <MaterialIcons
              name={done ? 'check-circle' : 'radio-button-unchecked'}
              size={22}
              color={done ? colors.primary : colors.textMuted}
            />
            <View style={styles.flex1}>
              <Text style={[styles.itemTitle, done && styles.itemDone]}>
                {item.title}
                {item.optional ? <Text style={styles.optional}>  Optional</Text> : null}
              </Text>
              {done ? null : <Text style={styles.itemBody}>{item.body}</Text>}
              {item.learn && !done ? (
                <Pressable onPress={() => router.push(item.learn!.href)} hitSlop={8} accessibilityRole="link">
                  <Text style={styles.learn}>{item.learn.label}</Text>
                </Pressable>
              ) : null}
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { backgroundColor: colors.tint, borderRadius: radius.lg, padding: spacing.md, marginTop: spacing.md },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  flex1: { flex: 1 },
  title: { fontFamily: fonts.headlineBold, fontSize: 20, color: colors.primaryDark },
  subtitle: { fontSize: 13, lineHeight: 18, color: colors.text, marginTop: 2 },
  hide: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.white, marginTop: spacing.sm, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: spacing.sm, marginTop: spacing.xs },
  pressed: { opacity: 0.7 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 1 },
  itemDone: { color: colors.textMuted, textDecorationLine: 'line-through' },
  optional: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textDecorationLine: 'none' },
  itemBody: { fontSize: 13, lineHeight: 18, color: colors.text, marginTop: 2 },
  learn: { fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: spacing.xs },
});
