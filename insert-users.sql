-- Insert fiscal and admin users with hashed passwords
INSERT INTO users (id, email, external_id, role, password, created_at) VALUES 
('550e8400-e29b-41d4-a716-446655440000', 'fiscal@wlsb.com', NULL, 'fiscal', '$2b$10$PyN81F6apqbp238EPsDSverk/5M3jj8hWuLCziqdF5.Gw2zCEoVIS', NOW()),
('550e8400-e29b-41d4-a716-446655440001', 'admin@wlsb.com', NULL, 'admin', '$2b$10$amzzhttn6PuBREOSU3r78uMFL9hZ0pUmrIQgAyxz3TSvR6ExV9CqK', NOW());

-- Create wallets for fiscal and admin
INSERT INTO wallets (id, user_id, balance, updated_at) VALUES
(UUID(), '550e8400-e29b-41d4-a716-446655440000', 0.00, NOW()),
(UUID(), '550e8400-e29b-41d4-a716-446655440001', 0.00, NOW());
