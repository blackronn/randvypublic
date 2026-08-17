import { describe, expect, it } from 'vitest';
import { SECTION_PRESETS, availableSectionPresets } from './section-presets.js';

describe('availableSectionPresets', () => {
  it('hides presets the business already has', () => {
    const names = availableSectionPresets(['Erkek Bölümü']).map((p) => p.name);

    expect(names).not.toContain('Erkek Bölümü');
    expect(names).toContain('Kadın Bölümü');
  });

  it('matches case-insensitively without the Turkish dotted-I trap', () => {
    // 'i'.toLocaleUpperCase('tr') = 'İ' — bu yuzden karsilastirma KUCUK harfte
    // yapiliyor. Buyuk harfe cevirseydik "Bölümü" ile "BÖLÜMÜ" eslesmezdi.
    expect(availableSectionPresets(['  erkek bölümü  ']).map((p) => p.name))
      .not.toContain('Erkek Bölümü');
  });

  it('returns the whole catalogue for a business with no sections', () => {
    expect(availableSectionPresets([])).toHaveLength(SECTION_PRESETS.length);
  });
});

describe('section preset catalogue', () => {
  it('carries no icons', () => {
    // Emoji ikonlar bilincli olarak kaldirildi; ayirt edicilik renkle.
    for (const preset of SECTION_PRESETS) {
      expect(preset).not.toHaveProperty('icon');
    }
  });

  it('gives every preset a distinct name and colour', () => {
    expect(new Set(SECTION_PRESETS.map((p) => p.name)).size).toBe(SECTION_PRESETS.length);
    expect(new Set(SECTION_PRESETS.map((p) => p.color)).size).toBe(SECTION_PRESETS.length);
  });
});
