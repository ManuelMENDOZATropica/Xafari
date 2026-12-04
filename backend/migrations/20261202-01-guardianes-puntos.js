// activities.category / activities.points: Guardianes por puntos (config/guardianes.js).
// Opcionales: si son null se deducen del tipo (Event → Restaurante, etc.). Idempotente.
module.exports = {
  async up({ context: queryInterface }) {
    const q = (sql) => queryInterface.sequelize.query(sql);
    await q(`ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS category character varying(32)`);
    await q(`ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS points integer`);
    await q(`DO $$ BEGIN
               ALTER TABLE public.activities ADD CONSTRAINT activities_points_check CHECK (points IS NULL OR points >= 0);
             EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
  },
  async down() {},
};
