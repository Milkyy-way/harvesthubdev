import { useCallback, useState } from 'react';
import { View, Text, FlatList, Pressable, RefreshControl, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient } from '../../lib/apiClient';
import { colors, spacing, radius, fonts } from '../../constants/theme';
import { LockedTabNotice, TabNotice } from '../../components/farmer/TabNotice';
import type { FarmerProduct } from '../../types/farmer';

// The farmer's own products (Farmer F2), visible ones first, hidden ones
// after. Opened from "Add Product" on the Products tab (2026-12-08), which now
// offers that or a group deal, and from Home. Locked until the farmer is
// approved (the backend refuses too).
export default function MyProducts() {
  const { profile } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const approved = profile?.status === 'active';

  const [products, setProducts] = useState<FarmerProduct[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get<FarmerProduct[]>('/farmers/me/products');
      setProducts(res.data);
      setError(null);
    } catch (err) {
      console.warn('Could not load products:', err);
      setError("Couldn't load your products. Pull down to try again.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Refetched on focus — the editor screen changes this list.
  useFocusEffect(
    useCallback(() => {
      if (approved) load();
    }, [approved, load])
  );

  const openEditor = (id: string) => router.push({ pathname: '/(farmer)/product/[id]', params: { id } });

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
      <Pressable style={styles.back} onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
        <MaterialIcons name="arrow-back" size={22} color={colors.text} />
      </Pressable>
      <Text style={styles.headerTitle}>Your products</Text>
      <View style={styles.back} />
    </View>
  );

  if (!approved) {
    return (
      <View style={styles.container}>
        {header}
        <LockedTabNotice status={profile?.status} feature="Products" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={products ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerWrap}>
            <Pressable
              style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
              onPress={() => openEditor('new')}
              accessibilityRole="button"
            >
              <MaterialIcons name="add" size={20} color={colors.white} />
              <Text style={styles.addButtonText}>Add product</Text>
            </Pressable>
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={
          products === null ? (
            <ActivityIndicator style={styles.loading} color={colors.primary} />
          ) : (
            <View style={styles.empty}>
              <TabNotice
                icon="eco"
                title="Add your first product"
                body="List what you're selling — price, unit, how many you have, and a photo. Customers see it on your farm page right away."
              />
            </View>
          )
        }
        renderItem={({ item }) => <ProductRow product={item} onPress={() => openEditor(item.id)} />}
      />
    </View>
  );
}

function ProductRow({ product, onPress }: { product: FarmerProduct; onPress: () => void }) {
  // The server's level (2026-11-28): running low at 20% of the farmer's last
  // stock number, the same as Home and the stock alerts.
  const level = product.stock_level ?? (product.quantity_available === 0 ? 'out' : 'ok');
  const outOfStock = level === 'out';
  const lowStock = level === 'low';
  return (
    <Pressable style={({ pressed }) => [styles.row, pressed && styles.pressed, !product.is_active && styles.rowHidden]} onPress={onPress}>
      {product.image_url ? (
        <Image source={{ uri: product.image_url }} style={styles.photo} contentFit="cover" />
      ) : (
        <View style={[styles.photo, styles.photoEmpty]}>
          <MaterialIcons name="photo-camera" size={20} color={colors.textMuted} />
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>
          {product.name}
        </Text>
        <Text style={styles.price}>
          ${product.price.toFixed(2)} / {product.unit}
          <Text style={styles.category}>  ·  {product.category_name}</Text>
        </Text>
        <View style={styles.badges}>
          {!product.is_active ? <Badge label="Hidden" color={colors.textMuted} /> : null}
          {outOfStock ? (
            <Badge label="Sold out" color={colors.danger} />
          ) : (
            <Badge
              label={lowStock ? `Running low · ${product.quantity_available} left` : `${product.quantity_available} in stock`}
              color={lowStock ? colors.accent : colors.primary}
              textColor={lowStock ? colors.primaryDark : undefined}
            />
          )}
        </View>
      </View>
      <MaterialIcons name="chevron-right" size={22} color={colors.textMuted} />
    </Pressable>
  );
}

function Badge({ label, color, textColor }: { label: string; color: string; textColor?: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: `${color}${textColor ? '33' : '1A'}` }]}>
      <Text style={[styles.badgeText, { color: textColor ?? color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  listContent: { paddingBottom: spacing.xl },
  headerWrap: { marginBottom: spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: fonts.headline, fontSize: 17, color: colors.text },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 13,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
  },
  addButtonText: { color: colors.white, fontWeight: '700', fontSize: 15 },
  error: { color: colors.danger, fontSize: 13, marginHorizontal: spacing.lg, marginTop: spacing.md },
  loading: { marginTop: spacing.xl },
  empty: { minHeight: 320 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowHidden: { opacity: 0.6 },
  pressed: { opacity: 0.75 },
  photo: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.tint },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  name: { fontFamily: fonts.headline, fontSize: 16, color: colors.text },
  price: { fontSize: 13.5, fontWeight: '600', color: colors.text, marginTop: 2 },
  category: { fontWeight: '400', color: colors.textMuted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  badge: { borderRadius: radius.pill, paddingVertical: 2, paddingHorizontal: 8 },
  badgeText: { fontSize: 11, fontWeight: '700' },
});
