/**
 * Avatar yükleme yardımcısı.
 * Galeriden seç → backend'e yükle → yeni avatarUrl döner.
 */
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { API_URL } from '@/services/api';
import { useAuthStore } from '@/stores/auth.store';

export interface UploadedImage {
  url: string;
  filename: string;
}

export async function pickAndUploadAvatar(): Promise<UploadedImage | null> {
  // İzin
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Galeri erişim izni gerekli');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.85,
  });

  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];

  // FormData
  const form = new FormData();
  const filename = asset.fileName ?? `avatar-${Date.now()}.jpg`;
  const mime =
    asset.mimeType ?? (filename.endsWith('.png') ? 'image/png' : 'image/jpeg');

  // React Native FormData — URI'yi olduğu gibi kullan (file:// dahil)
  form.append('image', {
    uri: asset.uri,
    name: filename,
    type: mime,
  } as any);

  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`${API_URL}/api/upload/image?type=avatar`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      // Content-Type'ı EKLEMEYİN — fetch FormData için boundary'yi otomatik ayarlar
    },
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    console.error('[avatar-upload] Hata:', res.status, text);
    throw new Error(`Yükleme başarısız: ${res.status}`);
  }

  const json = (await res.json()) as { data: UploadedImage };
  return json.data;
}
