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
