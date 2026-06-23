import mongoose from 'mongoose';
import { isMongoDBActive, fallbackDb } from '../config/db.js';

// ==========================================
// 1. MONGOOSE SCHEMA DEFINITIONS
// ==========================================

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

const meetingSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  dateTime: { type: Date, required: true },
  duration: { type: Number, required: true }, // in minutes
  roomId: { type: String, required: true, unique: true },
  hostId: { type: String, required: true },
  hostName: { type: String, required: true },
  passcode: { type: String }, // E2EE passcode
  createdAt: { type: Date, default: Date.now }
});

const chatSchema = new mongoose.Schema({
  roomId: { type: String, required: true },
  senderName: { type: String, required: true },
  senderId: { type: String, required: true },
  message: { type: String, required: true },
  timestamp: { type: Date, default: Date.now }
});

const recordingSchema = new mongoose.Schema({
  roomId: { type: String, required: true },
  title: { type: String, required: true },
  fileName: { type: String, required: true },
  fileSize: { type: Number, required: true },
  duration: { type: Number, required: true }, // in seconds
  recordedBy: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

// Mongoose Models (only compiled if MongoDB is active, compiled lazily or on import)
const MongoUser = mongoose.model('User', userSchema);
const MongoMeeting = mongoose.model('Meeting', meetingSchema);
const MongoChat = mongoose.model('Chat', chatSchema);
const MongoRecording = mongoose.model('Recording', recordingSchema);

// ==========================================
// 2. UNIFIED ABSTRACTED DATABASE MODELS
// ==========================================

export const UserModel = {
  create: async (data) => {
    if (isMongoDBActive) {
      return await MongoUser.create(data);
    } else {
      const user = {
        _id: 'usr_' + Math.random().toString(36).substring(2, 11),
        ...data,
        createdAt: new Date().toISOString()
      };
      fallbackDb.saveToCollection('users', user);
      return user;
    }
  },
  findOne: async (query) => {
    if (isMongoDBActive) {
      return await MongoUser.findOne(query);
    } else {
      const users = fallbackDb.getCollection('users');
      return users.find(u => {
        for (let key in query) {
          if (u[key] !== query[key]) return false;
        }
        return true;
      }) || null;
    }
  },
  findById: async (id) => {
    if (isMongoDBActive) {
      return await MongoUser.findById(id);
    } else {
      const users = fallbackDb.getCollection('users');
      return users.find(u => u._id === id) || null;
    }
  }
};

export const MeetingModel = {
  create: async (data) => {
    if (isMongoDBActive) {
      return await MongoMeeting.create(data);
    } else {
      const meeting = {
        _id: 'mtg_' + Math.random().toString(36).substring(2, 11),
        ...data,
        createdAt: new Date().toISOString()
      };
      fallbackDb.saveToCollection('meetings', meeting);
      return meeting;
    }
  },
  find: async (query = {}) => {
    if (isMongoDBActive) {
      return await MongoMeeting.find(query).sort({ dateTime: 1 });
    } else {
      let meetings = fallbackDb.getCollection('meetings');
      if (query.hostId) {
        meetings = meetings.filter(m => m.hostId === query.hostId);
      }
      // Sort by date ascending
      return meetings.sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
    }
  },
  findOne: async (query) => {
    if (isMongoDBActive) {
      return await MongoMeeting.findOne(query);
    } else {
      const meetings = fallbackDb.getCollection('meetings');
      return meetings.find(m => {
        for (let key in query) {
          if (m[key] !== query[key]) return false;
        }
        return true;
      }) || null;
    }
  }
};

export const ChatModel = {
  create: async (data) => {
    if (isMongoDBActive) {
      return await MongoChat.create(data);
    } else {
      const chat = {
        _id: 'msg_' + Math.random().toString(36).substring(2, 11),
        ...data,
        timestamp: new Date().toISOString()
      };
      fallbackDb.saveToCollection('chats', chat);
      return chat;
    }
  },
  find: async (query) => {
    if (isMongoDBActive) {
      return await MongoChat.find(query).sort({ timestamp: 1 });
    } else {
      let chats = fallbackDb.getCollection('chats');
      if (query.roomId) {
        chats = chats.filter(c => c.roomId === query.roomId);
      }
      return chats.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    }
  }
};

export const RecordingModel = {
  create: async (data) => {
    if (isMongoDBActive) {
      return await MongoRecording.create(data);
    } else {
      const recording = {
        _id: 'rec_' + Math.random().toString(36).substring(2, 11),
        ...data,
        createdAt: new Date().toISOString()
      };
      fallbackDb.saveToCollection('recordings', recording);
      return recording;
    }
  },
  find: async (query = {}) => {
    if (isMongoDBActive) {
      return await MongoRecording.find(query).sort({ createdAt: -1 });
    } else {
      let recordings = fallbackDb.getCollection('recordings');
      // Sort by createdAt descending
      return recordings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
  }
};
