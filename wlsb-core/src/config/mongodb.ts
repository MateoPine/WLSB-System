import { MongoClient, Db } from 'mongodb';
import config from './env';

let client: MongoClient | null = null;
let db: Db | null = null;

async function connectMongo(): Promise<Db> {
  try {
    if (client) {
      console.log('[MongoDB] Already connected');
      return db!;
    }
    
    client = new MongoClient(config.mongo.url);
    await client.connect();
    
    db = client.db();
    
    const auditCollection = db.collection('audit_logs');
    await auditCollection.createIndex({ timestamp: -1 });
    await auditCollection.createIndex({ aggregateId: 1, eventType: 1 });
    await auditCollection.createIndex({ 'actor.id': 1 });
    
    console.log('[MongoDB] Connected successfully');
    console.log('[MongoDB] Indexes created on audit_logs collection');
    
    return db;
  } catch (error) {
    console.error('[MongoDB] Connection failed:', (error as Error).message);
    throw error;
  }
}

async function getMongoDb(): Promise<Db> {
  if (!db) {
    return await connectMongo();
  }
  return db;
}

async function closeMongo(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
    console.log('[MongoDB] Connection closed');
  }
}

export { connectMongo, getMongoDb, closeMongo };
