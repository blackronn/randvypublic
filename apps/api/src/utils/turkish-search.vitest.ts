import { describe, expect, it } from 'vitest';
import { turkishSearchVariants } from './turkish-search.js';

describe('turkishSearchVariants', () => {
  it('matches common Turkish service searches typed with an ASCII keyboard', () => {
    expect(turkishSearchVariants('sac kesimi')).toContain('saç kesimi');
    expect(turkishSearchVariants('guzellik')).toContain('güzellik');
    expect(turkishSearchVariants('sisli')).toContain('şişli');
  });

  it('also includes the ASCII form when the query contains Turkish characters', () => {
    expect(turkishSearchVariants('Saç Kesimi')).toContain('Sac Kesimi');
  });

  it('normalizes whitespace and ignores empty input', () => {
    expect(turkishSearchVariants('  sac   kesimi  ')).toContain('sac kesimi');
    expect(turkishSearchVariants('   ')).toEqual([]);
  });
});
