/**
 * Avatar yükleme yardımcısı.
 *
 * İki mod:
 *  - pickAndUploadAvatar(): generic /upload/image endpoint'ine yükler, URL döner
 *    (kullanım: işletme/customer/cover fotoğrafları)
 *  - pickAndUploadStaffAvatar(): doğrudan staff'ın kendi avatar endpoint'ine yükler
 *    (kullanım: my-profile — staff kendi fotoğrafını yükleyebilsin)
 */
import * as ImagePicker from 'expo-image-picker';
import { API_URL } from '@/services/api';
import { useAuthStore } from '@/stores/auth.store';

export interface UploadedImage {
  url: string;
  filename: string;
}

export interface StaffAvatarResult {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  updatedAt: string;
}

type SourceMode = 'library' | 'camera';

async function pickImage(source: SourceMode) {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Kamera izni gerekli');
    return ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
  }
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Galeri erişim izni gerekli');
  return ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.85,
  });
}

function buildImageForm(asset: ImagePicker.ImagePickerAsset, field = 'image'): FormData {
  const form = new FormData();
  const filename = asset.fileName ?? `avatar-${Date.now()}.jpg`;
  const mime = asset.mimeType ?? (filename.endsWith('.png') ? 'image/png' : 'image/jpeg');

  // React Native FormData — URI'yi olduğu gibi kullan (file:// dahil)
  form.append(field, {
    uri: asset.uri,
    name: filename,
    type: mime,
  } as any);

  return form;
}

/**
 * Genel amaçlı avatar yükleme — /api/upload/image?type=avatar
 * Sonra başka bir endpoint'e avatarUrl olarak set edilebilir.
 */
export async function pickAndUploadAvatar(source: SourceMode = 'library'): Promise<UploadedImage | null> {
  const result = await pickImage(source);
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];

  const form = buildImageForm(asset, 'image');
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

/**
 * Staff dedicated avatar endpoint'i — tek istek ile yükler + staff.avatarUrl'i günceller.
 * Staff kendi fotoğrafını yükleyebilir; owner herhangi birinin.
 */
export async function pickAndUploadStaffAvatar(
  businessId: string,
  staffId: string,
  source: SourceMode = 'library',
): Promise<StaffAvatarResult | null> {
  const result = await pickImage(source);
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];

  const form = buildImageForm(asset, 'image');
  const token = useAuthStore.getState().accessToken;

  const res = await fetch(
    `${API_URL}/api/businesses/${businessId}/staff/${staffId}/avatar`,
    {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: form,
    },
  );

  if (!res.ok) {
    const text = await res.text();
    console.error('[staff-avatar] Hata:', res.status, text);
    throw new Error(`Yükleme başarısız: ${res.status}`);
  }

  const json = (await res.json()) as { data: StaffAvatarResult };
  return json.data;
}

/**
 * Staff fotoğrafını sil.
 */
export async function deleteStaffAvatar(businessId: string, staffId: string): Promise<void> {
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(
    `${API_URL}/api/businesses/${businessId}/staff/${staffId}/avatar`,
    {
      method: 'DELETE',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    },
  );
  if (!res.ok) {
    throw new Error(`Silme başarısız: ${res.status}`);
  }
}
