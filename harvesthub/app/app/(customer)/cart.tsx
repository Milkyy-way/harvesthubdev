import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../constants/theme';
import { useCartStepper } from '../../lib/useCartStepper';
import { apiClient } from '../../lib/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import { useCheckoutDraft } from '../../contexts/CheckoutDraftContext';
import { CartFarmSection } from '../../components/customer/CartFarmSection';
import { CartPassNote } from '../../components/customer/CartPassNote';
import { OneTimeTip } from '../../components/customer/OneTimeTip';
import type { MembershipOverview } from '../../types/membership';
import { isFulfillmentReady } from '../../types/checkout';
import type { CartActionResponse, CartSummary } from '../../types/database';
import type { FarmDeliveryOption } from '../../types/delivery';
import type { FarmPickupOption } from '../../types/pickup';

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { customerProfile } = useAuth();
  const { fulfillmentByFarm, ensureFarm, setMethod, setDeliverySlot, setPod, setPickupSlot } = useCheckoutDraft();

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingProductId, setPendingProductId] = useState<string | null>(null);
  const [deliveryByFarm, setDeliveryByFarm] = useState<Record<string, FarmDeliveryOption>>({});
  const [pickupByFarm, setPickupByFarm] = useState<Record<string, FarmPickupOption>>({});
  const [pass, setPass] = useState<MembershipOverview | null>(null);

  const loadCart = useCallback(() => {
    setLoading(true);
    apiClient
      .get<CartSummary>('/cart')
      .then((res) => {
        setCart(res.data);
        setError(null);
        // Seed a fulfillment draft for any farm we haven't seen yet — never
        // overwrites a choice the customer already made this session
        // (ensureFarm no-ops if one already exists).
        for (const farm of res.data.farms) {
          ensureFarm(farm.farmer_id);
        }
      })
      .catch((err) => {
        console.warn('Could not load cart:', err);
        setError("Couldn't load your cart. Pull down to try again.");
      })
      .finally(() => setLoading(false));
    // ensureFarm intentionally excluded — seeding only needs to happen once
    // per farm, not re-run on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Which farms deliver to this customer, and when. Re-asked when the farms
  // in the cart change, or the saved address does (Edit Profile).
  const farmIdsKey = (cart?.farms ?? []).map((f) => f.farmer_id).join(',');
  const addressKey = `${customerProfile?.address_street}|${customerProfile?.address_unit}|${customerProfile?.address_zip}`;
  useEffect(() => {
    if (!farmIdsKey) return;
    apiClient
      .get<{ farms: FarmDeliveryOption[] }>('/delivery/options', { params: { farmer_ids: farmIdsKey } })
      .then((res) => setDeliveryByFarm(Object.fromEntries(res.data.farms.map((f) => [f.farmer_id, f]))))
      .catch((err) => console.warn('Could not load delivery options:', err));
  }, [farmIdsKey, addressKey]);

  // Each farm's pickup times (2026-12-02). Asked again each time the cart
  // opens, since the earliest times pass as the day goes on.
  const loadPickup = useCallback(() => {
    if (!farmIdsKey) return;
    apiClient
      .get<{ farms: FarmPickupOption[] }>('/pickup/options', { params: { farmer_ids: farmIdsKey } })
      .then((res) => setPickupByFarm(Object.fromEntries(res.data.farms.map((f) => [f.farmer_id, f]))))
      .catch((err) => console.warn('Could not load pickup times:', err));
  }, [farmIdsKey]);
  useEffect(loadPickup, [loadPickup]);
  useFocusEffect(loadPickup);

  // A chosen pickup time that has gone (it's too soon now, or the farm
  // changed its hours) is cleared, so the customer picks again.
  useEffect(() => {
    for (const [farmerId, option] of Object.entries(pickupByFarm)) {
      const slot = fulfillmentByFarm[farmerId]?.pickupSlot;
      if (slot && !option.slots.some((s) => s.starts_at === slot)) setPickupSlot(farmerId, null);
    }
  }, [pickupByFarm, fulfillmentByFarm, setPickupSlot]);

  // A farm that can't deliver here anymore (address changed, window gone)
  // falls back to pickup rather than leaving a choice that can't be placed.
  useEffect(() => {
    for (const [farmerId, option] of Object.entries(deliveryByFarm)) {
      const draft = fulfillmentByFarm[farmerId];
      if (draft?.method !== 'delivery') continue;
      const pods = option.pods ?? [];
      const pod = pods.find((p) => p.pod_id === draft.podId);
      if (draft.podId && !pod) setPod(farmerId, null); // left the pod, or it's paused
      else if (pod) {
        if (draft.deliverySlot && !pod.slots.some((s) => s.starts_at === draft.deliverySlot)) setDeliverySlot(farmerId, null);
      } else if (!option.available) {
        if (pods.length > 0) setPod(farmerId, pods[0].pod_id); // out of home delivery range, but a pod reaches them
        else setMethod(farmerId, 'pickup');
      } else if (draft.deliverySlot && !option.slots.some((s) => s.starts_at === draft.deliverySlot)) setDeliverySlot(farmerId, null);
    }
  }, [deliveryByFarm, fulfillmentByFarm, setMethod, setDeliverySlot, setPod]);

  useFocusEffect(
    useCallback(() => {
      loadCart();
      // For the Harvest Pass line above the total (joining elsewhere changes it).
      apiClient.get<MembershipOverview>('/membership').then(
        (res) => setPass(res.data),
        (err) => console.warn('Could not load Harvest Pass status:', err)
      );
    }, [loadCart])
  );

  const applyCartAction = useCallback(
    async (
      productId: string,
      farmerId: string,
      request: () => Promise<{ data: CartActionResponse }>,
      optimisticQuantity: number
    ) => {
      if (pendingProductId) return;
      setPendingProductId(productId);
      setCart((prev) => optimisticUpdate(prev, farmerId, productId, optimisticQuantity));
      try {
        const res = await request();
        setCart((prev) => optimisticUpdate(prev, farmerId, productId, res.data.quantity));
      } catch (err) {
        console.warn('Cart update failed:', err);
        loadCart(); // reload from server truth on failure/conflict rather than guessing a rollback value
      } finally {
        setPendingProductId(null);
      }
    },
    [pendingProductId, loadCart]
  );

  // + and − queue up per product instead of being dropped while one is saving.
  const showQuantity = useCallback(
    (productId: string, quantity: number) =>
      setCart((prev) => {
        const farm = prev?.farms.find((f) => f.items.some((i) => i.product_id === productId));
        return farm ? optimisticUpdate(prev, farm.farmer_id, productId, quantity) : prev;
      }),
    []
  );
  const { step } = useCartStepper({
    onShow: showQuantity,
    onSettled: showQuantity,
    onError: (_productId, err) => {
      console.warn('Cart update failed:', err);
      loadCart();
    },
  });
  const handleIncrement = (productId: string, currentQty: number, available: number) => step(productId, currentQty, 1, available);
  const handleDecrement = (productId: string, currentQty: number) => step(productId, currentQty, -1);

  const handleRemove = (farmerId: string, productId: string) =>
    applyCartAction(productId, farmerId, () => apiClient.delete<CartActionResponse>(`/cart/items/${productId}`), 0);

  const readyForCheckout = useMemo(() => {
    if (!cart || cart.farms.length === 0) return false;
    return cart.farms.every((farm) => isFulfillmentReady(fulfillmentByFarm[farm.farmer_id]));
  }, [cart, fulfillmentByFarm]);

  // A pod order is charged at its farm's cutoff, so it goes through on its own.
  const podWithOthers = useMemo(
    () =>
      Boolean(cart && cart.farms.length > 1) &&
      Boolean(cart?.farms.some((f) => fulfillmentByFarm[f.farmer_id]?.method === 'delivery' && fulfillmentByFarm[f.farmer_id]?.podId)),
    [cart, fulfillmentByFarm]
  );

  const goToCheckout = (farmerIds: string[]) => {
    router.push({ pathname: '/(customer)/checkout', params: { farmerIds: JSON.stringify(farmerIds) } });
  };

  const handleCheckoutAtOnce = () => {
    if (!cart) return;
    goToCheckout(cart.farms.map((f) => f.farmer_id));
  };

  if (loading && !cart) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable style={styles.back} onPress={() => router.back()} hitSlop={12}>
          <MaterialIcons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Your Cart</Text>
        <View style={styles.back} />
      </View>

      <FlatList
        data={cart?.farms ?? []}
        keyExtractor={(farm) => farm.farmer_id}
        style={styles.list}
        contentContainerStyle={cart?.farms.length ? styles.listContent : styles.emptyContent}
        ListHeaderComponent={
          <>
            <OneTimeTip
              id="cart"
              show={Boolean(cart && cart.farms.length > 0)}
              text="Pickup is at the farm. Choose a time below, and you'll get a 4-digit code to show when it's packed."
            />
            {cart && cart.farms.length > 1 ? (
              <MultiFarmNote
                farmCount={cart.farms.length}
                deliveryCount={cart.farms.filter((f) => fulfillmentByFarm[f.farmer_id]?.method === 'delivery').length}
              />
            ) : null}
          </>
        }
        renderItem={({ item: farm }) => (
          <CartFarmSection
            group={farm}
            pendingProductId={pendingProductId}
            onIncrement={(productId) => {
              const item = farm.items.find((i) => i.product_id === productId);
              handleIncrement(productId, item?.quantity ?? 0, item?.quantity_available ?? Number.MAX_SAFE_INTEGER);
            }}
            onDecrement={(productId) => {
              const item = farm.items.find((i) => i.product_id === productId);
              handleDecrement(productId, item?.quantity ?? 0);
            }}
            onRemove={(productId) => handleRemove(farm.farmer_id, productId)}
            method={fulfillmentByFarm[farm.farmer_id]?.method ?? null}
            onSelectMethod={(method) => setMethod(farm.farmer_id, method)}
            delivery={deliveryByFarm[farm.farmer_id] ?? null}
            deliverySlot={fulfillmentByFarm[farm.farmer_id]?.deliverySlot ?? null}
            onSelectDeliverySlot={(startsAt) => setDeliverySlot(farm.farmer_id, startsAt)}
            podId={fulfillmentByFarm[farm.farmer_id]?.podId ?? null}
            onSelectPod={(podId) => setPod(farm.farmer_id, podId)}
            pickup={pickupByFarm[farm.farmer_id] ?? null}
            pickupSlot={fulfillmentByFarm[farm.farmer_id]?.pickupSlot ?? null}
            onSelectPickupSlot={(startsAt) => setPickupSlot(farm.farmer_id, startsAt)}
            readyToPlaceSeparately={(cart?.farms.length ?? 0) > 1 && isFulfillmentReady(fulfillmentByFarm[farm.farmer_id])}
            onPlaceOrderSeparately={() => goToCheckout([farm.farmer_id])}
          />
        )}
        ListEmptyComponent={
          <View style={styles.center}>
            <MaterialIcons name="shopping-basket" size={40} color={colors.textMuted} />
            <Text style={styles.emptyText}>{error ?? 'Your cart is empty. Browse nearby farms to add items.'}</Text>
          </View>
        }
      />

      {cart && cart.farms.length > 0 ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
          <CartPassNote cart={cart} pass={pass} />
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>
              {cart.item_count} item{cart.item_count === 1 ? '' : 's'} · {cart.farms.length} farm
              {cart.farms.length === 1 ? '' : 's'}
            </Text>
            <Text style={styles.totalValue}>${cart.total.toFixed(2)}</Text>
          </View>
          <Pressable
            style={[styles.checkoutButton, (!readyForCheckout || podWithOthers) && styles.checkoutButtonDisabled]}
            onPress={handleCheckoutAtOnce}
            disabled={!readyForCheckout || podWithOthers}
          >
            <Text style={styles.checkoutText}>
              {podWithOthers
                ? 'Place your pod order separately'
                : readyForCheckout
                  ? cart.farms.length > 1
                    ? 'Checkout at Once'
                    : 'Checkout'
                  : cart.farms.length > 1
                    ? 'Choose a pickup or delivery time for each farm'
                    : 'Choose a pickup or delivery time'}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

// Each farm is its own order, so buying from several means several pickups or
// delivery fees. The customer still decides.
function MultiFarmNote({ farmCount, deliveryCount }: { farmCount: number; deliveryCount: number }) {
  return (
    <View style={styles.note}>
      <MaterialIcons name="local-shipping" size={18} color={colors.primaryDark} />
      <View style={styles.noteText}>
        <Text style={styles.noteTitle}>Ordering from {farmCount} farms</Text>
        <Text style={styles.noteBody}>
          Each farm packs and sends its own order, so each one is a separate pickup or delivery, with its own delivery
          fee. Getting more from one farm can save you trips and fees.
          {deliveryCount > 1 ? ` Right now you'd pay ${deliveryCount} delivery fees.` : ''}
        </Text>
      </View>
    </View>
  );
}

function optimisticUpdate(cart: CartSummary | null, farmerId: string, productId: string, quantity: number): CartSummary | null {
  if (!cart) return cart;
  const farms = cart.farms
    .map((farm) => {
      if (farm.farmer_id !== farmerId) return farm;
      const items =
        quantity === 0
          ? farm.items.filter((i) => i.product_id !== productId)
          : farm.items.map((i) => (i.product_id === productId ? { ...i, quantity, line_total: round2(i.price * quantity) } : i));
      return { ...farm, items, subtotal: round2(items.reduce((sum, i) => sum + i.line_total, 0)) };
    })
    .filter((farm) => farm.items.length > 0);
  return {
    farms,
    total: round2(farms.reduce((sum, f) => sum + f.subtotal, 0)),
    item_count: farms.reduce((sum, f) => sum + f.items.reduce((s, i) => s + i.quantity, 0), 0),
  };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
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
  headerTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  list: { flex: 1 },
  listContent: { paddingTop: spacing.sm, paddingBottom: spacing.xl },
  emptyContent: { flexGrow: 1 },
  note: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xs,
    padding: spacing.md,
    backgroundColor: colors.tint,
    borderRadius: radius.md,
  },
  noteText: { flex: 1 },
  noteTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  noteBody: { fontSize: 13, lineHeight: 19, color: colors.text, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  emptyText: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  footer: {
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  totalLabel: { fontSize: 13, color: colors.textMuted },
  totalValue: { fontSize: 20, fontWeight: '700', color: colors.text },
  checkoutButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
  },
  checkoutButtonDisabled: { opacity: 0.4 },
  checkoutText: { color: colors.white, fontSize: 15, fontWeight: '700' },
});
