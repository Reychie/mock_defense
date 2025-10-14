const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const VerificationCode = require('../models/VerificationCode');
const nodemailer = require('nodemailer');
// Using Nodemailer (SMTP) only for verification code delivery

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

// Register
router.post('/register', async (req, res) => {
  try {
    const { firstName, lastName, email, password, role, studentId, department, course } = req.body;
    if (!firstName || !lastName || !email || !password) {
      return res.status(400).json({ error: 'Missing required fields', message: 'firstName, lastName, email, password required' });
    }
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ error: 'User already exists' });
    }
    if (studentId) {
      const existsStudent = await User.findOne({ studentId });
      if (existsStudent) return res.status(400).json({ error: 'Student ID already exists' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password too short', message: 'Password must be at least 6 characters' });
    }

    const user = new User({ firstName, lastName, email, userPassword: password, role: role || 'student', studentId, department, course });
    await user.save();
    const token = jwt.sign({ userId: user._id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ success: true, data: { user: user.toJSON(), token } });
  } catch (e) {
    res.status(500).json({ error: 'Failed to register', message: e.message });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Missing credentials' });
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await user.comparePassword(password);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ userId: user._id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ success: true, data: { user: user.toJSON(), token } });
  } catch (e) {
    res.status(500).json({ error: 'Failed to login', message: e.message });
  }
});

// Verify token
router.post('/verify', async (req, res) => {
  try {
    const { token } = req.body;
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);
    if (!user) return res.status(401).json({ error: 'Invalid token' });
    res.json({ success: true, data: { user: user.toJSON() } });
  } catch (e) {
    res.status(401).json({ error: 'Invalid token', message: e.message });
  }
});

module.exports = router;

/**
 * Email confirmation: send & verify
 */
const MAIL_USER = process.env.MAIL_USER;
const MAIL_PASS = process.env.MAIL_PASS;
const MAIL_FROM = process.env.MAIL_FROM || 'no-reply@neattend.local';
const MAIL_HOST = process.env.MAIL_HOST || 'smtp.gmail.com';
const MAIL_PORT = Number(process.env.MAIL_PORT || 587);
// HTTP providers removed per request; focusing on Nodemailer SMTP

// Cached SMTP transporter (fallback when HTTP provider not configured)
// Create a singleton, warmed, pooled transporter at module load
let smtpTransporter = nodemailer.createTransport({
  host: MAIL_HOST,
  port: MAIL_PORT,
  secure: MAIL_PORT === 465, // SSL (465) or STARTTLS (587)
  requireTLS: MAIL_PORT !== 465,
  auth: MAIL_USER && MAIL_PASS ? { user: MAIL_USER, pass: MAIL_PASS } : undefined,
  pool: true,
  maxConnections: 5,
  maxMessages: 200,
  rateLimit: 20,
  connectionTimeout: 5000,
  greetingTimeout: 3000,
  socketTimeout: 5000,
  // Hardening
  disableFileAccess: true,
  disableUrlAccess: true
});

// Initial warmup and periodic keep-alive to reduce handshake latency
smtpTransporter.verify(err => {
  if (err) {
    console.warn('SMTP warmup failed:', err.message);
  } else {
    console.log(`SMTP pool warmed (host=${MAIL_HOST}, port=${MAIL_PORT}).`);
  }
});

// Periodic verify to keep connections warm (every 45s)
setInterval(() => {
  try {
    smtpTransporter.verify(() => {});
  } catch {}
}, 45000);

async function sendVerificationEmail(to, subject, text, html) {
  return smtpTransporter.sendMail({
    from: MAIL_FROM,
    to,
    subject,
    text,
    html,
    priority: 'high',
    headers: { 'X-Priority': '1', 'X-MSMail-Priority': 'High', 'Importance': 'high' }
  });
}

// Test email configuration endpoint
router.get('/test-email-config', async (req, res) => {
  try {
    res.json({
      success: true,
      provider: 'smtp',
      config: {
        mailFrom: MAIL_FROM,
        smtpUser: MAIL_USER ? 'Set' : 'Not set',
        pool: true,
        host: MAIL_HOST,
        port: MAIL_PORT,
        secure: MAIL_PORT === 465
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to load email configuration', message: error.message });
  }
});

router.post('/send-code', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const { email, purpose = 'register' } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    // Generate 6-digit code
    const code = (Math.floor(100000 + Math.random() * 900000)).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Use Promise.all for parallel database operations
    const [deleteResult, createResult] = await Promise.all([
      VerificationCode.deleteMany({ email, purpose, consumed: false }),
      VerificationCode.create({ email, code, purpose, expiresAt })
    ]);

    console.log(`📧 Preparing to send code to ${email}...`);

    const subject = 'NE-Attend code';
    // Minimal payload for fastest processing in SMTP pipeline
    const text = `Code: ${code} (expires in 10m)`;
    const html = undefined; // prefer text-only to minimize processing

    // Fire-and-forget sending via SMTP
    const emailPromise = sendVerificationEmail(email, subject, text, html);
    
    // Respond immediately to client
    const responseTime = Date.now() - startTime;
    console.log(`⚡ Response sent in ${responseTime}ms`);
    
    res.json({ 
      success: true, 
      message: 'Code sent', 
      code: code, // Include code for debugging (remove in production)
      timestamp: new Date().toISOString(),
      responseTime: `${responseTime}ms`
    });

    // Handle email sending result (log only)
    emailPromise.then(info => {
      const totalTime = Date.now() - startTime;
      console.log(`✅ Email delivered to ${email} in ${totalTime}ms - Message ID: ${info.messageId}`);
    }).catch(error => {
      const totalTime = Date.now() - startTime;
      console.error(`❌ Email delivery failed to ${email} after ${totalTime}ms:`, error.message);
    });

  } catch (e) {
    const totalTime = Date.now() - startTime;
    console.error(`❌ Error in send-code after ${totalTime}ms:`, e);
    res.status(500).json({ 
      error: 'Failed to send code', 
      message: e.message,
      responseTime: `${totalTime}ms`
    });
  }
});

router.post('/verify-code', async (req, res) => {
  try {
    const { email, code, purpose = 'register' } = req.body;
    if (!email || !code) return res.status(400).json({ error: 'Email and code are required' });

    const entry = await VerificationCode.findOne({ email, purpose, consumed: false }).sort({ createdAt: -1 });
    if (!entry) return res.status(400).json({ error: 'No active code. Please request a new one.' });
    if (entry.expiresAt < new Date()) return res.status(400).json({ error: 'Code expired. Please request a new one.' });
    if (entry.code !== code) return res.status(400).json({ error: 'Invalid code.' });

    entry.consumed = true;
    await entry.save();
    res.json({ success: true, message: 'Code verified' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to verify code', message: e.message });
  }
});

/**
 * Forgot password: request, verify, reset
 */
router.post('/forgot/request', async (req, res) => {
  const startTime = Date.now();
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      // Explicit validation per request: email must exist
      return res.status(404).json({ error: 'Email not found. Please check and try again.' });
    }

    const code = (Math.floor(100000 + Math.random() * 900000)).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    // Parallel DB ops (delete old codes, create new one)
    await Promise.all([
      VerificationCode.deleteMany({ email: normalizedEmail, purpose: 'reset', consumed: false }),
      VerificationCode.create({ email: normalizedEmail, code, purpose: 'reset', expiresAt })
    ]);

    // Respond immediately (email sending in background)
    const responseTime = Date.now() - startTime;
    console.log(`Forgot request ready in ${responseTime}ms for ${normalizedEmail}`);
    res.json({ success: true, message: 'If the email exists, a code has been sent' });

    // Background email send (fire-and-forget)
    sendVerificationEmail(
      normalizedEmail,
      'Reset your NE-Attend password',
      `Code: ${code} (expires in 10m)`,
      undefined
    ).then(() => {
      const total = Date.now() - startTime;
      console.log(`✅ Forgot-password code delivered to ${normalizedEmail} in ${total}ms`);
    }).catch(err => {
      console.warn('Forgot-password email failed:', err.message);
    });

  } catch (e) {
    res.status(500).json({ error: 'Failed to process request', message: e.message });
  }
});

router.post('/forgot/verify', async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ error: 'Email and code are required' });
    const normalizedEmail = String(email).toLowerCase().trim();
    const entry = await VerificationCode.findOne({ email: normalizedEmail, purpose: 'reset', consumed: false }).sort({ createdAt: -1 });
    if (!entry) return res.status(400).json({ error: 'No active code. Request a new one.' });
    if (entry.expiresAt < new Date()) return res.status(400).json({ error: 'Code expired.' });
    if (entry.code !== code) return res.status(400).json({ error: 'Invalid code.' });
    res.json({ success: true, message: 'Code valid' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to verify code', message: e.message });
  }
});

router.post('/forgot/reset', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) return res.status(400).json({ error: 'Missing fields' });

    const normalizedEmail = String(email).toLowerCase().trim();
    const entry = await VerificationCode.findOne({ email: normalizedEmail, purpose: 'reset', consumed: false }).sort({ createdAt: -1 });
    if (!entry) return res.status(400).json({ error: 'No active code. Request a new one.' });
    if (entry.expiresAt < new Date()) return res.status(400).json({ error: 'Code expired.' });
    if (entry.code !== code) return res.status(400).json({ error: 'Invalid code.' });

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const trimmedNew = String(newPassword);
    if (trimmedNew.length < 6) return res.status(400).json({ error: 'Password too short' });

    // Prevent reusing the current password
    if (String(user.userPassword) === trimmedNew) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    user.userPassword = trimmedNew; // per project: plaintext as requested
    await user.save();

    entry.consumed = true;
    await entry.save();

    res.json({ success: true, message: 'Password reset successful' });
  } catch (e) {
    res.status(500).json({ error: 'Failed to reset password', message: e.message });
  }
});

// Check if a userId (studentId) already exists and has a password set
router.post('/check-user-id', async (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, error: 'Missing userId' });
    }
    const user = await User.findOne({ studentId: userId }).lean();
    if (!user) {
      return res.json({ success: true, exists: false, hasPassword: false });
    }
    const hasPassword = typeof user.userPassword === 'string' && user.userPassword.length > 0;
    return res.json({ success: true, exists: true, hasPassword });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Check if email exists
router.post('/check-email', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required' });
    }

    // Normalize email to lowercase for consistent checking
    const normalizedEmail = email.toLowerCase().trim();
    
    const user = await User.findOne({ 
      email: { $regex: new RegExp(`^${normalizedEmail}$`, 'i') } 
    });

    res.json({ 
      success: true, 
      exists: !!user,
      message: user ? 'Email already exists' : 'Email is available'
    });
  } catch (error) {
    console.error('Error checking email:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to check email', 
      message: error.message 
    });
  }
});

// Logout endpoint
router.post('/logout', async (req, res) => {
  try {
    // In a production app, you might want to blacklist the token
    // For now, we'll just return success since JWT tokens are stateless
    res.json({ 
      success: true, 
      message: 'Logged out successfully' 
    });
  } catch (error) {
    console.error('Error during logout:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to logout', 
      message: error.message 
    });
  }
});


