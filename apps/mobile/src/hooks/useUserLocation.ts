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
  const [permissionStatus, setPermissionStatus] = useState<LocationPermissionStatus>('undetermined');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadPosition = useCallback(async () => {
    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    setCoords({
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
    });
    setErrorMessage(null);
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
    permissionStatus === 'granted' && coords
      ? 'Konumuna göre yakındakiler'
      : permissionStatus === 'denied'
        ? 'Tüm işletmeler (konum kapalı)'
        : isLoading
          ? 'Konum aranıyor...'
          : 'Tüm işletmeler';

  return {
    coords,
    permissionStatus,
    isLoading,
    errorMessage,
    locationLabel,
    requestLocation,
  };
}
