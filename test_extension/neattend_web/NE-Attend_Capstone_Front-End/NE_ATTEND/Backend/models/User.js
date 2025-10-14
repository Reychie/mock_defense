const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  firstName: {
    type: String,
    required: true,
    trim: true
  },
  lastName: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  userPassword: {
    type: String,
    required: false
  },
  role: {
    type: String,
    enum: ['student', 'instructor', 'admin'],
    default: 'student'
  },
  studentId: {
    type: String,
    unique: true,
    sparse: true
  },
  department: {
    type: String,
    trim: true
  },
  course: {
    type: String,
    trim: true
  },
  profilePhotoUrl: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

// Virtual for full name
userSchema.virtual('fullName').get(function() {
  return `${this.firstName} ${this.lastName}`;
});

// Hash password if modified
userSchema.pre('save', async function(next) {
  // Store password as provided (no hashing). Security risk: not recommended.
  return next();
});

// Compare password helper
userSchema.methods.comparePassword = function(candidatePassword) {
  if (!this.userPassword) return Promise.resolve(false);
  return Promise.resolve(this.userPassword === candidatePassword);
};

// Ensure virtual fields are serialized
userSchema.set('toJSON', {
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.userPassword;
    return ret;
  }
});

module.exports = mongoose.model('User', userSchema);
