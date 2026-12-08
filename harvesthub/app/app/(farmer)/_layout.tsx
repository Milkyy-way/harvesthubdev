import { Stack } from 'expo-router';

// (tabs) is the farmer app; application is the signup application (and,
// for a rejected farmer, the fix-and-resubmit form); product/[id] is the
// product editor ('new' to add); deals (group deals) open from Products; earnings (and its transactions and
// order statements), deliveries (and a run, and
// delivery settings), promo-codes, farm-profile, documents and ratings open from
// Home/Account, as do notifications, legal and delete-account. Which one a farmer may be on is decided
// by lib/routeGuard.ts, not here. learn/[topic] is How group deals and pods
// work (2026-12-05).
export default function FarmerLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="application" />
      <Stack.Screen name="product/[id]" />
      <Stack.Screen name="my-products" />
      <Stack.Screen name="deals/index" />
      <Stack.Screen name="deals/new" />
      <Stack.Screen name="deals/[id]" />
      <Stack.Screen name="earnings" />
      <Stack.Screen name="transactions" />
      <Stack.Screen name="statement/[id]" />
      <Stack.Screen name="deliveries" />
      <Stack.Screen name="delivery-run/[id]" />
      <Stack.Screen name="delivery-settings" />
      <Stack.Screen name="pickup-settings" />
      <Stack.Screen name="promo-codes" />
      <Stack.Screen name="farm-profile" />
      <Stack.Screen name="documents" />
      <Stack.Screen name="ratings" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="legal" />
      <Stack.Screen name="delete-account" />
      <Stack.Screen name="learn/[topic]" />
    </Stack>
  );
}
