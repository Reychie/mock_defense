const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bodyParser = require('body-parser');
const http = require('http');
const { Server } = require('socket.io');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET','POST'] }
});
app.set('io', io);
const PORT = process.env.PORT || 8000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// MongoDB connection - use ENV first; fallback to local only if ENV missing
const configuredUri = process.env.MONGODB_URI;
const fallbackLocal = 'mongodb://127.0.0.1:27017/neattend';
const mongoUri = configuredUri || fallbackLocal;

const masked = (uri) => {
  try { return uri.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:****@'); } catch { return uri; }
};

console.log('🗄️  Mongo URI:', masked(mongoUri));

mongoose.connect(mongoUri)
  .then(() => console.log('✅ Connected to MongoDB'))
  .catch((err) => {
    console.error('❌ MongoDB connection failed:', err.message);
    console.log('💡 If using Atlas, set MONGODB_URI in Backend/.env and allow your IP. If local, start the MongoDB service.');
    // Keep server running; DB routes will error until connection is fixed
  });

// Import routes
const attendanceRoutes = require('./routes/attendance');
const userRoutes = require('./routes/users');
const groupRoutes = require('./routes/groups');
const authRoutes = require('./routes/auth');
const notesRoutes = require('./routes/notes');

// Use routes
app.use('/api/attendance', attendanceRoutes);
app.use('/api/users', userRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/notes', notesRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'NE-Attend API is running',
    timestamp: new Date().toISOString()
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Something went wrong!',
    message: err.message 
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ 
    error: 'Route not found',
    message: `Cannot ${req.method} ${req.originalUrl}`
  });
});

// Realtime progress endpoint for live monitoring without persisting
app.post('/api/attendance/progress', (req, res) => {
  try {
    const payload = req.body || {};
    const io = req.app.get('io');
    if (io) {
      console.log('Broadcasting update:', payload);
      
      if (payload.type === 'join' || payload.type === 'leave') {
        // Handle immediate join/leave events
        io.emit('attendance:update', { 
          type: 'participant_change',
          eventType: payload.type, // 'join' or 'leave'
          meetCode: payload.meetCode,
          participant: payload.participant,
          currentParticipants: payload.currentParticipants || [],
          timestamp: new Date().toISOString()
        });
        console.log(`📡 Broadcasted ${payload.type} event for: ${payload.participant?.name}`);
      } else {
        // Handle regular progress updates
        io.emit('attendance:update', { 
          type: 'attendance_progress', 
          meetCode: payload.meetCode,
          participants: payload.participants || payload.currentParticipants || [],
          timestamp: new Date().toISOString()
        });
        console.log('📡 Broadcasted progress update');
      }
    }
    res.json({ success: true, message: 'Update broadcasted' });
  } catch (error) {
    console.error('Error broadcasting update:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📊 API Health Check: http://localhost:${PORT}/api/health`);
});

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('Client connected for realtime updates:', socket.id);
  
  socket.on('disconnect', () => {
    console.log('Client disconnected from realtime updates:', socket.id);
  });
});
