import type { OrderStatus } from '../types/orders';
import type { FarmerOrderView } from '../types/farmer';

// Which list the Orders tab should open on next, when another screen sends the
// customer there (the Dashboard and Account order tiles). Read once, on the
// tab's next focus, so it never overrides a list the customer picked
// themselves afterwards.
let requested: OrderStatus | null = null;

export function requestOrdersTab(tab: OrderStatus) {
  requested = tab;
}

export function takeOrdersTabRequest(): OrderStatus | null {
  const tab = requested;
  requested = null;
  return tab;
}

// The same for the farmer's Orders tab: Home's "Needs you now" opens the list
// it's about (orders to pack, pickups waiting).
let farmerRequested: FarmerOrderView | null = null;

export function requestFarmerOrdersView(view: FarmerOrderView) {
  farmerRequested = view;
}

export function takeFarmerOrdersViewRequest(): FarmerOrderView | null {
  const view = farmerRequested;
  farmerRequested = null;
  return view;
}
