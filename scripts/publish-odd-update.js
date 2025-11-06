const amqp = require('amqplib');
const { SignJWT } = require('jose');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

async function publishOdd() {
  try {
    const args = process.argv.slice(2);
    if (args.length < 4) {
      console.error('Usage: node publish-odd-update.js <eventId> <home> <draw> <away>');
      process.exit(1);
    }

    const [eventId, home, draw, away] = args;

    const connection = await amqp.connect('amqp://wlsb:wlsb_rabbitmq_2024@localhost:5672');
    const channel = await connection.createChannel();
    
    await channel.assertExchange('lso.incoming', 'topic', { durable: true });
    
    const privateKeyPath = path.join(__dirname, 'keys', 'private.key');
    const privateKey = await crypto.createPrivateKey({
      key: fs.readFileSync(privateKeyPath),
      format: 'pem'
    });
    
    const oddData = {
      eventId: eventId,
      home: parseFloat(home),
      draw: parseFloat(draw),
      away: parseFloat(away),
      source: 'test-update',
      processedAt: new Date().toISOString()
    };
    
    const payload = {
      events: [],
      odds: [oddData],
      metadata: {
        source: 'test-lso-update-odds',
        processedAt: new Date().toISOString(),
        totalEvents: 0,
        totalOdds: 1
      },
      iss: 'lso-adapter',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      jti: uuidv4()
    };
    
    const jws = await new SignJWT(payload)
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .sign(privateKey);
    
    const message = {
      type: 'odd',
      data: oddData,
      jws: jws,
      timestamp: new Date().toISOString()
    };
    
    const published = channel.publish(
      'lso.incoming',
      'lso.odds.new',
      Buffer.from(JSON.stringify(message)),
      { persistent: true, priority: 10 }
    );
    
    console.log('SUCCESS');
    
    await channel.close();
    await connection.close();
  } catch (error) {
    console.error('ERROR:', error.message);
    process.exit(1);
  }
}

publishOdd();
