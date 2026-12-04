// Panel admin (CMS): textos y assets editables sin redesplegar + bitácora de cambios.
// content_overrides, asset_overrides y audit_log. Idempotente (IF NOT EXISTS).
const SQL = `
CREATE TABLE IF NOT EXISTS public.content_overrides (
  id uuid NOT NULL,
  lang character varying(8) NOT NULL,
  key character varying(255) NOT NULL,
  value text NOT NULL,
  "updatedBy" uuid,
  "createdAt" timestamp with time zone NOT NULL,
  "updatedAt" timestamp with time zone NOT NULL,
  CONSTRAINT content_overrides_pkey PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS content_overrides_lang_key ON public.content_overrides (lang, key);

CREATE TABLE IF NOT EXISTS public.asset_overrides (
  id uuid NOT NULL,
  path character varying(255) NOT NULL,
  url character varying(1024) NOT NULL,
  "contentType" character varying(64) NOT NULL,
  bytes integer NOT NULL,
  width integer,
  height integer,
  "updatedBy" uuid,
  "createdAt" timestamp with time zone NOT NULL,
  "updatedAt" timestamp with time zone NOT NULL,
  CONSTRAINT asset_overrides_pkey PRIMARY KEY (id),
  CONSTRAINT asset_overrides_path_key UNIQUE (path)
);

CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid NOT NULL,
  "actorId" uuid,
  action character varying(32) NOT NULL,
  entity character varying(32) NOT NULL,
  "entityKey" character varying(300) NOT NULL,
  before json,
  after json,
  "revertOf" uuid,
  "createdAt" timestamp with time zone NOT NULL,
  CONSTRAINT audit_log_pkey PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS audit_log_created_at ON public.audit_log ("createdAt");
CREATE INDEX IF NOT EXISTS audit_log_entity_entity_key ON public.audit_log (entity, "entityKey");
`;

module.exports = {
  async up({ context: queryInterface }) {
    await queryInterface.sequelize.query(SQL);
  },
  // Sin down destructivo: los textos/assets del cliente no se borran por accidente.
  async down() {},
};
