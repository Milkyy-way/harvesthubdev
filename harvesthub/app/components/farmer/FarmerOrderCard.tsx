import { View, Text, Pressable, ActivityIndicator, Linking, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { clock, dayAndClock, pickupWindow as chosenWindow } from '../../lib/pickupTime';
import type { FarmerOrder } from '../../types/farmer';

type Props = {
  order: FarmerOrder;
  busy: boolean;
  onMarkReady: () => void;
  onHandOver: () => void;
  onCancel: () => void;
};

const STATUS: Record<FarmerOrder['status'], { label: string; color: string }> = {
  pending_payment: { label: 'To prepare', color: colors.accent }, // a cash order, paid at pickup
  paid: { label: 'To prepare', color: colors.accent },
  ready_for_pickup: { label: 'Ready for pickup', color: colors.primary },
  out_for_delivery: { label: 'Out for delivery', color: colors.primary },
  completed: { label: 'Picked up', color: colors.primaryDark },
  not_picked: { label: 'Not picked up', color: colors.danger },
  cancelled: { label: 'Cancelled', color: colors.danger },
};

// One customer's order with this farm, as the farmer sees it (Farmer F3).
// The customer's phone is only present while the order is active — the
// backend stops sending it once the order is picked up or cancelled.
export function FarmerOrderCard({ order, busy, onMarkReady, onHandOver, onCancel }: Props) {
  const router = useRouter();
  const isDelivery = order.fulfillment_method === 'delivery';
  const status =
    isDelivery && order.status === 'completed'
      ? { label: 'Delivered', color: colors.primaryDark }
      : isDelivery && order.status === 'paid'
        ? { label: 'To pack for delivery', color: colors.accent }
        : STATUS[order.status];
  const isCash = order.payment_method === 'cash_on_pickup';
  const toPrepare = order.status === 'paid' || order.status === 'pending_payment';
  const ready = order.status === 'ready_for_pickup';
  const onItsWay = order.status === 'out_for_delivery';
  const placed = new Date(order.placed_at);
  const notOpenYet = ready && !!order.pickup_starts_at && new Date(order.pickup_starts_at).getTime() > Date.now();
  // The farm is late (2026-12-05): spelled out in full on the farm's side.
  const who = order.customer_name ?? 'The customer';
  const lateFee = order.late_fee ?? 0;
  const feeLine = lateFee > 0 ? ` and the payment processing fee of $${lateFee.toFixed(2)} comes off your payout` : '';
  const lateToPack =
    toPrepare && !isDelivery && !!order.pickup_starts_at && new Date(order.pickup_starts_at).getTime() <= Date.now();
  const waitingForTime = ready && !!order.pickup_choose_by;
  const lateNotTakenOn = ready && !!order.packed_late && !order.pickup_moved && !order.pickup_extended && !waitingForTime;
  const pickupWindow =
    ready && order.pickup_starts_at && order.pickup_ends_at
      ? notOpenYet
        ? `Pickup from ${dayAndClock(order.pickup_starts_at)} until ${clock(order.pickup_ends_at)}.`
        : `Pickup until ${clock(order.pickup_ends_at)}${order.pickup_extended ? ' (the customer added an hour)' : ''}.`
      : null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.flex1}>
          <Text style={styles.customer} numberOfLines={1}>
            {order.customer_name ?? 'Customer'}
          </Text>
          <Text style={styles.meta}>
            {placed.toLocaleDateString()} · {placed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </Text>
        </View>
        <View style={[styles.pill, { backgroundColor: `${status.color}1A` }]}>
          <Text style={[styles.pillText, { color: status.color }]}>{status.label}</Text>
        </View>
      </View>

      <View style={styles.paymentRow}>
        <MaterialIcons name={isCash ? 'payments' : 'credit-card'} size={16} color={colors.textMuted} />
        <Text style={styles.paymentText}>
          {isCash
            ? order.amount_to_collect > 0
              ? `Cash on pickup — collect $${order.amount_to_collect.toFixed(2)}`
              : 'Cash on pickup'
            : 'Paid by card'}
        </Text>
      </View>

      {!isDelivery && order.pickup_starts_at && order.pickup_ends_at && (order.status === 'paid' || order.status === 'pending_payment') ? (
        <View style={styles.paymentRow}>
          <MaterialIcons name="schedule" size={16} color={colors.primaryDark} />
          <Text style={[styles.paymentText, styles.pickupTime]}>
            Pickup {chosenWindow(order.pickup_starts_at, order.pickup_ends_at)}
          </Text>
        </View>
      ) : null}

      {isDelivery && order.delivery_window_label ? (
        <View style={styles.paymentRow}>
          <MaterialIcons name="local-shipping" size={16} color={colors.textMuted} />
          <Text style={styles.paymentText}>
            Deliver {order.delivery_window_label}
            {order.pod_name ? ` · ${order.pod_name} drop point` : ''}
            {order.delivery_address_line ? ` · ${order.delivery_address_line}` : ''}
          </Text>
        </View>
      ) : null}

      {order.customer_phone ? (
        <Pressable style={styles.phoneRow} onPress={() => Linking.openURL(`tel:${order.customer_phone}`)} hitSlop={6}>
          <MaterialIcons name="phone" size={16} color={colors.primary} />
          <Text style={styles.phoneText}>{order.customer_phone}</Text>
        </Pressable>
      ) : null}

      <View style={styles.items}>
        {order.items.map((item, index) => (
          <View key={`${item.product_name}-${index}`} style={styles.itemRow}>
            <Text style={styles.itemName} numberOfLines={1}>
              {item.quantity} × {item.product_name} <Text style={styles.itemUnit}>({item.unit}){item.keep_cold ? ' · keep cold' : ''}</Text>
            </Text>
            <Text style={styles.itemTotal}>${item.line_total.toFixed(2)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.totals}>
        <Line label="Items" value={`$${order.subtotal.toFixed(2)}`} />
        {order.promo_discount > 0 ? (
          <Line label={`Your promo (${order.promo_code})`} value={`-$${order.promo_discount.toFixed(2)}`} />
        ) : null}
        {isDelivery && order.delivery_fee > 0 ? (
          <Line label="Delivery fee (all yours)" value={`$${order.delivery_fee.toFixed(2)}`} />
        ) : null}
        {order.status === 'cancelled' ? (
          order.refunded_amount > 0 ? <Line label="Refunded to customer" value={`$${order.refunded_amount.toFixed(2)}`} /> : null
        ) : (
          <Line label="Your earnings (est.)" value={`$${order.estimated_earnings.toFixed(2)}`} bold />
        )}
      </View>

      {order.status === 'cancelled' && order.cancellation_reason ? (
        <Text style={styles.cancelNote}>
          Cancelled by {order.cancelled_by === 'farmer' ? 'you' : order.cancelled_by === 'customer' ? 'the customer' : 'HarvestHub'}
          : {order.cancellation_reason}
        </Text>
      ) : null}

      {lateToPack && order.pickup_starts_at ? (
        <Text style={styles.cancelNote}>
          You&apos;re late: {who}&apos;s pickup time started at {clock(order.pickup_starts_at)}. Until you mark it ready, they can
          cancel for a full refund{feeLine}.
        </Text>
      ) : null}
      {waitingForTime && order.pickup_choose_by ? (
        <Text style={styles.cancelNote}>
          Packed after {who}&apos;s pickup time ended. They choose a new time by {dayAndClock(order.pickup_choose_by)}, or cancel. If
          they cancel or don&apos;t choose, they get a full refund{feeLine}.
        </Text>
      ) : null}
      {lateNotTakenOn ? (
        <Text style={styles.cancelNote}>
          Packed late. {who} can&apos;t cancel now. If they don&apos;t come, and don&apos;t add an hour or choose a new time, they
          get a full refund{feeLine}.
        </Text>
      ) : null}
      {ready && order.pickup_moved ? <Text style={styles.waiting}>{who} chose a new pickup time.</Text> : null}
      {ready && !waitingForTime ? (
        <Text style={styles.waiting}>
          {pickupWindow ?? 'Waiting for the customer to pick up.'} When they arrive, ask for their 4-digit code.
        </Text>
      ) : null}
      {order.status === 'not_picked' ? (
        <Text style={styles.cancelNote}>
          The pickup time ended{order.not_picked_at ? ` at ${clock(order.not_picked_at)}` : ''}. The items went back on your
          products.{isCash ? ' Nothing was collected.' : " You're still paid for it."}
          {order.can_hand_over && order.hand_over_until
            ? ` If the customer turns up, you can still hand it over until ${dayAndClock(order.hand_over_until)}.`
            : ''}
        </Text>
      ) : null}
      {order.status === 'completed' && order.picked_up_with === 'backup' ? (
        <Text style={styles.waiting}>Handed over without the code (checked their phone).</Text>
      ) : null}

      {toPrepare || ready || onItsWay ? (
        <View style={styles.actions}>
          <Pressable style={styles.cancelButton} onPress={onCancel} disabled={busy}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
          {isDelivery ? (
            <Pressable style={styles.readyButton} onPress={() => router.push('/(farmer)/deliveries')}>
              <Text style={styles.readyText}>{onItsWay ? 'Open delivery run' : 'See in Deliveries'}</Text>
            </Pressable>
          ) : toPrepare ? (
            <Pressable style={styles.readyButton} onPress={onMarkReady} disabled={busy}>
              {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.readyText}>Mark ready for pickup</Text>}
            </Pressable>
          ) : ready ? (
            <Pressable style={styles.readyButton} onPress={onHandOver} disabled={busy}>
              <Text style={styles.readyText}>Enter pickup code</Text>
            </Pressable>
          ) : null}
        </View>
      ) : order.status === 'not_picked' && order.can_hand_over ? (
        <View style={styles.actions}>
          <Pressable style={styles.readyButton} onPress={onHandOver} disabled={busy}>
            <Text style={styles.readyText}>Customer here? Enter their code</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.lineLabel, bold && styles.lineBold]}>{label}</Text>
      <Text style={[styles.lineValue, bold && styles.lineBold]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pickupTime: { fontWeight: '700', color: colors.primaryDark },
  flex1: { flex: 1 },
  card: {
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  customer: { fontFamily: fonts.headline, fontSize: 17, color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  pill: { borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 10 },
  pillText: { fontSize: 11, fontWeight: '700' },
  paymentRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  paymentText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, alignSelf: 'flex-start' },
  phoneText: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  items: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs, paddingTop: spacing.xs },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  itemName: { flex: 1, fontSize: 13.5, color: colors.text, marginRight: spacing.sm },
  itemUnit: { color: colors.textMuted },
  itemTotal: { fontSize: 13.5, fontWeight: '600', color: colors.text },
  totals: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs, paddingTop: spacing.xs },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  lineLabel: { fontSize: 13, color: colors.textMuted },
  lineValue: { fontSize: 13, color: colors.text },
  lineBold: { fontWeight: '700', color: colors.text },
  cancelNote: { fontSize: 12.5, color: colors.danger, marginTop: spacing.sm },
  waiting: { fontSize: 12.5, color: colors.textMuted, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  cancelButton: {
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.pill,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  cancelText: { color: colors.danger, fontSize: 13.5, fontWeight: '700' },
  readyButton: { flex: 1, backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 11, alignItems: 'center' },
  readyText: { color: colors.white, fontSize: 13.5, fontWeight: '700' },
});
