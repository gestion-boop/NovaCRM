export type ClientTab = 'suivi' | 'rdv' | 'agenda' | 'notes' | 'emails' | 'documents' | 'chat' | 'espace-client' | 'details';

// « rdv » est l’identifiant historique de l’onglet visible « Tâches ».
export const CLIENT_TASKS_TAB = 'rdv' as const;
export type ClientProfileDestinationTab = 'espace-client' | 'questionnaire' | typeof CLIENT_TASKS_TAB;

export function groupForClientTab(tab: ClientTab) {
  switch (tab) {
    case 'emails':
    case 'chat':
    case 'espace-client':
      return 'echanges';
    case 'documents':
    case 'details':
      return tab;
    default:
      return 'suivi';
  }
}
