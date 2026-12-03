import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, Switch, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { apiClient } from '../../../lib/apiClient';
import { apiErrorMessage } from '../../../lib/apiError';
import { TextField } from '../../../components/TextField';
import { DealPayoutPanel } from '../../../components/farmer/DealPayoutPanel';
import type { Deal, DealForm, DealPreview, DealSetup } from '../../../types/deals';

const LENGTHS = [3, 5, 7];
const DISCOUNTS = [15, 20, 25];
const PER_CUSTOMER = [1, 2, 3];

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (key: string, days: number) => {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + days);
  return dayKey(d);
};
const dayLabel = (key: string) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : NaN);
const money = (n: number) => `$${n.toFixed(2)}`;
const closesLabel = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });

// Create a group deal, or finish a draft (?id=). Simplified 2026-12-02 (the
// user found it full of jargon): four plain questions with good defaults, a
// sentence saying what happens, and everything else under "More options".
// The rules and what's saved are unchanged; the API still checks it all as
// the farmer types.
export default function NewDealScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [setup, setSetup] = useState<DealSetup | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [shareSize, setShareSize] = useState('1');
  const [dealPrice, setDealPrice] = useState('');
  const [customPrice, setCustomPrice] = useState(false);
  const [goal, setGoal] = useState('');
  const [capacity, setCapacity] = useState('');
  const [capacityEdited, setCapacityEdited] = useState(false);
  const [maxUnits, setMaxUnits] = useState(1);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [windowDays, setWindowDays] = useState(5);
  const [fulfillment, setFulfillment] = useState<string | null>(null);
  const [fallback, setFallback] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [preview, setPreview] = useState<DealPreview | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiClient.get<DealSetup>('/farmers/me/deals/setup');
        if (!active) return;
        setSetup(res.data);
        if (id) {
          const { data: d } = await apiClient.get<Deal>(`/farmers/me/deals/${id}`);
          if (!active) return;
          setProductId(d.product_id);
          setShareSize(String(d.share_size));
          setDealPrice(d.deal_price.toFixed(2));
          setGoal(String(d.goal));
          setCapacity(String(d.capacity));
          setCapacityEdited(true);
          setMaxUnits(d.max_units);
          setStartDate(d.public_start_date);
          setWindowDays(d.window_days);
          setFulfillment(d.fulfillment_date);
          setFallback(d.subscriber_fallback);
        } else {
          setGoal(String(res.data.suggested_goal));
          setCapacity(String(Math.ceil(res.data.suggested_goal * 1.5)));
        }
      } catch (err) {
        Alert.alert("Couldn't open the deal form", apiErrorMessage(err, 'Please try again.'));
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const listing = setup?.listings.find((l) => l.id === productId) ?? null;

  const form: DealForm | null = useMemo(() => {
    const size = Number(shareSize);
    const price = Number(dealPrice);
    const goalValue = whole(goal);
    const capacityValue = whole(capacity);
    if (!productId || !(size > 0) || !(price > 0) || !(goalValue > 0) || !(capacityValue > 0)) return null;
    return {
      product_id: productId,
      share_size: size,
      deal_price: price,
      goal: goalValue,
      capacity: capacityValue,
      max_units: maxUnits,
      public_start_date: startDate,
      window_days: windowDays,
      fulfillment_date: fulfillment,
      subscriber_fallback: fallback,
    };
  }, [productId, shareSize, dealPrice, goal, capacity, maxUnits, startDate, windowDays, fulfillment, fallback]);

  useEffect(() => {
    if (!form) {
      setPreview(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      apiClient.post<DealPreview>('/farmers/me/deals/preview', form).then(
        (res) => {
          if (active) setPreview(res.data);
        },
        (err) => console.warn('Could not check the deal:', err)
      );
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form]);

  const pickProduct = (nextId: string) => {
    setProductId(nextId);
    setFulfillment(null);
    setCustomPrice(false);
    const next = setup?.listings.find((l) => l.id === nextId);
    if (next) setDealPrice((next.price * 0.8).toFixed(2));
  };

  const changeGoal = (text: string) => {
    setGoal(text);
    const value = whole(text);
    if (!capacityEdited && value > 0) setCapacity(String(Math.ceil(value * 1.5)));
  };
  const stepGoal = (by: number) => {
    const value = whole(goal);
    changeGoal(String(Math.max(1, (value > 0 ? value : 0) + by)));
  };

  const saveDraft = async (): Promise<string | null> => {
    if (!form) return null;
    const res = id
      ? await apiClient.put<Deal>(`/farmers/me/deals/${id}`, form)
      : await apiClient.post<Deal>('/farmers/me/deals', form);
    return res.data.id;
  };

  const onSaveDraft = async () => {
    setSaving(true);
    try {
      await saveDraft();
      router.back();
    } catch (err) {
      Alert.alert("Couldn't save the draft", apiErrorMessage(err, 'Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    setSaving(true);
    try {
      const dealId = await saveDraft();
      if (!dealId) return;
      await apiClient.post(`/farmers/me/deals/${dealId}/publish`);
      router.replace(`/(farmer)/deals/${dealId}` as Href);
    } catch (err) {
      Alert.alert("Couldn't publish the deal", apiErrorMessage(err, 'Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const confirmPublish = () => {
    if (!preview) return;
    Alert.alert(
      'Publish this deal?',
      `${preview.payout.reserved_quantity} ${listing?.unit ?? ''} come out of your regular stock while it runs. After this you can only lower the price, lower the goal or add more.`,
      [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Publish', onPress: publish },
      ]
    );
  };

  if (!setup) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const today = dayKey(new Date());
  const startChoices = Array.from({ length: 14 }, (_, i) => addDays(today, i + 2));
  const deadlineDay = preview ? new Date(preview.deadline_at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : null;
  const fulfillmentChoices = deadlineDay ? Array.from({ length: 10 }, (_, i) => addDays(deadlineDay, i + 1)) : [];
  const canPublish = !!form && !!preview && preview.errors.length === 0 && !saving;
  const pickedDiscount = listing
    ? DISCOUNTS.find((pct) => dealPrice === (listing.price * (1 - pct / 100)).toFixed(2)) ?? null
    : null;
  const size = Number(shareSize) || 1;
  const what = listing
    ? listing.unit === 'each'
      ? `${size === 1 ? 'one' : size} ${listing.name.toLowerCase()}`
      : `${size} ${listing.unit} of ${listing.name.toLowerCase()}`
    : '';
  const goalValue = whole(goal);
  const capacityValue = whole(capacity);

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable style={styles.back} onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialIcons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{id ? 'Edit draft' : 'New group deal'}</Text>
        <View style={styles.back} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.intro}>
          Offer a lower price that customers get only if enough of them join. If not enough join, nobody pays and nothing
          changes.
        </Text>

        <Question n={1} title="What are you selling?" />
        {setup.listings.length === 0 ? (
          <Text style={styles.caption}>Group deals are for vegetables, fruits and herbs. Add one to your products first.</Text>
        ) : (
          <View style={styles.chips}>
            {setup.listings.map((l) => (
              <Chip key={l.id} label={l.name} selected={productId === l.id} onPress={() => pickProduct(l.id)} />
            ))}
          </View>
        )}
        {listing ? (
          <Text style={styles.caption}>
            Your price {money(listing.price)} / {listing.unit} · {listing.quantity_available} in stock
          </Text>
        ) : null}

        {listing ? (
          <>
            <Question n={2} title="How much off?" />
            <View style={styles.chips}>
              {DISCOUNTS.map((pct) => (
                <Chip
                  key={pct}
                  label={`${pct}% off`}
                  selected={!customPrice && pickedDiscount === pct}
                  onPress={() => {
                    setCustomPrice(false);
                    setDealPrice((listing.price * (1 - pct / 100)).toFixed(2));
                  }}
                />
              ))}
              <Chip label="Set a price" selected={customPrice || (pickedDiscount === null && !!dealPrice)} onPress={() => setCustomPrice(true)} />
            </View>
            {customPrice || (pickedDiscount === null && !!dealPrice) ? (
              <View style={styles.inline}>
                <Text style={styles.fieldLabel}>Deal price ($ / {listing.unit})</Text>
                <TextField value={dealPrice} onChangeText={setDealPrice} keyboardType="decimal-pad" placeholder="0.00" />
              </View>
            ) : null}
            {preview ? (
              <Text style={styles.answer}>
                Customers pay {money(preview.payout.share_price)} instead of {money(preview.payout.regular_share_price)} (
                {preview.payout.discount_percent.toFixed(0)}% off).
              </Text>
            ) : null}

            <Question n={3} title="How many customers need to join?" />
            <View style={styles.stepper}>
              <Pressable style={styles.stepButton} onPress={() => stepGoal(-1)} accessibilityLabel="Fewer customers" hitSlop={6}>
                <MaterialIcons name="remove" size={20} color={colors.primary} />
              </Pressable>
              <View style={styles.stepValue}>
                <TextField value={goal} onChangeText={changeGoal} keyboardType="number-pad" placeholder="10" />
              </View>
              <Pressable style={styles.stepButton} onPress={() => stepGoal(1)} accessibilityLabel="More customers" hitSlop={6}>
                <MaterialIcons name="add" size={20} color={colors.primary} />
              </Pressable>
              <Text style={styles.stepUnit}>customers</Text>
            </View>
            <Text style={styles.caption}>
              {setup.avg_weekly_households > 0
                ? `About ${setup.avg_weekly_households} customers order from you in a week, so ${setup.suggested_goal} is a goal you can reach.`
                : 'You have no recent orders to go on yet, so a smaller goal is safer.'}
            </Text>

            {preview ? (
              <>
                <Question n={4} title="When do customers get it?" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsLine}>
                  {fulfillmentChoices.map((d) => (
                    <Chip key={d} label={dayLabel(d)} selected={preview.fulfillment_date === d} onPress={() => setFulfillment(d)} />
                  ))}
                </ScrollView>
                <Text style={styles.caption}>Customers can join until {closesLabel(preview.deadline_at)} ET.</Text>
              </>
            ) : null}

            {preview && goalValue > 0 ? (
              <View style={styles.summary}>
                <Text style={styles.summaryTitle}>What happens</Text>
                <Text style={styles.summaryText}>
                  If {goalValue} customers join by {closesLabel(preview.deadline_at)}, each pays {money(preview.payout.share_price)} for{' '}
                  {what} instead of {money(preview.payout.regular_share_price)}. They get it {dayLabel(preview.fulfillment_date)}.
                </Text>
                <Text style={styles.summaryEarn}>
                  You earn about {money(preview.payout.net_at_goal)}
                  {capacityValue > goalValue ? `, or up to ${money(preview.payout.net_at_capacity)} if all ${capacityValue} go` : ''}.
                </Text>
              </View>
            ) : null}

            <Pressable style={styles.moreToggle} onPress={() => setMoreOpen(!moreOpen)} accessibilityRole="button" accessibilityState={{ expanded: moreOpen }}>
              <Text style={styles.moreText}>More options</Text>
              <MaterialIcons name={moreOpen ? 'expand-less' : 'expand-more'} size={22} color={colors.primary} />
            </Pressable>

            {moreOpen ? (
              <View style={styles.more}>
                <Text style={styles.fieldLabel}>Each customer gets ({listing.unit})</Text>
                <TextField value={shareSize} onChangeText={setShareSize} keyboardType="decimal-pad" placeholder="1" />
                <Text style={styles.captionTight}>For a 2.5 lb bag, enter 2.5. Otherwise leave it at 1.</Text>

                <Text style={[styles.fieldLabel, styles.spaced]}>Most you can supply</Text>
                <TextField
                  value={capacity}
                  onChangeText={(text) => {
                    setCapacity(text);
                    setCapacityEdited(true);
                  }}
                  keyboardType="number-pad"
                  placeholder="15"
                />
                <Text style={styles.captionTight}>More customers can keep joining after the goal, up to this many.</Text>

                <Text style={[styles.fieldLabel, styles.spaced]}>Limit per customer</Text>
                <View style={styles.chips}>
                  {PER_CUSTOMER.map((n) => (
                    <Chip key={n} label={String(n)} selected={maxUnits === n} onPress={() => setMaxUnits(n)} />
                  ))}
                </View>

                <Text style={[styles.fieldLabel, styles.spaced]}>Start</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsLine}>
                  <Chip
                    label="Right away"
                    selected={startDate === null}
                    onPress={() => {
                      setStartDate(null);
                      setFulfillment(null);
                    }}
                  />
                  {startChoices.map((d) => (
                    <Chip
                      key={d}
                      label={dayLabel(d)}
                      selected={startDate === d}
                      onPress={() => {
                        setStartDate(d);
                        setFulfillment(null);
                      }}
                    />
                  ))}
                </ScrollView>
                <Text style={styles.captionTight}>Harvest Pass members get the first 24 hours, then everyone can join.</Text>

                <Text style={[styles.fieldLabel, styles.spaced]}>Then open to everyone for</Text>
                <View style={styles.chips}>
                  {LENGTHS.map((n) => (
                    <Chip
                      key={n}
                      label={`${n} days`}
                      selected={windowDays === n}
                      onPress={() => {
                        setWindowDays(n);
                        setFulfillment(null);
                      }}
                    />
                  ))}
                </View>

                <View style={styles.toggleRow}>
                  <View style={styles.flex1}>
                    <Text style={styles.toggleLabel}>If it doesn&apos;t reach the goal</Text>
                    <Text style={styles.captionPlain}>Let Harvest Pass members who joined buy it at your regular price for a day.</Text>
                  </View>
                  <Switch
                    value={fallback}
                    onValueChange={setFallback}
                    trackColor={{ false: colors.border, true: colors.primaryMid }}
                    thumbColor={colors.white}
                    accessibilityLabel="If it doesn't reach the goal, offer members your regular price"
                  />
                </View>

                {preview ? <DealPayoutPanel payout={preview.payout} goal={Number(goal)} capacity={Number(capacity)} /> : null}
              </View>
            ) : null}

            {preview?.errors.map((e) => (
              <View key={e} style={styles.problem}>
                <MaterialIcons name="error-outline" size={17} color={colors.danger} />
                <Text style={styles.problemText}>{e}</Text>
              </View>
            ))}
            {preview?.warnings.map((w) => (
              <View key={w} style={styles.notice}>
                <MaterialIcons name="info-outline" size={17} color={colors.berry} />
                <Text style={styles.noticeText}>{w}</Text>
              </View>
            ))}

            <Pressable style={[styles.primary, !canPublish && styles.disabled]} onPress={confirmPublish} disabled={!canPublish}>
              {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>Publish deal</Text>}
            </Pressable>
            <Pressable style={[styles.secondary, (!form || saving) && styles.disabled]} onPress={onSaveDraft} disabled={!form || saving}>
              <Text style={styles.secondaryText}>Save draft</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Question({ n, title }: { n: number; title: string }) {
  return (
    <View style={styles.question}>
      <View style={styles.qNumber}>
        <Text style={styles.qNumberText}>{n}</Text>
      </View>
      <Text style={styles.qTitle}>{title}</Text>
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: fonts.headline, fontSize: 17, color: colors.text },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  intro: { fontSize: 14, lineHeight: 20, color: colors.text },
  question: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.sm },
  qNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qNumberText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  qTitle: { flex: 1, fontFamily: fonts.headline, fontSize: 18, color: colors.text },
  flex1: { flex: 1 },
  inline: { marginTop: spacing.sm },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  spaced: { marginTop: spacing.md },
  caption: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: spacing.sm },
  captionTight: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: spacing.xs },
  captionPlain: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: 2 },
  answer: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.primaryDark, marginTop: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { width: 80 },
  stepUnit: { fontSize: 14, color: colors.text },
  summary: { backgroundColor: colors.tint, borderRadius: radius.lg, padding: spacing.md, marginTop: spacing.lg },
  summaryTitle: { fontFamily: fonts.headlineBold, fontSize: 17, color: colors.primaryDark, marginBottom: spacing.xs },
  summaryText: { fontSize: 14, lineHeight: 20, color: colors.text },
  summaryEarn: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.primaryDark, marginTop: spacing.xs },
  moreToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.lg, alignSelf: 'flex-start', paddingVertical: 4 },
  moreText: { fontSize: 15, fontWeight: '700', color: colors.primary },
  more: { marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chipsLine: { gap: spacing.xs, paddingRight: spacing.md },
  chip: {
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12.5, fontWeight: '600', color: colors.text },
  chipTextSelected: { color: colors.white },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  toggleLabel: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  problem: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm },
  problemText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.danger },
  notice: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.berry },
  primary: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 14, alignItems: 'center', marginTop: spacing.lg },
  primaryText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  secondary: { paddingVertical: 12, alignItems: 'center', marginTop: spacing.xs },
  secondaryText: { color: colors.primary, fontSize: 14.5, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
