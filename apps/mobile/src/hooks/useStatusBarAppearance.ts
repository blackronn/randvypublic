import { useEffect, useId } from 'react';

import { useStatusBarStore, type StatusBarAppearance } from '@/stores/status-bar.store';

/**
 * Bu ekran görünürken durum çubuğu nasıl görünsün?
 *
 * Yalnızca üstü KOYU olan ekranlar çağırır (ör. Bugün panosunun yeşil
 * gradyanı); gerisi varsayılanda kalır — beyaz şerit, koyu ikonlar.
 *
 * `active` ŞART, çünkü "mount edilmiş olmak" ile "görünür olmak" aynı şey
 * değil:
 *  • İşletme paneli dört sekmesini de PagerView içinde sürekli mount tutuyor;
 *    Bugün, Takvim'e geçildikten sonra da mount kalır.
 *  • Bir ekran üstüne başka ekran push edildiğinde (Bugün → Bildirimler) alttaki
 *    ekran yine mount kalır.
 * İki durumda da bildirim geri çekilmeli, yoksa yeşil şerit beyaz ekranın
 * üstünde kalır. Çağıran taraf `active`'i odak + görünür sekme bilgisinden
 * hesaplar.
 */
export function useStatusBarAppearance(appearance: StatusBarAppearance, active = true): void {
  const id = useId();
  const declare = useStatusBarStore((s) => s.declare);
  const withdraw = useStatusBarStore((s) => s.withdraw);
  const { background, style } = appearance;

  useEffect(() => {
    if (!active) {
      withdraw(id);
      return;
    }
    declare(id, { background, style });
    return () => withdraw(id);
  }, [id, active, background, style, declare, withdraw]);
}
