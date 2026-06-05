import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getSecureItem, setSecureItem } from '@/utils/secure-storage';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

const STORAGE_KEY = 'randvy_notif_prefs';

interface Prefs {
  reminders: boolean;
  campaigns: boolean;
  email: boolean;
}
const DEFAULT_PREFS: Prefs = { reminders: true, campaigns: true, email: false };

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);

  useEffect(() => {
    void (async () => {
      const raw = await getSecureItem(STORAGE_KEY);
      if (raw) {
        try {
          setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(raw) });
        } catch {
          /* yoksay */
        }
      }
    })();
  }, []);

  const toggle = (key: keyof Prefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    void setSecureItem(STORAGE_KEY, JSON.stringify(next));
  };

  const rows: { key: keyof Prefs; icon: keyof typeof Feather.glyphMap; label: string; sub: string }[] = [
    { key: 'reminders', icon: 'bell', label: 'Randevu Hatırlatmaları', sub: 'Randevundan önce bildirim al' },
    { key: 'campaigns', icon: 'tag', label: 'Kampanyalar', sub: 'Fırsat ve indirim bildirimleri' },
    { key: 'email', icon: 'mail', label: 'E-posta Bildirimleri', sub: 'Önemli güncellemeler e-postayla' },
  ];

  return (
    <View style={[s.wrap, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.title}>Bildirim Ayarları</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={s.body}>
        <View style={s.card}>
          {rows.map((r, i) => (
            <View key={r.key}>
              <View style={s.row}>
                <View style={[s.rowIcon, { backgroundColor: colors.primary + '15' }]}>
                  <Feather name={r.icon} size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowLabel}>{r.label}</Text>
                  <Text style={s.rowSub}>{r.sub}</Text>
                </View>
                <Switch
                  value={prefs[r.key]}
                  onValueChange={() => toggle(r.key)}
                  trackColor={{ true: colors.primary, false: colors.border }}
                  thumbColor={colors.white}
                />
              </View>
              {i < rows.length - 1 && <View style={s.divider} />}
            </View>
          ))}
        </View>
        <Text style={s.note}>Tercihlerin bu cihazda saklanır.</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing[4], paddingVertical: spacing[3],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },
  body: { padding: spacing[4], paddingTop: spacing[2] },
  card: {
    backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border + '40',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3] },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  rowSub: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border + '30', marginLeft: 60 },
  note: { fontSize: fontSize.xs, color: colors.textTertiary, textAlign: 'center', marginTop: spacing[4] },
});
