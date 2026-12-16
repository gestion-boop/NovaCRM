-- Clés API par personne pour l'API agent NovaCRM (POST /api/agent, v2,
-- demande explicite de Sylvain le 2026-12-16 : « des clés par personne »
-- pour que chaque utilisateur autorisé — d'abord Mélanie — appelle
-- l'API avec SA clé et agisse sous SON identité).
--
-- Sécurité : la table ne contient JAMAIS de clé en clair, uniquement
-- son empreinte SHA-256 (hex). La clé en clair n'est montrée qu'une
-- seule fois, à la création, à la personne concernée. Révocation
-- individuelle = passer `is_active` à false (la ligne reste pour
-- l'audit). La clé historique AGENT_API_KEY (variable d'environnement
-- Vercel, rattachée à Sylvain) continue de fonctionner en parallèle.
--
-- Migration purement additive et réversible : supprimer la table
-- (drop table public.agent_api_keys) ramène l'API à son comportement
-- v1 (clé d'environnement seule), le code tolère son absence.

create table if not exists public.agent_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null,
  key_hash text not null unique,
  key_prefix text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists agent_api_keys_user_id_idx on public.agent_api_keys(user_id);

alter table public.agent_api_keys enable row level security;

-- Aucune policy d'écriture : seul le rôle service_role (qui contourne
-- le RLS) lit et écrit cette table, côté serveur (api/agent.ts) ou en
-- SQL d'administration. Les empreintes ne sont jamais exposées au
-- navigateur.
drop policy if exists "agent_api_keys: select super_admin" on public.agent_api_keys;
create policy "agent_api_keys: select super_admin"
on public.agent_api_keys for select
to authenticated
using (public.has_role(auth.uid(), 'super_admin'::app_role));
