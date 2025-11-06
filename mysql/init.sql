-- ============================================================
-- MySQL Initialization Script
-- Creates production and test databases and grants permissions
-- ============================================================

-- Create production database
CREATE DATABASE IF NOT EXISTS wlsb_core;

-- Create test database
CREATE DATABASE IF NOT EXISTS wlsb_core_test;

-- El usuario wlsb_user ya fue creado por MySQL con MYSQL_USER y MYSQL_PASSWORD
-- Solo necesitamos asegurar los permisos

-- Grant all privileges to wlsb_user on both databases
GRANT ALL PRIVILEGES ON wlsb_core.* TO 'wlsb_user'@'%';
GRANT ALL PRIVILEGES ON wlsb_core_test.* TO 'wlsb_user'@'%';

-- Ensure privileges are flushed
FLUSH PRIVILEGES;

-- Log completion
SELECT 'Production and test databases created, user configured, and permissions granted' AS status;
