import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { View, Text, ScrollView, Pressable, Switch, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { apiClient } from '../../../lib/apiClient';
import { apiErrorMessage } from '../../../lib/apiError';
import { TextField } from '../../../components/TextField';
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
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });

// Create a group deal, or finish a draft (?id=). Reworked 2026-12-05 after the
// owner's test: every setting is on the screen in the order a farmer thinks it
// through (what, price, how many customers, when they can join, the ready day,
// what if too few join), nothing hidden under "More options", and the summary
// says what happens and what the farm earns at the minimum and the maximum.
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
          setCapacity(String(res.data.suggested_goal * 2));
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

  // Until the farmer sets the maximum themselves, it follows the minimum.
  const changeGoal = (text: string) => {
    setGoal(text);
    const value = whole(text);
    if (!capacityEdited && value > 0) setCapacity(String(value * 2));
  };
  const changeCapacity = (text: string) => {
    setCapacity(text);
    setCapacityEdited(true);
  };
  const step = (text: string, by: number) => {
    const value = whole(text);
    return String(Math.max(1, (value > 0 ? value : 0) + by));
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
      `${preview.payout.reserved_quantity} ${listing?.unit ?? ''} are held from your stock while it runs. After publishing you can lower the price, lower the minimum or raise the maximum.`,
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
  const portionUnit = listing ? (listing.unit === 'each' ? (size === 1 ? 'item' : 'items') : listing.unit) : '';
  const what = listing
    ? listing.unit === 'each'
      ? `${size === 1 ? 'one' : size} ${listing.name.toLowerCase()}`
      : `${size} ${listing.unit} of ${listing.name.toLowerCase()}`
    : '';
  const goalValue = whole(goal);
  const capacityValue = whole(capacity);
  const pay = preview?.payout;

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
          Offer a lower price that happens only if enough customers join. If too few join, nobody pays and your stock goes back
          on sale.
        </Text>

        {/* 1. What, and how much of it each customer gets */}
        <Question n={1} title="What are you selling?" />
        {setup.listings.length === 0 ? (
          <Text style={styles.caption}>Add a product first, then come back to make a deal on it.</Text>
        ) : (
          <View style={styles.chips}>
            {setup.listings.map((l) => (
              <Chip key={l.id} label={l.name} selected={productId === l.id} onPress={() => pickProduct(l.id)} />
            ))}
          </View>
        )}
        {listing ? (
          <>
            <Text style={styles.caption}>
              Your price {money(listing.price)} / {listing.unit} · {listing.quantity_available} in stock
            </Text>

            <Text style={[styles.fieldLabel, styles.spaced]}>Each customer gets</Text>
            <View style={styles.inlineRow}>
              <View style={styles.smallField}>
                <TextField
                  value={shareSize}
                  onChangeText={setShareSize}
                  keyboardType="decimal-pad"
                  placeholder="1"
                  accessibilityLabel={`Each customer gets, in ${portionUnit}`}
                />
              </View>
              <Text style={styles.unitText}>{portionUnit}</Text>
            </View>
            <Text style={styles.captionTight}>Leave it at 1, or make it a bigger portion, like 2.5 for a 2.5 lb bag.</Text>

            <Text style={[styles.fieldLabel, styles.spaced]}>Each customer can buy</Text>
            <View style={styles.chips}>
              {PER_CUSTOMER.map((n) => (
                <Chip key={n} label={n === 1 ? '1 only' : `Up to ${n}`} selected={maxUnits === n} onPress={() => setMaxUnits(n)} />
              ))}
            </View>

            {/* 2. Price */}
            <Question n={2} title="What's the deal price?" />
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
              <Chip label="Set my own price" selected={customPrice || (pickedDiscount === null && !!dealPrice)} onPress={() => setCustomPrice(true)} />
            </View>
            {customPrice || (pickedDiscount === null && !!dealPrice) ? (
              <View style={styles.inline}>
                <TextField
                  label={`Deal price ($ / ${listing.unit})`}
                  value={dealPrice}
                  onChangeText={setDealPrice}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                />
              </View>
            ) : null}
            {pay ? (
              <Text style={styles.answer}>
                Customers pay {money(pay.share_price)} for {what} instead of {money(pay.regular_share_price)} (
                {pay.discount_percent.toFixed(0)}% off).
              </Text>
            ) : null}

            {/* 3. How many customers */}
            <Question n={3} title="How many customers?" />
            <View style={styles.pair}>
              <Counter
                label="Minimum"
                value={goal}
                onChange={changeGoal}
                onStep={(by) => changeGoal(step(goal, by))}
              />
              <Counter
                label="Maximum"
                value={capacity}
                onChange={changeCapacity}
                onStep={(by) => changeCapacity(step(capacity, by))}
              />
            </View>
            <Text style={styles.caption}>
              The deal goes ahead once the minimum joins. Joining stops when the maximum is reached.
            </Text>
            <Text style={styles.captionTight}>
              {setup.avg_weekly_households > 0
                ? `About ${setup.avg_weekly_households} customers order from you in a week.`
                : 'You have no recent orders to go on yet, so a small minimum is safer.'}
            </Text>

            {/* 4. When customers can join */}
            <Question n={4} title="When can customers join?" />
            <Text style={styles.fieldLabel}>Opens</Text>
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
            <Text style={[styles.fieldLabel, styles.spaced]}>Open to everyone for</Text>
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
            <Text style={styles.caption}>
              Harvest Pass members get the first 24 hours.
              {preview ? ` Joining closes ${when(preview.deadline_at)} ET.` : ''}
            </Text>

            {/* 5. The ready day */}
            <Question n={5} title="Ready for pickup or delivery on" />
            {preview ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsLine}>
                  {fulfillmentChoices.map((d) => (
                    <Chip key={d} label={dayLabel(d)} selected={preview.fulfillment_date === d} onPress={() => setFulfillment(d)} />
                  ))}
                </ScrollView>
                <Text style={styles.caption}>The day customers collect it from you, or you deliver it.</Text>
              </>
            ) : (
              <Text style={styles.captionTight}>Choose the price and customers first.</Text>
            )}

            {/* 6. Too few join */}
            <Question n={6} title="If too few customers join" />
            <View style={styles.toggleRow}>
              <View style={styles.flex1}>
                <Text style={styles.toggleLabel}>Offer members your regular price</Text>
                <Text style={styles.captionPlain}>
                  Harvest Pass members who joined can still buy it at your regular price for 24 hours.
                </Text>
              </View>
              <Switch
                value={fallback}
                onValueChange={setFallback}
                trackColor={{ false: colors.border, true: colors.primaryMid }}
                thumbColor={colors.white}
                accessibilityLabel="If too few customers join, offer members your regular price"
              />
            </View>

            {preview && pay && goalValue > 0 && capacityValue > 0 ? (
              <View style={styles.summary}>
                <Text style={styles.summaryTitle}>What happens</Text>
                <Bullet>
                  Harvest Pass members can join {startDate === null ? 'right away' : `from ${when(preview.member_opens_at)}`}, and
                  everyone from {when(preview.public_opens_at)}.
                </Bullet>
                <Bullet>
                  Customers can join until {when(preview.deadline_at)} ET, or until {capacityValue} have joined.
                </Bullet>
                <Bullet>
                  Once {goalValue} join, the deal is on: each pays {money(pay.share_price)} for {what} instead of{' '}
                  {money(pay.regular_share_price)}, and nobody can drop out.
                </Bullet>
                <Bullet>
                  Cards are charged when joining closes. You have it ready on {dayLabel(preview.fulfillment_date)}.
                </Bullet>
                <Bullet>
                  If fewer than {goalValue} join, nobody pays
                  {fallback ? ', and members who joined can buy it at your regular price for a day' : ''}.
                </Bullet>
                <Bullet>
                  {pay.reserved_quantity} {listing.unit} are held from your stock while it runs. Whatever isn&apos;t sold goes back on
                  sale.
                </Bullet>

                <View style={styles.earn}>
                  <Text style={styles.earnTitle}>If the deal happens, you earn</Text>
                  <EarnRow
                    label={`At the minimum: ${goalValue} ${goalValue === 1 ? 'customer' : 'customers'}, 1 each`}
                    value={money(pay.net_at_goal)}
                  />
                  <EarnRow
                    label={`At the maximum: ${capacityValue} customers, ${maxUnits === 1 ? '1 each' : `${maxUnits} each`}`}
                    value={money(pay.net_at_capacity)}
                  />
                  <Text style={styles.earnNote}>After HarvestHub&apos;s {Math.round(pay.commission_rate * 100)}% commission.</Text>
                </View>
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

// A number the farmer can type or nudge with − and +.
function Counter({
  label,
  value,
  onChange,
  onStep,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  onStep: (by: number) => void;
}) {
  return (
    <View style={styles.counter}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable style={styles.stepButton} onPress={() => onStep(-1)} accessibilityLabel={`${label}: one fewer`} hitSlop={6}>
          <MaterialIcons name="remove" size={20} color={colors.primary} />
        </Pressable>
        <View style={styles.stepValue}>
          <TextField value={value} onChangeText={onChange} keyboardType="number-pad" accessibilityLabel={`${label} customers`} />
        </View>
        <Pressable style={styles.stepButton} onPress={() => onStep(1)} accessibilityLabel={`${label}: one more`} hitSlop={6}>
          <MaterialIcons name="add" size={20} color={colors.primary} />
        </Pressable>
      </View>
    </View>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <View style={styles.bullet}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.summaryText}>{children}</Text>
    </View>
  );
}

function EarnRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.earnRow}>
      <Text style={styles.earnLabel}>{label}</Text>
      <Text style={styles.earnValue}>{value}</Text>
    </View>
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
  question: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, marginBottom: spacing.sm },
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
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  smallField: { width: 96 },
  unitText: { fontSize: 14.5, color: colors.text },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  spaced: { marginTop: spacing.md },
  caption: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: spacing.sm },
  captionTight: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: spacing.xs },
  captionPlain: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginTop: 2 },
  answer: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.primaryDark, marginTop: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.md },
  counter: { flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { flex: 1, maxWidth: 72 },
  summary: { backgroundColor: colors.tint, borderRadius: radius.lg, padding: spacing.md, marginTop: spacing.xl },
  summaryTitle: { fontFamily: fonts.headlineBold, fontSize: 17, color: colors.primaryDark, marginBottom: spacing.xs },
  bullet: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  bulletDot: { fontSize: 14, lineHeight: 20, color: colors.primaryDark },
  summaryText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  earn: { marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  earnTitle: { fontSize: 14.5, fontWeight: '700', color: colors.primaryDark, marginBottom: 2 },
  earnRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 3 },
  earnLabel: { flex: 1, fontSize: 13.5, lineHeight: 19, color: colors.text },
  earnValue: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.primaryDark, fontVariant: ['tabular-nums'] },
  earnNote: { fontSize: 12, lineHeight: 17, color: colors.textMuted, marginTop: 2 },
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
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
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
