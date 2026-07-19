import Toast from 'react-native-toast-message';

export async function setClipboardString(text: string) {
  try {
    // ExpoClipboard native module is absent in some TestFlight builds; keep it lazy
    // so screens that merely import clipboard helpers don't crash on mount.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Clipboard = require('expo-clipboard') as typeof import('expo-clipboard');
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    Toast.show({
      type: 'error',
      text1: 'Kopyalama kullanılamıyor',
      text2: 'Bu build’de pano modülü yok. Paylaş seçeneğini kullanabilirsiniz.',
    });
    return false;
  }
}
