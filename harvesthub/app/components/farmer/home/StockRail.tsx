import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../../constants/theme';
import type { StockItem } from '../../../types/farmer';

type Props = {
  items: StockItem[];
  onOpen: (item: StockItem) => void;
  onAdd: () => void;
};

// The farm's products as a row across Home (2026-11-28), sold out and
// running low first. Each says how many are left in words, with a bar for
// how full it is against the farmer's last stock number: red and "Sold out",
// amber and "Running low", green otherwise.
export function StockRail({ items, onOpen, onAdd }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
      {items.map((item) => (
        <Tile key={item.id} item={item} onPress={() => onOpen(item)} />
      ))}
      <Pressable style={({ pressed }) => [styles.tile, pressed && styles.pressed]} onPress={onAdd} accessibilityRole="button" accessibilityLabel="Add a product">
        <View style={[styles.photo, styles.addPhoto]}>
          <MaterialIcons name="add" size={30} color={colors.primary} />
        </View>
        <Text style={styles.name}>Add product</Text>
      </Pressable>
    </ScrollView>
  );
}

function Tile({ item, onPress }: { item: StockItem; onPress: () => void }) {
  const out = item.level === 'out';
  const low = item.level === 'low';
  const barColor = out ? colors.danger : low ? colors.accent : colors.primary;
  const status = !item.is_active ? 'Hidden' : out ? 'Sold out' : low ? `Running low · ${item.quantity} left` : `${item.quantity} left`;
  return (
    <Pressable
      style={({ pressed }) => [styles.tile, !item.is_active && styles.hidden, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${status}${item.stocked_to ? ` of ${item.stocked_to}` : ''}`}
    >
      <View>
        {item.image_url ? (
          <Image source={{ uri: item.image_url }} style={styles.photo} contentFit="cover" />
        ) : (
          <View style={[styles.photo, styles.photoEmpty]}>
            <MaterialIcons name="eco" size={26} color={colors.textMuted} />
          </View>
        )}
        {item.is_active && (out || low) ? (
          <View style={[styles.flag, { backgroundColor: out ? colors.danger : colors.accent }]}>
            <MaterialIcons name={out ? 'remove-shopping-cart' : 'warning-amber'} size={13} color={out ? colors.white : colors.primaryDark} />
            <Text style={[styles.flagText, { color: out ? colors.white : colors.primaryDark }]}>{out ? 'Sold out' : 'Low'}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.name} numberOfLines={1}>
        {item.name}
      </Text>
      <Text style={[styles.status, out && item.is_active && styles.statusOut]} numberOfLines={1}>
        {status}
      </Text>
      {item.is_active ? (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.max(out ? 0 : 6, Math.round(item.fill * 100))}%`, backgroundColor: barColor }]} />
        </View>
      ) : null}
    </Pressable>
  );
}

const TILE = 128;

const styles = StyleSheet.create({
  rail: { gap: spacing.md - 4, paddingRight: spacing.lg },
  tile: { width: TILE },
  hidden: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  photo: { width: TILE, height: 96, borderRadius: radius.md, backgroundColor: colors.tint },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  addPhoto: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary },
  flag: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  flagText: { fontSize: 11, fontWeight: '800' },
  name: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.xs + 2 },
  status: { fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  statusOut: { color: colors.danger, fontWeight: '700' },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: 6, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
});
