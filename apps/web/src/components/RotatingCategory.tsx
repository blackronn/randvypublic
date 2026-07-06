'use client';
import { useEffect, useState } from 'react';

// Hero başlığında dönen kategori: "Saniyeler içinde [kuaför] randevusu al."
// Doğal Türkçe okunuşa göre ("X randevusu al") seçilmiş kategoriler.
const CATEGORIES = [
  'kuaför',
  'berber',
  'güzellik merkezi',
  'tırnak bakımı',
  'cilt bakımı',
  'masaj',
];

const INTERVAL_MS = 2200;

export function RotatingCategory() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setIndex((prev) => (prev + 1) % CATEGORIES.length);
    }, INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  return (
    // aria-live: ekran okuyucu değişimi nazikçe duyursun
    <span className="text-primary-100" aria-live="polite">
      {/* key değişince span yeniden mount olur → giriş animasyonu her kelimede oynar */}
      <span key={index} className="inline-block motion-safe:animate-word-in whitespace-nowrap">
        {CATEGORIES[index]}
      </span>
    </span>
  );
}
