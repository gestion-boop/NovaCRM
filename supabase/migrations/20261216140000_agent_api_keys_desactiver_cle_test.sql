-- Désactivation de la clé de test jetable de l'API agent v2.
--
-- À appliquer UNIQUEMENT après les vérifications de production de la
-- clé de test (health + whoami avec la clé nova_test_…). Une fois
-- cette migration passée, la clé de test reçoit un 401, comme une clé
-- inconnue — c'est le comportement attendu d'une clé désactivée.
-- La clé de Mélanie n'est pas touchée.

update public.agent_api_keys
set is_active = false
where key_hash = 'e3997bf051c3ee6b751b870934f77897960784002a33eb0adc3220bc9699f02b';
