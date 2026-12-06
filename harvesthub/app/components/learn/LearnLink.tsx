import { Pressable, Text, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing } from '../../constants/theme';

// A small "How it works" link to a learn page (2026-12-05).
export function LearnLink({ label, href, style }: { label: string; href: string; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push(href as Href)}
      hitSlop={8}
      accessibilityRole="link"
      style={({ pressed }) => [styles.row, pressed && styles.pressed, style]}
    >
      <MaterialIcons name="help-outline" size={17} color={colors.primary} />
      <Text style={styles.text}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', paddingVertical: spacing.xs },
  pressed: { opacity: 0.6 },
  text: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
