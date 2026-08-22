import * as Application from 'expo-application';
import Constants from 'expo-constants';

// Tek kaynak: surum yazisi ekranlarda sabit yazilmiyor, native build'den okunuyor.
// nativeApplicationVersion gercek native surum; OTA ile gelen bundle'da da bu deger
// native build'inkidir. Expo Go / web gibi native surumun olmadigi yerlerde manifest
// (expoConfig.version) devreye girer. app-update.service.ts de ayni sabiti kullanir,
// boylece sunucuya gonderilen surum ile ekranda gorunen surum asla ayrismaz.
export const APP_VERSION: string =
  Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0';

export const APP_VERSION_LABEL = `Randvy v${APP_VERSION}`;
