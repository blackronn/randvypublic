import { ScreenShell } from '@/components/ScreenShell';
import { EmptyState } from '@/components/ui';
import { Feather } from '@expo/vector-icons';
import { colors } from '@/constants/theme';
import { SwipeNavigator } from '@/components/panel/SwipeNavigator';
import { useUserTabSwipe } from '@/hooks/useUserTabSwipe';

export default function NotificationsScreen() {
  const swipe = useUserTabSwipe();
  return (
    <SwipeNavigator current="notifications" tabs={swipe.tabs} routes={swipe.routes}>
      <ScreenShell title="Bildirimler">
        <EmptyState
          icon={<Feather name="bell" size={48} color={colors.primary} />}
          title="Bildirim yok"
          description="Randevu ve hatırlatmalar burada görünecek."
        />
      </ScreenShell>
    </SwipeNavigator>
  );
}
