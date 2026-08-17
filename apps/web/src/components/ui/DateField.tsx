'use client';
/**
 * Tarih girişi — ekranda GG.AA.YYYY, dışarıya ISO (YYYY-MM-DD).
 *
 * Neden var: `<input type="date">` biçimini sayfadan değil tarayıcının
 * yerelinden alır. `<html lang="tr">` ayarlı olsa bile Chrome bunu dikkate
 * almaz, tarayıcı dili İngilizce olan kullanıcı `aa/gg/yyyy` görür. CSS ya da
 * attribute ile de değiştirilemediği için maskeli kendi girişimizi kullanıyoruz.
 *
 * Sözleşme `<input type="date">` ile birebir aynı: `value` ve
 * `onChange` içindeki `event.target.value` her zaman "YYYY-MM-DD" ya da boş
 * string. Böylece çağrı yerlerindeki state ve istek gövdeleri değişmez.
 *
 * Takvim kaybolmasın diye görsel olarak gizli bir `<input type="date">`
 * üzerinde `showPicker()` çağıran küçük bir düğme var. `showPicker` yoksa
 * (eski tarayıcı) düğme hiç gösterilmez — maskeli giriş tek başına çalışır.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type MutableRefObject,
} from 'react';
import { cn } from '@/lib/utils';
import { Calendar } from '@/components/icons';

const DISPLAY_PLACEHOLDER = 'GG.AA.YYYY';
const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_PATTERN = /^(\d{2})\.(\d{2})\.(\d{4})$/;

/** "2026-03-15" → "15.03.2026"; tanınmayan her şey için boş string. */
function isoToDisplay(iso: string): string {
  const match = ISO_PATTERN.exec(iso);
  if (!match) return '';
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/** "15.03.2026" → "2026-03-15"; yarım ya da takvimde olmayan tarih için boş string. */
function displayToIso(display: string, min?: string, max?: string): string {
  const match = DISPLAY_PATTERN.exec(display);
  if (!match) return '';
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  if (year < 1000 || month < 1 || month > 12 || day < 1) return '';
  // 31.02 gibi takvimde olmayan günleri ele: Date normalize ederse giriş geçersiz.
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return '';
  }
  const iso = `${yyyy}-${mm}-${dd}`;
  // Sinirlar yalnizca gizli takvim inputuna verilseydi ELLE yazilan tarih
  // kontrolsuz gecerdi: takvimden secilemeyen bir gunu yazarak ayni sonuca
  // ulasilirdi. ISO tarihler sozlukte de siralanir, dize karsilastirmasi yeterli.
  if (min && iso < min) return '';
  if (max && iso > max) return '';
  return iso;
}

/** Yazılanı GG.AA.YYYY iskeletine oturtur: rakamları alır, noktaları kendisi koyar. */
function mask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  const groups: string[] = [];
  if (digits.length > 0) groups.push(digits.slice(0, 2));
  if (digits.length > 2) groups.push(digits.slice(2, 4));
  if (digits.length > 4) groups.push(digits.slice(4, 8));
  return groups.join('.');
}

/**
 * Kullanıcı tek haneli gün/ay yazıp ayraç basarsa başına sıfır koyar:
 * "5." → "05.", "05.3." → "05.03.". Ayraç basılmadıysa dokunmaz.
 */
function padOnSeparator(raw: string): string | null {
  if (!/[./\-\s]$/.test(raw)) return null;
  const groups = raw.slice(0, -1).split(/[./\-\s]/);
  if (groups.length > 2) return null;
  const last = groups[groups.length - 1];
  if (!last || last.length !== 1 || !/^\d$/.test(last)) return null;
  groups[groups.length - 1] = `0${last}`;
  return `${groups.join('.')}.`;
}

/** SSR'da useLayoutEffect uyarı basar; sunucuda useEffect'e düş. */
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * `<input type="date">` onChange'i ile yapısal olarak uyumlu olay nesnesi:
 * çağrı yerleri `event.target.value` okumaya devam eder.
 */
export interface DateFieldChangeEvent {
  target: { value: string; name: string };
}

type PassThroughProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'defaultValue' | 'onChange' | 'type' | 'min' | 'max' | 'inputMode' | 'maxLength'
>;

export interface DateFieldProps extends PassThroughProps {
  /** ISO tarih ("YYYY-MM-DD") ya da boş string. */
  value?: string;
  /** Her zaman ISO verir; yarım/geçersiz girişte boş string. */
  onChange?: (event: DateFieldChangeEvent) => void;
  label?: string;
  error?: string;
  /** ISO ("YYYY-MM-DD") — takvim seçiminde alt sınır. */
  min?: string;
  /** ISO ("YYYY-MM-DD") — takvim seçiminde üst sınır. */
  max?: string;
  /** Dış sarmalayıcıya ek sınıf; `className` metin girişine gider. */
  wrapperClassName?: string;
}

export const DateField = forwardRef<HTMLInputElement, DateFieldProps>(function DateField(
  {
    value,
    onChange,
    label,
    error,
    min,
    max,
    className,
    wrapperClassName,
    placeholder = DISPLAY_PLACEHOLDER,
    disabled,
    required,
    name,
    id,
    onBlur,
    ...rest
  },
  ref,
) {
  const [text, setText] = useState(() => isoToDisplay(value ?? ''));
  const [pickerAvailable, setPickerAvailable] = useState(false);

  const textRef = useRef(text);
  textRef.current = text;

  // Parent'a en son verdiğimiz ISO — aynı değeri iki kez yollamamak için.
  const lastEmittedRef = useRef(value ?? '');
  // En son gördüğümüz `value` prop'u — dışarıdan gerçekten değişti mi anlamak için.
  const lastPropRef = useRef(value ?? '');
  const caretRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pickerRef = useRef<HTMLInputElement | null>(null);

  const reactId = useId();
  const fieldId = id ?? `date-field-${reactId}`;

  const attachRef = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) (ref as MutableRefObject<HTMLInputElement | null>).current = node;
    },
    [ref],
  );

  // Dışarıdan gelen değer değişince metni tazele. Prop aynı kaldığı sürece
  // (parent yarım girişte '' yazmayı seçmemiş olabilir) yazılana dokunmayız.
  useEffect(() => {
    const incoming = value ?? '';
    if (incoming === lastPropRef.current) return;
    lastPropRef.current = incoming;
    lastEmittedRef.current = incoming;
    if (incoming === displayToIso(textRef.current)) return;
    setText(isoToDisplay(incoming));
  }, [value]);

  // showPicker + native date desteği yoksa takvim düğmesini hiç basma.
  // İlk render sunucu ile aynı (false) kalsın diye efekt içinde ölçüyoruz.
  useEffect(() => {
    const probe = document.createElement('input');
    probe.setAttribute('type', 'date');
    const nativeDate = probe.type === 'date';
    const hasShowPicker =
      typeof (probe as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function';
    setPickerAvailable(nativeDate && hasShowPicker);
  }, []);

  // Maskeleme metni yeniden kurduğu için imleci elle geri koy.
  useIsomorphicLayoutEffect(() => {
    const position = caretRef.current;
    caretRef.current = null;
    if (position == null) return;
    const node = inputRef.current;
    if (node && document.activeElement === node) node.setSelectionRange(position, position);
  }, [text]);

  const emit = useCallback(
    (iso: string) => {
      if (iso === lastEmittedRef.current) return;
      lastEmittedRef.current = iso;
      onChange?.({ target: { value: iso, name: name ?? '' } });
    },
    [name, onChange],
  );

  const handleTextChange = (event: ChangeEvent<HTMLInputElement>) => {
    const node = event.target;
    const original = node.value;

    // ISO yapıştırıldıysa (ör. otomatik doldurma) doğrudan çevir.
    if (ISO_PATTERN.test(original)) {
      const display = isoToDisplay(original);
      caretRef.current = display.length;
      setText(display);
      emit(displayToIso(display, min, max));
      return;
    }

    const padded = padOnSeparator(original);
    const raw = padded ?? original;
    const masked = mask(raw);

    if (padded != null) {
      caretRef.current = masked.length;
    } else {
      const caret = node.selectionStart ?? original.length;
      const digitsBeforeCaret = original.slice(0, caret).replace(/\D/g, '').length;
      let position = 0;
      let seen = 0;
      while (position < masked.length && seen < digitsBeforeCaret) {
        if (masked[position] >= '0' && masked[position] <= '9') seen += 1;
        position += 1;
      }
      caretRef.current = position;
    }

    setText(masked);
    emit(displayToIso(masked, min, max));
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    // Yarım, takvimde olmayan ya da min/max dışına düşen giriş parent'a
    // yazılmadı; ekranda da durmasın ki kullanıcı kaydedilmemiş bir tarih
    // gördüğünü sanmasın. (Satır 180'deki senkron bilerek sınırsız: parent'tan
    // gelen, sınırların dışında kalmış ESKI bir kayıt yine de gösterilmeli.)
    if (textRef.current !== '' && displayToIso(textRef.current, min, max) === '') {
      setText('');
      emit('');
    }
    onBlur?.(event);
  };

  const openPicker = () => {
    const node = pickerRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    try {
      node?.showPicker?.();
    } catch {
      // Tarayıcı reddetti (kullanıcı etkileşimi yok vb.) — maskeli giriş çalışmaya devam eder.
    }
  };

  const isoValue = displayToIso(text, min, max);

  return (
    <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
      {label && (
        <label htmlFor={fieldId} className="text-sm font-medium text-ink-mid">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          ref={attachRef}
          id={fieldId}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          maxLength={10}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          value={text}
          onChange={handleTextChange}
          onBlur={handleBlur}
          aria-invalid={error ? true : undefined}
          className={cn(
            'h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-ink',
            'placeholder:text-ink-dim',
            'focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20',
            'disabled:bg-surface-low disabled:opacity-60',
            error && 'border-danger focus:border-danger focus:ring-danger/20',
            className,
            pickerAvailable && 'pr-11',
          )}
          {...rest}
        />

        {pickerAvailable && (
          <>
            <button
              type="button"
              onClick={openPicker}
              disabled={disabled}
              aria-label="Takvimden seç"
              className={cn(
                'absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center',
                'rounded-md text-ink-dim transition-colors',
                'hover:bg-surface-low hover:text-ink',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
              )}
            >
              <Calendar size={16} />
            </button>
            {/*
              showPicker() için gerçek bir date input gerekiyor. Görsel olarak
              gizli ama layout'ta duruyor (display:none olsaydı takvim açılmazdı);
              takvim balonu düğmenin altına konumlansın diye buraya sabitli.
            */}
            <input
              ref={pickerRef}
              type="date"
              tabIndex={-1}
              aria-hidden="true"
              disabled={disabled}
              min={min}
              max={max}
              value={isoValue}
              onChange={(event) => {
                const iso = event.target.value;
                setText(isoToDisplay(iso));
                emit(iso);
              }}
              className="pointer-events-none absolute bottom-0 right-3 h-px w-px border-0 p-0 opacity-0"
            />
          </>
        )}
      </div>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
});
