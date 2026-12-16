-- Rotation de la clé API de Mélanie (API agent v2, 2026-12-16 au soir).
--
-- La première clé de Mélanie, créée par la migration
-- 20261216130000_agent_api_keys_graines.sql (empreinte 390629b2…),
-- a été abandonnée avant tout usage. Sylvain a appliqué la rotation
-- EN DIRECT dans Supabase le 2026-12-16 au soir : désactivation de
-- l'ancienne ligne et insertion de la nouvelle empreinte (54e1c1db…).
-- Vérifié en production : la nouvelle clé répond whoami = Mélanie
-- GRAZIA, l'ancienne répond 401.
--
-- Cette migration ne fait que CONSIGNER cette rotation dans le
-- dépôt, pour qu'un rejeu complet des migrations converge vers
-- l'état réel de la base. Aucun impact production : l'état décrit
-- ici est déjà celui de la base. Comme partout dans ce chantier,
-- seules les EMPREINTES SHA-256 sont écrites ; les clés en clair ne
-- sont jamais ni en base ni dans le dépôt.

do $$
declare
  v_melanie uuid;
begin
  select id into v_melanie
  from public.profiles
  where lower(email) = 'gestion@immosphera.fr';

  if v_melanie is null then
    raise exception 'Rotation NON appliquée : aucun profil avec l''e-mail gestion@immosphera.fr dans public.profiles.';
  end if;

  -- 1. Désactive l'ancienne clé de Mélanie (abandonnée avant usage).
  update public.agent_api_keys
  set is_active = false
  where key_hash = '390629b2ac51c5f2aee49e5a8ab3dd5732b4e9b020a8db8d38c156fca8215b53'
    and is_active = true;

  -- 2. Insère la nouvelle clé, rattachée au profil de Mélanie.
  insert into public.agent_api_keys (user_id, label, key_hash, key_prefix)
  values (v_melanie, 'Mélanie — Muse', '54e1c1dbd0a7077da8b37dc003cd400a3e79ff075d1ef748b90bb751209b25de', 'nova_mk_')
  on conflict (key_hash) do nothing;
end $$;
