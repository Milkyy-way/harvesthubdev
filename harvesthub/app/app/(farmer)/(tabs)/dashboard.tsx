import { useCallback, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../../../contexts/AuthContext';
import { apiClient } from '../../../lib/apiClient';
import { apiErrorMessage } from '../../../lib/apiError';
import { formatMoney } from '../../../lib/format';
import { openStatement } from '../../../lib/statements';
import { colors, spacing, radius } from '../../../constants/theme';
import { HeroShell } from '../../../components/customer/HeroShell';
import { PeriodPicker } from '../../../components/customer/PeriodPicker';
import { StatTile } from '../../../components/customer/StatTile';
import { Section } from '../../../components/Section';
import { LockedTabNotice } from '../../../components/farmer/TabNotice';
import { EarningsBars } from '../../../components/farmer/dashboard/EarningsBars';
import { MoneySplit } from '../../../components/farmer/dashboard/MoneySplit';
import { TopProducts } from '../../../components/farmer/dashboard/TopProducts';
import { currentPeriod, periodPhrase, periodTitle, shortName, type Period } from '../../../lib/period';
import type { DashboardBucket, FarmerDashboard } from '../../../types/farmer';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 'YYYY-MM-DD' (a calendar day, not a moment) → "Fri, Dec 5". */
function dayName(day: string): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${DAYS[date.getDay()]}, ${MONTHS[m - 1]} ${d}`;
}

/** "Nov 15 – 21". */
function weekName(start: string, end: string): string {
  const [, m1, d1] = start.split('-').map(Number);
  const [, m2, d2] = end.split('-').map(Number);
  return m1 === m2 ? `${MONTHS[m1 - 1]} ${d1} – ${d2}` : `${MONTHS[m1 - 1]} ${d1} – ${MONTHS[m2 - 1]} ${d2}`;
}

/** A moment (when a payout was sent) → "Nov 21". */
function sentOn(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

// What one bar of the chart is, for its read-out.
function describeBucket(bucket: DashboardBucket, kind: Period['kind']): string {
  if (kind === 'week' || kind === 'month') return dayName(bucket.key);
  const [y, m] = bucket.key.split('-').map(Number);
  return m ? `${LONG_MONTHS[m - 1]} ${y}` : String(y);
}

// "+$40.20 vs Nov 15" / "-$3.00 vs Oct" / "Same as 2025".
function versus(now: number, before: number, name: string): string {
  const diff = Math.round((now - before) * 100) / 100;
  if (diff === 0) return `Same as ${name}`;
  return `${diff > 0 ? '+' : '-'}${formatMoney(Math.abs(diff))} vs ${name}`;
}

// The farmer's Dashboard tab (asked for 2026-11-28): the money, kept simple.
// It answers what a farmer asks: what did I earn this week, month or year;
// what sold, how much and what was it worth; what will HarvestHub pay me and
// when; when did it last pay me; do I owe anything; and a statement for the
// period. Home is the farm's live feed; this is the money.
export default function FarmerDashboardScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const approved = profile?.status === 'active';
  const [period, setPeriod] = useState<Period>(() => currentPeriod('week'));
  const [data, setData] = useState<FarmerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openingStatement, setOpeningStatement] = useState(false);

  // Quick taps on the arrows: only the latest answer is shown.
  const latest = useRef(0);
  const load = useCallback((forPeriod: Period, isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    const request = ++latest.current;
    apiClient
      .get<FarmerDashboard>('/farmers/me/dashboard', {
        params: { period: forPeriod.kind, start: forPeriod.kind === 'all' ? undefined : forPeriod.start },
      })
      .then((res) => {
        if (request !== latest.current) return;
        setData(res.data);
        setError(null);
      })
      .catch((err) => {
        console.warn('Could not load the farmer dashboard:', err);
        setError("Couldn't load your money. Pull down to try again.");
      })
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (approved) load(period);
      // Reload on focus and on explicit period changes only.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [approved, period])
  );

  if (!approved) {
    return (
      <View style={styles.container}>
        <LockedTabNotice status={profile?.status} feature="Dashboard" />
      </View>
    );
  }

  const phrase = periodPhrase(period);
  const s = data?.summary;
  const before = data?.previous && period.kind !== 'all' ? data.previous : null;
  const beforeName = before
    ? period.kind === 'week'
      ? `the week of ${shortName(before.start, 'week')}`
      : shortName(before.start, period.kind)
    : '';
  const money = data?.money;

  const statement = async () => {
    if (period.kind === 'all') return;
    setOpeningStatement(true);
    try {
      await openStatement(period.start, period.kind);
    } catch (err) {
      Alert.alert("Couldn't open the statement", apiErrorMessage(err, 'Please try again.'));
    } finally {
      setOpeningStatement(false);
    }
  };

  return (
    <View style={styles.container}>
      <HeroShell
        headline={s ? `You earned ${formatMoney(s.earned)} ${phrase}` : 'Your money'}
        subheadline={
          s
            ? before
              ? versus(s.earned, before.earned, beforeName)
              : `${formatMoney(money?.lifetime_paid_out ?? 0)} paid to you so far`
            : undefined
        }
      >
        <PeriodPicker value={period} onChange={setPeriod} firstOrderOn={data?.first_sale_on ?? null} kinds={['week', 'month', 'year', 'all']} />
      </HeroShell>

      {loading && !data ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(period, true)} tintColor={colors.primary} />}
        >
          {error && !data ? <Text style={styles.errorText}>{error}</Text> : null}

          {data && s && money ? (
            <>
              {/* Payouts first: the question every farmer opens this tab with. */}
              <Section title="Your payouts" style={styles.firstSection}>
                <View style={styles.grid}>
                  <StatTile
                    icon="event"
                    label="Next payout"
                    value={money.next_payout ? formatMoney(money.next_payout.amount) : '—'}
                    caption={
                      money.next_payout
                        ? `${dayName(money.next_payout.date)} · week of ${weekName(money.next_payout.period_start, money.next_payout.period_end)}${money.next_payout.so_far ? ', so far' : ''}`
                        : 'Nothing due yet'
                    }
                  />
                  <StatTile
                    icon="account-balance"
                    label="Last paid"
                    value={money.last_paid ? formatMoney(money.last_paid.amount) : '—'}
                    caption={
                      money.last_paid
                        ? `${money.last_paid.paid_on ? `Sent ${sentOn(money.last_paid.paid_on)}` : 'Sent'} · week of ${weekName(money.last_paid.period_start, money.last_paid.period_end)}`
                        : 'No payouts yet'
                    }
                  />
                </View>
                {money.being_sent.map((p) => (
                  <View key={p.period_start} style={styles.note}>
                    <MaterialIcons name="sync" size={18} color={colors.primary} />
                    <Text style={styles.noteText}>
                      {formatMoney(p.amount)} for the week of {weekName(p.period_start, p.period_end)} is being sent to your bank.
                    </Text>
                  </View>
                ))}
                {money.owed > 0 ? (
                  <View style={[styles.note, styles.noteOwed]}>
                    <MaterialIcons name="error-outline" size={18} color={colors.danger} />
                    <Text style={styles.noteText}>
                      <Text style={styles.bold}>You owe HarvestHub {formatMoney(money.owed)}</Text> (its share of cash sales). It comes off your
                      next payouts.
                    </Text>
                  </View>
                ) : null}
                {money.upcoming.length > 1 ? (
                  <Text style={styles.small}>
                    After that: {money.upcoming.slice(1).map((u) => `${formatMoney(u.amount)} on ${dayName(u.date)}${u.so_far ? ' (so far)' : ''}`).join(', ')}.
                  </Text>
                ) : null}
              </Section>

              <Section title={periodTitle(period)} caption={`Sales you completed ${phrase}.`}>
                <View style={styles.grid}>
                  <StatTile icon="receipt-long" label="Orders" value={String(s.orders)} />
                  <StatTile
                    icon="eco"
                    label="Items sold"
                    value={String(s.items_sold)}
                    caption={s.product_count ? `${s.product_count} product${s.product_count === 1 ? '' : 's'}` : undefined}
                  />
                </View>
              </Section>

              {data.series.length ? (
                <Section
                  title="Earnings over time"
                  caption={period.kind === 'week' || period.kind === 'month' ? 'What you earned each day. Tap a bar.' : 'What you earned each month. Tap a bar.'}
                >
                  <EarningsBars data={data.series} describe={(b) => describeBucket(b, period.kind)} />
                </Section>
              ) : null}

              <Section title="Where the money went" caption="After HarvestHub's commission, refunds and charges.">
                <MoneySplit summary={s} />
              </Section>

              <Section title="What sold" caption={`By what it was worth ${phrase}, before promos and refunds.`}>
                {data.products.length ? (
                  <TopProducts products={data.products} />
                ) : (
                  <Text style={styles.muted}>Nothing sold {phrase}.</Text>
                )}
              </Section>

              <Section title="Statements and records">
                {period.kind !== 'all' ? (
                  <Pressable style={styles.button} onPress={statement} disabled={openingStatement} accessibilityRole="button">
                    {openingStatement ? (
                      <ActivityIndicator color={colors.white} />
                    ) : (
                      <>
                        <MaterialIcons name="description" size={18} color={colors.white} />
                        <Text style={styles.buttonText}>Statement for {periodTitle(period)}</Text>
                      </>
                    )}
                  </Pressable>
                ) : (
                  <Text style={styles.small}>Pick a week, a month or a year for its statement.</Text>
                )}
                <Text style={styles.small}>Print it, save it as a PDF, or download a spreadsheet for your records.</Text>
                <LinkRow icon="receipt" label="Transactions" caption="Every sale, refund, charge and payout" onPress={() => router.push('/(farmer)/transactions')} />
                <LinkRow icon="date-range" label="Payouts by week" caption="Each week's money and when it was paid" onPress={() => router.push('/(farmer)/earnings')} />
              </Section>
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function LinkRow({
  icon,
  label,
  caption,
  onPress,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  label: string;
  caption: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button">
      <View style={styles.linkIcon}>
        <MaterialIcons name={icon} size={19} color={colors.primary} />
      </View>
      <View style={styles.flex1}>
        <Text style={styles.linkLabel}>{label}</Text>
        <Text style={styles.linkCaption}>{caption}</Text>
      </View>
      <MaterialIcons name="chevron-right" size={22} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.xl * 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  errorText: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: spacing.xl },
  firstSection: { marginTop: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  flex1: { flex: 1 },
  bold: { fontWeight: '800' },
  muted: { fontSize: 13.5, color: colors.textMuted },
  small: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: spacing.sm },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.sm + 4,
    borderRadius: radius.md,
    backgroundColor: colors.tint,
  },
  noteOwed: { backgroundColor: `${colors.danger}14` },
  noteText: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.text },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 13,
  },
  buttonText: { color: colors.white, fontWeight: '700', fontSize: 14 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { opacity: 0.7 },
  linkIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  linkLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  linkCaption: { fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
});
