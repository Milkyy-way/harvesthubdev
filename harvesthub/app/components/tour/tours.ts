import type { Href } from 'expo-router';
import type { TourStep } from './Tour';

// What the first-start tours say (2026-12-05). The owner's aim: teach new
// customers about group deals and neighborhood pods, not just the basics, and
// give new farms a tour of their own. HarvestHub is about organic food from
// local farms, so the customer tour starts there.

const SAVINGS: Href = '/(customer)/(tabs)/dashboard';

export const CUSTOMER_TOUR: TourStep[] = [
  {
    target: 'home:search',
    screen: '/(customer)/(tabs)',
    title: 'Find organic food near you',
    body: 'Search for what you need, like eggs or kale, or for a farm by its name. Everything here comes from local farms.',
  },
  {
    target: 'tab:dashboard',
    title: 'Savings',
    body: 'What you save by buying straight from farms, and three ways to save more. Let’s take a look.',
  },
  {
    target: 'savings:deals',
    screen: SAVINGS,
    demo: 'deal',
    title: 'Group deals',
    body: 'Farms lower the price when enough customers buy together. Joining is free and you only pay if the deal happens. You can change your mind until the minimum joins.',
  },
  {
    target: 'savings:pods',
    screen: SAVINGS,
    demo: 'pod',
    title: 'Neighborhood pods',
    body: 'Neighbors share one drop point and one delivery day. Everyone orders and pays on their own, and the delivery fee is split between those who order.',
  },
  {
    target: 'savings:pass',
    screen: SAVINGS,
    title: 'Harvest Pass',
    body: 'Your key to the savings: group deals a day early, starting or joining a pod, and no service fee on bigger orders. New customers get the first month free.',
  },
];

export function farmerTour(withChecklist: boolean): TourStep[] {
  const steps: TourStep[] = [
    {
      target: 'tab:index',
      screen: '/(farmer)/(tabs)',
      title: 'Home',
      body: 'Your farm’s day at a glance: what needs you now, deliveries, stock and group deals.',
    },
    {
      target: 'tab:dashboard',
      title: 'Dashboard',
      body: 'Your money: sales, what HarvestHub sends you each week, and monthly statements.',
    },
    {
      target: 'tab:products',
      title: 'Products',
      body: 'Add what you grow, with a photo, a price and how many you have, or start a group deal. Customers nearby can order right away.',
    },
    {
      target: 'tab:orders',
      title: 'Orders',
      body: 'New orders arrive here. Pack them, mark them ready, and hand them over when the customer shows their code.',
    },
    {
      target: 'tab:account',
      title: 'Account',
      body: 'Your farm profile, pickup hours, delivery settings and promo codes.',
    },
  ];
  if (withChecklist) {
    steps.push({
      target: 'farmer:setup',
      title: 'Get your farm ready',
      body: 'A few things to do before your first order. Each one ticks itself off when it’s done. Group deals and pods are optional ways to sell more.',
    });
  }
  return steps;
}
