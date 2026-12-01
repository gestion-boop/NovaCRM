# Carte de visite digitale → fiche dans le CRM

Le formulaire de la carte (nom, prénom, téléphone, e-mail, description) envoie
une requête au CRM, qui crée une fiche attribuée au collaborateur propriétaire
de la carte. Le visiteur n'a pas besoin de compte.

## Réglages à faire une seule fois (Vercel → Settings → Environment Variables)

| Variable | Rôle | Exemple |
|---|---|---|
| `CARTE_VISITE_CLE` | Clé partagée entre la carte et le CRM (à inventer : 30+ caractères au hasard). | `k9XmP2…` |
| `CARTE_VISITE_ORIGINES` | (facultatif) Domaines autorisés à appeler le CRM, séparés par des virgules. Sans valeur, tous les domaines sont acceptés. | `https://carte.novavisio.fr` |
| `CARTE_VISITE_CONSEILLER_DEFAUT` | (facultatif) Identifiant ou e-mail du collaborateur qui reçoit la fiche si la carte n'en précise pas. | `4f6eea64-…` |

`SUPABASE_SERVICE_ROLE_KEY` est déjà configurée (utilisée par les autres routes).
Après avoir ajouté les variables, redéployer.

## Appel depuis la carte

```
POST https://app.nova360.space/api/clients/guest
Content-Type: application/json

{
  "action": "capture-lead",
  "cle": "<CARTE_VISITE_CLE>",
  "conseillerEmail": "<e-mail du collaborateur dans le CRM>",   // ou "conseillerId": "<UUID>"
  "prenom": "Marie",
  "nom": "Dupont",
  "telephone": "06 12 34 56 78",
  "email": "marie@exemple.fr",
  "message": "Je souhaite être rappelée pour mon projet.",
  "website": ""
}
```

- `website` est un champ piège : le laisser vide et **masqué** dans le formulaire.
- Au moins un téléphone ou un e-mail est obligatoire.
- Réponse : `{ "ok": true }` (ou `{ "ok": true, "existante": true }` si la personne
  était déjà dans le CRM : la demande est alors ajoutée à sa fiche, sans doublon).
- Erreurs : 400 (champ invalide), 401 (clé fausse), 404 (collaborateur inconnu),
  429 (trop de demandes : 5 par 10 minutes et par adresse IP).

## Ce que le CRM crée

Une fiche avec : nom, prénom, téléphone, e-mail, source « Carte de visite digitale »,
attribuée et créée au nom du collaborateur, société = la première société du
collaborateur (ou `agencyId` si le collaborateur est dans plusieurs sociétés).
La description et la mention « À CONTACTER » sont dans les commentaires de la fiche.
