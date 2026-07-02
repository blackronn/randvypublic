/**
 * "Güvenli C" teslim kararı: WhatsApp kabul edilirse yalnızca WhatsApp; aksi
 * halde (uykuda / false / exception) yedek kanal. Saf + enjekte edilebilir → test edilir.
 */
export async function confirmationChannel(
  trySendWhatsApp: () => Promise<boolean>,
  sendFallback: () => Promise<void> | void,
): Promise<'whatsapp' | 'fallback'> {
  let ok = false;
  try {
    ok = await trySendWhatsApp();
  } catch {
    ok = false;
  }
  if (ok) return 'whatsapp';
  await sendFallback();
  return 'fallback';
}
