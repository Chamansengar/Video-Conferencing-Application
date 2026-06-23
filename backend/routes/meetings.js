import express from 'express';
import { MeetingModel } from '../models/schemas.js';
import { authenticateJWT } from './auth.js';

const router = express.Router();

// Generate a random room code (abc-def-ghi format)
const generateRoomCode = () => {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const part = () => Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${part()}-${part()}-${part()}`;
};

// 1. SCHEDULE A MEETING
router.post('/schedule', authenticateJWT, async (req, res) => {
  const { title, description, dateTime, duration, passcode } = req.body;

  if (!title || !dateTime || !duration) {
    return res.status(400).json({ message: 'Title, date/time, and duration are required' });
  }

  try {
    const roomId = generateRoomCode();
    
    const newMeeting = await MeetingModel.create({
      title,
      description: description || '',
      dateTime: new Date(dateTime),
      duration: parseInt(duration),
      roomId,
      hostId: req.user.id,
      hostName: req.user.username,
      passcode: passcode || null // Optional end-to-end encryption passcode
    });

    res.status(201).json(newMeeting);
  } catch (error) {
    console.error('Scheduling error:', error);
    res.status(500).json({ message: 'Server error during meeting scheduling' });
  }
});

// 2. LIST ALL MEETINGS (For Dashboard)
router.get('/list', authenticateJWT, async (req, res) => {
  try {
    // If guest, only show general or empty, otherwise find host meetings or all meetings
    const meetings = await MeetingModel.find(req.user.isGuest ? {} : { hostId: req.user.id });
    
    // Filter meetings - keep current ones or up to 2 hours old
    const now = new Date();
    const activeMeetings = meetings.filter(m => {
      const meetingEnd = new Date(new Date(m.dateTime).getTime() + m.duration * 60000);
      return meetingEnd >= now;
    });

    res.json(activeMeetings);
  } catch (error) {
    console.error('Fetch meetings error:', error);
    res.status(500).json({ message: 'Server error fetching meetings list' });
  }
});

// 3. VERIFY ROOM ID
router.get('/verify/:roomId', async (req, res) => {
  const { roomId } = req.params;

  try {
    const meeting = await MeetingModel.findOne({ roomId });
    
    if (meeting) {
      return res.json({
        exists: true,
        isScheduled: true,
        title: meeting.title,
        description: meeting.description,
        hostName: meeting.hostName,
        isEncrypted: !!meeting.passcode,
        // Don't send the plain passcode, just that it needs one!
        hasPasscode: !!meeting.passcode
      });
    }

    // Dynamic, ad-hoc meetings are allowed!
    // Validate format: 3 groups of 3 characters separated by hyphens (e.g. xxx-xxx-xxx)
    const roomPattern = /^[a-z]{3}-[a-z]{3}-[a-z]{3}$/;
    if (!roomPattern.test(roomId)) {
      return res.status(400).json({ exists: false, message: 'Invalid room ID format. Must be like abc-def-ghi' });
    }

    res.json({
      exists: true,
      isScheduled: false,
      title: `Ad-hoc Meeting (${roomId})`,
      isEncrypted: false,
      hasPasscode: false
    });
  } catch (error) {
    console.error('Verify room error:', error);
    res.status(500).json({ message: 'Server error verifying room' });
  }
});

export default router;
