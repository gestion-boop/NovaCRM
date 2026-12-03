export type ClientTab = 'suivi' | 'rdv' | 'agenda' | 'notes' | 'emails' | 'documents' | 'chat' | 'espace-client' | 'details';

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
