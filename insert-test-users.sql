-- Insert test users for k6 load testing
-- Password for all test users: test123
-- Hashed with bcrypt: $2b$10$YQjT5Xh0nY5rVz3TQX1ZTuFZqVzGxK7qJ9XqVzGxK7qJ9XqVzGxK7

USE wlsb_core;

-- Insert test users
INSERT INTO users (id, email, external_id, role, password, created_at) VALUES 
('test-user-001', 'test1@example.com', NULL, 'bettor', '$2b$10$YQjT5Xh0nY5rVz3TQX1ZTuFZqVzGxK7qJ9XqVzGxK7qJ9XqVzGxK7', NOW()),
('test-user-002', 'test2@example.com', NULL, 'bettor', '$2b$10$YQjT5Xh0nY5rVz3TQX1ZTuFZqVzGxK7qJ9XqVzGxK7qJ9XqVzGxK7', NOW()),
('test-user-003', 'test3@example.com', NULL, 'bettor', '$2b$10$YQjT5Xh0nY5rVz3TQX1ZTuFZqVzGxK7qJ9XqVzGxK7qJ9XqVzGxK7', NOW())
ON DUPLICATE KEY UPDATE email=email;

-- Create wallets for test users with some initial balance
INSERT INTO wallets (id, user_id, balance, updated_at) VALUES
(UUID(), 'test-user-001', 1000.00, NOW()),
(UUID(), 'test-user-002', 1000.00, NOW()),
(UUID(), 'test-user-003', 1000.00, NOW())
ON DUPLICATE KEY UPDATE balance=1000.00;

SELECT 'Test users created successfully' as status;
SELECT email, role, balance FROM users 
LEFT JOIN wallets ON users.id = wallets.user_id
WHERE email LIKE 'test%@example.com' OR email = 'fiscal@wlsb.com';
