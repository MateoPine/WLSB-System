import amqp from 'amqplib';
import config from '../config';

/**
 * Test script to publish sample messages to RabbitMQ
 * Run with: npm run test:publish
 */

// Sample Event Report
const sampleEventReport = {
  eventId: 'evt_test_001',
  homeTeam: 'Real Madrid',
  awayTeam: 'Barcelona',
  result: '2-1',
  betsReceived: 1523,
  betsWon: 412,
  totalStaked: 45600.0,
  totalPaid: 38200.0,
  profit: 7400.0,
  profitMargin: 16.23,
};

// Sample Weekly Report
const sampleWeeklyReport = {
  weekStart: '2025-10-24',
  weekEnd: '2025-10-31',
  totalEvents: 87,
  finishedEvents: 65,
  upcomingEvents: 22,
  totalBets: 12455,
  winningBets: 4821,
  totalStaked: 456700.0,
  totalPaid: 389200.0,
  profit: 67500.0,
  profitMargin: 14.78,
};

async function publishTestMessages() {
  let connection: amqp.Connection | null = null;
  let channel: amqp.Channel | null = null;

  try {
    console.log('🐰 Connecting to RabbitMQ...');
    console.log(`URL: ${config.rabbitmq.url}`);

    connection = (await amqp.connect(config.rabbitmq.url)) as any;
    channel = await (connection as any).createChannel();

    // Assert exchange
    await channel!.assertExchange(config.rabbitmq.exchange, 'topic', {
      durable: true,
    });

    console.log(`✅ Connected to RabbitMQ\n`);

    // Publish Event Report
    console.log('📤 Publishing Event Report (result.set)...');
    const eventReportMessage = Buffer.from(JSON.stringify(sampleEventReport));

    channel!.publish(config.rabbitmq.exchange, 'result.set', eventReportMessage, {
      persistent: true,
      contentType: 'application/json',
      timestamp: Date.now(),
      messageId: `test_event_${Date.now()}`,
    });

    console.log('   - Event ID:', sampleEventReport.eventId);
    console.log('   - Match:', `${sampleEventReport.homeTeam} vs ${sampleEventReport.awayTeam}`);
    console.log('   - Profit:', `$${sampleEventReport.profit}`);
    console.log('✅ Event Report published\n');

    // Wait a bit before next message
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Publish Weekly Report
    console.log('📤 Publishing Weekly Report (week.report)...');
    const weeklyReportMessage = Buffer.from(JSON.stringify(sampleWeeklyReport));

    channel!.publish(config.rabbitmq.exchange, 'week.report', weeklyReportMessage, {
      persistent: true,
      contentType: 'application/json',
      timestamp: Date.now(),
      messageId: `test_weekly_${Date.now()}`,
    });

    console.log('   - Period:', `${sampleWeeklyReport.weekStart} to ${sampleWeeklyReport.weekEnd}`);
    console.log('   - Events:', sampleWeeklyReport.totalEvents);
    console.log('   - Profit:', `$${sampleWeeklyReport.profit}`);
    console.log('✅ Weekly Report published\n');

    console.log('✨ All test messages published successfully!');
    console.log('🔍 Check the notification-service logs and Slack channel #rentabilidad');
  } catch (error) {
    console.error('❌ Error publishing test messages:', error);
    process.exit(1);
  } finally {
    // Cleanup
    if (channel) {
      await channel.close();
    }
    if (connection) {
      await (connection as any).close();
    }
    console.log('\n🔌 Connection closed');
    process.exit(0);
  }
}

// Run the script
publishTestMessages();
