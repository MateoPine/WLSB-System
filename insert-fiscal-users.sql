-- Insert additional fiscal users for load testing
-- Password for all: fiscal123 (bcrypt hashed - same as fiscal@wlsb.com)

INSERT INTO users (id, email, password, role, created_at) VALUES
(UUID(), 'fiscal1@wlsb.com', '$2b$10$Po.giFxYMsvCB6WsmRj59.jKgStG.w6OgO4e6InMPaUIGVvW0X4fa', 'fiscal', NOW()),
(UUID(), 'fiscal2@wlsb.com', '$2b$10$Po.giFxYMsvCB6WsmRj59.jKgStG.w6OgO4e6InMPaUIGVvW0X4fa', 'fiscal', NOW()),
(UUID(), 'fiscal3@wlsb.com', '$2b$10$Po.giFxYMsvCB6WsmRj59.jKgStG.w6OgO4e6InMPaUIGVvW0X4fa', 'fiscal', NOW())
ON DUPLICATE KEY UPDATE 
  password = VALUES(password);
