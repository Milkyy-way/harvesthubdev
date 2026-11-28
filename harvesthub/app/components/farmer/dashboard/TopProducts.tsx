import { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { colors, spacing } from '../../../constants/theme';
import { formatMoney } from '../../../lib/format';
import type { DashboardProduct } from '../../../types/farmer';

type Props = {
  products: DashboardProduct[];
};

const FIRST = 5;

// What sold, ranked by what it was worth (one hue, largest first, so the
// bars compare on one baseline): the name, how many and the amount on each
// row. The top five, then "See all".
export function TopProducts({ products }: Props) {
  const [all, setAll] = useState(false);
  const max = Math.max(...products.map((p) => p.amount), 0);
  const shown = all ? products : products.slice(0, FIRST);

  return (
    <View>
      {shown.map((p, i) => (
        <View
          key={p.product_id ?? p.name}
          style={styles.row}
          accessible
          accessibilityLabel={`${i + 1}. ${p.name}: ${p.quantity} ${p.unit}, ${formatMoney(p.amount)}`}
        >
          <View style={styles.text}>
            <Text style={styles.name} numberOfLines={1}>
              {i === 0 ? '★ ' : ''}
              {p.name}
            </Text>
            <Text style={styles.amount}>{formatMoney(p.amount)}</Text>
          </View>
          <View style={styles.barRow}>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${max > 0 ? Math.max(2, (p.amount / max) * 100) : 0}%` }]} />
            </View>
            <Text style={styles.qty}>
              {p.quantity} {p.unit}
            </Text>
          </View>
        </View>
      ))}
      {products.length > FIRST ? (
        <Pressable onPress={() => setAll((v) => !v)} hitSlop={8} accessibilityRole="button">
          <Text style={styles.more}>{all ? 'Show the top 5' : `See all ${products.length} products`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  text: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  name: { flex: 1, fontSize: 14.5, fontWeight: '700', color: colors.text },
  amount: { fontSize: 14.5, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 6 },
  track: { flex: 1, height: 8 },
  bar: { height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: colors.primary },
  qty: { minWidth: 64, textAlign: 'right', fontSize: 12.5, color: colors.textMuted },
  more: { fontSize: 13.5, fontWeight: '700', color: colors.primary, marginTop: spacing.sm },
});
