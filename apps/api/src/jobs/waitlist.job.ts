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

  cron.schedule('*/30 * * * *', () => {
    void expireStaleOffers()
      .then(({ expired }) => {
        if (expired > 0) console.log(`[bekleme-listesi] ${expired} teklifin suresi doldu`);
      })
      .catch((error) => {
        console.error('[bekleme-listesi] Hata:', error);
      });
  });

  console.log('[bekleme-listesi] Zamanlandi: 30 dakikada bir');
}
