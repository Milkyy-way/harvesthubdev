import { Tabs } from 'expo-router';
import { TourTabButton } from '../../../components/haptic-tab';
import { IconSymbol } from '../../../components/ui/icon-symbol';
import { TourProvider } from '../../../components/tour/Tour';
import { useAuth } from '../../../contexts/AuthContext';
import { colors } from '../../../constants/theme';

// Same tab structure/styling as the customer app. Dashboard (the money,
// 2026-11-28), Products and Orders stay visible before approval but show a
// lock icon (and a locked screen) until profiles.status is 'active' — Home
// and Account are always open. The farm's first-start tour (2026-12-05) lives
// here so it can point at each tab button.
export default function FarmerTabsLayout() {
  const { profile } = useAuth();
  const approved = profile?.status === 'active';

  return (
    <TourProvider>
      <Tabs
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarButton: (props) => <TourTabButton name={route.name} {...props} />,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
        })}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color, size }) => <IconSymbol name="house.fill" color={color} size={size} />,
          }}
        />
        <Tabs.Screen
          name="dashboard"
          options={{
            title: 'Dashboard',
            tabBarIcon: ({ color, size }) => <IconSymbol name={approved ? 'chart.bar.fill' : 'lock.fill'} color={color} size={size} />,
          }}
        />
        <Tabs.Screen
          name="products"
          options={{
            title: 'Products',
            tabBarIcon: ({ color, size }) => <IconSymbol name={approved ? 'leaf.fill' : 'lock.fill'} color={color} size={size} />,
          }}
        />
        <Tabs.Screen
          name="orders"
          options={{
            title: 'Orders',
            tabBarIcon: ({ color, size }) => (
              <IconSymbol name={approved ? 'list.bullet.rectangle.fill' : 'lock.fill'} color={color} size={size} />
            ),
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
    </TourProvider>
  );
}
