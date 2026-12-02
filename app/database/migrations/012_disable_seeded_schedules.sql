-- 012_disable_seeded_schedules.sql
-- Neutralise les schedules seedés par 009 : ils sont créés ENABLED by default et
-- scheduler.start() les arme au boot, ce qui lance des pipelines LLM non supervisés
-- sur une watchlist actions US dès le premier démarrage.
-- Politique du fork : un schedule ne s'active que par décision explicite
-- (API /api/schedules/:id/enable ou UPDATE SQL ciblé).

UPDATE scheduled_workflows SET enabled = false WHERE enabled = true;
