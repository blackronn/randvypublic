import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';

/**
 * BARKOD OKUYUCU
 *
 * Tek is yapar: kamerayi acar, ilk gecerli barkodu yakalar, kapanir ve kodu
 * geri verir. "Ne yapilacagi" (urunu bul, formu doldur, sepete at) CAGIRANIN
 * isi — ayni okuyucu hem urun formunda hem kasada kullanilsin diye.
 *
 * DIKKAT — NATIVE MODUL: expo-camera OTA ile eski paketlere gonderilemez;
 * bu bileseni kullanan ekranlar ancak expo-camera iceren binary'de (>=1.0.5)
 * calisir. Eski binary'ye OTA'lansaydi uygulama acilista cokerdi.
 */

interface Props {
  visible: boolean;
  onClose: () => void;
  onScanned: (barcode: string) => void;
}

export function BarcodeScannerModal({ visible, onClose, onScanned }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  // Ayni kare icinde onBarcodeScanned pes pese ates eder; ilkinden sonrasi
  // yutulmali yoksa cagiran ayni kodu 5-6 kez alir.
  const handledRef = useRef(false);
  const [torch, setTorch] = useState(false);

  useEffect(() => {
    if (visible) {
      handledRef.current = false;
      setTorch(false);
      if (permission && !permission.granted && permission.canAskAgain) {
        void requestPermission();
      }
    }
    // permission nesnesi her render'da degisebilir; yalnizca acilista sor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleScan = ({ data }: { data: string }) => {
    if (handledRef.current) return;
    const code = (data ?? '').trim();
    if (!code) return;
    handledRef.current = true;
    onScanned(code);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={s.root}>
        {!permission ? (
          <View style={s.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : !permission.granted ? (
          <View style={s.center}>
            <Feather name="camera-off" size={40} color={colors.textTertiary} />
            <Text style={s.permTitle}>Kamera izni gerekli</Text>
            <Text style={s.permText}>
              Barkod okutmak için kamera erişimine izin ver. İzni telefonun
              ayarlarından da açabilirsin.
            </Text>
            {permission.canAskAgain && (
              <TouchableOpacity style={s.permBtn} onPress={() => void requestPermission()}>
                <Text style={s.permBtnText}>İzin ver</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            // QR bilerek dahil: isletmeler ic etiketlerinde QR kullanabiliyor.
            barcodeScannerSettings={{
              barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14', 'qr'],
            }}
            onBarcodeScanned={handleScan}
          />
        )}

        {/* Nisan cercevesi + ust bar kameranin USTUNE cizilir */}
        {permission?.granted && (
          <View pointerEvents="none" style={s.overlay}>
            <View style={s.frame} />
            <Text style={s.hint}>Barkodu çerçevenin içine hizala</Text>
          </View>
        )}

        <View style={s.topBar}>
          <TouchableOpacity style={s.topBtn} onPress={onClose} hitSlop={10}>
            <Feather name="x" size={24} color="#fff" />
          </TouchableOpacity>
          {permission?.granted && (
            <TouchableOpacity style={s.topBtn} onPress={() => setTorch((t) => !t)} hitSlop={10}>
              <Feather name={torch ? 'zap-off' : 'zap'} size={22} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[6],
    gap: spacing[3],
  },
  permTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold as never, color: '#fff' },
  permText: { fontSize: fontSize.sm, color: '#bbb', textAlign: 'center', lineHeight: 20 },
  permBtn: {
    marginTop: spacing[2],
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[3],
  },
  permBtnText: { color: '#fff', fontSize: fontSize.md, fontWeight: fontWeight.semibold as never },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  frame: {
    width: '78%',
    height: 190,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
    borderRadius: radius.lg,
  },
  hint: { marginTop: spacing[3], color: '#fff', fontSize: fontSize.sm },
  topBar: {
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
  },
  topBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
