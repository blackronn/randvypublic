'use client';
import { useCallback, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { Input } from '@/components/ui/Input';
import { MapPin } from '@/components/icons';

const PickerMap = dynamic(() => import('./LeafletPickerMap'), {
  ssr: false,
  loading: () => <div className="h-64 sm:h-72 w-full rounded-xl bg-surface-low animate-pulse" />,
});

export interface AddressState {
  street: string;
  city: string;
  district: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
}

export const emptyAddress: AddressState = {
  street: '', city: '', district: '', postalCode: '', latitude: null, longitude: null,
};

interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: { main_text: string; secondary_text: string };
}

/**
 * Google Places "details" yanitindaki address_components'i bizim adres
 * satirimiza cevirir. register-business ile ayni kural: sokak + kapi no,
 * il = locality (yoksa idari bolge 1), ilce = sublocality (yoksa idari bolge 2).
 */
export function parsePlaceDetails(d: any): AddressState {
  const comps: any[] = d?.address_components ?? [];
  let street = '', streetNum = '', city = '', district = '', postalCode = '';
  for (const c of comps) {
    if (c.types.includes('route')) street = c.long_name;
    if (c.types.includes('street_number')) streetNum = c.long_name;
    if (c.types.includes('locality')) city = c.long_name;
    if (c.types.includes('administrative_area_level_1') && !city) city = c.long_name;
    if (c.types.includes('sublocality_level_1')) district = c.long_name;
    if (c.types.includes('administrative_area_level_2') && !district) district = c.long_name;
    if (c.types.includes('postal_code')) postalCode = c.long_name;
  }
  return {
    street: streetNum ? `${street} No:${streetNum}` : (street || d?.formatted_address || ''),
    city, district, postalCode,
    latitude: d?.geometry?.location?.lat || null,
    longitude: d?.geometry?.location?.lng || null,
  };
}

/** Geocode yedegi icin tek satirlik adres metni (register-business ile ayni). */
export function addressToQuery(a: AddressState): string {
  return [a.street, a.district, a.city, a.postalCode, 'Türkiye'].filter(Boolean).join(', ');
}

interface Props {
  value: AddressState;
  onChange: (next: AddressState) => void;
  disabled?: boolean;
  errors?: Partial<Record<'street' | 'city' | 'district' | 'postalCode', string>>;
}

/**
 * Kontrollu adres secici: Google Places arama + elle giris + haritada
 * ince ayar. register-business sayfasindaki gomulu mantigin bilesen hali;
 * isletme profili duzenleme gibi "mevcut adresi degistir" akislari icin
 * alanlar her zaman gorunur (arama yalnizca doldurma kisayoludur).
 */
export function AddressPicker({ value, onChange, disabled, errors }: Props): JSX.Element {
  const [searchInput, setSearchInput] = useState('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearch = useCallback((text: string) => {
    setSearchInput(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.length < 2) { setPredictions([]); setShowPredictions(false); return; }
    debounceRef.current = setTimeout(async () => {
      setLoadingSearch(true);
      try {
        const res: any = await api.get(`/api/places/autocomplete?input=${encodeURIComponent(text)}`);
        const data: PlacePrediction[] = res.data?.data ?? [];
        setPredictions(data);
        setShowPredictions(data.length > 0);
      } catch { setPredictions([]); setShowPredictions(false); }
      finally { setLoadingSearch(false); }
    }, 350);
  }, []);

  const handleSelectPlace = async (p: PlacePrediction) => {
    setShowPredictions(false);
    setSearchInput(p.description);
    try {
      const res: any = await api.get(`/api/places/details?placeId=${p.place_id}`);
      const d = res.data?.data;
      if (d) onChange(parsePlaceDetails(d));
    } catch { /* alanlar elle duzenlenebilir */ }
  };

  const set = (patch: Partial<AddressState>) => onChange({ ...value, ...patch });
  // Sokak/il elle degisince eski koordinat yaniltici olur; temizle ki kaydette
  // sunucu yeniden geocode etsin. Ilce/posta kodu duzeltmesi noktayi bozmaz,
  // harita ile secilen nokta korunur.
  const setText = (patch: Partial<AddressState>) =>
    onChange({ ...value, ...patch, latitude: null, longitude: null });

  const hasCoords = value.latitude != null && value.longitude != null;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Input
          label="Adres Ara (Google)"
          placeholder="Sokak, mahalle veya işletme adı yaz..."
          value={searchInput}
          disabled={disabled}
          onChange={(e) => handleSearch(e.target.value)}
          onBlur={() => setTimeout(() => setShowPredictions(false), 150)}
        />
        {loadingSearch && <p className="text-xs text-ink-dim mt-1">Aranıyor…</p>}
        {showPredictions && predictions.length > 0 && (
          <div className="absolute z-10 w-full mt-1 bg-white border border-border-soft rounded-lg shadow-lg max-h-64 overflow-auto">
            {predictions.map((p) => (
              <button
                key={p.place_id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleSelectPlace(p)}
                className="w-full text-left px-3 py-2.5 hover:bg-surface-low border-b border-border-soft last:border-0"
              >
                <p className="text-sm font-medium">{p.structured_formatting.main_text}</p>
                <p className="text-xs text-ink-dim">{p.structured_formatting.secondary_text}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      <Input
        label="Sokak / Cadde (Açık Adres)"
        value={value.street}
        disabled={disabled}
        error={errors?.street}
        onChange={(e) => setText({ street: e.target.value })}
      />
      <div className="grid sm:grid-cols-3 gap-3">
        <Input
          label="İl"
          value={value.city}
          disabled={disabled}
          error={errors?.city}
          onChange={(e) => setText({ city: e.target.value })}
        />
        <Input
          label="İlçe"
          value={value.district}
          disabled={disabled}
          error={errors?.district}
          onChange={(e) => set({ district: e.target.value })}
        />
        <Input
          label="Posta Kodu"
          value={value.postalCode}
          disabled={disabled}
          error={errors?.postalCode}
          inputMode="numeric"
          onChange={(e) => set({ postalCode: e.target.value })}
        />
      </div>

      <div className="rounded-xl border border-border-soft overflow-hidden">
        <PickerMap
          lat={value.latitude}
          lng={value.longitude}
          disabled={disabled}
          onChange={(lat, lng) => set({ latitude: lat, longitude: lng })}
        />
        <div className="px-3 py-2 text-xs text-ink-dim flex items-center gap-1.5 bg-surface-low">
          <MapPin size={14} className="text-primary shrink-0" />
          {hasCoords
            ? <>Konum: {value.latitude!.toFixed(5)}, {value.longitude!.toFixed(5)} — iğneyi sürükleyerek veya haritaya tıklayarak düzeltebilirsin.</>
            : <>Haritaya tıklayarak konumu işaretle. İşaretlemezsen adres metninden otomatik bulunmaya çalışılır.</>}
        </div>
      </div>
    </div>
  );
}
