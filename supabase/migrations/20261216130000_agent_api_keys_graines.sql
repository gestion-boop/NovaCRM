-- Graines initiales des clés par personne (API agent v2, 2026-12-16).
--
-- Deux lignes, résolues par ADRESSE E-MAIL dans public.profiles (la
-- source de vérité des personnes) — jamais par un identifiant codé en
-- dur. Si un profil est introuvable, la migration ÉCHOUE bruyamment
-- plutôt que de créer une clé orpheline ou rattachée au mauvais
-- compte. Seules les EMPREINTES SHA-256 sont écrites ici ; les clés en
-- clair ont été transmises une seule fois, hors base et hors dépôt.
--
-- 1. Mélanie Grazia (gestion@immosphera.fr, gérante Immosphera) :
--    libellé « Mélanie — Muse », préfixe nova_mk_.
-- 2. Clé de test jetable rattachée à Sylvain, pour valider la chaîne
--    complète en production ; elle est désactivée juste après les
--    tests par la migration 20261216140000.

do $$
declare
  v_melanie uuid;
  v_sylvain uuid;
begin
  select id into v_melanie
  from public.profiles
  where lower(email) = 'gestion@immosphera.fr';

  if v_melanie is null then
    raise exception 'Clé de Mélanie NON créée : aucun profil avec l''e-mail gestion@immosphera.fr dans public.profiles.';
  end if;

  insert into public.agent_api_keys (user_id, label, key_hash, key_prefix)
  values (v_melanie, 'Mélanie — Muse', '390629b2ac51c5f2aee49e5a8ab3dd5732b4e9b020a8db8d38c156fca8215b53', 'nova_mk_')
  on conflict (key_hash) do nothing;

  select id into v_sylvain
  from public.profiles
  where lower(email) = 's.grazia@conseilfinances.fr';

  if v_sylvain is null then
    raise exception 'Clé de test NON créée : profil super_admin (s.grazia@conseilfinances.fr) introuvable dans public.profiles.';
  end if;

  insert into public.agent_api_keys (user_id, label, key_hash, key_prefix)
  values (v_sylvain, 'Test v2 — clé jetable', 'e3997bf051c3ee6b751b870934f77897960784002a33eb0adc3220bc9699f02b', 'nova_test_')
  on conflict (key_hash) do nothing;
end $$;
