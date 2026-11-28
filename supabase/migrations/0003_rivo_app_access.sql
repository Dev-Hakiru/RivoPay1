-- ============================================================
-- RIVO — 0003: Role da aplicação (rivo_app) e ownership
-- ============================================================
-- A aplicação Next.js + Prisma conecta-se via session pooler com o role
-- `rivo_app` (criado porque a password do `postgres` não é conhecida e
-- apenas superusers a podem alterar). Aqui:
--   1. Transferimos a ownership das tabelas para `rivo_app`, para que o
--      Prisma possa executar migrações (ALTER/DROP) no futuro.
--   2. Policy permissiva explícita TO rivo_app — proteção caso alguém
--      ative FORCE ROW LEVEL SECURITY.
--   3. Default privileges: tabelas futuras criadas por `postgres` ficam
--      acessíveis ao `rivo_app` (e continuam blindadas para anon).
-- ============================================================

-- ---------- 1. Ownership das tabelas → rivo_app ----------
ALTER TABLE public."User"          OWNER TO rivo_app;
ALTER TABLE public."Product"       OWNER TO rivo_app;
ALTER TABLE public."OrderBump"     OWNER TO rivo_app;
ALTER TABLE public."Customer"      OWNER TO rivo_app;
ALTER TABLE public."Order"         OWNER TO rivo_app;
ALTER TABLE public."PaymentMethod" OWNER TO rivo_app;
ALTER TABLE public."Webhook"       OWNER TO rivo_app;
ALTER TABLE public."WebhookLog"    OWNER TO rivo_app;
ALTER TABLE public."Notification"  OWNER TO rivo_app;
ALTER TABLE public."CourseModule"  OWNER TO rivo_app;
ALTER TABLE public."Lesson"        OWNER TO rivo_app;
ALTER TABLE public."AuditLog"      OWNER TO rivo_app;
ALTER TABLE public."TrackingEvent" OWNER TO rivo_app;

-- ---------- 2. Policy permissiva para o role da aplicação ----------
DROP POLICY IF EXISTS "rivo_app_full_access" ON public."User";
CREATE POLICY "rivo_app_full_access" ON public."User"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Product";
CREATE POLICY "rivo_app_full_access" ON public."Product"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."OrderBump";
CREATE POLICY "rivo_app_full_access" ON public."OrderBump"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Customer";
CREATE POLICY "rivo_app_full_access" ON public."Customer"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Order";
CREATE POLICY "rivo_app_full_access" ON public."Order"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."PaymentMethod";
CREATE POLICY "rivo_app_full_access" ON public."PaymentMethod"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Webhook";
CREATE POLICY "rivo_app_full_access" ON public."Webhook"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."WebhookLog";
CREATE POLICY "rivo_app_full_access" ON public."WebhookLog"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Notification";
CREATE POLICY "rivo_app_full_access" ON public."Notification"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."CourseModule";
CREATE POLICY "rivo_app_full_access" ON public."CourseModule"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."Lesson";
CREATE POLICY "rivo_app_full_access" ON public."Lesson"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."AuditLog";
CREATE POLICY "rivo_app_full_access" ON public."AuditLog"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "rivo_app_full_access" ON public."TrackingEvent";
CREATE POLICY "rivo_app_full_access" ON public."TrackingEvent"
  FOR ALL TO rivo_app USING (true) WITH CHECK (true);

-- ---------- 3. Default privileges (tabelas futuras) ----------
-- Tabelas criadas depois por `postgres` ficam acessíveis ao rivo_app.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO rivo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO rivo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

GRANT USAGE, CREATE ON SCHEMA public TO rivo_app;
