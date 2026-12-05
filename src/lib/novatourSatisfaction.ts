// Classement NovaTour : indépendant des montants commerciaux.
export const satisfactionStages = ['Très satisfait','Satisfait','Moyennement satisfait','Peu satisfait'] as const;
export type SatisfactionStage = typeof satisfactionStages[number];
export function classifySatisfaction(satisfaction: number, usability: number): { score: number; stage: SatisfactionStage } {
  if (![satisfaction, usability].every(n => Number.isInteger(n) && n >= 1 && n <= 4)) throw new Error('Réponse invalide');
  const score = (satisfaction + usability) * 12.5;
  return { score, stage: score >= 87.5 ? satisfactionStages[0] : score >= 62.5 ? satisfactionStages[1] : score >= 37.5 ? satisfactionStages[2] : satisfactionStages[3] };
}
