import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { RecordingModel } from '../models/schemas.js';
import { authenticateJWT } from './auth.js';

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

// Ensure uploads folder exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Multer configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'rec-' + uniqueSuffix + path.extname(file.originalname || '.webm'));
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB max limit
});

// 1. UPLOAD RECORDING BLOB
router.post('/upload', authenticateJWT, upload.single('recording'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No recording file uploaded' });
  }

  const { roomId, title, duration } = req.body;

  if (!roomId || !title) {
    return res.status(400).json({ message: 'Room ID and Title are required' });
  }

  try {
    const recording = await RecordingModel.create({
      roomId,
      title,
      fileName: req.file.filename,
      fileSize: req.file.size,
      duration: parseFloat(duration || 0),
      recordedBy: req.user.username
    });

    res.status(201).json(recording);
  } catch (error) {
    console.error('Recording upload save error:', error);
    res.status(500).json({ message: 'Server error saving recording metadata' });
  }
});

// 2. LIST ALL RECORDINGS
router.get('/list', authenticateJWT, async (req, res) => {
  try {
    const recordings = await RecordingModel.find();
    res.json(recordings);
  } catch (error) {
    console.error('Fetch recordings error:', error);
    res.status(500).json({ message: 'Server error listing recordings' });
  }
});

// 3. HTTP 206 RANGE STREAMING FOR HTML5 VIDEO PLAYBACK
router.get('/stream/:fileName', async (req, res) => {
  const { fileName } = req.params;
  const filePath = path.join(UPLOADS_DIR, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ message: 'Recording file not found' });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    // Range header format: "bytes=1000-2000"
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (start >= fileSize || end >= fileSize) {
      res.status(416).set('Content-Range', `bytes */${fileSize}`).send();
      return;
    }

    const chunksize = (end - start) + 1;
    const file = fs.createReadStream(filePath, { start, end });
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': 'video/webm' // webm recording
    };

    res.writeHead(206, head);
    file.pipe(res);
  } else {
    // Non-range request
    const head = {
      'Content-Length': fileSize,
      'Content-Type': 'video/webm'
    };
    res.writeHead(200, head);
    fs.createReadStream(filePath).pipe(res);
  }
});

export default router;
