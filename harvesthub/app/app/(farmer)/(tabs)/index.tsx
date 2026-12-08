import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl, ActivityIndicator, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../../../contexts/AuthContext';
import { apiClient } from '../../../lib/apiClient';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { HeroShell } from '../../../components/customer/HeroShell';
import { VerificationStatusCard } from '../../../components/farmer/VerificationStatusCard';
import { Section } from '../../../components/Section';
import { AttentionList } from '../../../components/farmer/home/AttentionList';
import { DeliveryStrip } from '../../../components/farmer/home/DeliveryStrip';
import { StockRail } from '../../../components/farmer/home/StockRail';
import { DealsList } from '../../../components/farmer/home/DealsList';
import { FarmSetupCard, setupDone } from '../../../components/farmer/home/FarmSetupCard';
import { useTour } from '../../../components/tour/Tour';
import { farmerTour } from '../../../components/tour/tours';
import { useTourTarget } from '../../../lib/tourTargets';
import { hasSeen, markSeen } from '../../../lib/firstRun';
import { requestFarmerOrdersView } from '../../../lib/ordersTabRequest';
import type { AttentionItem, FarmerHome as FarmerHomeFeed, FarmerOrderView } from '../../../types/farmer';

export default function FarmerHome() {
  const { profile, farmerProfile, farmerVerification, refreshProfile, session } = useAuth();
  const userId = session?.user.id ?? null;
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  // Home is a live feed of the farm (2026-11-28): what needs doing, deliveries,
  // stock, group deals. Money moved to the Dashboard tab.
  const [home, setHome] = useState<FarmerHomeFeed | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const firstName = profile?.full_name?.trim().split(' ')[0];
  const farmName = farmerProfile?.farm_name ?? 'your farm';
  const status = profile?.status;
  const approved = status === 'active';

  // First-start help for a newly approved farm (2026-12-05): the "Get your
  // farm ready" checklist (until it's done or hidden) and a tour of the tabs.
  const [setupHidden, setSetupHidden] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    hasSeen('farm_setup_hidden', userId).then((hidden) => active && setSetupHidden(hidden));
    return () => {
      active = false;
    };
  }, [userId]);
  const hideSetup = () => {
    setSetupHidden(true);
    markSeen('farm_setup_hidden', userId);
  };
  const setup = home?.setup;
  const showSetup = Boolean(approved && setup && setupHidden === false && !setupDone(setup).all);
  const setupRef = useTourTarget('farmer:setup');

  const tourGuide = useTour();
  const [tour, setTour] = useState<'unknown' | 'show' | 'done'>('unknown');
  const homeLoaded = home !== null;
  useEffect(() => {
    if (tour !== 'unknown' || !approved || !homeLoaded || setupHidden === null) return;
    let active = true;
    hasSeen('farmer_tour', userId).then((seen) => active && setTour(seen ? 'done' : 'show'));
    return () => {
      active = false;
    };
  }, [tour, approved, homeLoaded, setupHidden, userId]);
  // Account > "Show me around again" opens Home with ?tour=<time>.
  const { tour: tourAgain } = useLocalSearchParams<{ tour?: string }>();
  useEffect(() => {
    if (tourAgain && approved) setTour('show');
  }, [tourAgain, approved]);
  useEffect(() => {
    if (tour !== 'show') return;
    tourGuide.start({
      steps: farmerTour(showSetup),
      finishLabel: "Let's go",
      returnTo: '/(farmer)/(tabs)',
      onDone: () => {
        setTour('done');
        markSeen('farmer_tour', userId);
      },
    });
    // Start once each time it's asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour]);

  const loadHome = useCallback(async () => {
    try {
      const res = await apiClient.get<FarmerHomeFeed>('/farmers/me/home');
      setHome(res.data);
      setLoadError(null);
    } catch (err) {
      console.warn('Could not load the farm feed:', err);
      setLoadError("Couldn't load your farm's news. Pull down to try again.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (approved) loadHome();
    }, [approved, loadHome])
  );

  // Pull-to-refresh and "Check status" both re-read the profile — an
  // approval in Studio shows up here (and unlocks the tabs) without logging
  // out. AuthContext also does this whenever the app returns to the foreground.
  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshProfile(), approved ? loadHome() : Promise.resolve()]);
    } finally {
      setRefreshing(false);
    }
  };

  const openProduct = (id: string) => router.push({ pathname: '/(farmer)/product/[id]', params: { id } });

  const openAttention = (item: AttentionItem) => {
    const params = item.action.params;
    switch (item.action.screen) {
      case 'new_product':
        openProduct('new');
        break;
      case 'product':
        openProduct(params.id);
        break;
      case 'products':
        router.push('/(farmer)/my-products' as Href);
        break;
      case 'orders':
        if (params.view) requestFarmerOrdersView(params.view as FarmerOrderView);
        router.push('/(farmer)/(tabs)/orders');
        break;
      case 'delivery_run':
        router.push({ pathname: '/(farmer)/delivery-run/[id]', params: { id: params.id } });
        break;
      case 'deal':
        router.push({ pathname: '/(farmer)/deals/[id]', params: { id: params.id } });
        break;
      case 'pickup_hours':
        router.push('/(farmer)/pickup-settings' as Href);
        break;
    }
  };

  // One line under the greeting: the farm's pulse right now.
  const pulse = home
    ? [
        home.orders.to_prepare ? `${home.orders.to_prepare} to pack` : null,
        home.orders.ready ? `${home.orders.ready} waiting for pickup` : null,
        home.orders.on_the_way ? `${home.orders.on_the_way} out for delivery` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
    >
      <HeroShell
        headline={firstName ? `Hi, ${firstName}` : 'Welcome'}
        subheadline={approved ? pulse || `${farmName} is open for business on HarvestHub.` : `Your ${farmName} application`}
      />

      <View style={styles.body}>
        {/* Once approved, the application status lives on the Account tab;
            Home is the farm's live feed instead. */}
        {!approved ? (
          <VerificationStatusCard
            status={status}
            farmName={farmName}
            reviewerNotes={farmerVerification?.reviewer_notes}
            submittedAt={farmerVerification?.submitted_at}
            onResubmit={() => router.push('/(farmer)/application')}
          />
        ) : null}

        {status === 'pending_verification' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>What happens next</Text>
              <Step icon="check-circle" state="done" label="Application submitted" />
              <Step icon="fact-check" state="current" label="HarvestHub reviews your details and documents" />
              <Step icon="lock-open" state="upcoming" label="Products and Orders unlock — start selling" />
            </View>
            <Pressable style={styles.checkButton} onPress={handleRefresh} disabled={refreshing}>
              {refreshing ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.checkButtonText}>Check status</Text>}
            </Pressable>
          </>
        ) : null}

        {approved && !home ? (
          loadError ? (
            <Text style={styles.errorText}>{loadError}</Text>
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.primary} />
          )
        ) : null}

        {approved && home ? (
          <>
            {/* Most urgent first: the server sorts it (orders about to become
                cancellable, sold-out products, today's delivery, deals closing).
                A new farm's first item is "Add your first product". */}
            {showSetup && setup ? <FarmSetupCard ref={setupRef} setup={setup} onHide={hideSetup} /> : null}

            <Section title="Needs you now" style={styles.firstSection}>
              {/* The checklist already asks for these two. */}
              <AttentionList
                items={
                  showSetup
                    ? home.attention.filter((a) => a.action.screen !== 'new_product' && a.action.screen !== 'pickup_hours')
                    : home.attention
                }
                onOpen={openAttention}
              />
            </Section>

            <Section title="Deliveries" actionLabel="See all" onAction={() => router.push('/(farmer)/deliveries')}>
              <DeliveryStrip
                runs={home.deliveries}
                onOpenRun={(run) => router.push({ pathname: '/(farmer)/delivery-run/[id]', params: { id: run.id } })}
                onOpenAll={() => router.push('/(farmer)/deliveries')}
              />
            </Section>

            <Section
              title="Your stock"
              caption="Lowest first. We'll tell you when something runs low or sells out. Tap one to change how many you have."
              actionLabel="All products"
              onAction={() => router.push('/(farmer)/my-products' as Href)}
            >
              <StockRail items={home.stock} onOpen={(item) => openProduct(item.id)} onAdd={() => openProduct('new')} />
            </Section>

            <Section title="Group deals" actionLabel={home.deals.length ? 'See all' : undefined} onAction={() => router.push('/(farmer)/deals')}>
              {home.deals.length ? (
                <DealsList deals={home.deals} onOpen={(deal) => router.push({ pathname: '/(farmer)/deals/[id]', params: { id: deal.id } })} />
              ) : (
                <Pressable style={styles.startDeal} onPress={() => router.push('/(farmer)/deals')} accessibilityRole="button">
                  <MaterialIcons name="groups" size={22} color={colors.primary} />
                  <View style={styles.flex1}>
                    <Text style={styles.startDealTitle}>Start a group deal</Text>
                    <Text style={styles.startDealBody}>Sell more at once: a lower price that goes ahead when enough customers join.</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={22} color={colors.primary} />
                </Pressable>
              )}
            </Section>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Step({
  icon,
  state,
  label,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  state: 'done' | 'current' | 'upcoming';
  label: string;
}) {
  const color = state === 'done' ? colors.primary : state === 'current' ? colors.accent : colors.textMuted;
  return (
    <View style={styles.step}>
      <MaterialIcons name={icon} size={20} color={color} />
      <Text style={[styles.stepLabel, state === 'upcoming' && styles.stepLabelUpcoming]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  firstSection: { marginTop: 0 },
  loading: { marginTop: spacing.xl },
  errorText: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: spacing.xl },
  startDeal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.tint,
  },
  startDealTitle: { fontFamily: fonts.headline, fontSize: 17, color: colors.primaryDark },
  startDealBody: { fontSize: 13, lineHeight: 18, color: colors.text, marginTop: 2 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  card: { marginBottom: spacing.lg },
  cardTitle: { fontFamily: fonts.headline, fontSize: 17, color: colors.text, marginBottom: spacing.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  stepLabel: { flex: 1, fontSize: 13.5, color: colors.text },
  stepLabelUpcoming: { color: colors.textMuted },
  checkButton: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 12,
    alignItems: 'center',
  },
  checkButtonText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
});
