/**
 * Global font: Plus Jakarta Sans (Randvy brand typeface).
 *
 * expo-google-fonts ships each weight as a separate font family name, so a plain
 * `fontFamily` default would flatten weights on Android. Instead we patch
 * Text/TextInput render to map the requested `fontWeight` to the matching
 * Jakarta family — every existing `fontWeight` keeps working, the typeface just
 * becomes Plus Jakarta Sans on both iOS and Android.
 *
 * Call applyGlobalFont() once, before the first render (in _layout).
 */
import React from 'react';
import { StyleSheet, Text, TextInput, type TextStyle } from 'react-native';

const FAMILY: Record<string, string> = {
  '100': 'PlusJakartaSans_400Regular',
  '200': 'PlusJakartaSans_200ExtraLight',
  '300': 'PlusJakartaSans_300Light',
  '400': 'PlusJakartaSans_400Regular',
  '500': 'PlusJakartaSans_500Medium',
  '600': 'PlusJakartaSans_600SemiBold',
  '700': 'PlusJakartaSans_700Bold',
  '800': 'PlusJakartaSans_800ExtraBold',
  '900': 'PlusJakartaSans_800ExtraBold',
  normal: 'PlusJakartaSans_400Regular',
  bold: 'PlusJakartaSans_700Bold',
};

function familyForStyle(style: unknown): string {
  const flat = (StyleSheet.flatten(style as TextStyle) ?? {}) as TextStyle;
  // If a component explicitly set its own fontFamily, respect it.
  if (flat.fontFamily) return flat.fontFamily;
  const weight = flat.fontWeight != null ? String(flat.fontWeight) : '400';
  return FAMILY[weight] ?? FAMILY['400'];
}

let applied = false;

export function applyGlobalFont(): void {
  if (applied) return;
  applied = true;

  for (const Comp of [Text, TextInput] as const) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyComp = Comp as any;
    const baseRender = anyComp.render;
    if (typeof baseRender !== 'function') continue;

    anyComp.render = function patchedRender(...args: unknown[]) {
      const element = baseRender.apply(this, args);
      if (!element || !element.props) return element;
      const fontFamily = familyForStyle(element.props.style);
      // fontFamily first so an explicit per-component family/style still wins.
      return React.cloneElement(element, {
        style: [{ fontFamily }, element.props.style],
      });
    };
  }
}
