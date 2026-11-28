import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, chartColors } from '../../../constants/theme';
import { formatMoney } from '../../../lib/format';
import type { DashboardSummary } from '../../../types/farmer';

type Props = {
  summary: DashboardSummary;
};

// Where a period's sales went, for a farmer reading it at a glance: a thin
// bar split into what they kept, HarvestHub's commission, and refunds and
// charges, with each part's figure on its own row (a swatch per row stands in
// for a legend). Then the lines a business owner checks: what they earned,
// the cash already in hand, and what HarvestHub pays (or they owe).
export function MoneySplit({ summary: s }: Props) {
  const takings = s.sales + s.delivery_fees;
  const refundsAndCharges = s.refunds + s.charges;
  const parts = [
    { key: 'kept', label: 'You earned', value: s.earned, color: chartColors.categorical[0] },
    { key: 'commission', label: "HarvestHub's commission", value: s.commission, color: chartColors.categorical[1] },
    { key: 'refunds', label: 'Refunds and charges', value: refundsAndCharges, color: chartColors.categorical[2] },
  ];
  const showBar = takings > 0 && s.earned >= 0;

  return (
    <View>
      <Row label="Sales, after your promos" value={s.sales} />
      {s.delivery_fees ? <Row label="Delivery fees (yours to keep)" value={s.delivery_fees} /> : null}
      <Row label="Total takings" value={takings} bold />

      {showBar ? (
        <View style={styles.bar} accessibilityLabel={parts.map((p) => `${p.label} ${formatMoney(p.value)}`).join(', ')}>
          {parts
            .filter((p) => p.value > 0)
            .map((p) => (
              <View key={p.key} style={[styles.segment, { flex: p.value, backgroundColor: p.color }]} />
            ))}
        </View>
      ) : null}

      <Row label="HarvestHub's commission" value={-s.commission} swatch={showBar ? parts[1].color : undefined} />
      {s.refunds ? <Row label="Refunds (your share)" value={-s.refunds} swatch={showBar ? parts[2].color : undefined} /> : null}
      {s.charges ? <Row label="Cancellation charges" value={-s.charges} swatch={showBar ? parts[2].color : undefined} /> : null}
      <Row label="You earned" value={s.earned} bold swatch={showBar ? parts[0].color : undefined} />

      {s.cash_collected ? (
        <>
          <View style={styles.divider} />
          <Row label="Cash you collected at pickup" value={-s.cash_collected} />
          <Row
            label={s.from_harvesthub < 0 ? 'You owe HarvestHub' : 'Paid to you by HarvestHub'}
            value={Math.abs(s.from_harvesthub)}
            bold
            negative={s.from_harvesthub < 0}
          />
        </>
      ) : null}
    </View>
  );
}

function Row({ label, value, bold, swatch, negative }: { label: string; value: number; bold?: boolean; swatch?: string; negative?: boolean }) {
  return (
    <View style={styles.row}>
      {swatch ? <View style={[styles.swatch, { backgroundColor: swatch }]} /> : null}
      <Text style={[styles.label, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.value, bold && styles.bold, negative && styles.negative]}>{formatMoney(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 5 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  label: { flex: 1, fontSize: 14, color: colors.text },
  value: { fontSize: 14, color: colors.text, fontVariant: ['tabular-nums'] },
  bold: { fontWeight: '800' },
  negative: { color: colors.danger },
  bar: { flexDirection: 'row', height: 10, gap: 2, marginVertical: spacing.sm + 2, borderRadius: 3, overflow: 'hidden' },
  segment: { height: 10 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xs },
});
