import { useState } from 'react';
import { View, Text, ScrollView, Pressable, Switch, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { apiClient } from '../../../lib/apiClient';
import { apiErrorMessage } from '../../../lib/apiError';
import { useAuth } from '../../../contexts/AuthContext';
import { AddressSearchField } from '../../../components/AddressSearchField';
import { TextField } from '../../../components/TextField';
import type { DropKind, DropOptions, DropPointInput, Pod } from '../../../types/pods';

// Starts a pod, or (with ?podId=) changes an existing pod's drop point.
// Three steps in order (owner, 2026-12-10): where orders are dropped off, then
// a day a farm delivers there (with an optional usual farm), then a name. The
// drop point comes first because it decides which days and farms there are.
// Everything is checked again by the API: this screen only asks.
export default function PodFormScreen() {
  const { podId } = useLocalSearchParams<{ podId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { customerProfile } = useAuth();
  const changing = Boolean(podId);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<DropKind>('home');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [zip, setZip] = useState('');
  const [attested, setAttested] = useState(false);
  const [shelter, setShelter] = useState('');
  const [access, setAccess] = useState('');
  const [options, setOptions] = useState<DropOptions | null>(null);
  const [weekday, setWeekday] = useState<number | null>(null);
  const [usualFarm, setUsualFarm] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);

  const homeLine = customerProfile
    ? `${customerProfile.address_street}, ${customerProfile.address_city}, ${customerProfile.address_state} ${customerProfile.address_zip}`
    : '';

  const dropPoint = (): DropPointInput => ({
    drop_kind: kind,
    address_street: kind === 'neutral' ? street.trim() : null,
    address_city: kind === 'neutral' ? city.trim() : null,
    address_state: kind === 'neutral' ? state.trim() : null,
    address_zip: kind === 'neutral' ? zip.trim() : null,
    permission_attested: kind === 'neutral' && attested,
    access_notes: access.trim() || null,
    shelter_note: shelter.trim() || null,
  });

  // A change to the drop point can change which days and farms are on offer.
  const resetDays = () => {
    setOptions(null);
    setWeekday(null);
    setUsualFarm(null);
  };

  const chooseDay = (day: number) => {
    setWeekday(day);
    setUsualFarm(null);
  };

  const checkDays = async () => {
    setChecking(true);
    try {
      const res = await apiClient.post<DropOptions>('/pods/drop-options', dropPoint());
      setOptions(res.data);
      setWeekday(null);
      setUsualFarm(null);
    } catch (err) {
      Alert.alert('Check the drop point', apiErrorMessage(err, 'Please try again.'));
    } finally {
      setChecking(false);
    }
  };

  const create = async () => {
    if (weekday === null) return;
    setSaving(true);
    try {
      const res = await apiClient.post<Pod>('/pods', {
        ...dropPoint(),
        name: name.trim(),
        delivery_weekday: weekday,
        usual_farmer_id: usualFarm,
      });
      router.replace(`/(customer)/pods/${res.data.id}` as Href);
    } catch (err) {
      Alert.alert("Couldn't start your pod", apiErrorMessage(err, 'Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const change = async () => {
    setSaving(true);
    try {
      await apiClient.put<Pod>(`/pods/${podId}/drop-point`, dropPoint());
      router.back();
    } catch (err) {
      Alert.alert("Couldn't change the drop point", apiErrorMessage(err, 'Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const chosenDay = options?.days.find((d) => d.weekday === weekday) ?? null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable style={styles.back} onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialIcons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{changing ? 'Change drop point' : 'Start a pod'}</Text>
        <View style={styles.back} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        {changing ? (
          <Text style={styles.caption}>
            Your members will be asked to approve the new drop point. Anyone who doesn&apos;t by the end of the delivery cycle
            leaves the pod. Orders that haven&apos;t left the farm move to the new one, so it must be within those farms&apos;
            delivery range.
          </Text>
        ) : (
          <Text style={styles.intro}>
            Choose where orders are dropped off, then a delivery day, then a name. Everyone you invite collects there.
          </Text>
        )}

        <Text style={styles.sectionTitle}>{changing ? 'Drop point' : '1. Where'}</Text>
        <View style={styles.choices}>
          <Choice
            label="My home"
            selected={kind === 'home'}
            onPress={() => {
              setKind('home');
              resetDays();
            }}
          />
          <Choice
            label="Somewhere else"
            selected={kind === 'neutral'}
            onPress={() => {
              setKind('neutral');
              resetDays();
            }}
          />
        </View>

        {kind === 'home' ? (
          <View style={styles.notice}>
            <MaterialIcons name="info-outline" size={18} color={colors.primary} />
            <Text style={styles.noticeText}>
              {homeLine}. Your pod&apos;s members and the farm will see this address, because it&apos;s where they collect and
              deliver.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.caption}>A lobby, porch or community space you have permission to use.</Text>
            <AddressSearchField
              value={street}
              onChangeText={(text) => {
                setStreet(text);
                resetDays();
              }}
              onSelectAddress={(a) => {
                setStreet(a.street);
                setCity(a.city);
                setState(a.state);
                setZip(a.zip);
                resetDays();
              }}
              placeholder="Street address"
            />
            <TextField value={city} onChangeText={setCity} placeholder="City" />
            <View style={styles.row}>
              <View style={styles.flex1}>
                <TextField value={state} onChangeText={setState} placeholder="State" autoCapitalize="characters" maxLength={2} />
              </View>
              <View style={styles.flex1}>
                <TextField value={zip} onChangeText={setZip} placeholder="ZIP" keyboardType="number-pad" maxLength={5} />
              </View>
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>I have permission to use this location as a drop point.</Text>
              <Switch
                value={attested}
                onValueChange={setAttested}
                trackColor={{ false: colors.border, true: colors.primaryMid }}
                thumbColor={colors.white}
                accessibilityLabel="I have permission to use this location"
              />
            </View>
          </>
        )}

        <Text style={styles.label}>{kind === 'home' ? 'Covered or shaded spot (recommended)' : 'Covered or shaded spot'}</Text>
        <TextField value={shelter} onChangeText={setShelter} placeholder="Under the side porch" maxLength={200} />
        <Text style={styles.fine}>Orders with cold items should be collected within 2 hours of delivery.</Text>
        <Text style={[styles.label, styles.spaced]}>Notes for the driver (optional)</Text>
        <TextField value={access} onChangeText={setAccess} placeholder="Gate code, which door" maxLength={300} />
        <Text style={styles.fine}>Only you and the farm&apos;s driver see these notes.</Text>

        {changing ? (
          <Pressable style={[styles.primaryButton, saving && styles.disabled]} onPress={change} disabled={saving}>
            {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryButtonText}>Save new drop point</Text>}
          </Pressable>
        ) : !options ? (
          <Pressable style={[styles.primaryButton, checking && styles.disabled]} onPress={checkDays} disabled={checking}>
            {checking ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryButtonText}>See delivery days</Text>}
          </Pressable>
        ) : options.days.length === 0 ? (
          <View style={styles.notice}>
            <MaterialIcons name="info-outline" size={18} color={colors.primary} />
            <Text style={styles.noticeText}>
              No farm delivers to pods at this location yet, so a pod can&apos;t start here for now.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>2. When</Text>
            <Text style={styles.caption}>Days a farm delivers to this drop point. Your pod gets deliveries on one of them.</Text>
            <View style={styles.choices}>
              {options.days.map((d) => (
                <Choice key={d.weekday} label={d.label} selected={weekday === d.weekday} onPress={() => chooseDay(d.weekday)} />
              ))}
            </View>
            {chosenDay ? (
              <>
                <Text style={styles.caption}>
                  Members can order from any of these farms. Members who order from the same farm for the same time share its
                  delivery fee. Tap one to make it your pod&apos;s usual farm, so everyone sees it first (optional).
                </Text>
                {chosenDay.farms.map((farm) => {
                  const usual = usualFarm === farm.farmer_id;
                  return (
                    <Pressable
                      key={farm.farmer_id}
                      style={[styles.farmRow, usual && styles.farmRowUsual]}
                      onPress={() => setUsualFarm(usual ? null : farm.farmer_id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: usual }}
                      accessibilityLabel={`${farm.farm_name}, usual farm`}
                    >
                      <MaterialIcons
                        name={usual ? 'radio-button-checked' : 'radio-button-unchecked'}
                        size={20}
                        color={usual ? colors.primary : colors.textMuted}
                      />
                      <View style={styles.flex1}>
                        <Text style={styles.farmName}>
                          {farm.farm_name}
                          {usual ? ' · Usual farm' : ''}
                        </Text>
                        <Text style={styles.farmFee}>
                          ${farm.pod_delivery_fee.toFixed(2)} split among those who order · ${farm.share.toFixed(2)} each if 3
                          members do
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}

                <Text style={styles.sectionTitle}>3. Name</Text>
                <TextField value={name} onChangeText={setName} placeholder="Elm Street neighbors" maxLength={40} />
                <Pressable
                  style={[styles.primaryButton, (saving || !name.trim()) && styles.disabled]}
                  onPress={create}
                  disabled={saving || !name.trim()}
                >
                  {saving ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryButtonText}>Start pod</Text>}
                </Pressable>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      style={[styles.choice, selected && styles.choiceSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  flex1: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.sm },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  spaced: { marginTop: spacing.md },
  intro: { fontSize: 14, lineHeight: 20, color: colors.text, marginBottom: spacing.xs },
  sectionTitle: { fontFamily: fonts.headline, fontSize: 19, color: colors.text, marginTop: spacing.md, marginBottom: spacing.sm },
  caption: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginBottom: spacing.sm },
  fine: { fontSize: 12, color: colors.textMuted, marginTop: -spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md },
  choice: {
    borderRadius: radius.pill,
    paddingVertical: 9,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  choiceText: { fontSize: 13, fontWeight: '600', color: colors.text },
  choiceTextSelected: { color: colors.white },
  notice: {
    flexDirection: 'row',
    gap: spacing.xs,
    backgroundColor: colors.tint,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginBottom: spacing.md,
    marginTop: spacing.xs,
  },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  switchLabel: { flex: 1, fontSize: 13.5, lineHeight: 19, color: colors.text },
  farmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  farmRowUsual: { backgroundColor: colors.tint, borderRadius: radius.md },
  farmName: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  farmFee: { fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  primaryButtonText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
