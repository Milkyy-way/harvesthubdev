import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { dealLine, timeLeft, type CustomerDealCard } from '../../types/deals';
import { DealProgressBar } from './DealProgressBar';
import { SectionTitle } from './SectionTitle';

// Group deals that are open near this customer, and the ones they've joined.
// On Home it steps aside when there are none; on the Savings tab (showEmpty,
// 2026-12-05) it stays, says what a group deal is and links to How it works,
// so a new customer learns about deals before the first one opens nearby.
export function DealsHomeRail({ deals, showEmpty = false }: { deals: CustomerDealCard[]; showEmpty?: boolean }) {
  const router = useRouter();
  if (deals.length === 0) {
    if (!showEmpty) return null;
    return (
      <View>
        <SectionTitle title="Group deals" actionLabel="How it works" onAction={() => router.push('/(customer)/learn/deals' as Href)} />
        <View style={styles.empty}>
          <MaterialIcons name="groups" size={24} color={colors.primary} />
          <View style={styles.emptyText}>
            <Text style={styles.emptyTitle}>Buy together, pay less</Text>
            <Text style={styles.emptyBody}>
              When enough customers join a farm&apos;s deal, everyone gets the lower price. Deals from farms near you show up
              here.
            </Text>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View>
      <SectionTitle title="Group deals" actionLabel="See all" onAction={() => router.push('/(customer)/deals' as Href)} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {deals.map((deal) => (
          <Pressable
            key={deal.id}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            onPress={() => router.push(`/(customer)/deals/${deal.id}` as Href)}
            accessibilityRole="button"
          >
            {deal.image_url ? (
              <Image source={{ uri: deal.image_url }} style={styles.photo} contentFit="cover" />
            ) : (
              <View style={[styles.photo, styles.photoEmpty]}>
                <MaterialIcons name="eco" size={28} color={colors.primary} />
              </View>
            )}
            <Text style={styles.name} numberOfLines={1}>
              {deal.product_name}
            </Text>
            <Text style={styles.price} numberOfLines={1}>
              ${deal.share_price.toFixed(2)} <Text style={styles.regular}>${deal.regular_share_price.toFixed(2)}</Text>
              <Text style={styles.size}> · {deal.share_label}</Text>
            </Text>
            <View style={styles.bar}>
              <DealProgressBar households={deal.households} goal={deal.goal} capacity={deal.capacity} />
            </View>
            <Text style={styles.note} numberOfLines={1}>
              {deal.joined ? "You're in · " : ''}
              {dealLine(deal)}
              {deal.status === 'live' || deal.status === 'early_access' || deal.status === 'goal_met' ? ` · ${timeLeft(deal.deadline_at)}` : ''}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.sm },
  card: { width: 232 },
  pressed: { opacity: 0.8 },
  photo: { width: '100%', height: 112, borderRadius: radius.md, backgroundColor: colors.tint },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.headline, fontSize: 16, color: colors.text, marginTop: spacing.sm },
  price: { fontSize: 14, fontWeight: '700', color: colors.primaryDark, marginTop: 1 },
  regular: { fontWeight: '400', color: colors.textMuted, textDecorationLine: 'line-through' },
  size: { fontWeight: '400', color: colors.textMuted },
  bar: { marginTop: spacing.sm },
  note: { fontSize: 12, fontWeight: '600', color: colors.text, marginTop: 2 },
  empty: {
    marginHorizontal: spacing.lg,
    backgroundColor: colors.tint,
    borderRadius: radius.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: { flex: 1 },
  emptyTitle: { fontFamily: fonts.headlineBold, fontSize: 18, color: colors.primaryDark },
  emptyBody: { fontSize: 12.5, lineHeight: 17, color: colors.text, marginTop: 1 },
});
