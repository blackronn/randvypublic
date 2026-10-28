/**
 * Bekleme Listesi Supurgesi
 *
 * Suresi dolan teklifleri dusurur ve kaydi tekrar siraya alir. Bu olmadan
 * cevapsiz kalan bir teklif slotu sonsuza kadar kilitler: kayit OFFERED'da
 * asili kalir ve siradaki musteriye hicbir zaman teklif gitmez.
 *
 * 30 dakikada bir yeterli: teklif suresi 2 saat, gecikme kullaniciya
 * hissettirmeyecek kadar kucuk.
 */
import cron from 'node-cron';
import { expireStaleOffers } from '../modules/waitlist/waitlist.service.js';

export function startWaitlistJob(): void {
  const enabled = process.env.WAITLIST_CRON_ENABLED !== 'false';
  if (!enabled) {
    console.log('[bekleme-listesi] Devre disi');
    return;
  }

  // 08:00 ile 23:59 arasında diğer cron'larla aynı dakikalarda (*/20) çalışır; gece DB'yi uyutur.
  cron.schedule('*/20 8-23 * * *', () => {
    void expireStaleOffers()
      .then(({ expired }) => {
        if (expired > 0) console.log(`[bekleme-listesi] ${expired} teklifin suresi doldu`);
      })
      .catch((error) => {
        console.error('[bekleme-listesi] Hata:', error);
      });
  }, {
    timezone: 'Europe/Istanbul',
  });

  console.log('[bekleme-listesi] Zamanlandı: 08:00-23:00 arası her 20 dakikada');
}
