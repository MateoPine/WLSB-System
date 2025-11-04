-- ============================================================
-- MySQL Initialization Script
-- Creates test database and grants permissions
-- ============================================================

-- Create test database
CREATE DATABASE IF NOT EXISTS wlsb_core_test;

-- Grant all privileges to wlsb_user on test database
GRANT ALL PRIVILEGES ON wlsb_core_test.* TO 'wlsb_user'@'%';

-- Ensure privileges are flushed
FLUSH PRIVILEGES;

-- Log completion
SELECT 'Test database created and permissions granted' AS status;
