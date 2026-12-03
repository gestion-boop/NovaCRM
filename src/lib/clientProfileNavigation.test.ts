import { describe, expect, it } from 'vitest';
import { groupForClientTab } from './clientProfileNavigation';

describe('rubriques de la fiche client', () => {
  it('conserve les accès aux tâches, RDV et notes dans Suivi', () => {
    expect(['suivi', 'rdv', 'agenda', 'notes'].map(tab => groupForClientTab(tab as 'suivi' | 'rdv' | 'agenda' | 'notes'))).toEqual(['suivi','suivi','suivi','suivi']);
  });
  it('regroupe les trois canaux sans confondre chat et espace client', () => {
    expect(groupForClientTab('chat')).toBe('echanges');
    expect(groupForClientTab('emails')).toBe('echanges');
    expect(groupForClientTab('espace-client')).toBe('echanges');
  });
  it('garde les documents et détails en accès direct', () => {
    expect(groupForClientTab('documents')).toBe('documents');
    expect(groupForClientTab('details')).toBe('details');
  });
});
