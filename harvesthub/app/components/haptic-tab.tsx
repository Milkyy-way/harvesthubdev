import { BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import * as Haptics from 'expo-haptics';
import { useTourTarget } from '../lib/tourTargets';

// A tab button with a soft tap on iOS, that the guided tour can point at
// (2026-12-05): it registers itself as "tab:<route name>" so the tour
// measures the real button. Use it as
//   tabBarButton: (props) => <TourTabButton name={route.name} {...props} />
export function TourTabButton({ name, ...props }: BottomTabBarButtonProps & { name: string }) {
  const ref = useTourTarget(`tab:${name}`);
  return (
    <PlatformPressable
      {...props}
      ref={ref}
      collapsable={false}
      onPressIn={(ev) => {
        if (process.env.EXPO_OS === 'ios') {
          // Add a soft haptic feedback when pressing down on the tabs.
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        props.onPressIn?.(ev);
      }}
    />
  );
}
