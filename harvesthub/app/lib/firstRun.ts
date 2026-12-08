import * as SecureStore from 'expo-secure-store';

// "Has this customer seen it yet?" for first-start help (2026-12-02): the Home
// tour, one-time tips, the Get started checklist. Kept on the phone, per
// account. A phone that can't store it just shows the help again — harmless.

const memory = new Map<string, boolean>();

const keyOf = (name: string, userId: string) => `hh_seen_${name}_${userId}`.replace(/[^A-Za-z0-9._-]/g, '_');

export async function hasSeen(name: string, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return true; // nobody signed in: nothing to show
  const key = keyOf(name, userId);
  if (memory.has(key)) return memory.get(key)!;
  try {
    const seen = (await SecureStore.getItemAsync(key)) === '1';
    memory.set(key, seen);
    return seen;
  } catch {
    return false;
  }
}

export async function markSeen(name: string, userId: string | null | undefined): Promise<void> {
  if (!userId) return;
  const key = keyOf(name, userId);
  memory.set(key, true);
  try {
    await SecureStore.setItemAsync(key, '1');
  } catch {
    // Not stored: it shows again next time.
  }
}

// Help that comes back now and then (2026-12-06), like the Harvest Pass
// popup: when it was last shown on this phone, per account.
const lastKeyOf = (name: string, userId: string) => `hh_last_${name}_${userId}`.replace(/[^A-Za-z0-9._-]/g, '_');

/** Shown on this phone, to this account, within the last `withinMs`? */
export async function shownWithin(name: string, userId: string | null | undefined, withinMs: number): Promise<boolean> {
  if (!userId) return true; // nobody signed in: nothing to show
  try {
    const at = Number(await SecureStore.getItemAsync(lastKeyOf(name, userId)));
    return at > 0 && Date.now() - at < withinMs;
  } catch {
    return false;
  }
}

export async function markShownNow(name: string, userId: string | null | undefined): Promise<void> {
  if (!userId) return;
  try {
    await SecureStore.setItemAsync(lastKeyOf(name, userId), String(Date.now()));
  } catch {
    // Not stored: it may show again sooner.
  }
}

export async function forget(name: string, userId: string | null | undefined): Promise<void> {
  if (!userId) return;
  const key = keyOf(name, userId);
  memory.set(key, false);
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Nothing to forget.
  }
}
