import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../../../contexts/AuthContext';
import { colors, spacing, radius, fonts } from '../../../constants/theme';
import { HeroShell } from '../../../components/customer/HeroShell';
import { LockedTabNotice } from '../../../components/farmer/TabNotice';

// The Products tab (owner, 2026-12-08): two big buttons, so the farm picks
// what it wants to do. "Add Product" opens its products (my-products.tsx),
// where it adds new ones; "Start Group Deal" opens its group deals. The
// group deals box that sat above the product list is gone. Locked until the
// farmer is approved.
export default function FarmerProducts() {
  const { profile } = useAuth();
  const router = useRouter();
  const approved = profile?.status === 'active';

  return (
    <View style={styles.container}>
      <HeroShell headline="Products" subheadline="What customers can buy from your farm." />
      {approved ? (
        <View style={styles.choices}>
          <BigButton
            icon="add-box"
            title="Add Product"
            body="See your products, change their stock and prices, or add a new one."
            onPress={() => router.push('/(farmer)/my-products' as Href)}
            primary
          />
          <BigButton
            icon="groups"
            title="Start Group Deal"
            body="Offer a lower price when enough customers buy together."
            onPress={() => router.push('/(farmer)/deals' as Href)}
          />
        </View>
      ) : (
        <LockedTabNotice status={profile?.status} feature="Products" />
      )}
    </View>
  );
}

function BigButton({
  icon,
  title,
  body,
  onPress,
  primary = false,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  title: string;
  body: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.big, primary ? styles.bigPrimary : styles.bigSecondary, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={body}
    >
      <View style={[styles.icon, primary ? styles.iconPrimary : styles.iconSecondary]}>
        <MaterialIcons name={icon} size={30} color={primary ? colors.white : colors.primary} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, primary && styles.onPrimary]}>{title}</Text>
        <Text style={[styles.body, primary && styles.onPrimary]}>{body}</Text>
      </View>
      <MaterialIcons name="chevron-right" size={26} color={primary ? colors.white : colors.primaryDark} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  choices: { paddingHorizontal: spacing.lg, gap: spacing.md, marginTop: spacing.sm },
  big: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    minHeight: 120,
  },
  bigPrimary: { backgroundColor: colors.primary },
  bigSecondary: { backgroundColor: colors.tint },
  pressed: { opacity: 0.85 },
  icon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  iconPrimary: { backgroundColor: 'rgba(255,255,255,0.18)' },
  iconSecondary: { backgroundColor: colors.background },
  text: { flex: 1 },
  title: { fontFamily: fonts.headlineBold, fontSize: 21, color: colors.primaryDark },
  body: { fontSize: 13.5, lineHeight: 19, color: colors.text, marginTop: 3 },
  onPrimary: { color: colors.white },
});
