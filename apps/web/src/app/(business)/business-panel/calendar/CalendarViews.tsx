'use client';
import { cn } from '@/lib/utils';
import {
  formatIstanbulTime,
  formatLocalDate,
  getIstanbulMinutes,
  isSameIstanbulDay,
} from '@/lib/local-date';
import { appointmentServiceNames } from '@/lib/appointment-display';

/** Takvim Hafta/Ay görünümleri — günlük görünüm page.tsx'te kalıyor. */

export interface CalAppt {
  id: string;
  startTime: string;
  endTime: string;
  status: string;
  walkInName?: string | null;
  customer?: { firstName: string; lastName: string } | null;
  service?: { name: string } | null;
  services?: Array<{ name: string; durationMinutes?: number }> | null;
  totalDurationMinutes?: number;
  staff?: { id: string; firstName: string; lastName: string } | null;
}

const STATUS_BG: Record<string, string> = {
  PENDING: 'bg-amber-100 border-amber-300 text-amber-900',
  CONFIRMED: 'bg-emerald-100 border-emerald-300 text-emerald-900',
  COMPLETED: 'bg-sky-100 border-sky-300 text-sky-900',
  NO_SHOW: 'bg-red-100 border-red-300 text-red-900',
};
function statusBg(s: string): string {
  if (String(s).startsWith('CANCELLED')) return 'bg-gray-100 border-gray-300 text-gray-400 line-through';
  return STATUS_BG[s] ?? 'bg-gray-100 border-gray-300 text-gray-700';
}

function apptName(a: CalAppt): string {
  return (
    a.walkInName ||
    (a.customer ? `${a.customer.firstName} ${a.customer.lastName}`.trim() : 'Müşteri')
  );
}
function fmtTime(iso: string): string {
  return formatIstanbulTime(iso);
}
function sameDay(a: Date, b: Date): boolean {
  return isSameIstanbulDay(a, b);
}

const DAY_NAMES = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const START_HOUR = 8;
const END_HOUR = 21;
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);
const ROW_H = 48; // saat başına px

/** Haftanın Pazartesi başlangıcı */
export function startOfWeek(d: Date): Date {
  const r = new Date(d);
  const off = (r.getDay() + 6) % 7; // Pzt=0
  r.setDate(r.getDate() - off);
  r.setHours(0, 0, 0, 0);
  return r;
}

// ─────────────────────────── HAFTA ───────────────────────────
export function WeekView({
  weekStart,
  appointments,
  onSelectDay,
}: {
  weekStart: Date;
  appointments: CalAppt[];
  onSelectDay: (d: Date) => void;
}) {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });

  return (
    <div className="overflow-auto">
      <div className="min-w-[760px]">
        {/* Gün başlıkları */}
        <div className="grid grid-cols-[52px_repeat(7,1fr)] border-b border-border-soft sticky top-0 bg-white z-10">
          <div />
          {days.map((d, i) => (
            <button
              key={i}
              onClick={() => onSelectDay(d)}
              className={cn(
                'py-2 text-center text-xs border-l border-border-soft hover:bg-surface-low',
                sameDay(d, today) && 'bg-primary/5',
              )}
            >
              <div className="text-ink-dim">{DAY_NAMES[i]}</div>
              <div className={cn('text-sm font-semibold', sameDay(d, today) && 'text-primary')}>
                {d.getDate()}
              </div>
            </button>
          ))}
        </div>

        {/* Saat ızgarası + randevular */}
        <div className="grid grid-cols-[52px_repeat(7,1fr)]">
          {/* Saat etiketleri */}
          <div>
            {HOURS.map((h) => (
              <div
                key={h}
                style={{ height: ROW_H }}
                className="text-[10px] text-ink-dim text-right pr-1.5 -translate-y-1.5"
              >
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {/* Gün kolonları */}
          {days.map((d, di) => {
            const dayAppts = appointments.filter((a) => sameDay(new Date(a.startTime), d));
            return (
              <div
                key={di}
                className="relative border-l border-border-soft"
                style={{ height: ROW_H * HOURS.length }}
              >
                {HOURS.map((h) => (
                  <div key={h} className="border-b border-border-soft/40" style={{ height: ROW_H }} />
                ))}
                {dayAppts.map((a) => {
                  const startMinutes = getIstanbulMinutes(a.startTime);
                  const endMinutes = getIstanbulMinutes(a.endTime);
                  const top = (startMinutes / 60 - START_HOUR) * ROW_H;
                  const height = Math.max(
                    16,
                    ((endMinutes - startMinutes) / 60) * ROW_H,
                  );
                  if (top < -height) return null;
                  return (
                    <button
                      key={a.id}
                      onClick={() => onSelectDay(d)}
                      className={cn(
                        'absolute left-0.5 right-0.5 rounded border px-1 py-0.5 overflow-hidden text-left',
                        statusBg(a.status),
                      )}
                      style={{ top: Math.max(0, top), height }}
                    >
                      <div className="text-[10px] font-semibold leading-tight truncate">
                        {fmtTime(a.startTime)} {apptName(a)}
                      </div>
                      <div className="text-[9px] leading-tight truncate opacity-80">
                        {appointmentServiceNames(a, ' + ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────── AY ───────────────────────────
export function MonthView({
  monthCursor,
  appointments,
  onSelectDay,
}: {
  monthCursor: Date;
  appointments: CalAppt[];
  onSelectDay: (d: Date) => void;
}) {
  const today = new Date();
  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Pzt başlangıç
  const gridStart = new Date(year, month, 1 - startOffset);
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + i);
    return d;
  });

  const byDay = new Map<string, CalAppt[]>();
  for (const a of appointments) {
    const key = formatLocalDate(new Date(a.startTime));
    (byDay.get(key) ?? byDay.set(key, []).get(key)!).push(a);
  }

  return (
    <div>
      <div className="grid grid-cols-7 text-center text-[11px] text-ink-dim border-b border-border-soft">
        {DAY_NAMES.map((d) => (
          <div key={d} className="py-1.5">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((d, i) => {
          const inMonth = d.getMonth() === month;
          const isToday = sameDay(d, today);
          const dayAppts = (byDay.get(formatLocalDate(d)) ?? []).sort((a, b) =>
            a.startTime.localeCompare(b.startTime),
          );
          return (
            <button
              key={i}
              onClick={() => onSelectDay(d)}
              className={cn(
                'min-h-[92px] border-b border-l border-border-soft p-1 text-left align-top hover:bg-surface-low transition-colors',
                !inMonth && 'bg-surface-low/40',
              )}
            >
              <div
                className={cn(
                  'text-xs font-medium mb-0.5',
                  !inMonth && 'text-ink-dim',
                  isToday && 'inline-grid place-items-center h-5 w-5 rounded-full bg-primary text-white',
                )}
              >
                {d.getDate()}
              </div>
              <div className="space-y-0.5">
                {dayAppts.slice(0, 3).map((a) => (
                  <div
                    key={a.id}
                    className={cn(
                      'rounded px-1 text-[9px] leading-tight truncate border',
                      statusBg(a.status),
                    )}
                  >
                    {fmtTime(a.startTime)} {apptName(a)}
                  </div>
                ))}
                {dayAppts.length > 3 && (
                  <div className="text-[9px] text-ink-dim pl-0.5">+{dayAppts.length - 3} daha</div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
