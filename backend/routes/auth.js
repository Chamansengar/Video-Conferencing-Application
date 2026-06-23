import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserModel } from '../models/schemas.js';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'super-secure-secret-key-13579';

// JWT authentication middleware
export const authenticateJWT = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ message: 'Authorization header is missing' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ message: 'Token is missing' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(403).json({ message: 'Invalid or expired token' });
  }
};

// 1. REGISTER
router.post('/register', async (req, res) => {
  const { username, email, password } = req.body;
  
  if (!username || !email || !password) {
    return res.status(400).json({ message: 'Username, email, and password are required' });
  }

  try {
    const existingUser = await UserModel.findOne({ username });
    const existingEmail = await UserModel.findOne({ email });

    if (existingUser || existingEmail) {
      return res.status(400).json({ message: 'Username or email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const newUser = await UserModel.create({
      username,
      email,
      passwordHash
    });

    const token = jwt.sign(
      { id: newUser._id, username: newUser.username, isGuest: false },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      token,
      user: { id: newUser._id, username: newUser.username, email: newUser.email, isGuest: false }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error during registration' });
  }
});

// 2. LOGIN
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  try {
    const user = await UserModel.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    // Check password if they are a registered user (they have a passwordHash)
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: user._id, username: user.username, isGuest: false },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: { id: user._id, username: user.username, email: user.email, isGuest: false }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
});

// 3. GUEST ACCESS (Quick join)
router.post('/guest', async (req, res) => {
  const { username } = req.body;

  if (!username || username.trim() === '') {
    return res.status(400).json({ message: 'Display name is required for guests' });
  }

  try {
    const guestId = 'gst_' + Math.random().toString(36).substring(2, 11);
    
    // Create a JWT for the guest
    const token = jwt.sign(
      { id: guestId, username: username.trim(), isGuest: true },
      JWT_SECRET,
      { expiresIn: '24h' } // Guest tokens expire in 24 hours
    );

    res.json({
      token,
      user: { id: guestId, username: username.trim(), isGuest: true }
    });
  } catch (error) {
    console.error('Guest login error:', error);
    res.status(500).json({ message: 'Server error during guest login' });
  }
});

// 4. GET PROFILE (Verify token)
router.get('/profile', authenticateJWT, async (req, res) => {
  try {
    if (req.user.isGuest) {
      return res.json({
        user: { id: req.user.id, username: req.user.username, isGuest: true }
      });
    }

    const user = await UserModel.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({
      user: { id: user._id, username: user.username, email: user.email, isGuest: false }
    });
  } catch (error) {
    console.error('Profile fetch error:', error);
    res.status(500).json({ message: 'Server error fetching profile' });
  }
});

export default router;
