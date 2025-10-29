const { MongoClient } = require('mongodb');
const config = require('./env');

let client = null;
let db = null;

async function connectMongo() {
  try {
    if (client) {
      console.log('[MongoDB] Already connected');
      return db;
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
    console.error('[MongoDB] Connection failed:', error.message);
    throw error;
  }
}

async function getMongoDb() {
  if (!db) {
    return await connectMongo();
  }
  return db;
}

async function closeMongo() {
  if (client) {
    await client.close();
    client = null;
    db = null;
    console.log('[MongoDB] Connection closed');
  }
}

module.exports = { connectMongo, getMongoDb, closeMongo };