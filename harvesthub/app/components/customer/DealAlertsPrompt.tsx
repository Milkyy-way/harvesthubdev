import { useCallback, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { colors, spacing, radius } from '../../constants/theme';
import { apiClient } from '../../lib/apiClient';
import { registerForPushNotifications } from '../../lib/pushNotifications';
import type { NotificationSettings } from '../../types/notifications';

// "Hear about group deals near you?" (2026-12-02). Apple only allows
// promotional pushes to people who said yes in the app, so this asks plainly,
// once: either answer is saved, and Settings > Notifications can change it.
export function DealAlertsPrompt() {
  const [asked, setAsked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'on' | 'off' | null>(null);

  useFocusEffect(
    useCallback(() => {
      apiClient.get<NotificationSettings>('/notifications/settings').then(
        (res) => setAsked(Boolean(res.data.deal_alerts_asked)),
        () => setAsked(true) // couldn't tell: don't nag
      );
    }, [])
  );

  const answer = async (on: boolean) => {
    setBusy(true);
    try {
      await apiClient.put('/notifications/settings', { deal_alerts: on });
      if (on) await registerForPushNotifications().catch(() => undefined);
      setDone(on ? 'on' : 'off');
    } catch (err) {
      console.warn('Could not save the deal alerts answer:', err);
    } finally {
      setBusy(false);
    }
  };

  if (done === 'on') {
    return (
      <View style={styles.card}>
        <MaterialIcons name="notifications-active" size={20} color={colors.primaryDark} />
        <Text style={styles.doneText}>You&apos;ll hear when a farm near you starts a group deal.</Text>
      </View>
    );
  }
  if (asked !== false || done) return null;

  return (
    <View style={styles.card}>
      <MaterialIcons name="notifications-none" size={22} color={colors.primaryDark} />
      <View style={styles.text}>
        <Text style={styles.title}>Hear about group deals near you?</Text>
        <Text style={styles.body}>
          We&apos;ll tell you when a farm within 15 miles starts one. At most one alert a day, and you can turn it off in
          Settings.
        </Text>
        <View style={styles.actions}>
          <Pressable style={[styles.yes, busy && styles.disabled]} onPress={() => answer(true)} disabled={busy} accessibilityRole="button">
            {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.yesText}>Turn on</Text>}
          </Pressable>
          <Pressable style={styles.no} onPress={() => answer(false)} disabled={busy} accessibilityRole="button">
            <Text style={styles.noText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.tint,
    marginBottom: spacing.md,
  },
  text: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  body: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  yes: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 18, minWidth: 96, alignItems: 'center' },
  yesText: { color: colors.white, fontSize: 13.5, fontWeight: '700' },
  no: { paddingVertical: 9 },
  noText: { color: colors.textMuted, fontSize: 13.5, fontWeight: '700' },
  doneText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.primaryDark },
  disabled: { opacity: 0.6 },
});
