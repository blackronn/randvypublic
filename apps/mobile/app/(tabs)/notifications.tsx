import { ScreenShell } from '@/components/ScreenShell';
import { EmptyState } from '@/components/ui';
import { Feather } from '@expo/vector-icons';
import { colors } from '@/constants/theme';

export default function NotificationsScreen() {
  return (
    <ScreenShell title="Bildirimler">
      <EmptyState
        icon={<Feather name="bell" size={48} color={colors.primary} />}
        title="Bildirim yok"
        description="Randevu ve hatırlatmalar burada görünecek."
      />
    </ScreenShell>
  );
}
