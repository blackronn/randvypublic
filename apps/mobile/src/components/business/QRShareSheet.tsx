/**
 * QR Kod + Online Randevu Linki Paylaşım Sheet'i
 *
 * QR kodunu quickchart.io üzerinden Image olarak yükler (zero-dep).
 * Native Share + Clipboard ile link/QR paylaşım sağlar.
 */
import { useEffect, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { colors, fontSize, fontWeight, radius, spacing } from '@/constants/theme';
import { API_URL } from '@/services/api';

interface Props {
  visible: boolean;
  onClose: () => void;
  slug: string;
  name: string;
}

/** API_URL'den web sitesinin URL'ini türet — API host'tan port 3001'i tahmin et */
function deriveWebUrl(apiUrl: string): string {
  // ngrok / production → API ile aynı host
  if (apiUrl.includes('ngrok') || apiUrl.includes('appointly')) {
    return apiUrl.replace(':4000', '').replace('api.', '');
  }
  // Localhost → 3001
  return apiUrl.replace(':4000', ':3001');
}

export function QRShareSheet({ visible, onClose, slug, name }: Props) {
  const [copied, setCopied] = useState(false);
  const [qrLoading, setQrLoading] = useState(true);

  const webUrl = deriveWebUrl(API_URL);
  const bookingUrl = `${webUrl}/salon/${slug}`;
  const qrUrl = `https://quickchart.io/qr?text=${encodeURIComponent(bookingUrl)}&size=320&margin=2&ecLevel=Q`;

  useEffect(() => {
    if (visible) setQrLoading(true);
  }, [visible]);

  const copyLink = async () => {
    await Clipboard.setStringAsync(bookingUrl);
    setCopied(true);
    Toast.show({ type: 'success', text1: '✓ Link kopyalandı' });
    setTimeout(() => setCopied(false), 2000);
  };

  const shareLink = async () => {
    try {
      await Share.share({
        message: `${name} ile online randevu al: ${bookingUrl}`,
        url: bookingUrl, // iOS
        title: name,
      });
    } catch {/* user cancelled */}
  };

  const openWebsite = () => {
    Linking.openURL(bookingUrl).catch(() => {});
  };

  const shareWhatsApp = () => {
    const text = encodeURIComponent(`${name} ile online randevu al: ${bookingUrl}`);
    Linking.openURL(`whatsapp://send?text=${text}`).catch(() => {
      Linking.openURL(`https://wa.me/?text=${text}`).catch(() => {});
    });
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={s.overlay}>
        <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={s.sheet}>
          {/* Drag handle */}
          <View style={s.handle} />

          {/* Header */}
          <View style={s.header}>
            <Text style={s.title}>QR Kod & Online Randevu</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Feather name="x" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* QR */}
          <View style={s.qrCard}>
            <Image
              source={{ uri: qrUrl }}
              style={s.qr}
              onLoad={() => setQrLoading(false)}
              onError={() => setQrLoading(false)}
            />
            {qrLoading && (
              <View style={s.qrLoading}>
                <Text style={s.qrLoadingText}>QR yükleniyor...</Text>
              </View>
            )}
          </View>

          <Text style={s.hint}>
            Bu kodu işyerinizde sergileyin — müşteriler tarayıp anında randevu alsın.
          </Text>

          {/* URL */}
          <View style={s.urlBox}>
            <Text style={s.url} numberOfLines={1}>{bookingUrl}</Text>
            <TouchableOpacity style={s.copyBtn} onPress={copyLink}>
              <Feather name={copied ? 'check' : 'copy'} size={14} color={colors.primary} />
              <Text style={s.copyBtnText}>{copied ? 'Kopyalandı' : 'Kopyala'}</Text>
            </TouchableOpacity>
          </View>

          {/* Action buttons */}
          <View style={s.actionGrid}>
            <ActionBtn icon="share-2" label="Paylaş" color={colors.primary} onPress={shareLink} primary />
            <ActionBtn icon="external-link" label="Sayfayı Aç" color={colors.textSecondary} onPress={openWebsite} />
          </View>

          {/* Social shortcuts */}
          <Text style={s.socialLabel}>Hızlı paylaş:</Text>
          <View style={s.socialRow}>
            <SocialBtn label="WhatsApp" color="#25D366" onPress={shareWhatsApp} />
            <SocialBtn label="Instagram" color="#E1306C" onPress={() => {
              copyLink();
              Toast.show({ type: 'info', text1: 'Link kopyalandı', text2: "Instagram'da bio veya story'ye yapıştırın" });
            }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ActionBtn({
  icon,
  label,
  color,
  onPress,
  primary,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        s.actionBtn,
        primary ? { backgroundColor: color } : { borderWidth: 1, borderColor: colors.border + '80' },
      ]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Feather name={icon} size={16} color={primary ? colors.white : color} />
      <Text style={[s.actionBtnText, { color: primary ? colors.white : color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function SocialBtn({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[s.socialBtn, { backgroundColor: color }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Text style={s.socialBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing[5],
    paddingTop: spacing[3],
    paddingBottom: spacing[8],
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing[3],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing[4],
  },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary },

  qrCard: {
    alignSelf: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing[3],
    borderWidth: 2,
    borderColor: colors.border + '66',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  qr: { width: 200, height: 200 },
  qrLoading: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background + 'cc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrLoadingText: { fontSize: fontSize.xs, color: colors.textTertiary },

  hint: {
    textAlign: 'center',
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: spacing[3],
    marginBottom: spacing[4],
    lineHeight: 20,
  },

  urlBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingLeft: spacing[3],
    paddingRight: spacing[1],
    paddingVertical: spacing[1],
    borderWidth: 1,
    borderColor: colors.border + '66',
    gap: spacing[2],
    marginBottom: spacing[4],
  },
  url: { flex: 1, fontSize: fontSize.sm, color: colors.textSecondary },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: radius.sm,
    backgroundColor: colors.primary + '12',
  },
  copyBtnText: { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary },

  actionGrid: { flexDirection: 'row', gap: spacing[2], marginBottom: spacing[4] },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: radius.md,
  },
  actionBtnText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold },

  socialLabel: { fontSize: fontSize.xs, color: colors.textTertiary, marginBottom: spacing[2] },
  socialRow: { flexDirection: 'row', gap: spacing[2] },
  socialBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialBtnText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.white },
});
