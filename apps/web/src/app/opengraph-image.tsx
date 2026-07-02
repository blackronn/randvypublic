import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Randvy — Online Randevu Platformu';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Tüm sayfalar için varsayılan, markalı sosyal paylaşım görseli (Next üretir, asset gerekmez).
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #0c8a5c 0%, #0a6b49 100%)',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          <div
            style={{
              width: 120,
              height: 120,
              borderRadius: 30,
              background: 'linear-gradient(135deg, #0E8F68 0%, #0E8F68 50%, #085C44 50%, #085C44 100%)',
              border: '4px solid rgba(255,255,255,0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              fontSize: 84,
              fontWeight: 800,
            }}
          >
            R
          </div>
          <div style={{ display: 'flex', fontSize: 116, fontWeight: 800, letterSpacing: -3 }}>
            <span style={{ color: '#ffffff' }}>rand</span>
            <span style={{ color: '#c6e9d6' }}>vy</span>
          </div>
        </div>
        <div
          style={{
            marginTop: 36,
            fontSize: 40,
            color: '#e8f6ef',
            fontWeight: 600,
            textAlign: 'center',
            maxWidth: 900,
          }}
        >
          Online Randevu Platformu
        </div>
        <div style={{ marginTop: 14, fontSize: 26, color: '#9be8c6', textAlign: 'center' }}>
          Kuaför · Berber · Güzellik · Masaj · Tırnak — anında randevu al
        </div>
      </div>
    ),
    { ...size },
  );
}
