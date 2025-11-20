import { ConsumeMessage } from 'amqplib';
import { consumeQueue, closeRabbitMQ } from '../config/rabbitmq';
import { sequelize } from '../config/database';
import redis from '../config/redis';
import jwsVerificationService from '../services/jwsVerificationService';
import AntiReplayService from '../services/antiReplayService';
import DistributedLockService from '../services/distributedLockService';
import ProcessingService from '../services/processingService';

/**
 * LSO Core Worker
 * Consume mensajes firmados del LSO Adapter desde RabbitMQ
 */

const QUEUE_NAME = process.env.LSO_QUEUE_NAME || 'lso.incoming.queue';
const PREFETCH_COUNT = parseInt(process.env.PREFETCH_COUNT || '10', 10);

// Inicializar servicios
const antiReplayService = new AntiReplayService(redis);
const lockService = new DistributedLockService(redis);
const processingService = new ProcessingService(lockService);

let consumerChannel: any;
let isShuttingDown = false;

/**
 * Maneja un mensaje del queue
 */
async function handleMessage(msg: ConsumeMessage): Promise<void> {
  const startTime = Date.now();
  
  try {
    console.log('\n=== 📥 Nuevo mensaje recibido ===');
    
    const content = msg.content.toString();
    const data = JSON.parse(content);
    
    console.log(`Tipo: ${data.type || 'unknown'}`);
    
    // 1. Verificar firma JWS
    console.log('🔐 Verificando firma JWS...');
    const verificationResult = await jwsVerificationService.verify(data.jws, 'lso-adapter');
    
    if (!verificationResult.valid) {
      console.error('❌ Firma JWS inválida:', verificationResult.error);
      
      // NACK sin requeue (mensaje corrupto)
      consumerChannel.nack(msg, false, false);
      return;
    }
    
    console.log('✅ Firma JWS válida');
    
    // 2. Anti-replay check (JTI)
    const jti = verificationResult.jti;
    if (!jti) {
      console.error('❌ JTI no encontrado en payload');
      consumerChannel.nack(msg, false, false);
      return;
    }
    
    console.log(`🔒 Verificando JTI: ${jti}`);
    const replayCheck = await antiReplayService.checkAndMark(jti);
    
    if (!replayCheck.isNew) {
      console.warn('⚠️  Replay attack detectado - mensaje duplicado');
      consumerChannel.ack(msg); // ACK para no reprocesar
      return;
    }
    
    console.log('✅ JTI nuevo - puede procesarse');
    
    // 3. Procesar eventos y odds
    const payload = verificationResult.payload;
    
    if (payload.events && Array.isArray(payload.events)) {
      console.log(`\n📋 Procesando ${payload.events.length} eventos...`);
      
      for (const event of payload.events) {
        const result = await processingService.processEvent({
          id: event.id,
          league: event.league,
          homeTeam: event.homeTeam,
          awayTeam: event.awayTeam,
          startTime: event.startTime,
          status: event.status || 'PENDING',
          sport: event.sport,
          country: event.country,
        });
        
        if (!result.success) {
          console.error(`❌ Error procesando evento ${event.id}:`, result.error);
        } else if (result.filtered) {
          console.log(`🚫 Evento ${event.id} filtrado (no cumple criterios)`);
        }
      }
    }
    
    if (payload.odds && Array.isArray(payload.odds)) {
      console.log(`\n💰 Procesando ${payload.odds.length} odds...`);
      
      for (const odd of payload.odds) {
        const result = await processingService.processOdds({
          eventId: odd.eventId,
          home: odd.home,
          draw: odd.draw,
          away: odd.away,
        });
        
        if (!result.success) {
          console.error(`❌ Error procesando odd para evento ${odd.eventId}:`, result.error);
        }
      }
    }
    
    // 4. ACK el mensaje
    consumerChannel.ack(msg);
    
    const duration = Date.now() - startTime;
    console.log(`\n✅ Mensaje procesado exitosamente en ${duration}ms\n`);
    
  } catch (error) {
    console.error('❌ Error procesando mensaje:', error);
    
    // NACK con requeue (error temporal, reintentar)
    consumerChannel.nack(msg, false, true);
  }
}

/**
 * Graceful shutdown
 */
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  
  isShuttingDown = true;
  
  console.log(`\n🛑 ${signal} recibido - Iniciando shutdown graceful...`);
  
  try {
    // 1. Cerrar RabbitMQ (stop consuming)
    if (consumerChannel) {
      console.log('[Worker] Cerrando canal RabbitMQ...');
      await consumerChannel.close();
    }
    await closeRabbitMQ();
    
    // 2. Cerrar MySQL
    console.log('[Worker] Cerrando conexión MySQL...');
    await sequelize.close();
    
    // 3. Cerrar Redis
    console.log('[Worker] Cerrando conexión Redis...');
    await redis.quit();
    
    console.log('✅ Shutdown completado');
    process.exit(0);
    
  } catch (error) {
    console.error('❌ Error durante shutdown:', error);
    process.exit(1);
  }
}

/**
 * Inicia el worker
 */
async function start(): Promise<void> {
  try {
    console.log('🚀 Iniciando LSO Core Worker...');
    console.log(`Queue: ${QUEUE_NAME}`);
    console.log(`Prefetch: ${PREFETCH_COUNT}`);
    
    // 1. Verificar conexiones
    console.log('\n📡 Verificando conexiones...');
    
    // MySQL
    await sequelize.authenticate();
    console.log('✅ MySQL conectado');
    
    // Redis
    await redis.ping();
    console.log('✅ Redis conectado');
    
    // JWS Verification Service
    const jwsHealthy = await jwsVerificationService.ping();
    if (!jwsHealthy) {
      throw new Error('LSO Adapter JWKS no disponible');
    }
    console.log('✅ LSO Adapter JWKS disponible');
    
    // 2. Iniciar consumer
    console.log(`\n🎧 Iniciando consumer en queue: ${QUEUE_NAME}...`);
    
    const { channel } = await consumeQueue(
      QUEUE_NAME,
      handleMessage,
      PREFETCH_COUNT
    );
    
    consumerChannel = channel;
    
    console.log('✅ Worker iniciado - Esperando mensajes...\n');
    
    // 3. Registrar handlers de shutdown
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    
  } catch (error) {
    console.error('❌ Error iniciando worker:', error);
    throw error;
  }
}

/**
 * Detiene el worker
 */
async function stop(): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  
  console.log('[LSO Worker] Deteniendo...');
  
  try {
    if (consumerChannel) {
      await consumerChannel.close();
    }
    console.log('[LSO Worker] Detenido correctamente');
  } catch (error) {
    console.error('[LSO Worker] Error deteniendo:', error);
  }
}

// Exportar como módulo
export default {
  start,
  stop
};
