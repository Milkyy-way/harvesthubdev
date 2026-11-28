import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../../constants/theme';
import { dayAndClock } from '../../../lib/pickupTime';
import { DEAL_STATUS_LABELS, type Deal } from '../../../types/deals';

type Props = {
  deals: Deal[];
  onOpen: (deal: Deal) => void;
};

/** "in 2 days", "in 5 hours", "in 20 min". */
function timeLeft(iso: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60000));
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  return `in ${Math.round(hours / 24)} days`;
}

// What the farmer needs to know about a deal right now, in one line.
function whereItStands(deal: Deal): string {
  switch (deal.status) {
    case 'draft':
      return 'Not published yet';
    case 'scheduled':
      return deal.member_opens_at ? `Opens to members ${dayAndClock(deal.member_opens_at)}` : 'Scheduled';
    case 'early_access':
    case 'live':
    case 'goal_met':
    case 'full':
      return deal.deadline_at ? `Closes ${timeLeft(deal.deadline_at)}${deal.waitlist_count ? ` · ${deal.waitlist_count} waiting` : ''}` : '';
    case 'closing':
      return 'Charging cards now';
    case 'unlocked':
      return `${deal.households_paid} of ${deal.households} paid · orders are in your Orders tab`;
    default:
      return DEAL_STATUS_LABELS[deal.status];
  }
}

// The farm's group deals on Home (2026-11-28): each with its progress to the
// goal and what's next. The farmer also gets a notification at each step
// (halfway, the goal, short of it on the last day, unlocked, expired).
export function DealsList({ deals, onOpen }: Props) {
  return (
    <View style={styles.list}>
      {deals.map((deal) => {
        const progress = deal.goal > 0 ? Math.min(1, deal.households / deal.goal) : 0;
        const reached = deal.households >= deal.goal;
        return (
          <Pressable
            key={deal.id}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            onPress={() => onOpen(deal)}
            accessibilityRole="button"
            accessibilityLabel={`${deal.product_name} deal, ${DEAL_STATUS_LABELS[deal.status]}, ${deal.households} of ${deal.goal} households. ${whereItStands(deal)}`}
          >
            {deal.image_url ? (
              <Image source={{ uri: deal.image_url }} style={styles.photo} contentFit="cover" />
            ) : (
              <View style={[styles.photo, styles.photoEmpty]}>
                <MaterialIcons name="groups" size={22} color={colors.primary} />
              </View>
            )}
            <View style={styles.flex1}>
              <View style={styles.titleRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {deal.product_name}
                </Text>
                <View style={styles.pill}>
                  <Text style={styles.pillText}>{DEAL_STATUS_LABELS[deal.status]}</Text>
                </View>
              </View>
              {deal.status !== 'draft' ? (
                <>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.round(progress * 100)}%`, backgroundColor: reached ? colors.primary : colors.accent }]} />
                  </View>
                  <Text style={styles.count}>
                    {deal.households} of {deal.goal} households{reached ? ' · goal reached' : ''}
                  </Text>
                </>
              ) : null}
              <Text style={styles.next} numberOfLines={2}>
                {whereItStands(deal)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  flex1: { flex: 1 },
  card: { flexDirection: 'row', gap: spacing.md, padding: spacing.md - 2, borderRadius: radius.lg, backgroundColor: colors.tint },
  pressed: { opacity: 0.75 },
  photo: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.background },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.surface },
  pillText: { fontSize: 11.5, fontWeight: '700', color: colors.primaryDark },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.background, marginTop: 8, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  count: { fontSize: 12.5, fontWeight: '600', color: colors.text, marginTop: 4 },
  next: { fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
});
