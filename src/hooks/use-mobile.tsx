import * as React from "react";

// Même seuil que la variante md: de Tailwind. La présentation React et la
// barre mobile doivent lire la même mesure, y compris au retour d'iOS.
const DESKTOP_QUERY = "(min-width: 768px)";

function readMobileSnapshot() {
  if (typeof window === "undefined") return false;
  const desktop = window.matchMedia?.(DESKTOP_QUERY);
  return desktop ? !desktop.matches : window.innerWidth < 768;
}

function subscribeToMobileLayout(notify: () => void) {
  const desktop = window.matchMedia?.(DESKTOP_QUERY);
  desktop?.addEventListener?.("change", notify);
  window.addEventListener("resize", notify);
  window.addEventListener("pageshow", notify);
  document.addEventListener("visibilitychange", notify);
  return () => {
    desktop?.removeEventListener?.("change", notify);
    window.removeEventListener("resize", notify);
    window.removeEventListener("pageshow", notify);
    document.removeEventListener("visibilitychange", notify);
  };
}

export function useIsMobile() {
  // Lit la règle CSS dès le premier rendu, sans rendre d'abord le bureau.
  return React.useSyncExternalStore(subscribeToMobileLayout, readMobileSnapshot, () => false);
}

// Signalé (31/08/2026) : sur un Honor Magic V3 déplié, plus rien ne défilait
// dans la fiche client. Ce téléphone pliable mesure environ 800 px CSS de
// large une fois ouvert — il passe donc au-dessus du seuil de 768 px et
// l'application le traite comme un ordinateur de bureau, alors que c'est un
// écran tactile tenu à la main. Le verrou de défilement réservé au bureau
// (App.tsx, panneau Nova ouvert) s'appliquait donc à lui, sans molette ni
// autre moyen de s'en sortir.
//
// On ne touche pas au seuil de 768 px, qui gouverne toute la mise en page :
// le déplacer changerait l'affichage de tout le monde. On expose seulement
// la nature du pointeur, pour que les comportements qui n'ont de sens qu'à
// la souris puissent s'en tenir à la souris.
export function useIsCoarsePointer() {
  const [coarse, setCoarse] = React.useState(false);

  React.useEffect(() => {
    const mql = window.matchMedia('(pointer: coarse)');
    const onChange = () => setCoarse(mql.matches);
    mql.addEventListener('change', onChange);
    setCoarse(mql.matches);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return coarse;
}
