import { describe, it, expect, vi, afterEach } from 'vitest';
import { bankDecisionForPipeline, nextPipelineTasks, pipelineDueLabel } from './pipelineCourtage';
import type { Task } from '@/types';

const stages = ['Prise de contact', 'Montage bancaire', 'En Banque', 'Att Retour Caution',
  'Accord banque / Rendez-vous', 'Attente édition des offres', 'Décompte / Rendez-vous notaire', 'Dossier facture'];

describe('Couleurs d’accord sur le pipeline Conseils Finances', () => {
  it('conserve les trois décisions jusqu’au retour caution inclus', () => {
    for (const stage of stages.slice(0, 4)) {
      expect(bankDecisionForPipeline('accord', stage, stages)?.couleur).toBe('#22c55e');
      expect(bankDecisionForPipeline('refus_accord_travail', stage, stages)?.couleur).toBe('#eab308');
      expect(bankDecisionForPipeline('refus', stage, stages)?.couleur).toBe('#ef4444');
    }
  });
  it('neutralise dès RDV banque, y compris les variantes actuelles et les étapes suivantes', () => {
    for (const stage of ['RDV banque', 'Rendez-vous banque', ...stages.slice(4)]) {
      for (const decision of ['accord', 'refus', 'refus_accord_travail'] as const) {
        expect(bankDecisionForPipeline(decision, stage, stages)).toBeNull();
      }
    }
  });
  it('gère les libellés personnalisés après la caution, sans effacer la décision sur la caution', () => {
    const custom = ['Prise de contact', 'Attente de retour de la caution', 'Finalisation interne'];
    expect(bankDecisionForPipeline('accord', custom[1], custom)?.court).toBe('Accord');
    expect(bankDecisionForPipeline('accord', custom[2], custom)).toBeNull();
    expect(bankDecisionForPipeline(undefined, custom[0], custom)).toBeNull();
  });
});

describe('Prochaine action par dossier', () => {
  afterEach(() => vi.useRealTimers());
  it('affiche la plus urgente parmi les tâches à faire, sans mélanger les agences', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 10));
    const task = (id: string, dueDate: string, extra?: Partial<Task>): Task =>
      ({ id, dueDate, contactId: 'C1', agencyId: 'CF', completed: false, title: id, createdAt: '', ...extra });
    const map = nextPipelineTasks([
      task('Autre agence', '2026-11-25', { agencyId: 'NV' }),
      task('Terminée', '2026-11-26', { completed: true }),
      task('Aujourd’hui', '2026-12-03'),
      task('Relancer la banque', '2026-12-01T10:00:00'),
      task('Sans date', '', { contactId: 'C2' }),
      task('Pièces', '2026-12-03', { contactId: 'C3' }),
    ], 'CF');
    expect(map.get('C1')?.task.title).toBe('Relancer la banque');
    expect(pipelineDueLabel(map.get('C1')!)).toBe('En retard · 2 j');
    expect(pipelineDueLabel(map.get('C2')!)).toBe('Sans échéance');
    expect(pipelineDueLabel(map.get('C3')!)).toBe('Aujourd’hui');
  });
});
