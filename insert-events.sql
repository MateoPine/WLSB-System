-- ============================================================
-- Insert Sample Events for Testing
-- ============================================================

USE wlsb_core;

-- Insert upcoming football events with their IDs
SET @laliga1 = UUID();
SET @laliga2 = UUID();
SET @laliga3 = UUID();
SET @premier1 = UUID();
SET @premier2 = UUID();
SET @premier3 = UUID();
SET @premier4 = UUID();
SET @seriea1 = UUID();
SET @seriea2 = UUID();
SET @seriea3 = UUID();
SET @bundes1 = UUID();
SET @bundes2 = UUID();
SET @bundes3 = UUID();
SET @ligue1 = UUID();
SET @ligue2 = UUID();
SET @ligue3 = UUID();
SET @live1 = UUID();
SET @live2 = UUID();
SET @live3 = UUID();

-- Insert events
INSERT INTO events (id, external_id, home_team, away_team, league, status, start_time, created_at) VALUES
(@laliga1, 'evt_laliga_001', 'Real Madrid', 'Barcelona', 'La Liga', 'pending', '2025-11-25 20:00:00', NOW()),
(@laliga2, 'evt_laliga_002', 'Atlético Madrid', 'Sevilla', 'La Liga', 'pending', '2025-11-26 18:30:00', NOW()),
(@laliga3, 'evt_laliga_003', 'Valencia', 'Real Sociedad', 'La Liga', 'pending', '2025-11-27 21:00:00', NOW()),
(@premier1, 'evt_premier_001', 'Manchester City', 'Liverpool', 'Premier League', 'pending', '2025-11-26 17:30:00', NOW()),
(@premier2, 'evt_premier_002', 'Arsenal', 'Chelsea', 'Premier League', 'pending', '2025-11-27 20:00:00', NOW()),
(@premier3, 'evt_premier_003', 'Manchester United', 'Tottenham', 'Premier League', 'pending', '2025-11-28 19:00:00', NOW()),
(@premier4, 'evt_premier_004', 'Newcastle', 'Brighton', 'Premier League', 'pending', '2025-11-29 15:00:00', NOW()),
(@seriea1, 'evt_seriea_001', 'Juventus', 'Inter Milan', 'Serie A', 'pending', '2025-11-26 20:45:00', NOW()),
(@seriea2, 'evt_seriea_002', 'AC Milan', 'Napoli', 'Serie A', 'pending', '2025-11-27 18:00:00', NOW()),
(@seriea3, 'evt_seriea_003', 'Roma', 'Lazio', 'Serie A', 'pending', '2025-11-28 21:00:00', NOW()),
(@bundes1, 'evt_bundes_001', 'Bayern Munich', 'Borussia Dortmund', 'Bundesliga', 'pending', '2025-11-27 18:30:00', NOW()),
(@bundes2, 'evt_bundes_002', 'RB Leipzig', 'Bayer Leverkusen', 'Bundesliga', 'pending', '2025-11-28 15:30:00', NOW()),
(@bundes3, 'evt_bundes_003', 'Eintracht Frankfurt', 'Wolfsburg', 'Bundesliga', 'pending', '2025-11-29 17:30:00', NOW()),
(@ligue1, 'evt_ligue1_001', 'PSG', 'Marseille', 'Ligue 1', 'pending', '2025-11-26 21:00:00', NOW()),
(@ligue2, 'evt_ligue1_002', 'Lyon', 'Monaco', 'Ligue 1', 'pending', '2025-11-27 19:00:00', NOW()),
(@ligue3, 'evt_ligue1_003', 'Lille', 'Nice', 'Ligue 1', 'pending', '2025-11-28 17:00:00', NOW()),
(@live1, 'evt_live_001', 'Villarreal', 'Athletic Bilbao', 'La Liga', 'live', NOW(), NOW()),
(@live2, 'evt_live_002', 'West Ham', 'Aston Villa', 'Premier League', 'live', NOW(), NOW()),
(@live3, 'evt_live_003', 'Atalanta', 'Fiorentina', 'Serie A', 'live', NOW(), NOW());

-- Insert odds for all events
INSERT INTO odds (id, event_id, home, draw, away, version, updated_at) VALUES
(UUID(), @laliga1, 2.10, 3.40, 3.80, 1, NOW()),
(UUID(), @laliga2, 1.95, 3.20, 4.10, 1, NOW()),
(UUID(), @laliga3, 2.30, 3.10, 3.50, 1, NOW()),
(UUID(), @premier1, 2.05, 3.50, 3.85, 1, NOW()),
(UUID(), @premier2, 2.20, 3.30, 3.60, 1, NOW()),
(UUID(), @premier3, 2.40, 3.20, 3.20, 1, NOW()),
(UUID(), @premier4, 1.85, 3.60, 4.50, 1, NOW()),
(UUID(), @seriea1, 2.15, 3.25, 3.75, 1, NOW()),
(UUID(), @seriea2, 2.35, 3.15, 3.40, 1, NOW()),
(UUID(), @seriea3, 2.00, 3.40, 4.00, 1, NOW()),
(UUID(), @bundes1, 1.75, 3.80, 5.00, 1, NOW()),
(UUID(), @bundes2, 2.10, 3.35, 3.80, 1, NOW()),
(UUID(), @bundes3, 2.25, 3.20, 3.55, 1, NOW()),
(UUID(), @ligue1, 1.60, 4.00, 6.00, 1, NOW()),
(UUID(), @ligue2, 2.30, 3.25, 3.45, 1, NOW()),
(UUID(), @ligue3, 2.05, 3.30, 3.90, 1, NOW()),
(UUID(), @live1, 2.45, 3.10, 3.15, 1, NOW()),
(UUID(), @live2, 2.60, 3.05, 2.95, 1, NOW()),
(UUID(), @live3, 2.20, 3.20, 3.65, 1, NOW());

SELECT 'Sample events inserted successfully!' AS status;
SELECT COUNT(*) AS total_events FROM events;
SELECT COUNT(*) AS total_odds FROM odds;
