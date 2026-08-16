import { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';
import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

/** Geocode tutmazsa haritanın açılacağı yer: İstanbul merkez. */
const FALLBACK = { latitude: 41.0082, longitude: 28.9784 };
const DELTA = { latitudeDelta: 0.01, longitudeDelta: 0.01 };

interface Props {
  visible: boolean;
  /** Geocode'dan gelen tahmini konum; yoksa cihaz konumu veya İstanbul kullanılır. */
  initial?: { latitude: number | null; longitude: number | null };
  /** Haritanın üstünde gösterilen adres özeti. */
  addressLabel?: string;
  onCancel: () => void;
  onConfirm: (coords: { latitude: number; longitude: number }) => void;
}

/**
 * İşletme konumunu haritadan seçtirir.
 *
 * Adres araması her zaman doğru koordinat vermiyor (özellikle yeni açılan ya da
 * Google'da kaydı olmayan işletmelerde). Bu ekran olmadan koordinat boş kalıyor
 * ve işletme haritada/yakındakiler aramasında hiç çıkmıyordu.
 */
export function LocationPickerModal({ visible, initial, addressLabel, onCancel, onConfirm }: Props) {
  const mapRef = useRef<MapView>(null);
  const [region, setRegion] = useState<Region>({ ...FALLBACK, ...DELTA });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setReady(false);

    void (async () => {
      // 1) Geocode sonucu varsa onu kullan.
      if (initial?.latitude != null && initial?.longitude != null) {
        setRegion({ latitude: initial.latitude, longitude: initial.longitude, ...DELTA });
        setReady(true);
        return;
      }

      // 2) Yoksa cihaz konumu — işletme sahibi genelde işletmesinde oluyor.
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.granted) {
          const position = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          setRegion({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            ...DELTA,
          });
          setReady(true);
          return;
        }
      } catch {
        /* izin yoksa veya konum alınamazsa aşağıdaki varsayılana düş */
      }

      // 3) Son çare: İstanbul merkez.
      setRegion({ ...FALLBACK, ...DELTA });
      setReady(true);
    })();
  }, [visible, initial?.latitude, initial?.longitude]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={s.container}>
        <View style={s.header}>
          <TouchableOpacity onPress={onCancel} hitSlop={8}>
            <Feather name="x" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Konumu Seç</Text>
            {addressLabel ? (
              <Text style={s.subtitle} numberOfLines={1}>{addressLabel}</Text>
            ) : null}
          </View>
        </View>

        <View style={s.mapWrap}>
          {ready && (
            <MapView
              ref={mapRef}
              style={StyleSheet.absoluteFill}
              initialRegion={region}
              onRegionChangeComplete={setRegion}
              showsUserLocation
              showsMyLocationButton={false}
            />
          )}

          {/*
            Pin haritanın tam ortasında sabit durur, kullanıcı haritayı kaydırır.
            Sürüklenebilir Marker'a göre hem daha hassas hem de parmak pini
            kapatmıyor.
          */}
          <View style={s.pinWrap} pointerEvents="none">
            <Feather name="map-pin" size={36} color={colors.primary} />
            <View style={s.pinShadow} />
          </View>

          <TouchableOpacity
            style={s.myLocationBtn}
            onPress={() => void (async () => {
              try {
                const permission = await Location.requestForegroundPermissionsAsync();
                if (!permission.granted) return;
                const position = await Location.getCurrentPositionAsync({
                  accuracy: Location.Accuracy.Balanced,
                });
                const next = {
                  latitude: position.coords.latitude,
                  longitude: position.coords.longitude,
                  ...DELTA,
                };
                setRegion(next);
                mapRef.current?.animateToRegion(next, 400);
              } catch {
                /* yoksay */
              }
            })()}
          >
            <Feather name="crosshair" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <View style={s.footer}>
          <Text style={s.hint}>
            Haritayı kaydırarak işletmenizin tam konumunu pinin altına getirin.
          </Text>
          <Text style={s.coords}>
            📍 {region.latitude.toFixed(5)}, {region.longitude.toFixed(5)}
          </Text>
          <TouchableOpacity
            style={s.confirmBtn}
            onPress={() => onConfirm({ latitude: region.latitude, longitude: region.longitude })}
          >
            <Text style={s.confirmText}>Bu Konumu Kullan</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[3],
    paddingHorizontal: spacing[4], paddingTop: spacing[12], paddingBottom: spacing[3],
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold as any, color: colors.textPrimary },
  subtitle: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  mapWrap: { flex: 1 },
  pinWrap: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center',
    // Pin ucu merkeze denk gelsin diye ikonu yarım boy yukarı kaydır.
    paddingBottom: 36,
  },
  pinShadow: {
    width: 8, height: 4, borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.25)', marginTop: -2,
  },
  myLocationBtn: {
    position: 'absolute', right: spacing[4], bottom: spacing[4],
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border,
  },
  footer: {
    padding: spacing[4], gap: spacing[2],
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  hint: { fontSize: fontSize.xs, color: colors.textSecondary },
  coords: { fontSize: fontSize.sm, color: colors.textPrimary, fontWeight: fontWeight.medium as any },
  confirmBtn: {
    marginTop: spacing[1], height: 50, borderRadius: radius.lg,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary,
  },
  confirmText: { color: colors.white, fontSize: fontSize.md, fontWeight: fontWeight.bold as any },
});
