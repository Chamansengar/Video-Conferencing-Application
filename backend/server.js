import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { connectDB, isMongoDBActive } from './config/db.js';
import authRoutes from './routes/auth.js';
import meetingRoutes from './routes/meetings.js';
import recordingRoutes from './routes/recordings.js';
import { ChatModel } from './models/schemas.js';

dotenv.config();

const app = express();
const httpServer = createServer(app);

// Enable CORS
const corsOptions = {
  origin: '*', // Allow all origins for local dev environment
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

app.use(cors(corsOptions));
app.use(express.json());

// Boot Database
await connectDB();

// Setup API Routes
app.use('/api/auth', authRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/recordings', recordingRoutes);

// Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    database: isMongoDBActive ? 'MongoDB' : 'Fallback JSON File',
    time: new Date().toISOString()
  });
});

// Serve built frontend in production (when frontend/dist exists)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDistPath = path.resolve(__dirname, '../frontend/dist');

if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

// Socket.io for WebRTC signaling
const io = new Server(httpServer, {
  cors: corsOptions
});

// Track active participants per room
// Structure: { roomId: [ { socketId, userId, username } ] }
const roomParticipants = new Map();

io.on('connection', (socket) => {
  console.log(`[Socket] User connected: ${socket.id}`);

  // 1. JOIN ROOM
  socket.on('join-room', async ({ roomId, userId, username }) => {
    socket.join(roomId);
    socket.roomId = roomId;
    socket.userId = userId;
    socket.username = username;

    console.log(`[Room] ${username} (${userId}) joined room ${roomId}`);

    if (!roomParticipants.has(roomId)) {
      roomParticipants.set(roomId, []);
    }

    const participants = roomParticipants.get(roomId);
    
    // Check if participant already exists in state
    if (!participants.some(p => p.socketId === socket.id)) {
      participants.push({ socketId: socket.id, userId, username });
    }

    // Acknowledge join and send back the list of existing users in the room
    const otherParticipants = participants.filter(p => p.socketId !== socket.id);
    socket.emit('room-users', otherParticipants);

    // Notify other participants in the room that a new peer has joined
    socket.to(roomId).emit('peer-joined', {
      socketId: socket.id,
      userId,
      username
    });

    // Fetch and send past chat messages for this room
    try {
      const messages = await ChatModel.find({ roomId });
      socket.emit('chat-history', messages);
    } catch (e) {
      console.error('Error fetching chat history:', e);
    }
  });

  // 2. RELAY WEBRTC SIGNALING (SDP Offers/Answers and ICE Candidates)
  socket.on('signal', ({ targetSocketId, signalData }) => {
    // Relay signaling data directly to the target peer socket
    io.to(targetSocketId).emit('signal', {
      senderSocketId: socket.id,
      signalData
    });
  });

  // 3. REAL-TIME CHAT
  socket.on('chat-message', async (messageContent) => {
    const roomId = socket.roomId;
    if (!roomId) return;

    try {
      const chatRecord = await ChatModel.create({
        roomId,
        senderName: socket.username,
        senderId: socket.userId,
        message: messageContent
      });

      // Broadcast message to everyone in the room (including sender)
      io.to(roomId).emit('chat-message', chatRecord);
    } catch (e) {
      console.error('Error saving chat message:', e);
    }
  });

  // 4. RELAY MEDIA CONTROLS (Toggling Audio, Video, Screen Share)
  socket.on('toggle-media', ({ trackType, isEnabled }) => {
    const roomId = socket.roomId;
    if (!roomId) return;

    // Relay this user's state change to all other participants
    socket.to(roomId).emit('peer-media-toggled', {
      socketId: socket.id,
      trackType,
      isEnabled
    });
  });

  // 5. DISCONNECT
  socket.on('disconnect', () => {
    console.log(`[Socket] User disconnected: ${socket.id}`);
    const roomId = socket.roomId;
    
    if (roomId && roomParticipants.has(roomId)) {
      let participants = roomParticipants.get(roomId);
      
      // Remove peer from lists
      participants = participants.filter(p => p.socketId !== socket.id);
      
      if (participants.length === 0) {
        roomParticipants.delete(roomId);
      } else {
        roomParticipants.set(roomId, participants);
      }

      // Notify other peers in the room that this user left
      socket.to(roomId).emit('peer-left', { socketId: socket.id });
    }
  });
});

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => {
  console.log(`[Server] WebRTC Signaling & REST server running on port ${PORT}`);
});
