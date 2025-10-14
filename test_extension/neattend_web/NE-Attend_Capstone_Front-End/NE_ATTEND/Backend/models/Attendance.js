const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
  sessionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Session',
    required: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  joinTime: {
    type: String
  },
  leaveTime: {
    type: String
  },
  duration: {
    type: Number,
    default: 0 // in minutes
  },
  status: {
    type: String,
    enum: ['present', 'late', 'absent'],
    default: 'absent'
  }
}, {
  timestamps: true
});

// Compound index to ensure unique attendance per session per user
attendanceSchema.index({ sessionId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);
