import { View, Text, Pressable, StyleSheet } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../../constants/theme';
import type { AttentionItem, AttentionTone } from '../../../types/farmer';

type Icon = React.ComponentProps<typeof MaterialIcons>['name'];

// How urgent, shown by an icon and a word as well as the color, so it never
// rests on color alone.
const TONES: Record<AttentionTone, { icon: Icon; color: string; word: string }> = {
  urgent: { icon: 'priority-high', color: colors.danger, word: 'Now' },
  warn: { icon: 'schedule', color: colors.accent, word: 'Soon' },
  info: { icon: 'info-outline', color: colors.primary, word: 'FYI' },
};

type Props = {
  items: AttentionItem[];
  onOpen: (item: AttentionItem) => void;
};

// "Needs you now" on the farmer's Home (2026-11-28): the server sorts it,
// most urgent first (orders about to become cancellable, sold-out products,
// today's delivery, deals closing).
export function AttentionList({ items, onOpen }: Props) {
  if (items.length === 0) {
    return (
      <View style={styles.calm}>
        <MaterialIcons name="check-circle-outline" size={22} color={colors.primary} />
        <View style={styles.flex1}>
          <Text style={styles.calmTitle}>You&apos;re all caught up</Text>
          <Text style={styles.calmBody}>New orders, and anything else that needs you, show up here.</Text>
        </View>
      </View>
    );
  }
  return (
    <View>
      {items.map((item, index) => {
        const tone = TONES[item.tone];
        return (
          <Pressable
            key={`${item.title}-${index}`}
            style={({ pressed }) => [styles.row, index > 0 && styles.rowBorder, pressed && styles.pressed]}
            onPress={() => onOpen(item)}
            accessibilityRole="button"
            accessibilityLabel={`${tone.word}: ${item.title}. ${item.body}`}
          >
            <View style={[styles.icon, { backgroundColor: `${tone.color}22` }]}>
              <MaterialIcons name={tone.icon} size={18} color={tone.color === colors.accent ? colors.primaryDark : tone.color} />
            </View>
            <View style={styles.flex1}>
              <View style={styles.titleRow}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.tone !== 'info' ? (
                  <Text style={[styles.word, { color: item.tone === 'urgent' ? colors.danger : colors.primaryDark }]}>{tone.word}</Text>
                ) : null}
              </View>
              <Text style={styles.body}>{item.body}</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md - 2 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  word: { fontSize: 11.5, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  body: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },
  calm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.tint,
  },
  calmTitle: { fontSize: 15, fontWeight: '700', color: colors.primaryDark },
  calmBody: { fontSize: 13, lineHeight: 18, color: colors.text, marginTop: 2 },
});
