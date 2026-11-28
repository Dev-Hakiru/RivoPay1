-- ============================================================
-- RIVO — 0002: Row Level Security em todas as tabelas
-- ============================================================
-- Modelo de segurança:
-- 1. A aplicação (Next.js + Prisma) conecta-se com o role `postgres`
--    (connection string direta). `postgres` é o dono das tabelas, pelo que
--    a RLS não lhe aplica restrições (e há uma policy permissiva explícita
--    por tabela como proteção extra).
-- 2. A API pública do Supabase (PostgREST com a chave publishable) usa os
--    roles `anon` / `authenticated`. Para esses roles: RLS ativo + ZERO
--    policies = negado por defeito. Ainda assim fazemos REVOKE explícito
--    para blindar (nem visibilidade de metadados).
--    A autorização (quem vê os seus produtos/encomendas) é feita na
--    aplicação via sessão JWT + scoping por ownerId — não via auth.uid()
--    do Supabase Auth, que a RIVO não utiliza.
-- ============================================================

-- ---------- Ativar RLS em todas as tabelas da aplicação ----------
ALTER TABLE public."User"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Product"        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."OrderBump"      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Customer"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Order"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PaymentMethod"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Webhook"        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WebhookLog"     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Notification"   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CourseModule"   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Lesson"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AuditLog"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."TrackingEvent"  ENABLE ROW LEVEL SECURITY;

-- ---------- Policy permissiva para o role da aplicação ----------
-- Garante acesso total do backend mesmo que alguém ative FORCE ROW LEVEL
-- SECURITY no futuro. Sem FORCE, o dono das tabelas já contorna a RLS.

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."User";
CREATE POLICY "rivo_app_full_access" ON public."User"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Product";
CREATE POLICY "rivo_app_full_access" ON public."Product"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."OrderBump";
CREATE POLICY "rivo_app_full_access" ON public."OrderBump"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Customer";
CREATE POLICY "rivo_app_full_access" ON public."Customer"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Order";
CREATE POLICY "rivo_app_full_access" ON public."Order"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."PaymentMethod";
CREATE POLICY "rivo_app_full_access" ON public."PaymentMethod"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Webhook";
CREATE POLICY "rivo_app_full_access" ON public."Webhook"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."WebhookLog";
CREATE POLICY "rivo_app_full_access" ON public."WebhookLog"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Notification";
CREATE POLICY "rivo_app_full_access" ON public."Notification"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."CourseModule";
CREATE POLICY "rivo_app_full_access" ON public."CourseModule"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Lesson";
CREATE POLICY "rivo_app_full_access" ON public."Lesson"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."AuditLog";
CREATE POLICY "rivo_app_full_access" ON public."AuditLog"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."TrackingEvent";
CREATE POLICY "rivo_app_full_access" ON public."TrackingEvent"
  FOR ALL TO postgres USING (true) WITH CHECK (true);

-- ---------- Blindar a API pública (anon / authenticated) ----------
-- Sem policies para estes roles, a RLS já devolve zero linhas; o REVOKE
-- remove também o acesso direto a objetos (defesa em profundidade).

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON SCHEMA public FROM anon, authenticated;

-- ---------- Privileges por defeito para objetos futuros ----------
-- Qualquer tabela criada depois pelo backend continua blindada para a API pública.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;

-- ---------- Garantias de acesso para o backend ----------
-- Se por qualquer razão as tabelas ficarem com outro dono, o backend
-- (postgres) mantém os privilégios necessários para o Prisma funcionar.

GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO postgres;
