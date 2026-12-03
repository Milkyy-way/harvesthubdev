import { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { hasSeen, markSeen } from '../../lib/firstRun';

// One line of help at a confusing moment, shown once (2026-12-02): the first
// cart, the first order, the first group deal. "Got it" hides it for good.
export function OneTimeTip({ id, text, show = true }: { id: string; text: string; show?: boolean }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    if (!show) return;
    hasSeen(`tip_${id}`, userId).then((seen) => {
      if (active && !seen) setVisible(true);
    });
    return () => {
      active = false;
    };
  }, [id, userId, show]);

  if (!visible || !show) return null;

  const dismiss = () => {
    setVisible(false);
    markSeen(`tip_${id}`, userId);
  };

  return (
    <View style={styles.tip} accessibilityRole="summary">
      <MaterialIcons name="lightbulb-outline" size={18} color={colors.primaryDark} />
      <Text style={styles.text}>{text}</Text>
      <Pressable onPress={dismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel="Got it">
        <Text style={styles.ok}>Got it</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  tip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: colors.tint,
    marginBottom: spacing.sm,
  },
  text: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.primaryDark },
  ok: { fontSize: 13, fontWeight: '700', color: colors.primary },
});
