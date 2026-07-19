/**
 * Randvy marka logosu — yeni marka: yuvarlatılmış kare, çapraz iki-ton yeşil
 * zemin üzerinde beyaz "R" + "rand" (ink) + "vy" (emerald) wordmark.
 * Kaynak görsel: assets/randvy-icon.svg
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontWeight } from '@/constants/theme';

interface RandvyLogoProps {
  /** Yazı yüksekliği (px). Mark ve boşluklar buna göre ölçeklenir. */
  size?: number;
  /** Sadece kare marka ikonunu gösterir; bilgi kartları/ikon yuvaları için. */
  markOnly?: boolean;
  /** Mark arka plan renkleri. Tek renk istenirse aynı rengi iki kez ver. */
  markColors?: readonly [string, string, ...string[]];
  /** "rand" yazısının rengi (varsayılan: ink). Koyu zeminde white verilir. */
  color?: string;
  /** "vy" rengi (varsayılan: emerald primary). */
  accent?: string;
  /** Mark içindeki R harfinin rengi (varsayılan: white). */
  markFg?: string;
}

export function RandvyLogo({
  size = 22,
  markOnly = false,
  markColors = ['#0E8F68', '#0E8F68', '#085C44', '#085C44'],
  color = colors.textPrimary,
  accent = colors.primary,
  markFg = colors.white,
}: RandvyLogoProps) {
  const markSize = size * 1.18;
  const locations = markColors.length === 4
    ? ([0, 0.5, 0.5, 1] as const)
    : ([0, 1] as const);
  const mark = (
    <LinearGradient
      colors={markColors}
      locations={locations}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: markSize,
        height: markSize,
        borderRadius: markSize * 0.28,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          color: markFg,
          fontSize: markSize * 0.62,
          fontWeight: fontWeight.extrabold,
          includeFontPadding: false,
          lineHeight: markSize * 0.72,
        }}
      >
        R
      </Text>
    </LinearGradient>
  );

  if (markOnly) return mark;

  return (
    <View style={[styles.row, { gap: size * 0.32 }]}>
      {mark}
      <Text style={[styles.word, { fontSize: size, color }]}>
        rand<Text style={{ color: accent }}>vy</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  word: {
    fontWeight: fontWeight.extrabold,
    letterSpacing: -0.9,
    lineHeight: undefined,
    includeFontPadding: false,
  },
});
