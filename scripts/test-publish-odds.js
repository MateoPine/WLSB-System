const amqp = require('amqplib');

async function publishOddsUpdate() {
  try {
    // Parsear argumentos
    const eventId = process.argv[2] || `event-${Date.now()}`;
    const home = process.argv[3] || '1.80';
    const draw = process.argv[4] || '3.50';
    const away = process.argv[5] || '2.10';

    // Conectar a RabbitMQ
    const connection = await amqp.connect('amqp://wlsb:wlsb_rabbitmq_2024@localhost:5672');
    const channel = await connection.createChannel();
    
    // Assert exchange (debe coincidir con Web API)
    const EXCHANGE = 'events.topic';
    const ROUTING_KEY = 'odds.updated';
    
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    
    // Mensaje de actualización de odds
    const message = {
      eventId: eventId,
      odds: {
        home: parseFloat(home),
        draw: parseFloat(draw),
        away: parseFloat(away)
      },
      timestamp: new Date().toISOString(),
      source: 'test-script'
    };
    
    // Publicar mensaje
    const published = channel.publish(
      EXCHANGE,
      ROUTING_KEY,
      Buffer.from(JSON.stringify(message)),
      { persistent: true }
    );
    
    if (published) {
      console.log(`✓ Mensaje publicado exitosamente`);
      console.log(`  Exchange: ${EXCHANGE}`);
      console.log(`  Routing Key: ${ROUTING_KEY}`);
      console.log(`  Event ID: ${eventId}`);
      console.log(`  Odds: Home=${home}, Draw=${draw}, Away=${away}`);
    }
    
    // Cerrar conexión
    await channel.close();
    await connection.close();
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

publishOddsUpdate();
