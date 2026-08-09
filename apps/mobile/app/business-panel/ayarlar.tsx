import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { api } from '@/services/api';
import { fontSize, fontWeight, radius, spacing, type ThemeColors } from '@/constants/theme';
import { useTheme, type ThemePreference } from '@/providers/ThemeProvider';
import { getAppLocale, setAppLocale, type AppLocale } from '@/i18n';

const SETTINGS = [
  ['scissors', 'servicesTitle', 'servicesSubtitle', '/business-panel/services', '#0c8a5c'],
  ['clock', 'hoursTitle', 'hoursSubtitle', '/business-panel/settings', '#10b981'],
  ['users', 'staffTitle', 'staffSubtitle', '/business-panel/staff', '#f59e0b'],
  ['briefcase', 'profileTitle', 'profileSubtitle', '/business-panel/profile', '#3b82f6'],
] as const;

function Choice<T extends string>({ value, selected, label, onPress, colors }: { value: T; selected: T; label: string; onPress: (value: T) => void; colors: ThemeColors }) {
  const active = value === selected;
  return <TouchableOpacity onPress={() => onPress(value)} style={[styles.choice, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primaryLight : colors.surfaceContainerLow }]}><Text style={{ color: active ? colors.primary : colors.textSecondary, fontWeight: fontWeight.semibold }}>{label}</Text></TouchableOpacity>;
}

export default function AyarlarScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { t } = useTranslation(['common', 'business']);
  const { colors, preference, setPreference } = useTheme();
  const themed = useMemo(() => createStyles(colors), [colors]);
  const { businessId, staffId, staffProfile } = useOwnedBusiness();
  const [locale, setLocale] = useState<AppLocale>(getAppLocale());
  const [autoConfirm, setAutoConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (staffProfile?.autoConfirmAppointments !== undefined) setAutoConfirm(staffProfile.autoConfirmAppointments); }, [staffProfile?.autoConfirmAppointments]);

  const changeLocale = (next: AppLocale) => { setLocale(next); void setAppLocale(next); };
  const handleToggleAutoConfirm = async (next: boolean) => {
    if (!businessId || !staffId) return;
    setAutoConfirm(next); setSaving(true);
    try {
      await api.patch(`/api/businesses/${businessId}/staff/${staffId}/auto-confirm`, { autoConfirmAppointments: next });
      await qc.invalidateQueries({ queryKey: ['business-staff-me', businessId] });
    } catch {
      setAutoConfirm(!next); Toast.show({ type: 'error', text1: 'Güncelleme başarısız' });
    } finally { setSaving(false); }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[themed.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()}><Feather name="arrow-left" size={22} color={colors.textPrimary} /></TouchableOpacity>
        <Text style={themed.headerTitle}>{t('common:settings')}</Text><View style={{ width: 22 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={themed.section}>{t('common:theme')}</Text>
        <View style={themed.preferenceCard}><View style={styles.choices}>
          {(['system', 'light', 'dark'] as ThemePreference[]).map((value) => <Choice key={value} value={value} selected={preference} label={t(`common:${value}`)} onPress={(next) => void setPreference(next)} colors={colors} />)}
        </View></View>

        <Text style={themed.section}>{t('common:language')}</Text>
        <View style={themed.preferenceCard}><View style={styles.choices}>
          <Choice value="tr" selected={locale} label={t('common:turkish')} onPress={changeLocale} colors={colors} />
          <Choice value="en" selected={locale} label={t('common:english')} onPress={changeLocale} colors={colors} />
        </View></View>

        <View style={themed.autoCard}>
          <View style={styles.autoRow}><View style={[styles.icon, { backgroundColor: colors.primary }]}><Feather name="zap" size={18} color={colors.onPrimary} /></View>
            <View style={{ flex: 1 }}><Text style={themed.title}>{t('business:autoConfirmTitle')}</Text><Text style={themed.subtitle}>{t(autoConfirm ? 'business:autoConfirmOn' : 'business:autoConfirmOff')}</Text></View>
            <Switch value={autoConfirm} onValueChange={handleToggleAutoConfirm} disabled={saving || !businessId || !staffId} trackColor={{ false: colors.border, true: colors.primaryLight }} thumbColor={autoConfirm ? colors.primary : colors.outline} />
          </View>
        </View>

        <Text style={themed.section}>{t('common:businessSettings')}</Text>
        <View style={themed.card}>{SETTINGS.map(([icon, title, subtitle, href, tint], index) => <View key={title}>
          <TouchableOpacity style={styles.row} onPress={() => router.push(href as never)}><View style={[styles.icon, { backgroundColor: `${tint}22` }]}><Feather name={icon} size={20} color={tint} /></View><View style={{ flex: 1 }}><Text style={themed.title}>{t(`business:${title}`)}</Text><Text style={themed.subtitle}>{t(`business:${subtitle}`)}</Text></View><Feather name="chevron-right" size={18} color={colors.textTertiary} /></TouchableOpacity>
          {index < SETTINGS.length - 1 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
        </View>)}</View>
        <Text style={[themed.subtitle, styles.version]}>Randvy v0.1.0</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 }, content: { padding: spacing[4], paddingBottom: 60 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  choice: { minHeight: 40, justifyContent: 'center', borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing[4] },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] }, icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', padding: spacing[4], gap: spacing[3] }, divider: { height: StyleSheet.hairlineWidth, marginLeft: 72 }, version: { textAlign: 'center', marginTop: spacing[6] },
});
function createStyles(colors: ThemeColors) { return StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingBottom: spacing[3], backgroundColor: colors.surfaceContainerLowest, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  headerTitle: { color: colors.textPrimary, fontSize: fontSize.lg, fontWeight: fontWeight.bold }, section: { color: colors.textTertiary, fontSize: fontSize.xs, fontWeight: fontWeight.semibold, letterSpacing: 1, marginTop: spacing[4], marginBottom: spacing[2] },
  preferenceCard: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: spacing[3] },
  autoCard: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: spacing[4], marginTop: spacing[4] },
  card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  title: { color: colors.textPrimary, fontSize: fontSize.md, fontWeight: fontWeight.semibold }, subtitle: { color: colors.textSecondary, fontSize: fontSize.xs, marginTop: 2 },
}); }
