import { useCallback, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { signOut } from '../../../lib/signOut';
import { useAuth } from '../../../contexts/AuthContext';
import { apiClient } from '../../../lib/apiClient';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { DIETARY_PREFERENCE_OPTIONS, PRODUCE_INTEREST_OPTIONS } from '../../../lib/validation/schemas';
import { HeroShell } from '../../../components/customer/HeroShell';
import { StatTile } from '../../../components/customer/StatTile';
import { SettingsRow } from '../../../components/customer/SettingsRow';
import { Section } from '../../../components/Section';
import { InfoRow, ChipRow } from '../../../components/InfoRow';
import type { DashboardSummary } from '../../../types/dashboard';
import type { OrderStatus } from '../../../types/orders';
import { requestOrdersTab } from '../../../lib/ordersTabRequest';
import type { MembershipOverview } from '../../../types/membership';
import { formatLongDate } from '../../../lib/harvestPass';
import { formatMoney } from '../../../lib/format';

export default function CustomerAccount() {
  const { session, profile, customerProfile } = useAuth();
  const router = useRouter();

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [pass, setPass] = useState<MembershipOverview | null>(null);
  const firstName = profile?.full_name?.trim().split(' ')[0];

  useFocusEffect(
    useCallback(() => {
      apiClient.get<DashboardSummary>('/customers/me/dashboard-summary').then(
        (res) => setSummary(res.data),
        (err) => console.warn('Could not load account stats:', err)
      );
      apiClient.get<MembershipOverview>('/membership').then(
        (res) => setPass(res.data),
        (err) => console.warn('Could not load Harvest Pass status:', err)
      );
    }, [])
  );

  const openOrders = (tab: OrderStatus) => {
    requestOrdersTab(tab);
    router.push('/(customer)/(tabs)/orders');
  };

  const dietaryLabels = (customerProfile?.dietary_preferences ?? []).map(
    (value) => DIETARY_PREFERENCE_OPTIONS.find((o) => o.value === value)?.label ?? value
  );
  const produceLabels = (customerProfile?.produce_interests ?? []).map(
    (value) => PRODUCE_INTEREST_OPTIONS.find((o) => o.value === value)?.label ?? value
  );

  const addressLine = customerProfile
    ? [
        [customerProfile.address_street, customerProfile.address_unit].filter(Boolean).join(', '),
        `${customerProfile.address_city}, ${customerProfile.address_state} ${customerProfile.address_zip}`,
      ]
    : [];

  const editProfile = () => router.push('/(customer)/edit-profile');
  const initial = (firstName?.[0] ?? 'H').toUpperCase();

  // UX pass 2026-12-01: one profile header (no "Hi, name" above the same
  // name), a positive second stat (saved) instead of "Cancelled", and the
  // profile details folded into one "Your details" section with Edit.
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <HeroShell headline="Account" />

      <View style={styles.body}>
        <Pressable
          style={({ pressed }) => [styles.profileHeader, pressed && styles.pressed]}
          onPress={editProfile}
          accessibilityRole="button"
          accessibilityHint="Edit your profile"
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <View style={styles.profileHeaderText}>
            <Text style={styles.name} numberOfLines={1}>
              {profile?.full_name ?? 'Your account'}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {session?.user.email}
            </Text>
          </View>
          <View style={styles.editPill}>
            <Text style={styles.editPillText}>Edit</Text>
          </View>
        </Pressable>

        <View style={styles.statsRow}>
          <StatTile
            icon="receipt-long"
            label="Orders"
            value={summary ? String(summary.orders_total) : '—'}
            onPress={() => openOrders(summary && summary.orders_active === 0 ? 'completed' : 'active')}
            accessibilityHint="Opens your orders"
          />
          <StatTile
            icon="savings"
            label="Saved"
            value={summary ? formatMoney(summary.savings_all_time) : '—'}
            onPress={() => router.navigate('/(customer)/(tabs)/dashboard')}
            accessibilityHint="Opens your savings"
          />
        </View>

        <SettingsRow
          icon="workspace-premium"
          label="Harvest Pass"
          caption={harvestPassCaption(pass)}
          onPress={() => router.push('/(customer)/harvest-pass')}
        />
        <SettingsRow
          icon="groups"
          label="Neighborhood Pods"
          caption="Share a drop point with neighbors and pay less for delivery"
          onPress={() => router.push('/(customer)/pods' as Href)}
        />
        <SettingsRow
          icon="share"
          label="Invite friends"
          caption="Share HarvestHub with people you know"
          onPress={() => router.push('/(customer)/referral')}
        />
        <SettingsRow icon="help-outline" label="Help" onPress={() => router.push('/(customer)/help')} />
        <SettingsRow icon="settings" label="Settings" onPress={() => router.push('/(customer)/settings')} />

        <Section title="Your details" actionLabel="Edit" onAction={editProfile}>
          <InfoRow icon="phone" label="Phone" value={profile?.phone ?? 'Not set'} />
          <InfoRow
            icon="place"
            label="Home address · farms near it show first"
            value={addressLine.length > 0 ? addressLine.join('\n') : 'No address on file'}
          />
          <Text style={styles.prefLabel}>Dietary preferences</Text>
          {dietaryLabels.length > 0 ? <ChipRow labels={dietaryLabels} /> : <Text style={styles.emptyText}>None set</Text>}
          <Text style={styles.prefLabel}>Interested in</Text>
          {produceLabels.length > 0 ? <ChipRow labels={produceLabels} /> : <Text style={styles.emptyText}>None set</Text>}
        </Section>

        <Pressable style={styles.logoutButton} onPress={() => signOut()}>
          <MaterialIcons name="logout" size={16} color={colors.danger} />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function harvestPassCaption(pass: MembershipOverview | null): string | undefined {
  if (!pass) return undefined;
  const m = pass.membership;
  const min = pass.free_service_fee_min_subtotal.toFixed(0);
  if (!m) {
    return pass.free_period_active && pass.free_period_ends_at
      ? `Free until ${formatLongDate(pass.free_period_ends_at)} — no service fee on $${min}+ orders`
      : `Join for no service fee on orders of $${min}+`;
  }
  if (!m.has_benefits || m.status === 'past_due') return 'Payment problem — tap to update your card';
  if (m.cancel_at_period_end && m.ends_at) return `Ends ${formatLongDate(m.ends_at)}`;
  if (m.status === 'trialing' && m.trial_end) return `Free month — your plan starts ${formatLongDate(m.trial_end)}`;
  return `Member · $${pass.total_savings.toFixed(2)} saved`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  pressed: { opacity: 0.8 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.headline, fontSize: 24, color: colors.background },
  profileHeaderText: { flex: 1 },
  name: { fontFamily: fonts.headlineBold, fontSize: 22, color: colors.text },
  email: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  editPill: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  editPillText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  statsRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  prefLabel: { fontSize: 12.5, color: colors.textMuted, marginTop: spacing.md, marginBottom: spacing.xs },
  emptyText: { fontSize: 13, color: colors.textMuted },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.md,
    paddingVertical: 12,
    marginTop: spacing.sm,
  },
  logoutText: { color: colors.danger, fontSize: 14, fontWeight: '700' },
});
