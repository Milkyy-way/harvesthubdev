import { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, type LayoutChangeEvent } from 'react-native';
import { colors, spacing } from '../../../constants/theme';
import { formatMoney } from '../../../lib/format';
import type { DashboardBucket } from '../../../types/farmer';

type Props = {
  data: DashboardBucket[];
  /** Says what one bar is, for the read-out: "Tue, Nov 25", "November". */
  describe: (bucket: DashboardBucket) => string;
};

const HEIGHT = 120;
const MAX_BAR = 24; // thin marks: never fill the slot

// What the farm earned per day, week or month: one series, plain Views (the
// same way as the customer chart). The current day or month is gold; tap any
// bar to read its exact amount above the chart. Only the tallest bar carries
// its amount on the chart itself, to keep it quiet.
export function EarningsBars({ data, describe }: Props) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const max = Math.max(...data.map((d) => d.amount), 0);
  const tallest = max > 0 ? data.find((d) => d.amount === max)?.key : undefined;
  const shown = data.find((d) => d.key === selected) ?? data.find((d) => d.current) ?? data[data.length - 1];

  const slot = data.length ? width / data.length : 0;
  const bar = Math.max(3, Math.min(MAX_BAR, slot - 2)); // at least the 2px gap between bars
  // Label every day of a week and every month; a month's days every 5th.
  const labelEvery = data.length > 14 ? 5 : 1;

  const total = useMemo(() => data.reduce((sum, d) => sum + d.amount, 0), [data]);

  return (
    <View>
      {shown ? (
        <View style={styles.readout} accessibilityLiveRegion="polite">
          <Text style={styles.readoutLabel}>{describe(shown)}</Text>
          <Text style={styles.readoutValue}>{formatMoney(shown.amount)}</Text>
        </View>
      ) : null}
      <View style={styles.plot} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        {data.map((d) => {
          const h = max > 0 && d.amount > 0 ? Math.max(4, (d.amount / max) * HEIGHT) : 0;
          const isSelected = shown?.key === d.key;
          return (
            <Pressable
              key={d.key}
              style={[styles.slot, { width: slot }]}
              onPress={() => setSelected(d.key)}
              hitSlop={{ top: 12, bottom: 12 }}
              accessibilityRole="button"
              accessibilityLabel={`${describe(d)}: ${formatMoney(d.amount)}`}
              accessibilityState={{ selected: isSelected }}
            >
              {d.key === tallest && slot >= 18 ? <Text style={styles.cap}>${Math.round(d.amount)}</Text> : null}
              <View
                style={[
                  styles.bar,
                  { height: h, width: bar },
                  d.current && styles.barCurrent,
                  isSelected && !d.current && styles.barSelected,
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.axis}>
        {data.map((d, i) => (
          <Text key={d.key} style={[styles.tick, { width: slot }, d.current && styles.tickCurrent]} numberOfLines={1}>
            {labelEvery === 1 || i === 0 || (i + 1) % labelEvery === 0 ? d.label : ''}
          </Text>
        ))}
      </View>
      {total === 0 ? <Text style={styles.empty}>Nothing earned in this period.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: spacing.sm },
  readoutLabel: { fontSize: 13, color: colors.textMuted },
  readoutValue: { fontSize: 17, fontWeight: '800', color: colors.text },
  plot: {
    height: HEIGHT + 18,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  slot: { alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  cap: { fontSize: 10.5, fontWeight: '700', color: colors.text, marginBottom: 3 },
  bar: { backgroundColor: colors.primary, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barCurrent: { backgroundColor: colors.accent },
  barSelected: { backgroundColor: colors.primaryDark },
  axis: { flexDirection: 'row', marginTop: 4 },
  tick: { fontSize: 10.5, color: colors.textMuted, textAlign: 'center' },
  tickCurrent: { color: colors.text, fontWeight: '700' },
  empty: { fontSize: 12.5, color: colors.textMuted, marginTop: spacing.sm },
});
