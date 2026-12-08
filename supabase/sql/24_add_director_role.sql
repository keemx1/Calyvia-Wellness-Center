-- 24_add_director_role.sql
-- Adds DIRECTOR to the database role enum.
--
-- The Director role exists in the application - its own module map, its own
-- permissions, its own alerts - but the "UserRole" enum in this database was
-- created before it did. Assigning the role therefore failed at the database
-- with `invalid input value for enum "UserRole": "DIRECTOR"`, which the portal
-- reported as a role change that would not stick.
--
-- Safe to run more than once: ADD VALUE IF NOT EXISTS.
--
-- Note on ordering: PostgreSQL will not allow a newly added enum value to be
-- used in the same transaction that adds it. Run this on its own and commit
-- before assigning the role to anyone.

ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'DIRECTOR';
