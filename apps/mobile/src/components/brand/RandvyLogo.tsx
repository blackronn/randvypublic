/**
 * Randvy marka logosu — Claude Design "Randvy Mobil" tasarımına göre.
 * Yuvarlatılmış kare içinde onay (check) işareti + "rand" (ink) + "vy" (emerald).
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, fontWeight } from '@/constants/theme';

interface RandvyLogoProps {
  /** Yazı yüksekliği (px). Mark ve boşluklar buna göre ölçeklenir. */
  size?: number;
  /** "rand" yazısının rengi (varsayılan: ink). Koyu zeminde white verilir. */
  color?: string;
  /** Mark zemini + "vy" rengi (varsayılan: emerald primary). */
  accent?: string;
  /** Mark içindeki check rengi (varsayılan: white). */
  markFg?: string;
}

export function RandvyLogo({
  size = 22,
  color = colors.textPrimary,
  accent = colors.primary,
  markFg = colors.white,
}: RandvyLogoProps) {
  const markSize = size * 1.18;
  return (
    <View style={[styles.row, { gap: size * 0.32 }]}>
      <View
        style={{
          width: markSize,
          height: markSize,
          borderRadius: markSize * 0.34,
          backgroundColor: accent,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Feather name="check" size={markSize * 0.62} color={markFg} style={{ fontWeight: '900' }} />
      </View>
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
