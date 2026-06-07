'use client';
import { useEffect, useRef } from 'react';

/**
 * Hero arka planı için hafif "takımyıldız" parçacık alanı (canvas, kütüphanesiz).
 *
 * Premium SaaS hero hissi: yumuşakça süzülen beyaz noktalar + yakınları birleştiren
 * ince çizgiler + imlece hafif tepki (parallax). emerald gradyan üzerinde "yaşayan"
 * bir doku verir; statik nokta-grid'inden çok daha üst seviye, ama GIF/video YOK.
 *
 * Performans + erişilebilirlik:
 *  - Saf canvas, harici kütüphane yok.
 *  - devicePixelRatio <= 2 ile sınırlı; parçacık sayısı alana göre + üst sınır
 *    (mobil ~34, masaüstü ~76) → düşük CPU/GPU.
 *  - Yalnızca görünürken çalışır (IntersectionObserver) → kaydırınca durur, pil dostu.
 *  - prefers-reduced-motion: animasyon döngüsü ÇALIŞMAZ, tek statik kare çizilir
 *    (yine güzel ama hareketsiz).
 *  - pointer-events: none → üstteki arama formu/CTA'ları engellemez.
 *  - Sadece transform/opacity değil canvas çizimi; layout tetikleyen iş yok.
 */
export function HeroParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let raf = 0;
    let running = false;
    let rect = canvas.getBoundingClientRect();

    type P = { x: number; y: number; vx: number; vy: number; r: number };
    let particles: P[] = [];
    const mouse = { x: -9999, y: -9999 };
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const LINK = 130; // bağlantı çizgisi maks. mesafe (px)

    const build = () => {
      const r = parent.getBoundingClientRect();
      width = r.width;
      height = r.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rect = canvas.getBoundingClientRect();
      const count = Math.min(Math.round((width * height) / 14000), width < 640 ? 34 : 76);
      particles = Array.from({ length: count }, () => ({
        x: rnd(0, width),
        y: rnd(0, height),
        vx: rnd(-0.18, 0.18),
        vy: rnd(-0.18, 0.18),
        r: rnd(0.8, 2.2),
      }));
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      // bağlantı çizgileri (yakın parçacıklar arası, mesafeyle solar)
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < LINK) {
            ctx.strokeStyle = `rgba(255,255,255,${(1 - dist / LINK) * 0.16})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      // noktalar
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (const p of particles) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const step = () => {
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        // imlece hafif itme (parallax tansiyonu)
        const dx = p.x - mouse.x;
        const dy = p.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 14400) {
          const d = Math.sqrt(d2) || 1;
          const f = ((120 - d) / 120) * 0.6;
          p.x += (dx / d) * f;
          p.y += (dy / d) * f;
        }
        // kenardan sarmala
        if (p.x < -10) p.x = width + 10;
        else if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        else if (p.y > height + 10) p.y = -10;
      }
      draw();
      raf = requestAnimationFrame(step);
    };

    const start = () => {
      if (!running && !reduce) {
        running = true;
        raf = requestAnimationFrame(step);
      }
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    build();
    draw(); // ilk kare (reduced-motion'da tek statik kare olarak kalır)

    const onMouse = (e: MouseEvent) => {
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    };
    const onLeave = () => {
      mouse.x = -9999;
      mouse.y = -9999;
    };

    const ro = new ResizeObserver(() => {
      build();
      if (reduce) draw();
    });
    ro.observe(parent);

    if (!reduce) {
      window.addEventListener('mousemove', onMouse, { passive: true });
      window.addEventListener('mouseout', onLeave, { passive: true });
    }

    const io = new IntersectionObserver(
      ([entry]) => (entry.isIntersecting ? start() : stop()),
      { threshold: 0 },
    );
    io.observe(canvas);

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('mousemove', onMouse);
      window.removeEventListener('mouseout', onLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="absolute inset-0 h-full w-full pointer-events-none"
    />
  );
}
