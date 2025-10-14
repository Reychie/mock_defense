const express = require('express');
const router = express.Router();
const Attendance = require('../models/Attendance');
const Session = require('../models/Session');
const User = require('../models/User');

// Parse a date coming from the extension (usually dd/mm/yyyy) into a start-of-day Date
function parseSessionDay(dateInput) {
  if (dateInput instanceof Date && !isNaN(dateInput)) {
    const d = new Date(dateInput);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  if (typeof dateInput === 'string') {
    const parts = dateInput.split(/[\/\-]/).map(p => p.trim());
    if (parts.length >= 3) {
      // Assume dd/mm/yyyy from extension
      let [dd, mm, yyyy] = parts;
      if (yyyy && yyyy.length === 2) {
        yyyy = '20' + yyyy;
      }
      const iso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}T00:00:00.000Z`;
      const dt = new Date(iso);
      if (!isNaN(dt)) return dt;
    }
    const fallback = new Date(dateInput);
    if (!isNaN(fallback)) {
      fallback.setHours(0, 0, 0, 0);
      return fallback;
    }
  }
  // Last resort: today start
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
}

// POST /api/attendance - Receive attendance data from extension
router.post('/', async (req, res) => {
  try {
    const { meetCode, date, startTime, stopTime, participants, groupId } = req.body;

    if (!meetCode || !date || !participants) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'meetCode, date, and participants are required'
      });
    }

    // Normalize session date (extension sends dd/mm/yyyy)
    const sessionDate = parseSessionDay(date);

    // Create or find session
    let session = await Session.findOne({ meetCode, sessionDate });
    
    // Parse start/end time strings like "4:40:55" into Date on the sessionDate
    function mergeTime(baseDate, timeStr) {
      if (!timeStr) return null;
      const [h='0', m='0', s='0'] = String(timeStr).split(':');
      const d = new Date(baseDate);
      d.setHours(parseInt(h,10)||0, parseInt(m,10)||0, parseInt(s,10)||0, 0);
      return d;
    }

    if (!session) {
      session = new Session({
        meetCode,
        sessionDate,
        startTime: mergeTime(sessionDate, startTime) || sessionDate,
        endTime: mergeTime(sessionDate, stopTime) || sessionDate,
        groupId: groupId || undefined,
        // ensure sessionId string exists (model also has default)
        sessionId: `sess_${Date.now()}_${Math.random().toString(36).slice(2,8)}`
      });
      await session.save();
    } else {
      // Backfill missing fields if needed
      const needsUpdate = (!session.startTime || !session.endTime) || (!session.sessionDate);
      if (needsUpdate) {
        session.sessionDate = session.sessionDate || sessionDate;
        session.startTime = session.startTime || mergeTime(sessionDate, startTime) || sessionDate;
        session.endTime = session.endTime || mergeTime(sessionDate, stopTime) || sessionDate;
        if (groupId && !session.groupId) session.groupId = groupId;
        await session.save();
      }
    }

    // Process each participant
    const attendanceRecords = [];
    const emittedRows = [];
    
    for (const participant of participants) {
      // Find or create user
      let user = await User.findOne({ 
        $or: [
          { fullName: { $regex: new RegExp(participant.name, 'i') } },
          { firstName: { $regex: new RegExp(participant.name.split(' ')[0], 'i') } }
        ]
      });

      if (!user) {
        // Create new user
        const nameParts = participant.name.split(' ');
        user = new User({
          firstName: nameParts[0] || 'Unknown',
          lastName: nameParts.slice(1).join(' ') || 'User',
          email: `${nameParts[0].toLowerCase()}@example.com`,
          role: 'student'
        });
        await user.save();
      }

      // Create or update attendance record
      const attendanceData = {
        sessionId: session._id,
        userId: user._id,
        joinTime: participant.joinTime,
        leaveTime: participant.leaveTime,
        duration: participant.attendedDuration || 0,
        status: 'present'
      };

      const attendance = await Attendance.findOneAndUpdate(
        { sessionId: session._id, userId: user._id },
        attendanceData,
        { upsert: true, new: true }
      );

      attendanceRecords.push(attendance);
      emittedRows.push({
        userId: user._id,
        userName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || participant.name,
        duration: attendance.duration,
        status: attendance.status,
      });
    }

    // Emit realtime update
    try {
      const io = req.app.get('io');
      if (io) {
        io.emit('attendance:update', {
          type: 'attendance_saved',
          sessionId: session._id,
          attendance: emittedRows,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (e) {}

    res.json({
      success: true,
      message: 'Attendance data saved successfully',
      sessionId: session._id,
      attendanceCount: attendanceRecords.length
    });

  } catch (error) {
    console.error('Error saving attendance:', error);
    res.status(500).json({
      error: 'Failed to save attendance data',
      message: error.message
    });
  }
});

// GET /api/attendance/summary/:groupId - Get attendance summary for a group
router.get('/summary/:groupId', async (req, res) => {
  try {
    const { groupId } = req.params;

    const summary = await Attendance.aggregate([
      {
        $lookup: {
          from: 'sessions',
          localField: 'sessionId',
          foreignField: '_id',
          as: 'session'
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'user'
        }
      },
      {
        $unwind: '$user'
      },
      {
        $group: {
          _id: '$userId',
          firstName: { $first: '$user.firstName' },
          lastName: { $first: '$user.lastName' },
          presentCount: {
            $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] }
          },
          lateCount: {
            $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] }
          },
          absentCount: {
            $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] }
          },
          totalSessions: { $sum: 1 }
        }
      },
      {
        $project: {
          _id: 1,
          fullName: { $concat: ['$firstName', ' ', '$lastName'] },
          presentCount: 1,
          lateCount: 1,
          absentCount: 1,
          totalSessions: 1,
          attendanceRate: {
            $multiply: [
              { $divide: ['$presentCount', '$totalSessions'] },
              100
            ]
          }
        }
      }
    ]);

    res.json({
      success: true,
      data: summary
    });

  } catch (error) {
    console.error('Error fetching attendance summary:', error);
    res.status(500).json({
      error: 'Failed to fetch attendance summary',
      message: error.message
    });
  }
});

// GET /api/attendance/sessions - Get all sessions
router.get('/sessions', async (req, res) => {
  try {
    const sessions = await Session.find()
      .populate('groupId', 'groupName')
      .sort({ createdAt: -1 })
      .limit(50);

    res.json({
      success: true,
      data: sessions
    });

  } catch (error) {
    console.error('Error fetching sessions:', error);
    res.status(500).json({
      error: 'Failed to fetch sessions',
      message: error.message
    });
  }
});

// GET /api/attendance/recent - Latest attendance records with user names and meet code
router.get('/recent', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
    const recent = await Attendance.aggregate([
      { $sort: { createdAt: -1 } },
      { $limit: limit },
      { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      { $lookup: { from: 'sessions', localField: 'sessionId', foreignField: '_id', as: 'session' } },
      { $unwind: { path: '$session', preserveNullAndEmptyArrays: true } },
      { $project: {
          _id: 1,
          userId: 1,
          sessionId: 1,
          joinTime: 1,
          leaveTime: 1,
          duration: 1,
          status: 1,
          createdAt: 1,
          fullName: { $trim: { input: { $concat: [{$ifNull:['$user.firstName','']}, ' ', {$ifNull:['$user.lastName','']}] } } },
          meetCode: '$session.meetCode',
        }
      }
    ]);

    res.json({ success: true, data: recent });
  } catch (error) {
    console.error('Error fetching recent attendance:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch recent attendance', message: error.message });
  }
});

module.exports = router;
