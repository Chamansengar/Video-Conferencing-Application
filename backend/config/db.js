import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FALLBACK_DIR = path.join(__dirname, '..', 'data');
const FALLBACK_PATH = path.join(FALLBACK_DIR, 'fallback_db.json');

// Ensure data folder exists
if (!fs.existsSync(FALLBACK_DIR)) {
  fs.mkdirSync(FALLBACK_DIR, { recursive: true });
}

// Ensure database file exists
if (!fs.existsSync(FALLBACK_PATH)) {
  fs.writeFileSync(
    FALLBACK_PATH,
    JSON.stringify({ users: [], meetings: [], chats: [], recordings: [] }, null, 2),
    'utf-8'
  );
}

export let isMongoDBActive = false;

// Mock file-based database manager
export const fallbackDb = {
  read: () => {
    try {
      const data = fs.readFileSync(FALLBACK_PATH, 'utf-8');
      return JSON.parse(data);
    } catch (e) {
      return { users: [], meetings: [], chats: [], recordings: [] };
    }
  },
  write: (data) => {
    try {
      fs.writeFileSync(FALLBACK_PATH, JSON.stringify(data, null, 2), 'utf-8');
      return true;
    } catch (e) {
      console.error("Error writing to fallback database:", e);
      return false;
    }
  },
  getCollection: (collectionName) => {
    const data = fallbackDb.read();
    return data[collectionName] || [];
  },
  saveToCollection: (collectionName, item) => {
    const data = fallbackDb.read();
    if (!data[collectionName]) data[collectionName] = [];
    
    if (!item.id && !item._id) {
      item._id = 'mock_' + Math.random().toString(36).substring(2, 11);
    }
    item.createdAt = item.createdAt || new Date().toISOString();
    
    // Check if it already exists to update it, else push
    const idToFind = item._id || item.id;
    const index = data[collectionName].findIndex(x => (x._id === idToFind || x.id === idToFind));
    
    if (index >= 0) {
      data[collectionName][index] = { ...data[collectionName][index], ...item };
    } else {
      data[collectionName].push(item);
    }
    
    fallbackDb.write(data);
    return item;
  }
};

export const connectDB = async () => {
  const mongoURI = process.env.MONGO_URI || 'mongodb://localhost:27017/video-conf';
  
  console.log(`[Database] Attempting to connect to MongoDB at: ${mongoURI}...`);
  
  try {
    // Set a short timeout (4 seconds) so we don't hang if MongoDB isn't running
    mongoose.set('strictQuery', false);
    await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 4000
    });
    
    isMongoDBActive = true;
    console.log('[Database] MongoDB Connected Successfully! (Production Mode)');
  } catch (error) {
    isMongoDBActive = false;
    console.warn('\n=============================================================');
    console.warn('[Database WARNING] MongoDB connection failed!');
    console.warn(`[Database WARNING] Error message: ${error.message}`);
    console.warn('[Database WARNING] Automatically falling back to Local JSON DB.');
    console.warn(`[Database WARNING] Storage file: ${path.resolve(FALLBACK_PATH)}`);
    console.warn('=============================================================\n');
  }
};
