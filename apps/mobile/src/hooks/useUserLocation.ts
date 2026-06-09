import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export type LocationPermissionStatus = 'undetermined' | 'granted' | 'denied';

export interface UserCoords {
  latitude: number;
  longitude: number;
}

export function useUserLocation() {
  const [coords, setCoords] = useState<UserCoords | null>(null);
  const [placeLabel, setPlaceLabel] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<LocationPermissionStatus>('undetermined');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadPosition = useCallback(async () => {
    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const c = {
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
    };
    setCoords(c);
    setErrorMessage(null);
    // Koordinatı okunur adrese çevir (sokak / mahalle / ilçe / şehir).
    try {
      const g = (await Location.reverseGeocodeAsync(c))[0];
      if (g) {
        const parts = [g.name || g.street, g.district || g.subregion, g.city || g.region].filter(
          Boolean,
        ) as string[];
        const label = Array.from(new Set(parts)).join(', ');
        if (label) setPlaceLabel(label);
      }
    } catch {
      /* reverse geocode başarısızsa etiket genel kalır */
    }
  }, []);

  const requestLocation = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setPermissionStatus('denied');
        setErrorMessage('Cihazda konum servisleri kapalı. Ayarlardan açabilirsin.');
        return;
      }

      const { status: existing } = await Location.getForegroundPermissionsAsync();
      let finalStatus = existing;

      if (existing !== Location.PermissionStatus.GRANTED) {
        const { status } = await Location.requestForegroundPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== Location.PermissionStatus.GRANTED) {
        setPermissionStatus('denied');
        setCoords(null);
        if (Platform.OS === 'web') {
          setErrorMessage('Tarayıcıda konum izni verilmedi veya desteklenmiyor.');
        } else {
          setErrorMessage('Konum izni verilmedi. Yakındaki işletmeler için izin gerekli.');
        }
        return;
      }

      setPermissionStatus('granted');
      await loadPosition();
    } catch {
      setPermissionStatus('denied');
      setCoords(null);
      setErrorMessage('Konum alınamadı. Tekrar deneyebilirsin.');
    } finally {
      setIsLoading(false);
    }
  }, [loadPosition]);

  useEffect(() => {
    void requestLocation();
  }, [requestLocation]);

  const locationLabel =
    permissionStatus === 'granted'
      ? placeLabel ?? (coords ? 'Konumuna göre yakındakiler' : 'Konum aranıyor...')
      : permissionStatus === 'denied'
        ? 'Konum seç'
        : isLoading
          ? 'Konum aranıyor...'
          : 'Konum seç';

  return {
    coords,
    placeLabel,
    permissionStatus,
    isLoading,
    errorMessage,
    locationLabel,
    requestLocation,
  };
}
