import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { ScreenShell } from '@/components/ScreenShell';
import { Avatar, Button, Card } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

export default function ProfileScreen() {
  const { user, logout, isAuthenticated } = useAuth();

  const handleLogout = async () => {
    await logout();
    router.replace('/(tabs)');
  };

  if (!isAuthenticated || !user) {
    return (
      <ScreenShell title="Hesap">
        <Card padding="lg" style={styles.guestCard}>
          <View style={styles.guestIconWrap}>
            <Feather name="user" size={32} color={colors.primary} />
          </View>
          <Text style={styles.guestTitle}>Randevu almak için giriş yap</Text>
          <Text style={styles.guestSub}>
            İşletmeleri ve müsait saatleri giriş yapmadan keşfedebilirsin. Randevu oluşturmak için
            ücretsiz hesap açman yeterli.
          </Text>
          <Button
            title="Giriş Yap"
            variant="primary"
            fullWidth
            onPress={() => router.push('/(auth)/login')}
            style={{ marginTop: spacing[5] }}
          />
          <Button
            title="Kayıt Ol"
            variant="outline"
            fullWidth
            onPress={() => router.push('/(auth)/register')}
            style={{ marginTop: spacing[3] }}
          />
        </Card>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell title="Profil">
      <Card padding="lg" style={styles.card}>
        <View style={styles.row}>
          <Avatar
            source={user.avatarUrl}
            firstName={user.firstName}
            lastName={user.lastName}
            size="lg"
          />
          <View>
            <Text style={styles.name}>
              {user.firstName} {user.lastName}
            </Text>
            <Text style={styles.email}>{user.email}</Text>
          </View>
        </View>
      </Card>
      {user.role === 'BUSINESS_OWNER' && (
        <Button
          title="İşletmemi Yönet"
          variant="primary"
          onPress={() => router.push('/business-panel')}
          fullWidth
          style={{ marginTop: spacing[4] }}
        />
      )}
      <Button
        title="Çıkış Yap"
        variant="outline"
        onPress={handleLogout}
        fullWidth
        style={{ marginTop: spacing[4] }}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: spacing[4] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[4] },
  name: { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.textPrimary },
  email: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  guestCard: { marginTop: spacing[4], alignItems: 'center' },
  guestIconWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[4],
  },
  guestTitle: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  guestSub: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing[2],
    lineHeight: 20,
  },
});
