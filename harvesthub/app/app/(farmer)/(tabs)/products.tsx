import { useCallback, useState } from 'react';
import { View, Text, Pressable, ScrollView, RefreshControl, StyleSheet } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../../../contexts/AuthContext';
import { apiClient } from '../../../lib/apiClient';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { HeroShell } from '../../../components/customer/HeroShell';
import { LockedTabNotice } from '../../../components/farmer/TabNotice';
import { LearnLink } from '../../../components/learn/LearnLink';
import { DEAL_STATUS_LABELS, OPEN_DEAL_STATUSES, type Deal } from '../../../types/deals';
import type { FarmerProduct } from '../../../types/farmer';

// The Products tab (owner, 2026-12-08): two big buttons, so the farm picks
// what it wants to do. "Add Product" opens its products (my-products.tsx),
// where it adds new ones; "Start Group Deal" opens its group deals.
// 2026-12-10: both buttons look the same (one green and one pale read as
// "selected" and "disabled"), and the tab shows what's behind each: stock
// that needs attention first, and the open group deals. Locked until the
// farmer is approved.

const SHOWN_PRODUCTS = 4;
const SHOWN_DEALS = 3;

type Level = 'ok' | 'low' | 'out';

function levelOf(p: FarmerProduct): Level {
  return p.stock_level ?? (p.quantity_available === 0 ? 'out' : 'ok');
}

// Sold out first, then running low, then the rest; hidden products last.
const ORDER: Record<Level, number> = { out: 0, low: 1, ok: 2 };

export default function FarmerProducts() {
  const { profile } = useAuth();
  const router = useRouter();
  const approved = profile?.status === 'active';

  const [products, setProducts] = useState<FarmerProduct[] | null>(null);
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [p, d] = await Promise.allSettled([
      apiClient.get<FarmerProduct[]>('/farmers/me/products'),
      apiClient.get<{ deals: Deal[] }>('/farmers/me/deals'),
    ]);
    if (p.status === 'fulfilled') setProducts(p.value.data);
    if (d.status === 'fulfilled') setDeals(d.value.data.deals);
    setRefreshing(false);
  }, []);

  // Refetched on focus: the product and deal screens change these.
  useFocusEffect(
    useCallback(() => {
      if (approved) load();
    }, [approved, load])
  );

  if (!approved) {
    return (
      <View style={styles.container}>
        <HeroShell headline="Products" subheadline="What customers can buy from your farm." />
        <LockedTabNotice status={profile?.status} feature="Products" />
      </View>
    );
  }

  const listed = products ?? [];
  const active = listed.filter((p) => p.is_active);
  const forSale = active.filter((p) => levelOf(p) !== 'out').length;
  const low = active.filter((p) => levelOf(p) === 'low').length;
  const out = active.filter((p) => levelOf(p) === 'out').length;
  const shown = [...listed]
    .sort((a, b) => Number(!a.is_active) - Number(!b.is_active) || ORDER[levelOf(a)] - ORDER[levelOf(b)])
    .slice(0, SHOWN_PRODUCTS);
  const openDeals = (deals ?? []).filter((d) => OPEN_DEAL_STATUSES.includes(d.status));

  return (
    <View style={styles.container}>
      <HeroShell headline="Products" subheadline="What customers can buy from your farm." />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <BigButton
          icon="add-box"
          title="Add Product"
          body="See your products, change their stock and prices, or add a new one."
          onPress={() => router.push('/(farmer)/my-products' as Href)}
        />
        <BigButton
          icon="groups"
          title="Start Group Deal"
          body="Offer a lower price when enough customers buy together."
          onPress={() => router.push('/(farmer)/deals' as Href)}
        />

        {products ? (
          <Section title="Your products" onSeeAll={listed.length ? () => router.push('/(farmer)/my-products' as Href) : undefined}>
            {listed.length === 0 ? (
              <Text style={styles.empty}>
                You haven&apos;t added any products yet. Tap Add Product above to list your first one. Customers see it once
                it&apos;s saved.
              </Text>
            ) : (
              <>
                <View style={styles.stats}>
                  <Stat value={forSale} label="for sale" />
                  <Stat value={low} label="running low" warn={low > 0} />
                  <Stat value={out} label="sold out" alert={out > 0} />
                </View>
                {shown.map((p) => (
                  <ProductLine
                    key={p.id}
                    product={p}
                    onPress={() => router.push({ pathname: '/(farmer)/product/[id]', params: { id: p.id } })}
                  />
                ))}
              </>
            )}
          </Section>
        ) : null}

        {deals ? (
          <Section title="Open group deals" onSeeAll={deals.length ? () => router.push('/(farmer)/deals' as Href) : undefined}>
            {openDeals.length === 0 ? (
              <>
                <Text style={styles.empty}>
                  No group deals are open right now. A group deal sells more at once: you set a lower price, and it goes ahead
                  only when enough customers join. If too few join, nobody is charged.
                </Text>
                <LearnLink label="How group deals work" href="/(farmer)/learn/deals" />
              </>
            ) : (
              openDeals.slice(0, SHOWN_DEALS).map((d) => (
                <DealLine key={d.id} deal={d} onPress={() => router.push(`/(farmer)/deals/${d.id}` as Href)} />
              ))
            )}
          </Section>
        ) : null}
      </ScrollView>
    </View>
  );
}

// Both buttons look the same: neither reads as chosen or switched off.
function BigButton({
  icon,
  title,
  body,
  onPress,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.big, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={body}
    >
      <View style={styles.icon}>
        <MaterialIcons name={icon} size={30} color={colors.white} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      <MaterialIcons name="chevron-right" size={26} color={colors.primaryDark} />
    </Pressable>
  );
}

function Section({ title, onSeeAll, children }: { title: string; onSeeAll?: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {onSeeAll ? (
          <Pressable onPress={onSeeAll} hitSlop={10} accessibilityRole="button" accessibilityLabel={`See all: ${title}`}>
            <Text style={styles.seeAll}>See all</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Stat({ value, label, warn = false, alert = false }: { value: number; label: string; warn?: boolean; alert?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, warn && styles.warnText, alert && styles.alertText]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function ProductLine({ product, onPress }: { product: FarmerProduct; onPress: () => void }) {
  const level = levelOf(product);
  const stock = !product.is_active
    ? 'Hidden'
    : level === 'out'
      ? 'Sold out'
      : level === 'low'
        ? `Running low · ${product.quantity_available} left`
        : `${product.quantity_available} in stock`;
  return (
    <Pressable style={({ pressed }) => [styles.line, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button">
      {product.image_url ? (
        <Image source={{ uri: product.image_url }} style={styles.photo} contentFit="cover" />
      ) : (
        <View style={[styles.photo, styles.photoEmpty]}>
          <MaterialIcons name="photo-camera" size={18} color={colors.textMuted} />
        </View>
      )}
      <View style={styles.flex}>
        <Text style={styles.lineName} numberOfLines={1}>
          {product.name}
        </Text>
        <Text style={styles.lineDetail}>
          ${product.price.toFixed(2)} / {product.unit} ·{' '}
          <Text
            style={[
              !product.is_active ? styles.mutedText : level === 'out' ? styles.alertText : level === 'low' ? styles.warnText : null,
            ]}
          >
            {stock}
          </Text>
        </Text>
      </View>
      <MaterialIcons name="chevron-right" size={22} color={colors.textMuted} />
    </Pressable>
  );
}

function DealLine({ deal, onPress }: { deal: Deal; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.line, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button">
      <View style={[styles.photo, styles.dealIcon]}>
        <MaterialIcons name="groups" size={20} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.lineName} numberOfLines={1}>
          {deal.product_name}
        </Text>
        <Text style={styles.lineDetail}>
          {DEAL_STATUS_LABELS[deal.status]} · {deal.households} of {deal.goal} customers joined
        </Text>
      </View>
      <MaterialIcons name="chevron-right" size={22} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: spacing.md },
  big: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    minHeight: 120,
    backgroundColor: colors.tint,
    borderWidth: 1.5,
    borderColor: colors.primaryMid,
  },
  pressed: { opacity: 0.85 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  flex: { flex: 1 },
  title: { fontFamily: fonts.headlineBold, fontSize: 21, color: colors.primaryDark },
  body: { fontSize: 13.5, lineHeight: 19, color: colors.text, marginTop: 3 },
  section: { marginTop: spacing.sm, gap: spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: fonts.headlineBold, fontSize: 19, color: colors.primaryDark },
  seeAll: { fontSize: 14, fontWeight: '700', color: colors.primary },
  empty: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, backgroundColor: colors.tint, borderRadius: radius.md, paddingVertical: spacing.sm, alignItems: 'center' },
  statValue: { fontFamily: fonts.headlineBold, fontSize: 22, color: colors.primaryDark },
  statLabel: { fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  photo: { width: 44, height: 44, borderRadius: radius.sm },
  photoEmpty: { backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  dealIcon: { backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  lineName: { fontSize: 15, fontWeight: '600', color: colors.text },
  lineDetail: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  warnText: { color: '#9A6B12' },
  alertText: { color: colors.danger },
  mutedText: { color: colors.textMuted },
});
