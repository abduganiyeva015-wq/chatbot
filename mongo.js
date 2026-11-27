const { MongoClient } = require('mongodb');

const uri = process.env.MONGODB_URI;
const client = uri ? new MongoClient(uri) : null;
let db = null;

async function connectMongo() {
  if (!client) {
    console.warn('MONGODB_URI sozlanmagan. MongoDB o\u2018chirilgan holatda davom etiladi.');
    return null;
  }
  await client.connect();
  db = client.db(process.env.MONGODB_DB || 'chatbot');
  console.log('MongoDB connected!');
  return db;
}

function getDb() {
  return db;
}

async function loadMessages(sessionId) {
  if (!db || !sessionId) return null;
  return db.collection('messages')
    .find({ sessionId })
    .sort({ createdAt: 1 })
    .project({ _id: 0, role: 1, content: 1 })
    .toArray();
}

async function saveMessage(sessionId, role, content) {
  if (!db || !sessionId) return;
  await db.collection('messages').insertOne({ sessionId, role, content, createdAt: new Date() });
}

async function clearSession(sessionId) {
  if (!db || !sessionId) return;
  await db.collection('messages').deleteMany({ sessionId });
}

module.exports = { connectMongo, getDb, loadMessages, saveMessage, clearSession };