'use client';
import { useMemo, useState } from 'react';
import { Copy, Share2 } from '@/components/icons';
import { SITE_URL } from '@/lib/resolve-url';

interface Props {
  slug: string;
  name: string;
}

export function QRShareCard({ slug, name }: Props) {
  const [copied, setCopied] = useState(false);
  const bookingUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : SITE_URL;
    return `${origin}/book/${slug}`;
  }, [slug]);

  const qrUrl = `https://quickchart.io/qr?text=${encodeURIComponent(bookingUrl)}&size=320&margin=2&ecLevel=Q`;
  const qrDownloadUrl = `${qrUrl}&format=png`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(bookingUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard permission was denied.
    }
  };

  const shareNative = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: name, text: `${name} ile online randevu al`, url: bookingUrl });
      } catch {
        // The user cancelled sharing.
      }
    } else {
      await copyLink();
    }
  };

  const shareSocial = (target: 'whatsapp' | 'instagram' | 'twitter' | 'facebook') => {
    const text = `${name} ile online randevu al: ${bookingUrl}`;
    const href = {
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`,
      twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(bookingUrl)}`,
    } as const;

    if (target === 'instagram') {
      void copyLink();
      alert('Link kopyalandı. Instagram\'da bio veya story\'ye yapıştırabilirsin.');
      return;
    }
    window.open(href[target], '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="bg-white rounded-2xl border border-border-soft p-5 sm:p-6">
      <div className="mb-4">
        <h3 className="text-lg font-semibold">QR Kod &amp; Online Randevu Linki</h3>
        <p className="text-sm text-ink-dim mt-1">
          QR&apos;ı işyerinizde sergileyin veya linki sosyal medyada paylaşın. Müşteriler tek tıkla randevu alabilsin.
        </p>
      </div>

      <div className="grid sm:grid-cols-[auto_1fr] gap-5 items-start">
        <div className="bg-white border-2 border-border-soft rounded-xl p-3 shrink-0 self-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrUrl} alt={`${name} QR kodu`} width={180} height={180} className="block" />
        </div>

        <div className="min-w-0 flex flex-col gap-3">
          <div className="flex items-center gap-2 bg-surface-low rounded-lg px-3 py-2.5 border border-border-soft">
            <span className="text-sm text-ink-mid truncate flex-1" title={bookingUrl}>{bookingUrl}</span>
            <button onClick={copyLink} className="h-8 px-3 rounded-md border border-border-soft hover:bg-white text-xs font-medium shrink-0 inline-flex items-center gap-1.5">
              <Copy size={12} />
              {copied ? 'Kopyalandı ✓' : 'Kopyala'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={shareNative} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-white font-medium text-sm hover:bg-primary/90">
              <Share2 size={14} /> Paylaş
            </button>
            <a href={qrDownloadUrl} download={`${slug}-qr.png`} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-border-soft hover:bg-surface-low text-sm font-medium">
              QR&apos;ı İndir
            </a>
            <a href={bookingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-border-soft hover:bg-surface-low text-sm font-medium">
              Sayfayı Aç
            </a>
          </div>

          <div>
            <p className="text-xs text-ink-dim mb-2">Hızlı paylaş:</p>
            <div className="flex flex-wrap gap-2">
              <SocialBtn label="WhatsApp" color="#25D366" onClick={() => shareSocial('whatsapp')} />
              <SocialBtn label="Instagram" color="#E1306C" onClick={() => shareSocial('instagram')} />
              <SocialBtn label="X (Twitter)" color="#000" onClick={() => shareSocial('twitter')} />
              <SocialBtn label="Facebook" color="#1877F2" onClick={() => shareSocial('facebook')} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SocialBtn({ label, color, onClick }: { label: string; color: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center h-9 px-3 rounded-lg text-xs font-medium text-white hover:opacity-90 transition-opacity" style={{ backgroundColor: color }}>
      {label}
    </button>
  );
}
