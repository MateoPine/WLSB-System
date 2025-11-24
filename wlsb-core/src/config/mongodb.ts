import mongoose from 'mongoose';
import config from './env';

let isConnected = false;

async function connectMongo(): Promise<typeof mongoose> {
  try {
    if (isConnected && mongoose.connection.readyState === 1) {
      console.log('[MongoDB] Already connected');
      return mongoose;
    }
    
    await mongoose.connect(config.mongo.url);
    
    isConnected = true;
    
    console.log('[MongoDB] Connected successfully via Mongoose');
    console.log('[MongoDB] Database:', mongoose.connection.db?.databaseName);
    
    // Los índices ahora se definen en el Schema del modelo AuditLog
    
    return mongoose;
  } catch (error) {
    console.error('[MongoDB] Connection failed:', (error as Error).message);
    isConnected = false;
    throw error;
  }
}

async function getMongoose(): Promise<typeof mongoose> {
  if (!isConnected || mongoose.connection.readyState !== 1) {
    return await connectMongo();
  }
  return mongoose;
}

async function closeMongo(): Promise<void> {
  if (isConnected) {
    await mongoose.connection.close();
    isConnected = false;
    console.log('[MongoDB] Connection closed');
  }
}

// Mantener compatibilidad con código que usa getMongoDb
async function getMongoDb() {
  await getMongoose();
  return mongoose.connection.db;
}

export { connectMongo, getMongoose, getMongoDb, closeMongo };

