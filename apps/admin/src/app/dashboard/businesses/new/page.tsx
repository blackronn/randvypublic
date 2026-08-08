'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

interface PlacePrediction {
  place_id: string;
  description: string;
  structured_formatting: {
    main_text: string;
    secondary_text: string;
  };
}

interface PlaceDetails {
  name: string;
  formatted_address: string;
  formatted_phone_number?: string;
  website?: string;
  geometry: { location: { lat: number; lng: number } };
  address_components: { long_name: string; short_name: string; types: string[] }[];
}

interface Category {
  id: string;
  name: string;
  children: { id: string; name: string }[];
}

function parseAddressComponents(components: PlaceDetails['address_components']) {
  let street = '';
  let streetNumber = '';
  let city = '';
  let district = '';
  let postalCode = '';

  for (const c of components) {
    if (c.types.includes('route')) street = c.long_name;
    if (c.types.includes('street_number')) streetNumber = c.long_name;
    if (c.types.includes('locality')) city = c.long_name;
    if (c.types.includes('administrative_area_level_1') && !city) city = c.long_name;
    if (c.types.includes('sublocality_level_1')) district = c.long_name;
    if (c.types.includes('administrative_area_level_2') && !district) district = c.long_name;
    if (c.types.includes('postal_code')) postalCode = c.long_name;
  }

  return {
    street: streetNumber ? `${street} No:${streetNumber}` : street,
    city,
    district,
    postalCode,
  };
}

export default function NewBusinessPage() {
  const router = useRouter();

  const [form, setForm] = useState({
    ownerFirstName: '',
    ownerLastName: '',
    ownerEmail: '',
    ownerPhone: '',
    name: '',
    description: '',
    categoryId: '',
    phone: '',
    email: '',
    website: '',
    googlePlaceId: '',
    address: {
      street: '',
      city: '',
      district: '',
      latitude: null as number | null,
      longitude: null as number | null,
      postalCode: '',
    },
  });

  const [nameInput, setNameInput] = useState('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [manualAddressOpen, setManualAddressOpen] = useState(false);
  const [manualAddressError, setManualAddressError] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: categoriesData } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<Category[]>>('/api/admin/categories');
      return res.data;
    },
  });

  const allCategories = categoriesData?.flatMap((c) => [
    c,
    ...(c.children ?? []),
  ]) ?? [];

  const fetchPredictions = useCallback(async (input: string) => {
    if (input.length < 2) {
      setPredictions([]);
      setShowDropdown(false);
      return;
    }
    try {
      const { data: res } = await api.get<ApiSuccess<PlacePrediction[]>>(
        `/api/places/autocomplete?input=${encodeURIComponent(input)}`,
      );
      setPredictions(res.data);
      setShowDropdown(res.data.length > 0);
    } catch {
      setPredictions([]);
    }
  }, []);

  const handleNameChange = (value: string) => {
    setNameInput(value);
    setForm((f) => ({ ...f, name: value, googlePlaceId: '' }));
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchPredictions(value), 300);
  };

  const handleSelectPlace = async (prediction: PlacePrediction) => {
    setShowDropdown(false);
    setNameInput(prediction.structured_formatting.main_text);
    setLoadingDetails(true);
    try {
      const { data: res } = await api.get<ApiSuccess<PlaceDetails>>(
        `/api/places/details?placeId=${prediction.place_id}`,
      );
      const details = res.data;
      const addr = parseAddressComponents(details.address_components);

      setForm((f) => ({
        ...f,
        name: details.name,
        googlePlaceId: prediction.place_id,
        phone: f.phone || details.formatted_phone_number?.replace(/\s/g, '') || '',
        website: f.website || details.website || '',
        address: {
          street: addr.street || details.formatted_address,
          city: addr.city,
          district: addr.district,
          latitude: details.geometry?.location?.lat || null,
          longitude: details.geometry?.location?.lng || null,
          postalCode: addr.postalCode,
        },
      }));
    } catch {
      setForm((f) => ({ ...f, name: prediction.structured_formatting.main_text }));
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const setAddr = (field: string, value: string | number) => {
    setForm((f) => ({ ...f, address: { ...f.address, [field]: value } }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.address.city.trim() || !form.address.street.trim()) {
      setError('İl ve açık adres zorunludur.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/api/admin/businesses', form);
      router.push('/dashboard/businesses');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
          ?.message ?? 'Bir hata oluştu';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const saveManualAddress = async () => {
    if (!form.address.city.trim() || !form.address.street.trim()) {
      setManualAddressError('İl ve açık adres zorunludur.');
      return;
    }
    setManualAddressError('');
    setGeocoding(true);
    try {
      const text = [form.address.street, form.address.district, form.address.city, form.address.postalCode, 'Türkiye'].filter(Boolean).join(', ');
      const { data: res } = await api.get<ApiSuccess<{ latitude: number; longitude: number } | null>>(
        `/api/places/geocode?address=${encodeURIComponent(text)}`,
      );
      setForm((f) => ({
        ...f,
        googlePlaceId: '',
        address: { ...f.address, latitude: res.data?.latitude ?? null, longitude: res.data?.longitude ?? null },
      }));
    } catch {
      setForm((f) => ({ ...f, googlePlaceId: '', address: { ...f.address, latitude: null, longitude: null } }));
    } finally {
      setGeocoding(false);
      setManualAddressOpen(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary';
  const labelCls = 'mb-1 block text-sm font-medium text-slate-700';

  return (
    <div>
      <Header
        title="Yeni İşletme Kayıt"
        subtitle="İşletme bilgilerini doldurun"
      />

      <form onSubmit={handleSubmit} className="mx-auto max-w-2xl space-y-6">
        {/* Sahip Bilgileri */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="mb-4 font-semibold text-slate-800">İşletme Sahibi</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Ad</label>
              <input
                className={inputCls}
                required
                value={form.ownerFirstName}
                onChange={(e) => setForm((f) => ({ ...f, ownerFirstName: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>Soyad</label>
              <input
                className={inputCls}
                required
                value={form.ownerLastName}
                onChange={(e) => setForm((f) => ({ ...f, ownerLastName: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>E-posta</label>
              <input
                className={inputCls}
                type="email"
                required
                value={form.ownerEmail}
                onChange={(e) => setForm((f) => ({ ...f, ownerEmail: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>Telefon</label>
              <input
                className={inputCls}
                value={form.ownerPhone}
                onChange={(e) => setForm((f) => ({ ...f, ownerPhone: e.target.value }))}
              />
            </div>
          </div>
        </div>

        {/* İşletme Bilgileri */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="mb-4 font-semibold text-slate-800">İşletme Bilgileri</h2>
          <div className="space-y-4">
            {/* İşletme Adı + Google Autocomplete */}
            <div className="relative" ref={dropdownRef}>
              <label className={labelCls}>
                İşletme Adı
                {loadingDetails && (
                  <span className="ml-2 text-xs text-slate-400">bilgiler yükleniyor...</span>
                )}
              </label>
              <input
                className={inputCls}
                required
                value={nameInput}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="İşletme adı yazın, Google'dan seçin"
                autoComplete="off"
              />
              {showDropdown && (
                <div className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg">
                  {predictions.map((p) => (
                    <button
                      key={p.place_id}
                      type="button"
                      className="w-full px-4 py-3 text-left text-sm hover:bg-slate-50 border-b border-slate-100 last:border-0"
                      onClick={() => handleSelectPlace(p)}
                    >
                      <div className="font-medium text-slate-800">
                        {p.structured_formatting.main_text}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.structured_formatting.secondary_text}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>Kategori</label>
              <select
                className={inputCls}
                required
                value={form.categoryId}
                onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
              >
                <option value="">Seçin...</option>
                {allCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls}>Açıklama</label>
              <textarea
                className={inputCls}
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>İşletme Telefonu</label>
                <input
                  className={inputCls}
                  required
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </div>
              <div>
                <label className={labelCls}>İşletme E-postası</label>
                <input
                  className={inputCls}
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="col-span-2">
                <label className={labelCls}>Website</label>
                <input
                  className={inputCls}
                  value={form.website}
                  onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
                  placeholder="https://"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Adres */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="mb-4 font-semibold text-slate-800">
            Adres
            {form.googlePlaceId && form.address.latitude != null && form.address.longitude != null ? (
              <span className="ml-2 text-xs font-normal text-green-600">
                Google’dan otomatik dolduruldu ({form.address.latitude.toFixed(4)}, {form.address.longitude.toFixed(4)})
              </span>
            ) : (
              <span className="ml-2 text-xs font-normal text-amber-500">
                İşletme adından Google önerisi seçilmedi
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={() => setManualAddressOpen(true)}
            className="mb-4 text-sm font-medium text-primary hover:underline"
          >
            {form.googlePlaceId && (!form.address.latitude || !form.address.longitude)
              ? 'Konum tam çekilemedi — adresi veya pini düzelt'
              : 'İşletmeni bulamadın mı? Adresi elle gir'}
          </button>
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Sokak / Adres</label>
              <input
                className={inputCls}
                required
                value={form.address.street}
                onChange={(e) => setAddr('street', e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Şehir</label>
                <input
                  className={inputCls}
                  required
                  value={form.address.city}
                  onChange={(e) => setAddr('city', e.target.value)}
                />
              </div>
              <div>
                <label className={labelCls}>İlçe</label>
                <input
                  className={inputCls}
                  value={form.address.district}
                  onChange={(e) => setAddr('district', e.target.value)}
                />
              </div>
              <div>
                <label className={labelCls}>Posta Kodu</label>
                <input
                  className={inputCls}
                  value={form.address.postalCode}
                  onChange={(e) => setAddr('postalCode', e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </div>
        )}

        <div className="flex gap-3 pb-8">
          <button
            type="button"
            onClick={() => router.push('/dashboard/businesses')}
            className="rounded-lg border border-slate-200 px-6 py-2 text-sm text-slate-600 hover:bg-slate-50"
          >
            İptal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-primary px-6 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Kaydediliyor...' : 'İşletmeyi Kaydet'}
          </button>
        </div>
      </form>
      {manualAddressOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="manual-address-title" className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="manual-address-title" className="text-lg font-semibold">Adresi elle gir</h2>
              <button type="button" onClick={() => setManualAddressOpen(false)} aria-label="Kapat" className="text-slate-500">✕</button>
            </div>
            <div className="space-y-3">
              <div><label className={labelCls}>İl *</label><input className={inputCls} value={form.address.city} onChange={(e) => setAddr('city', e.target.value)} placeholder="Örn. İstanbul" /></div>
              <div><label className={labelCls}>İlçe</label><input className={inputCls} value={form.address.district} onChange={(e) => setAddr('district', e.target.value)} placeholder="Örn. Kadıköy" /></div>
              <div><label className={labelCls}>Mahalle / Sokak / Açık adres *</label><textarea className={inputCls} value={form.address.street} onChange={(e) => setAddr('street', e.target.value)} placeholder="Mahalle, cadde, sokak, bina no" /></div>
              <div><label className={labelCls}>Posta kodu</label><input className={inputCls} value={form.address.postalCode} onChange={(e) => setAddr('postalCode', e.target.value)} /></div>
              <p className="text-xs text-slate-500">Adres önce Google ile çözümlenir. Sonuç bulunamazsa koordinatsız kaydedilir; sahte konum atanmaz.</p>
              {manualAddressError && <p className="text-sm text-red-600">{manualAddressError}</p>}
              <button type="button" disabled={geocoding} onClick={() => void saveManualAddress()} className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                {geocoding ? 'Konum aranıyor…' : 'Adresi kullan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
