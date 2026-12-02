import { Tabs } from 'expo-router';
import { HapticTab } from '../../../components/haptic-tab';
import { IconSymbol } from '../../../components/ui/icon-symbol';
import { colors } from '../../../constants/theme';

export default function CustomerTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <IconSymbol name="house.fill" color={color} size={size} />,
        }}
      />
      {/* "Savings", not "Dashboard" (UX pass 2026-12-01): what a shopper has
          saved, and the ways to save more (Harvest Pass, group deals, pods). */}
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Savings',
          tabBarIcon: ({ color, size }) => <IconSymbol name="dollarsign.circle.fill" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarIcon: ({ color, size }) => <IconSymbol name="bag.fill" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color, size }) => <IconSymbol name="person.fill" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
