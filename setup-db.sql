-- ============================================================
-- SaniAgri — Setup PostgreSQL local
-- Exécuter en tant que superuser (postgres)
-- Dans pgAdmin : clic droit sur "Databases" > Query Tool
-- ============================================================

-- 1. Créer l'utilisateur
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'saniagri') THEN
    CREATE USER saniagri WITH PASSWORD 'saniagri_dev_password_2025';
    RAISE NOTICE 'Utilisateur saniagri créé.';
  ELSE
    ALTER USER saniagri WITH PASSWORD 'saniagri_dev_password_2025';
    RAISE NOTICE 'Mot de passe saniagri mis à jour.';
  END IF;
END
$$;

-- 2. Créer la base de données
SELECT 'CREATE DATABASE saniagri OWNER saniagri'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'saniagri')\gexec

-- 3. Donner tous les droits
GRANT ALL PRIVILEGES ON DATABASE saniagri TO saniagri;

-- Vérification
\echo '✅ Setup terminé. Connexion test :'
\echo '   psql -h localhost -U saniagri -d saniagri'
