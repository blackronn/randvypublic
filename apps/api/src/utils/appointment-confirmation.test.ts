import assert from 'node:assert/strict';
import { confirmationChannel } from './appointment-confirmation.js';

// tsx, package "type":module olmadan top-level await'i transpile edemiyor;
// gövde async IIFE içinde (Task 1 testiyle aynı desen). Bir assert patlarsa
// unhandled rejection → Node exit≠0 ile testi başarısız kılar.
void (async () => {
  // 1) WhatsApp kabul → yedek çağrılmaz
  let fb1 = 0;
  const r1 = await confirmationChannel(async () => true, async () => { fb1++; });
  assert.equal(r1, 'whatsapp');
  assert.equal(fb1, 0, 'kabulde yedek çağrılmamalı');

  // 2) WhatsApp false → yedek çağrılır
  let fb2 = 0;
  const r2 = await confirmationChannel(async () => false, async () => { fb2++; });
  assert.equal(r2, 'fallback');
  assert.equal(fb2, 1, 'false ise yedek 1 kez');

  // 3) WhatsApp throw → yedek çağrılır
  let fb3 = 0;
  const r3 = await confirmationChannel(async () => { throw new Error('boom'); }, async () => { fb3++; });
  assert.equal(r3, 'fallback');
  assert.equal(fb3, 1, 'exception ise yedek 1 kez');

  console.log('PASS confirmationChannel (3 senaryo)');
})();
