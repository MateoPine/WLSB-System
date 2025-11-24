-- Update fiscal and admin passwords with correct hashes
UPDATE users SET password = '$2b$10$Po.giFxYMsvCB6WsmRj59.jKgStG.w6OgO4e6InMPaUIGVvW0X4fa' WHERE email = 'fiscal@wlsb.com';
UPDATE users SET password = '$2b$10$9AcZsVFmhFz5dtas2vDJsOz2MnDfOouWUjE6c4pA8kbeiJRAUubWq' WHERE email = 'admin@wlsb.com';
SELECT email, role, LEFT(password, 20) as password_preview FROM users WHERE role IN ('fiscal', 'admin');
