'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, Calendar, Users } from '@/components/icons';
import { api, unwrap } from '@/lib/api';

type PlatformStatsData = {
  businessCount: number;
  appointmentCount: number;
  userCount: number;
};

function AnimatedNumber({ value }: { value: number }) {
  const numberRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = numberRef.current;
    if (!element) return;

    const formatter = new Intl.NumberFormat('tr-TR');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animationFrame = 0;
    let observer: IntersectionObserver | null = null;

    const render = (number: number) => {
      element.textContent = formatter.format(Math.max(0, Math.round(number)));
    };

    const start = () => {
      if (reducedMotion) {
        render(value);
        return;
      }

      const startedAt = performance.now();
      const duration = 1_350;
      const tick = (now: number) => {
        const progress = Math.min((now - startedAt) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 4);
        render(value * eased);
        if (progress < 1) animationFrame = requestAnimationFrame(tick);
      };
      animationFrame = requestAnimationFrame(tick);
    };

    render(0);
    observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer?.disconnect();
        start();
      },
      { threshold: 0.35 },
    );
    observer.observe(element);

    return () => {
      observer?.disconnect();
      cancelAnimationFrame(animationFrame);
    };
  }, [value]);

  return <span ref={numberRef}>0</span>;
}

export function PlatformStats() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['platform-stats'],
    queryFn: () => api.get<{ data: PlatformStatsData }>('/api/platform-stats').then(unwrap),
    staleTime: 5 * 60_000,
  });

  if (isError) {
    return (
      <p className="mt-8 text-center text-sm text-ink-dim" role="status">
        Platform istatistikleri şu anda yüklenemiyor.
      </p>
    );
  }

  return (
    <div
      className="mt-10 grid grid-cols-3 overflow-hidden rounded-2xl border border-border-soft bg-primary-50/60"
      aria-label="Randvy platform istatistikleri"
    >
      <div className="flex min-h-32 flex-col justify-center px-5 py-6 sm:min-h-36 sm:px-10">
        <Briefcase size={20} className="mb-3 text-primary" aria-hidden />
        {isLoading ? (
          <div className="h-9 w-24 animate-pulse rounded-lg bg-primary/10 sm:h-11" />
        ) : (
          <strong className="text-3xl font-black tracking-tight text-ink sm:text-4xl">
            <AnimatedNumber value={data?.businessCount ?? 0} />
          </strong>
        )}
        <span className="mt-1 text-xs font-medium text-ink-dim sm:text-sm">Aktif işletme</span>
      </div>

      <div className="flex min-h-32 flex-col justify-center border-l border-border-soft px-5 py-6 sm:min-h-36 sm:px-10">
        <Calendar size={20} className="mb-3 text-primary" aria-hidden />
        {isLoading ? (
          <div className="h-9 w-32 animate-pulse rounded-lg bg-primary/10 sm:h-11" />
        ) : (
          <strong className="text-3xl font-black tracking-tight text-ink sm:text-4xl">
            <AnimatedNumber value={data?.appointmentCount ?? 0} />
          </strong>
        )}
        <span className="mt-1 text-xs font-medium text-ink-dim sm:text-sm">
          Bugüne kadar alınan randevu
        </span>
      </div>

      <div className="flex min-h-32 flex-col justify-center border-l border-border-soft px-5 py-6 sm:min-h-36 sm:px-10">
        <Users size={20} className="mb-3 text-primary" aria-hidden />
        {isLoading ? (
          <div className="h-9 w-24 animate-pulse rounded-lg bg-primary/10 sm:h-11" />
        ) : (
          <strong className="text-3xl font-black tracking-tight text-ink sm:text-4xl">
            <AnimatedNumber value={data?.userCount ?? 0} />
          </strong>
        )}
        <span className="mt-1 text-xs font-medium text-ink-dim sm:text-sm">Kayıtlı kullanıcı</span>
      </div>
    </div>
  );
}
