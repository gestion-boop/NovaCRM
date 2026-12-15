import { describe, expect, it } from 'vitest';
import { pourcentageEnvoi } from './envoiAvecProgression';

describe('pourcentageEnvoi', () => {
  it('convertit un avancement en pourcentage entier', () => {
    expect(pourcentageEnvoi(0, 200)).toBe(0);
    expect(pourcentageEnvoi(50, 200)).toBe(25);
    expect(pourcentageEnvoi(1, 3)).toBe(33);
    expect(pourcentageEnvoi(200, 200)).toBe(100);
  });

  it('borne le résultat entre 0 et 100', () => {
    expect(pourcentageEnvoi(250, 200)).toBe(100);
    expect(pourcentageEnvoi(-5, 200)).toBe(0);
  });

  it('renvoie 0 quand le total est inconnu ou invalide', () => {
    expect(pourcentageEnvoi(10, 0)).toBe(0);
    expect(pourcentageEnvoi(10, -1)).toBe(0);
    expect(pourcentageEnvoi(Number.NaN, 100)).toBe(0);
    expect(pourcentageEnvoi(10, Number.POSITIVE_INFINITY)).toBe(0);
  });
});
