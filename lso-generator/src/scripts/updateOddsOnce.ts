import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import rabbitmqClient from '../config/rabbitmq';
import matchStateService from '../services/matchStateService';
import oddsCalculatorService from '../services/oddsCalculatorService';
import { WeeklyFixtures, Event, Odds } from '../types';

/**
 * Single execution of odds update cycle
 * Used by scheduler to run odds updates without keeping process alive
 * 
 * Usage: npm run update-odds-once
 */
async function updateOddsOnce() {
  const outputDir = process.env.OUTPUT_DIR || './generated';
  
  try {
    const files = await fs.readdir(outputDir);
    const fixtureFiles = files
      .filter(f => f.startsWith('fixtures-') && f.endsWith('.json'))
      .sort()
      .reverse();

    if (fixtureFiles.length === 0) {
      process.exit(0);
    }

    const latestFile = path.join(outputDir, fixtureFiles[0]);
    const content = await fs.readFile(latestFile, 'utf-8');
    const originalFixtures: WeeklyFixtures = JSON.parse(content);

    const liveEvents = originalFixtures.fixtures
      .map((f) => f.event)
      .filter((event) => matchStateService.isMatchLive(event));

    liveEvents.forEach((event) => {
      if (!matchStateService.getMatchState(event.eventId)) {
        matchStateService.initializeMatch(event);
        const currentMinute = matchStateService.calculateCurrentMinute(event);
        
        for (let i = 0; i < currentMinute; i++) {
          matchStateService.advanceMatch(event.eventId);
        }
      }
    });

    if (liveEvents.length === 0) {
      process.exit(0);
    }

    console.log(`🔴 ${liveEvents.length} live match(es)`);

    const allOddsUpdates: Odds[] = [];

    for (const event of liveEvents) {
      const state = matchStateService.getMatchState(event.eventId)!;
      matchStateService.advanceMatch(event.eventId);

      const updatedOdds = oddsCalculatorService.calculateOdds(state);
      allOddsUpdates.push(...updatedOdds);

      console.log(`   ${state.homeTeam} vs ${state.awayTeam} - Min ${state.minute}' (${state.score.home}-${state.score.away})`);
    }

    if (allOddsUpdates.length > 0) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
      const filename = `odds-update-${timestamp}.json`;
      const filepath = path.join(outputDir, filename);
      
      const output = {
        timestamp: new Date().toISOString(),
        updateCount: allOddsUpdates.length,
        odds: allOddsUpdates
      };

      await fs.writeFile(filepath, JSON.stringify(output, null, 2));

      await rabbitmqClient.connect();
      await rabbitmqClient.publishOddsUpdate(output);
      console.log(`✅ Published ${allOddsUpdates.length} odds update(s)`);
      
      await rabbitmqClient.disconnect();
    }

    process.exit(0);
  } catch (error) {
    process.exit(1);
  }
}

// Run
updateOddsOnce();
