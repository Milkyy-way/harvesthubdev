import { useCallback, useRef, useState } from 'react';
import { View, Text, Pressable, SectionList, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { apiClient } from '../../../lib/apiClient';
import { HeroShell } from '../../../components/customer/HeroShell';
import { OrderCard } from '../../../components/customer/OrderCard';
import { takeOrdersTabRequest } from '../../../lib/ordersTabRequest';
import { groupByDate } from '../../../lib/orderGroups';
import type { Order, OrderStatus, ReorderResponse } from '../../../types/orders';

const TABS: { key: OrderStatus; label: string }[] = [
  { key: 'active', label: 'Active' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];

// Empty lists say what will show up there, and offer the way to the farms
// (UX pass 2026-12-01).
const EMPTY: Record<OrderStatus, { title: string; body: string; browse: boolean }> = {
  active: {
    title: 'No orders on the way',
    body: "When you order, you can follow it here: packing, ready, then picked up or delivered.",
    browse: true,
  },
  completed: { title: 'No finished orders yet', body: "Orders you've picked up or had delivered show here.", browse: true },
  cancelled: { title: 'No cancelled orders', body: 'Orders you or a farm cancel show here, with any refund.', browse: false },
};

export default function CustomerOrders() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<OrderStatus>('active');
  const [ordersByTab, setOrdersByTab] = useState<Record<OrderStatus, Order[]>>({
    active: [],
    completed: [],
    cancelled: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  // Every order in that list, newest first, under date headings (no date
  // filter: replaced 2026-11-14).
  const loadOrders = useCallback((tab: OrderStatus) => {
    setLoading(true);
    apiClient
      .get<Order[]>('/orders', { params: { status: tab } })
      .then((res) => {
        setOrdersByTab((prev) => ({ ...prev, [tab]: res.data }));
        setError(null);
      })
      .catch((err) => {
        console.warn('Could not load orders:', err);
        setError("Couldn't load your orders. Pull down to try again.");
      })
      .finally(() => setLoading(false));
  }, []);

  // The list in view, for the focus reload below (it doesn't re-run when it
  // changes: switching lists loads on its own).
  const tabRef = useRef(activeTab);

  useFocusEffect(
    useCallback(() => {
      // Sent here from an order tile (Dashboard, Account): open that list.
      const requested = takeOrdersTabRequest();
      if (requested) {
        tabRef.current = requested;
        setActiveTab(requested);
      }
      loadOrders(tabRef.current);
    }, [loadOrders])
  );

  const handleSelectTab = (tab: OrderStatus) => {
    tabRef.current = tab;
    setActiveTab(tab);
    loadOrders(tab);
  };

  const handleRebook = async (order: Order) => {
    setReorderingId(order.id);
    try {
      const res = await apiClient.post<ReorderResponse>(`/orders/${order.id}/reorder`);
      const { added_count, skipped_count } = res.data;
      if (added_count === 0) {
        Alert.alert('Nothing to add', "None of this order's items are available right now.");
        return;
      }
      const message =
        skipped_count > 0
          ? `Added what's still available to your cart — ${skipped_count} item${skipped_count === 1 ? '' : 's'} couldn't be fully added (out of stock or no longer offered).`
          : 'Added to your cart.';
      Alert.alert('Added to your cart', message, [
        { text: 'Keep browsing', style: 'cancel' },
        { text: 'View cart', onPress: () => router.push('/(customer)/cart') },
      ]);
    } catch (err: any) {
      console.warn('Could not rebook order:', err);
      Alert.alert("Couldn't add it to your cart", err?.response?.data?.detail ?? 'Please try again.');
    } finally {
      setReorderingId(null);
    }
  };

  const orders = ordersByTab[activeTab];
  const sections = groupByDate(orders);

  return (
    <View style={styles.container}>
      <HeroShell headline="Your orders" />

      <View style={styles.tabRow}>
        {TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <Pressable
              key={tab.key}
              style={[styles.tab, isActive && styles.tabActive]}
              onPress={() => handleSelectTab(tab.key)}
            >
              <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {loading && orders.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(order) => order.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={orders.length === 0 ? styles.emptyContent : styles.listContent}
          ItemSeparatorComponent={() => <View style={styles.divider} />}
          renderSectionHeader={({ section }) => (
            <Text style={styles.sectionHeading} accessibilityRole="header">
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <OrderCard
              order={item}
              onPress={() => router.push({ pathname: '/(customer)/orders/[id]', params: { id: item.id } })}
              showRebook={activeTab !== 'active'}
              onRebook={() => handleRebook(item)}
              rebooking={reorderingId === item.id}
            />
          )}
          ListEmptyComponent={
            error ? (
              <View style={styles.center}>
                <Text style={styles.emptyText}>{error}</Text>
              </View>
            ) : (
              <View style={styles.center}>
                <Text style={styles.emptyEmoji}>🧺</Text>
                <Text style={styles.emptyTitle}>{EMPTY[activeTab].title}</Text>
                <Text style={styles.emptyText}>{EMPTY[activeTab].body}</Text>
                {EMPTY[activeTab].browse ? (
                  <Pressable
                    style={({ pressed }) => [styles.browseButton, pressed && styles.pressed]}
                    onPress={() => router.navigate('/(customer)/(tabs)')}
                    accessibilityRole="button"
                  >
                    <Text style={styles.browseText}>Browse farms</Text>
                  </Pressable>
                ) : null}
              </View>
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  tabRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.sm },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 5,
    elevation: 2,
  },
  tabActive: { backgroundColor: colors.primary },
  tabLabel: { fontSize: 13, fontWeight: '600', color: colors.text },
  tabLabelActive: { color: colors.white },
  listContent: { paddingBottom: spacing.xl },
  divider: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.lg },
  sectionHeading: {
    fontFamily: fonts.headlineBold,
    fontSize: 17,
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  emptyContent: { flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  emptyEmoji: { fontSize: 40 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  emptyText: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  browseButton: {
    marginTop: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 11,
    paddingHorizontal: spacing.lg,
  },
  browseText: { color: colors.white, fontSize: 14.5, fontWeight: '700' },
  pressed: { opacity: 0.8 },
});
