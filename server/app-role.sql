-- © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
-- The account Tote itself uses: what lib/cloud.ts does with its three tables, and nothing else. The owner is for filling, copies and
-- this file. Run by server/app-role.sh after the database is filled; it can be run again. :password comes from there.
\set ON_ERROR_STOP on
BEGIN;
SELECT NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'tote_app') AS fresh \gset
\if :fresh
CREATE ROLE tote_app;
\endif
ALTER ROLE tote_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT CONNECTION LIMIT 10 PASSWORD :'password';
REVOKE ALL ON DATABASE postgres, template1, :"DBNAME" FROM PUBLIC, tote_app;
GRANT CONNECT ON DATABASE :"DBNAME" TO tote_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC, tote_app;
GRANT USAGE ON SCHEMA public TO tote_app;
REVOKE ALL ON tote_state, tote_pages, tote_copies FROM PUBLIC, tote_app;
GRANT SELECT, UPDATE (version, pages) ON tote_state TO tote_app;
GRANT SELECT, INSERT, UPDATE (version, data) ON tote_pages TO tote_app;
GRANT SELECT (name), INSERT (name, data) ON tote_copies TO tote_app; -- Puts a copy there before clearing, and can neither read nor remove one
COMMIT;
