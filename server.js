// server.js - FIXED & DEPLOYABLE VERSION
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
// const nodemailer = require('nodemailer'); // Disabled - not needed yet
// const cron = require('node-cron'); // Disabled - not needed yet
require('dotenv').config();

// Initialize Firebase Admin
const admin = require('firebase-admin');

// Only initialize if Firebase credentials are provided
if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
  try {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      })
    });
    console.log('✅ Firebase Admin initialized');
  } catch (error) {
    console.warn('⚠️ Firebase Admin initialization failed:', error.message);
  }
} else {
  console.warn('⚠️ Firebase credentials not found - Firebase auth disabled');
}

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files from current directory
app.use(express.static(__dirname));


// MongoDB Connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/kingsman-cuts';
mongoose.connect(MONGODB_URI)
  .then(() => {
    console.log('✅ Connected to MongoDB');
    initializeDefaultAdmin();
    initializeBusinessHours();
    startCleanupJob(); // Start auto-cleanup
  })
  .catch(err => console.warn('⚠️ MongoDB connection error:', err.message));

// Auto-cleanup: Delete old bookings (7 days after service)
function startCleanupJob() {
  // Run cleanup every day at 2 AM
  setInterval(async () => {
    try {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const cutoffDate = sevenDaysAgo.toISOString().split('T')[0];

      const result = await Booking.deleteMany({
        dateString: { $lt: cutoffDate },
        status: { $in: ['completed', 'cancelled'] }
      });

      if (result.deletedCount > 0) {
        console.log(`🧹 Cleanup: Deleted ${result.deletedCount} old bookings (older than ${cutoffDate})`);
      }
    } catch (error) {
      console.error('Cleanup error:', error.message);
    }
  }, 24 * 60 * 60 * 1000); // Run every 24 hours

  // Also run once on startup
  setTimeout(async () => {
    try {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const cutoffDate = sevenDaysAgo.toISOString().split('T')[0];

      const result = await Booking.deleteMany({
        dateString: { $lt: cutoffDate },
        status: { $in: ['completed', 'cancelled'] }
      });

      console.log(`🧹 Initial cleanup: Deleted ${result.deletedCount} old bookings`);
    } catch (error) {
      console.error('Initial cleanup error:', error.message);
    }
  }, 5000); // Run 5 seconds after startup
}

// Schemas
const userSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true },
  firebaseUid: { type: String, unique: true, sparse: true },
  email: { type: String, sparse: true },
  photoURL: { type: String },
  name: String,
  notes: [{
    text: String,
    createdBy: String,
    createdAt: { type: Date, default: Date.now }
  }],
  createdAt: { type: Date, default: Date.now },
});

const bookingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  services: [{
    serviceId: String,
    name: String,
    price: Number,
    duration: Number,
  }],
  slot: String,
  dateString: { type: String, required: true },
  date: { type: Date, default: Date.now },
  total: Number,
  duration: Number, // Total duration in minutes
  blockedSlots: [String], // Array of all slots blocked by this booking

  // Payment fields
  orderId: String,              // Razorpay order ID
  paymentId: String,            // Razorpay payment ID
  paymentSignature: String,     // Signature for verification
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded'],
    default: 'pending'
  },
  paidAt: Date,

  status: { type: String, default: 'pending' }, // Changed default to pending
  serviceType: { type: String, enum: ['in-salon', 'at-home'], default: 'in-salon' },
  deliveryAddress: String,
  paymentMethod: { type: String, enum: ['online', 'at-salon'], default: 'at-salon' },
  createdAt: { type: Date, default: Date.now },
});

bookingSchema.index({ slot: 1, dateString: 1, status: 1 });

const otpSchema = new mongoose.Schema({
  phone: String,
  otp: String,
  createdAt: { type: Date, default: Date.now, expires: 300 },
});

const configSchema = new mongoose.Schema({
  key: { type: String, unique: true, required: true },
  value: mongoose.Schema.Types.Mixed,
  updatedAt: { type: Date, default: Date.now },
});

const notificationSchema = new mongoose.Schema({
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  phone: String,
  type: { type: String, enum: ['whatsapp-1h', 'sms-10m'], required: true },
  message: String,
  status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
  scheduledFor: Date,
  sentAt: Date,
  error: String,
  createdAt: { type: Date, default: Date.now },
});

const adminSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  email: String,
  role: { type: String, default: 'admin' },
  createdAt: { type: Date, default: Date.now },
});

const businessHoursSchema = new mongoose.Schema({
  dayOfWeek: { type: Number, min: 0, max: 6, unique: true }, // 0=Sunday, 6=Saturday
  isOpen: { type: Boolean, default: true },
  openTime: { type: String, default: '10:00' },
  closeTime: { type: String, default: '20:00' },
  updatedAt: { type: Date, default: Date.now },
});

const holidaySchema = new mongoose.Schema({
  date: { type: String, required: true, unique: true }, // "2024-12-25"
  reason: { type: String, default: 'Holiday' },
  createdAt: { type: Date, default: Date.now },
});

const User = mongoose.model('User', userSchema);
const Booking = mongoose.model('Booking', bookingSchema);
const OTP = mongoose.model('OTP', otpSchema);
const Config = mongoose.model('Config', configSchema);
const Notification = mongoose.model('Notification', notificationSchema);
const Admin = mongoose.model('Admin', adminSchema);
const BusinessHours = mongoose.model('BusinessHours', businessHoursSchema);
const Holiday = mongoose.model('Holiday', holidaySchema);

// Email notifications disabled - uncomment when ready to set up
/*
//  Email Configuration
const transporter = nodemailer.createTransporter({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER || 'your-email@gmail.com',
    pass: process.env.EMAIL_PASSWORD || 'your-app-password'
  }
});
*/

// Email Templates
function renderBookingConfirmationEmail(booking) {
  const servicesHtml = booking.services.map(s =>
    `<li style="margin: 0.5rem 0;">${s.name} - ₹${s.price}</li>`
  ).join('');

  return `
    <div style="font-family: 'Arial', sans-serif; max-width: 600px; margin: 0 auto; background: #1a1a1a; color: #fff; padding: 20px; border-radius: 12px;">
      <div style="text-align: center; margin-bottom: 30px;">
        <h1 style="color: #FFB156; margin: 0; font-size: 28px;">✅ Booking Confirmed!</h1>
        <p style="color: #888; margin: 10px 0 0;">Kingsman Cuts - Premium Men's Salon</p>
      </div>
      
      <div style="background: #2a2a2a; padding: 25px; border-radius: 8px; border: 1px solid #333;">
        <h2 style="color: #FFB156; margin: 0 0 15px; font-size: 18px;">📋 Booking Details</h2>
        <p style="margin: 10px 0;"><strong>Date:</strong> ${booking.dateString}</p>
        <p style="margin: 10px 0;"><strong>Time:</strong> Slot ${booking.slot}</p>
        <p style="margin: 10px 0;"><strong>Type:</strong> ${booking.serviceType === 'at-home' ? '📍 At-home Service' : '🏢 In-salon'}</p>
        <p style="margin: 15px 0 10px;"><strong>Services:</strong></p>
        <ul style="list-style: none; padding: 0; margin: 0;">${servicesHtml}</ul>
        <p style="margin: 20px 0 0; padding-top: 15px; border-top: 2px solid #FFB156; font-size: 20px;">
          <strong>Total: ₹${booking.total}</strong>
        </p>
      </div>
      
      <div style="margin-top: 25px; padding: 15px; background: rgba(255, 177, 86, 0.1); border-radius: 8px;">
        <p style="margin: 0; color: #FFB156;">💡 <strong>Payment:</strong> ${booking.paymentMethod === 'online' ? 'Paid Online' : 'Pay at Salon'}</p>
      </div>
      
      <div style="margin-top: 25px; text-align: center; color: #888; font-size: 14px;">
        <p>See you soon! We're excited to serve you.</p>
        <p style="margin: 15px 0 0;">🏠 Downtown Location | 📞 +91 98765 43210</p>
      </div>
    </div>
  `;
}

function renderReminderEmail(booking, type) {
  const title = type === '24h' ? 'Tomorrow is Your Appointment! 📅' : 'Your Appointment is in 1 Hour! ⏰';
  const message = type === '24h'
    ? 'Just a friendly reminder that your appointment is tomorrow. We\'re looking forward to seeing you!'
    : 'Get ready! Your appointment is starting soon. We\'re all set and ready for you!';

  return `
    <div style="font-family: 'Arial', sans-serif; max-width: 600px; margin: 0 auto; background: #1a1a1a; color: #fff; padding: 20px; border-radius: 12px;">
      <div style="text-align: center; margin-bottom: 25px;">
        <h1 style="color: #FFB156; margin: 0; font-size: 26px;">${title}</h1>
        <p style="color: #ccc; margin: 15px 0;">${message}</p>
      </div>
      
      <div style="background: #2a2a2a; padding: 20px; border-radius: 8px; border: 1px solid #333;">
        <p style="margin: 8px 0;"><strong>Date:</strong> ${booking.dateString}</p>
        <p style="margin: 8px 0;"><strong>Time:</strong> Slot ${booking.slot}</p>
        <p style="margin: 8px 0;"><strong>Services:</strong> ${booking.services.map(s => s.name).join(', ')}</p>
      </div>
      
      <div style="margin-top: 20px; text-align: center; color: #888; font-size: 14px;">
        <p>Kingsman Cuts - Premium Men's Salon</p>
      </div>
    </div>
  `;
}

function renderThankYouEmail(booking) {
  return `
    <div style="font-family: 'Arial', sans-serif; max-width: 600px; margin: 0 auto; background: #1a1a1a; color: #fff; padding: 20px; border-radius: 12px;">
      <div style="text-align: center; margin-bottom: 25px;">
        <h1 style="color: #FFB156; margin: 0; font-size: 28px;">Thank You! 🙏</h1>
        <p style="color: #ccc; margin: 15px 0; font-size: 16px;">We hope you enjoyed your experience at Kingsman Cuts!</p>
      </div>
      
      <div style="background: #2a2a2a; padding: 25px; border-radius: 8px; border: 1px solid #333; text-align: center;">
        <p style="margin: 0 0 20px; font-size: 16px;">Your satisfaction is our priority.</p>
        <p style="margin: 0; color: #FFB156; font-size: 18px;">⭐⭐⭐⭐⭐</p>
        <p style="margin: 15px 0 0; font-size: 14px; color: #888;">Rate your experience</p>
      </div>
      
      <div style="margin-top: 25px; padding: 20px; background: rgba(255, 177, 86, 0.1); border-radius: 8px; text-align: center;">
        <p style="margin: 0 0 10px; font-size: 18px; color: #FFB156;"><strong>🎁 Special Offer!</strong></p>
        <p style="margin: 0; font-size: 14px;">Book your next appointment and get 10% off!</p>
      </div>
      
      <div style="margin-top: 25px; text-align: center; color: #888; font-size: 14px;">
        <p>We look forward to serving you again soon!</p>
        <p style="margin: 10px 0 0;">Kingsman Cuts - Premium Men's Salon</p>
      </div>
    </div>
  `;
}

// Email Sending Functions
async function sendEmail(to, subject, html) {
  try {
    const mailOptions = {
      from: `Kingsman Cuts <${process.env.EMAIL_USER || 'noreply@kingsmcuts.com'}>`,
      to,
      subject,
      html
    };

    await transporter.sendMail(mailOptions);
    console.log(`✅ Email sent: ${subject} to ${to}`);
    return true;
  } catch (error) {
    console.error('❌ Email sending failed:', error.message);
    return false;
  }
}

// Services data - Affordable pricing for Indian market
const services = [
  {
    id: "basic-haircut",
    name: "Basic Haircut",
    price: 99,
    duration: 20,
    rating: 4.8,
    popular: true,
    tag: "Essential",
  },
  {
    id: "premium-haircut",
    name: "Premium Haircut + Styling",
    price: 149,
    duration: 30,
    rating: 4.9,
    popular: true,
    tag: "Popular",
  },
  {
    id: "beard-trim",
    name: "Beard Trim & Shape",
    price: 79,
    duration: 15,
    rating: 4.7,
    popular: true,
    tag: "Beard",
  },
  {
    id: "shave",
    name: "Clean Shave",
    price: 59,
    duration: 15,
    rating: 4.6,
    popular: false,
    tag: "Shave",
  },
  {
    id: "head-massage",
    name: "Head Massage",
    price: 99,
    duration: 20,
    rating: 4.8,
    popular: false,
    tag: "Relax",
  },
  {
    id: "hair-color",
    name: "Hair Color",
    price: 399,
    duration: 60,
    rating: 4.5,
    popular: false,
    tag: "Color",
  },
  {
    id: "facial",
    name: "Facial",
    price: 299,
    duration: 45,
    rating: 4.7,
    popular: false,
    tag: "Skincare",
  },
  {
    id: "haircut-beard-combo",
    name: "Haircut + Beard Combo",
    price: 149,
    duration: 35,
    rating: 4.9,
    popular: true,
    tag: "Combo",
  },
  {
    id: "full-service",
    name: "Full Service (Haircut + Beard + Massage)",
    price: 249,
    duration: 50,
    rating: 5.0,
    popular: true,
    tag: "Best Value",
  },
];

const availableSlots = [
  "10:00", "10:30", "11:00", "11:30", "12:00", "12:30",
  "15:00", "15:30", "16:00", "16:30", "17:00",
];

// Initialize default admin account
// Initialize default admin account
async function initializeDefaultAdmin() {
  try {
    const username = process.env.ADMIN_USERNAME || 'admin';
    const password = process.env.ADMIN_PASSWORD || 'password123';

    // Check if ANY admin exists, not just the default one
    const adminCount = await Admin.countDocuments();

    if (adminCount === 0) {
      const hashedPassword = await bcrypt.hash(password, 10);
      await Admin.create({
        username: username,
        password: hashedPassword,
        email: process.env.ADMIN_EMAIL || 'admin@kingsman.com',
        role: 'admin'
      });
      console.log(`✅ Default admin account created (username: ${username})`);
      if (!process.env.ADMIN_PASSWORD) {
        console.warn('⚠️  WARNING: Using default password "password123". Please set ADMIN_PASSWORD in .env');
      }
    } else {
      console.log('ℹ️  Admin account already exists. Skipping creation.');
    }
  } catch (error) {
    console.error('Error creating default admin:', error.message);
  }
}

// Initialize default business hours
async function initializeBusinessHours() {
  try {
    const hoursCount = await BusinessHours.countDocuments();
    if (hoursCount === 0) {
      const defaultHours = [
        { dayOfWeek: 0, isOpen: true, openTime: '10:00', closeTime: '20:00' },  // Sunday - Open
        { dayOfWeek: 1, isOpen: true, openTime: '10:00', closeTime: '20:00' },  // Monday
        { dayOfWeek: 2, isOpen: true, openTime: '10:00', closeTime: '20:00' },  // Tuesday
        { dayOfWeek: 3, isOpen: true, openTime: '10:00', closeTime: '20:00' },  // Wednesday
        { dayOfWeek: 4, isOpen: true, openTime: '10:00', closeTime: '20:00' },  // Thursday
        { dayOfWeek: 5, isOpen: true, openTime: '10:00', closeTime: '20:00' },  // Friday
        { dayOfWeek: 6, isOpen: true, openTime: '10:00', closeTime: '20:00' }   // Saturday
      ];
      await BusinessHours.insertMany(defaultHours);
      console.log('✅ Default business hours created (All days: 10 AM - 8 PM)');
    }

    // Initialize booking acceptance config
    const acceptingConfig = await Config.findOne({ key: 'acceptingBookings' });
    if (!acceptingConfig) {
      await Config.create({ key: 'acceptingBookings', value: true });
      console.log('✅ Booking acceptance enabled by default');
    }
  } catch (error) {
    console.error('Error creating business hours:', error.message);
  }
}

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Access denied' });

  jwt.verify(token, process.env.JWT_SECRET || 'kingsman-cuts-secret-key-2024', (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid token' });
    req.user = user;
    next();
  });
};

// Middleware to verify Admin JWT
const authenticateAdmin = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Admin access denied' });

  jwt.verify(token, process.env.JWT_SECRET || 'kingsman-cuts-secret-key-2024', (err, admin) => {
    if (err) return res.status(403).json({ error: 'Invalid admin token' });
    if (admin.role !== 'admin') return res.status(403).json({ error: 'Not authorized' });
    req.admin = admin;
    next();
  });
};

// Routes

// Get all services
app.get('/api/services', (req, res) => {
  res.json(services);
});

// Get available slots
app.get('/api/slots', async (req, res) => {
  try {
    const { date } = req.query;
    const dateString = date || new Date().toISOString().split('T')[0];
    const dateObj = new Date(dateString + 'T00:00:00');
    const dayOfWeek = dateObj.getDay();

    // PRIORITY 1: Check if bookings are globally enabled
    const acceptingConfig = await Config.findOne({ key: 'acceptingBookings' });
    if (acceptingConfig && acceptingConfig.value === false) {
      console.log('⚠️ Bookings closed by admin');
      return res.json([]);
    }

    // Check business hours for this day
    const businessHours = await BusinessHours.findOne({ dayOfWeek });
    if (businessHours && !businessHours.isOpen) {
      console.log(`⚠️ Salon closed on day ${dayOfWeek}`);
      return res.json([]);
    }

    // Check if it's a holiday
    const holiday = await Holiday.findOne({ date: dateString });
    if (holiday) {
      console.log(`⚠️ Holiday: ${holiday.reason}`);
      return res.json([]);
    }

    // Filter slots by business hours
    let filteredSlots = availableSlots;
    if (businessHours) {
      filteredSlots = availableSlots.filter(slot => {
        return slot >= businessHours.openTime && slot <= businessHours.closeTime;
      });
    }

    // Get bookings and collect ALL blocked slots
    const bookings = await Booking.find({
      dateString: dateString,
      status: 'confirmed'
    });

    // Collect all blocked slots from bookings
    const blockedSlotsSet = new Set();
    bookings.forEach(booking => {
      if (booking.blockedSlots && booking.blockedSlots.length > 0) {
        booking.blockedSlots.forEach(slot => blockedSlotsSet.add(slot));
      } else {
        // Fallback for old bookings without blockedSlots
        blockedSlotsSet.add(booking.slot);
      }
    });

    const available = filteredSlots.filter(slot => !blockedSlotsSet.has(slot));

    // Return just array for backwards compatibility, or object with closed status
    res.json(available);
  } catch (error) {
    console.error('Error fetching slots:', error);
    res.json(availableSlots);
  }
});

// ===== AUTHENTICATION ROUTES =====

// Firebase Phone Auth Verification
app.post('/api/auth/verify-firebase', async (req, res) => {
  try {
    const { idToken, phone, email, name, photoURL } = req.body;

    if (!idToken || !phone) {
      return res.status(400).json({ error: 'Token and phone required' });
    }

    // Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const firebaseUid = decodedToken.uid;

    console.log(`✅ Firebase token verified for UID: ${firebaseUid}`);

    // Find or create user
    let user = await User.findOne({ phone });
    if (!user) {
      user = await User.create({
        phone,
        firebaseUid,
        name: `User ${phone.slice(-4)}`
      });
      console.log(`✅ New user created: ${phone}`);
    } else if (!user.firebaseUid) {
      user.firebaseUid = firebaseUid;
      await user.save();
      console.log(`✅ Firebase UID linked to existing user: ${phone}`);
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId: user._id, phone: user.phone },
      process.env.JWT_SECRET || 'kingsman-cuts-secret-key-2024',
      { expiresIn: '30d' }
    );

    res.json({
      token,
      user: {
        id: user._id,
        phone: user.phone,
        name: user.name,
        email: user.email,
        photoURL: user.photoURL
      }
    });

  } catch (error) {
    console.error('Firebase verification error:', error);
    res.status(401).json({ error: 'Invalid Firebase token' });
  }
});

// Send OTP (Demo Mode - Fallback)
app.post('/api/auth/send-otp', async (req, res) => {
  try {
    const { phone } = req.body;

    if (!/^\d{10}$/.test(phone)) {
      return res.status(400).json({ error: 'Invalid phone number' });
    }

    const otp = Math.floor(1000 + Math.random() * 9000).toString();

    await OTP.findOneAndUpdate(
      { phone },
      { phone, otp },
      { upsert: true, new: true }
    );

    // Demo Mode - OTP logged to console
    console.log(`📱 OTP for ${phone}: ${otp}`);
    res.json({ message: 'OTP sent successfully', devOtp: otp });
  } catch (error) {
    console.error('OTP Error:', error);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

// Verify OTP
app.post('/api/auth/verify-otp', async (req, res) => {
  try {
    const { phone, otp } = req.body;

    const otpRecord = await OTP.findOne({ phone, otp });
    if (!otpRecord) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }

    let user = await User.findOne({ phone });
    if (!user) {
      user = await User.create({ phone });
    }

    await OTP.deleteOne({ phone });

    const token = jwt.sign(
      { userId: user._id, phone: user.phone },
      process.env.JWT_SECRET || 'kingsman-cuts-secret-key-2024',
      { expiresIn: '30d' }
    );

    res.json({
      token,
      user: {
        id: user._id,
        phone: user.phone,
        name: user.name,
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Verification failed' });
  }
});



// Get user profile
app.get('/api/user/profile', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-__v');
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Create booking
app.post('/api/bookings', authenticateToken, async (req, res) => {
  try {
    const { services: bookingServices, slot, total, dateString, serviceType, deliveryAddress, paymentMethod } = req.body;

    if (!bookingServices || !slot || !dateString) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    if (serviceType === 'at-home' && !deliveryAddress) {
      return res.status(400).json({ error: 'Delivery address is required for at-home service' });
    }

    // Calculate total duration
    const totalDuration = bookingServices.reduce((sum, s) => sum + (s.duration || 30), 0);
    const slotsNeeded = Math.ceil(totalDuration / 30); // 30min per slot

    // Get slot index
    const slotIndex = availableSlots.indexOf(slot);
    if (slotIndex === -1) {
      return res.status(400).json({ error: 'Invalid slot' });
    }

    // Calculate blocked slots
    const blockedSlots = [];
    for (let i = 0; i < slotsNeeded; i++) {
      if (slotIndex + i < availableSlots.length) {
        blockedSlots.push(availableSlots[slotIndex + i]);
      } else {
        return res.status(400).json({
          error: `Not enough consecutive time slots available. This service requires ${totalDuration} minutes (${slotsNeeded} slots).`
        });
      }
    }

    // Check if ANY of the required slots are taken
    const conflictingBookings = await Booking.find({
      dateString,
      status: 'confirmed',
      blockedSlots: { $in: blockedSlots }
    });

    if (conflictingBookings.length > 0) {
      return res.status(409).json({
        error: `Not enough consecutive slots available. This service needs ${totalDuration} minutes (${slotsNeeded} slot${slotsNeeded > 1 ? 's' : ''}). Please choose a different time.`
      });
    }

    const userBookingToday = await Booking.findOne({
      userId: req.user.userId,
      dateString: dateString,
      status: 'confirmed'
    });

    if (userBookingToday) {
      return res.status(409).json({
        error: 'You can only book one slot per day.'
      });
    }

    const maxBookingsConfig = await Config.findOne({ key: 'maxBookingsPerDay' });
    const maxBookingsPerDay = maxBookingsConfig?.value || 20;

    const bookingsCount = await Booking.countDocuments({
      dateString: dateString,
      status: 'confirmed'
    });

    if (bookingsCount >= maxBookingsPerDay) {
      return res.status(429).json({
        error: `Salon is fully booked for ${dateString}.`
      });
    }

    const booking = await Booking.create({
      userId: req.user.userId,
      services: bookingServices,
      slot,
      dateString,
      total,
      duration: totalDuration,
      blockedSlots, // Store all blocked slots
      status: 'confirmed',
      serviceType: serviceType || 'in-salon',
      deliveryAddress: deliveryAddress || null,
      paymentMethod: paymentMethod || 'at-salon'
    });

    console.log(`✅ Booking created: ${booking._id} (${totalDuration} min, blocks ${slotsNeeded} slots)`);

    // Create notifications
    const user = await User.findById(req.user.userId);
    const bookingDateTime = new Date(`${dateString}T${slot}:00`);

    const whatsappTime = new Date(bookingDateTime.getTime() - 60 * 60 * 1000);
    await Notification.create({
      bookingId: booking._id,
      userId: req.user.userId,
      phone: user.phone,
      type: 'whatsapp-1h',
      message: `📢 Reminder: Your appointment at Kingsman Cuts is in 1 hour (${slot}).`,
      status: 'pending',
      scheduledFor: whatsappTime,
    });

    const smsTime = new Date(bookingDateTime.getTime() - 10 * 60 * 1000);
    await Notification.create({
      bookingId: booking._id,
      userId: req.user.userId,
      phone: user.phone,
      type: 'sms-10m',
      message: `✂️ Your Kingsman Cuts appointment is in 10 minutes at ${slot}.`,
      status: 'pending',
      scheduledFor: smsTime,
    });

    res.status(201).json(booking);
  } catch (error) {
    console.error('Booking error:', error);
    res.status(500).json({ error: 'Failed to create booking' });
  }
});

// Get user bookings
app.get('/api/bookings', authenticateToken, async (req, res) => {
  try {
    const bookings = await Booking.find({ userId: req.user.userId })
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// Cancel booking
app.patch('/api/bookings/:id/cancel', authenticateToken, async (req, res) => {
  try {
    const booking = await Booking.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.userId },
      { status: 'cancelled' },
      { new: true }
    );

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: 'Failed to cancel booking' });
  }
});

// Get daily capacity
app.get('/api/bookings/capacity', async (req, res) => {
  try {
    const { date } = req.query;
    const dateString = date || new Date().toISOString().split('T')[0];

    const maxBookingsConfig = await Config.findOne({ key: 'maxBookingsPerDay' });
    const maxBookingsPerDay = maxBookingsConfig?.value || 20;

    const bookingsCount = await Booking.countDocuments({
      dateString: dateString,
      status: 'confirmed'
    });

    const remaining = Math.max(0, maxBookingsPerDay - bookingsCount);

    res.json({
      date: dateString,
      maxBookingsPerDay,
      currentBookings: bookingsCount,
      remainingCapacity: remaining,
      isFull: bookingsCount >= maxBookingsPerDay,
      utilizationPercent: Math.round((bookingsCount / maxBookingsPerDay) * 100)
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch capacity' });
  }
});

// Admin login
app.post('/api/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    console.log(`🔐 Admin login attempt: username="${username}"`);

    // Find admin
    const admin = await Admin.findOne({ username });
    if (!admin) {
      console.log(`❌ Admin not found: ${username}`);

      // Check if ANY admin exists
      const adminCount = await Admin.countDocuments();
      console.log(`   Total admins in database: ${adminCount}`);

      if (adminCount === 0) {
        console.log('   ⚠️  No admin accounts exist! Creating default admin...');
        const hashedPassword = await bcrypt.hash('password123', 10);
        const newAdmin = await Admin.create({
          username: 'admin',
          password: hashedPassword,
          email: 'admin@kingsman.com',
          role: 'admin'
        });
        console.log('   ✅ Default admin created:', newAdmin.username);

        // Now try login again with the newly created admin
        if (username === 'admin' && password === 'password123') {
          const token = jwt.sign(
            { adminId: newAdmin._id, username: newAdmin.username, role: newAdmin.role },
            process.env.JWT_SECRET || 'kingsman-cuts-secret-key-2024',
            { expiresIn: '7d' }
          );
          return res.json({ token, admin: { id: newAdmin._id, username: newAdmin.username, role: newAdmin.role } });
        }
      }

      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Verify password
    const validPassword = await bcrypt.compare(password, admin.password);
    if (!validPassword) {
      console.log(`❌ Invalid password for: ${username}`);
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { adminId: admin._id, username: admin.username, role: admin.role },
      process.env.JWT_SECRET || 'kingsman-cuts-secret-key-2024',
      { expiresIn: '7d' }
    );

    console.log(`✅ Admin logged in: ${username}`);
    res.json({ token, admin: { id: admin._id, username: admin.username, role: admin.role } });
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Verify admin token
app.get('/api/admin/verify', authenticateAdmin, (req, res) => {
  res.json({
    admin: {
      id: req.admin.adminId,
      username: req.admin.username,
      role: req.admin.role,
    }
  });
});

// Get all customers (admin)
app.get('/api/admin/customers', authenticateAdmin, async (req, res) => {
  try {
    const users = await User.find().sort({ createdAt: -1 });

    const customersWithBookings = await Promise.all(
      users.map(async (user) => {
        const bookingsCount = await Booking.countDocuments({ userId: user._id });
        return {
          id: user._id,
          phone: user.phone,
          name: user.name,
          joinedAt: user.createdAt,
          totalBookings: bookingsCount,
        };
      })
    );

    res.json(customersWithBookings);
  } catch (error) {
    console.error('Fetch customers error:', error);
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
});

// Get customer details (admin)
app.get('/api/admin/customers/:userId', authenticateAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const bookings = await Booking.find({ userId: req.params.userId })
      .sort({ createdAt: -1 });

    res.json({
      customer: {
        id: user._id,
        phone: user.phone,
        name: user.name,
        createdAt: user.createdAt,
      },
      bookings: bookings,
      totalBookings: bookings.length,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch customer details' });
  }
});

// Get all bookings (admin) - Enhanced with filters
app.get('/api/admin/bookings', authenticateAdmin, async (req, res) => {
  try {
    const { search, status, dateFrom, dateTo } = req.query;

    // Build query
    let query = {};

    // Search by phone number
    if (search) {
      const users = await User.find({
        phone: { $regex: search, $options: 'i' }
      }).select('_id');
      query.userId = { $in: users.map(u => u._id) };
    }

    // Filter by status
    if (status && status !== 'all') {
      query.status = status;
    }

    // Filter by date range
    if (dateFrom) {
      query.dateString = { $gte: dateFrom };
    }
    if (dateTo) {
      if (query.dateString) {
        query.dateString.$lte = dateTo;
      } else {
        query.dateString = { $lte: dateTo };
      }
    }

    const bookings = await Booking.find(query)
      .populate('userId', 'phone name')
      .sort({ createdAt: -1 });

    res.json(bookings);
  } catch (error) {
    console.error('Fetch bookings error:', error);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// Update booking status (admin)
app.patch('/api/admin/bookings/:id/status', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;

    if (!['pending', 'confirmed', 'cancelled', 'completed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const updateData = { status };

    // Add cancellation reason if provided
    if (status === 'cancelled' && reason) {
      updateData.cancellationReason = reason;
      updateData.cancelledAt = new Date();
    }

    const booking = await Booking.findByIdAndUpdate(
      id,
      updateData,
      { new: true }
    ).populate('userId', 'phone name');

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    console.log(`✅ Booking ${id} status updated to: ${status}`);
    res.json(booking);
  } catch (error) {
    console.error('Update booking status error:', error);
    res.status(500).json({ error: 'Failed to update booking status' });
  }
});

// Reschedule booking (admin)
app.patch('/api/admin/bookings/:id/reschedule', authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { dateString, slot } = req.body;

    if (!dateString || !slot) {
      return res.status(400).json({ error: 'Date and slot are required' });
    }

    // Validate slot availability
    const existingBookings = await Booking.countDocuments({
      dateString,
      slot,
      status: { $in: ['pending', 'confirmed'] },
      _id: { $ne: id } // Exclude current booking
    });

    if (existingBookings > 0) {
      return res.status(400).json({ error: 'Slot is not available' });
    }

    const booking = await Booking.findByIdAndUpdate(
      id,
      {
        dateString,
        slot,
        rescheduledAt: new Date()
      },
      { new: true }
    ).populate('userId', 'phone name');

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    console.log(`✅ Booking ${id} rescheduled to: ${dateString} slot ${slot}`);
    res.json(booking);
  } catch (error) {
    console.error('Reschedule booking error:', error);
    res.status(500).json({ error: 'Failed to reschedule booking' });
  }
});

// Get analytics (admin)
app.get('/api/admin/analytics', authenticateAdmin, async (req, res) => {
  try {
    const { period = 'week' } = req.query;

    // Calculate date range
    const now = new Date();
    let startDate = new Date();

    switch (period) {
      case 'week':
        startDate.setDate(now.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(now.getMonth() - 1);
        break;
      case 'year':
        startDate.setFullYear(now.getFullYear() - 1);
        break;
    }

    // Get bookings in period
    const bookings = await Booking.find({
      createdAt: { $gte: startDate }
    });

    // Calculate revenue
    const totalRevenue = bookings
      .filter(b => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.total || 0), 0);

    // Revenue by day (last 7 days for week, last 30 for month)
    const days = period === 'week' ? 7 : period === 'month' ? 30 : 365;
    const revenueByDay = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(now.getDate() - i);
      const dateString = date.toISOString().split('T')[0];

      const dayRevenue = bookings
        .filter(b => b.dateString === dateString && b.status !== 'cancelled')
        .reduce((sum, b) => sum + (b.total || 0), 0);

      revenueByDay.push({ date: dateString, amount: dayRevenue });
    }

    // Booking statistics
    const totalBookings = bookings.length;
    const completedBookings = bookings.filter(b => b.status === 'completed').length;
    const cancelledBookings = bookings.filter(b => b.status === 'cancelled').length;
    const cancellationRate = totalBookings > 0 ? ((cancelledBookings / totalBookings) * 100).toFixed(1) : 0;

    const byStatus = {
      pending: bookings.filter(b => b.status === 'pending').length,
      confirmed: bookings.filter(b => b.status === 'confirmed').length,
      completed: completedBookings,
      cancelled: cancelledBookings
    };

    // Popular services
    const serviceMap = {};
    bookings.forEach(booking => {
      booking.services?.forEach(service => {
        if (!serviceMap[service.name]) {
          serviceMap[service.name] = { count: 0, revenue: 0 };
        }
        serviceMap[service.name].count++;
        serviceMap[service.name].revenue += service.price || 0;
      });
    });

    const popularServices = Object.entries(serviceMap)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Peak hours (slot analysis)
    const slotMap = {};
    bookings.forEach(booking => {
      const slot = booking.slot;
      if (slot) {
        slotMap[slot] = (slotMap[slot] || 0) + 1;
      }
    });

    const peakHours = Object.entries(slotMap)
      .map(([slot, count]) => ({ slot, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    res.json({
      revenue: {
        total: totalRevenue,
        byDay: revenueByDay,
        growth: 0 // TODO: Calculate compared to previous period
      },
      bookings: {
        total: totalBookings,
        completed: completedBookings,
        cancelled: cancelledBookings,
        cancellationRate: parseFloat(cancellationRate),
        byStatus
      },
      popularServices,
      peakHours
    });
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// Add customer note (admin)
app.post('/api/admin/customers/:userId/notes', authenticateAdmin, async (req, res) => {
  try {
    const { userId } = req.params;
    const { note } = req.body;

    if (!note || !note.trim()) {
      return res.status(400).json({ error: 'Note text is required' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    user.notes.push({
      text: note.trim(),
      createdBy: req.admin.username,
      createdAt: new Date()
    });

    await user.save();

    console.log(`✅ Note added to customer ${userId}`);
    res.json({ success: true, notes: user.notes });
  } catch (error) {
    console.error('Add note error:', error);
    res.status(500).json({ error: 'Failed to add note' });
  }
});

// Get admin config
app.get('/api/admin/config', async (req, res) => {
  try {
    let config = await Config.findOne({ key: 'maxBookingsPerDay' });

    if (!config) {
      config = await Config.create({
        key: 'maxBookingsPerDay',
        value: 20
      });
    }

    res.json({
      maxBookingsPerDay: config.value,
      lastUpdated: config.updatedAt
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch config' });
  }
});

// Update admin config
app.patch('/api/admin/config', authenticateAdmin, async (req, res) => {
  try {
    const { maxBookingsPerDay } = req.body;

    if (!maxBookingsPerDay || typeof maxBookingsPerDay !== 'number' || maxBookingsPerDay < 1) {
      return res.status(400).json({ error: 'Invalid value' });
    }

    const config = await Config.findOneAndUpdate(
      { key: 'maxBookingsPerDay' },
      { value: maxBookingsPerDay, updatedAt: new Date() },
      { upsert: true, new: true }
    );

    res.json({
      maxBookingsPerDay: config.value,
      message: `Max bookings updated to ${maxBookingsPerDay}`,
      lastUpdated: config.updatedAt
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update config' });
  }
});

// Get pending notifications (admin)
app.get('/api/admin/notifications', authenticateAdmin, async (req, res) => {
  try {
    const notifications = await Notification.find({ status: 'pending' })
      .populate('userId', 'phone name')
      .populate('bookingId', 'slot dateString total')
      .sort({ scheduledFor: 1 });

    res.json(notifications);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// Business Hours & Holidays Management

// Get business hours
app.get('/api/business-hours', async (req, res) => {
  try {
    const hours = await BusinessHours.find().sort({ dayOfWeek: 1 });
    res.json(hours);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch business hours' });
  }
});

// Update business hours (admin)
app.put('/api/admin/business-hours', authenticateAdmin, async (req, res) => {
  try {
    const { dayOfWeek, isOpen, openTime, closeTime } = req.body;

    const hours = await BusinessHours.findOneAndUpdate(
      { dayOfWeek },
      { isOpen, openTime, closeTime, updatedAt: new Date() },
      { upsert: true, new: true }
    );

    console.log(`✅ Business hours updated for day ${dayOfWeek}`);
    res.json(hours);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update business hours' });
  }
});

// Toggle online bookings (admin)
app.patch('/api/admin/toggle-bookings', authenticateAdmin, async (req, res) => {
  try {
    const { accepting } = req.body;

    const config = await Config.findOneAndUpdate(
      { key: 'acceptingBookings' },
      { value: accepting, updatedAt: new Date() },
      { upsert: true, new: true }
    );

    const status = accepting ? 'ENABLED' : 'DISABLED';
    console.log(`🔄 Online bookings ${status}`);

    res.json({
      accepting: config.value,
      message: `Online bookings ${status.toLowerCase()}`,
      updatedAt: config.updatedAt
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle bookings' });
  }
});

// Get current booking status
app.get('/api/admin/booking-status', authenticateAdmin, async (req, res) => {
  try {
    const config = await Config.findOne({ key: 'acceptingBookings' });
    res.json({ accepting: config?.value !== false }); // Default to true if not set
  } catch (error) {
    res.status(500).json({ error: 'Failed to get booking status' });
  }
});

// Get holidays
app.get('/api/holidays', async (req, res) => {
  try {
    const holidays = await Holiday.find().sort({ date: 1 });
    res.json(holidays);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch holidays' });
  }
});

// Add holiday (admin)
app.post('/api/admin/holidays', authenticateAdmin, async (req, res) => {
  try {
    const { date, reason } = req.body;

    if (!date) {
      return res.status(400).json({ error: 'Date is required' });
    }

    const holiday = await Holiday.create({ date, reason: reason || 'Holiday' });
    console.log(`✅ Holiday added: ${date} - ${reason}`);
    res.status(201).json(holiday);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'Holiday already exists for this date' });
    }
    res.status(500).json({ error: 'Failed to add holiday' });
  }
});

// Delete holiday (admin)
app.delete('/api/admin/holidays/:id', authenticateAdmin, async (req, res) => {
  try {
    const holiday = await Holiday.findByIdAndDelete(req.params.id);
    if (!holiday) {
      return res.status(404).json({ error: 'Holiday not found' });
    }
    console.log(`✅ Holiday deleted: ${holiday.date}`);
    res.json({ message: 'Holiday deleted', holiday });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete holiday' });
  }
});

// Export Bookings to Excel
const ExcelJS = require('exceljs');

app.get('/api/admin/export/bookings', authenticateAdmin, async (req, res) => {
  try {
    const { dateFrom, dateTo } = req.query;

    // Build query
    const query = {};
    if (dateFrom && dateTo) {
      query.dateString = { $gte: dateFrom, $lte: dateTo };
    }

    // Fetch bookings
    const bookings = await Booking.find(query)
      .populate('userId', 'phone name')
      .sort({ dateString: -1 });

    // Create workbook
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Bookings');

    // Define columns
    worksheet.columns = [
      { header: 'Booking ID', key: 'id', width: 15 },
      { header: 'Date', key: 'date', width: 12 },
      { header: 'Slot', key: 'slot', width: 8 },
      { header: 'Customer Phone', key: 'phone', width: 15 },
      { header: 'Customer Name', key: 'name', width: 20 },
      { header: 'Services', key: 'services', width: 35 },
      { header: 'Total (₹)', key: 'total', width: 12 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Type', key: 'type', width: 12 },
      { header: 'Payment', key: 'payment', width: 12 }
    ];

    // Add data rows
    bookings.forEach(booking => {
      worksheet.addRow({
        id: booking._id.toString().slice(-8),
        date: booking.dateString,
        slot: booking.slot,
        phone: booking.userId?.phone || 'N/A',
        name: booking.userId?.name || 'N/A',
        services: booking.services.map(s => s.name).join(', '),
        total: booking.total,
        status: booking.status,
        type: booking.serviceType || 'in-salon',
        payment: booking.paymentMethod || 'online'
      });
    });

    // Style header row
    worksheet.getRow(1).font = { bold: true, size: 12 };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFB156' }
    };
    worksheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };

    // Add borders
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' }
        };
      });
    });

    // Set response headers
    const filename = `bookings-${dateFrom || 'all'}-${dateTo || 'all'}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // Write to response
    await workbook.xlsx.write(res);
    res.end();

    console.log(`✅ Excel export: ${bookings.length} bookings`);
  } catch (error) {
    console.error('Excel export error:', error);
    res.status(500).json({ error: 'Failed to export bookings' });
  }
});

// Export Analytics to PDF
const PDFDocument = require('pdfkit');

app.get('/api/admin/export/analytics', authenticateAdmin, async (req, res) => {
  try {
    const { period = 'week' } = req.query;

    // Get analytics data (reuse existing logic)
    const now = new Date();
    let startDate = new Date();

    switch (period) {
      case 'week':
        startDate.setDate(now.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(now.getMonth() - 1);
        break;
      case 'year':
        startDate.setFullYear(now.getFullYear() - 1);
        break;
    }

    const bookings = await Booking.find({
      createdAt: { $gte: startDate }
    });

    // Calculate stats
    const totalRevenue = bookings.filter(b => b.status !== 'cancelled').reduce((sum, b) => sum + (b.total || 0), 0);
    const completedBookings = bookings.filter(b => b.status === 'completed').length;
    const cancelledBookings = bookings.filter(b => b.status === 'cancelled').length;
    const cancellationRate = bookings.length > 0 ? ((cancelledBookings / bookings.length) * 100).toFixed(1) : 0;

    // Popular services
    const serviceMap = {};
    bookings.forEach(booking => {
      booking.services?.forEach(service => {
        if (!serviceMap[service.name]) {
          serviceMap[service.name] = { count: 0, revenue: 0 };
        }
        serviceMap[service.name].count++;
        serviceMap[service.name].revenue += service.price || 0;
      });
    });

    const popularServices = Object.entries(serviceMap)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Create PDF
    const doc = new PDFDocument({ margin: 50 });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="analytics-${period}.pdf"`);

    doc.pipe(res);

    // Title
    doc.fontSize(24).fillColor('#FFB156').text('Kingsman Cuts', { align: 'center' });
    doc.fontSize(16).fillColor('#666').text('Analytics Report', { align: 'center' });
    doc.moveDown();
    doc.fontSize(12).fillColor('#888').text(`Period: ${period.charAt(0).toUpperCase() + period.slice(1)}`, { align: 'center' });
    doc.moveDown(2);

    // Revenue Section
    doc.fontSize(16).fillColor('#000').text('💰 Revenue Summary');
    doc.moveDown(0.5);
    doc.fontSize(20).fillColor('#FFB156').text(`₹${totalRevenue.toLocaleString('en-IN')}`);
    doc.moveDown(1.5);

    // Bookings Section
    doc.fontSize(16).fillColor('#000').text('📊 Booking Statistics');
    doc.moveDown(0.5);
    doc.fontSize(12).fillColor('#333').text(`Total Bookings: ${bookings.length}`);
    doc.text(`Completed: ${completedBookings}`);
    doc.text(`Cancelled: ${cancelledBookings}`);
    doc.text(`Cancellation Rate: ${cancellationRate}%`);
    doc.moveDown(1.5);

    // Popular Services
    doc.fontSize(16).fillColor('#000').text('🏆 Top Services');
    doc.moveDown(0.5);
    popularServices.forEach((service, i) => {
      doc.fontSize(12).fillColor('#333').text(
        `${i + 1}. ${service.name} - ${service.count} bookings (₹${service.revenue.toLocaleString('en-IN')})`
      );
    });

    // Footer
    doc.moveDown(3);
    doc.fontSize(10).fillColor('#888').text(
      `Generated on ${new Date().toLocaleDateString('en-IN')} at ${new Date().toLocaleTimeString('en-IN')}`,
      { align: 'center' }
    );

    doc.end();

    console.log(`✅ PDF export: ${period} analytics`);
  } catch (error) {
    console.error('PDF export error:', error);
    res.status(500).json({ error: 'Failed to export analytics' });
  }
});

// Send notifications manually (admin)
app.post('/api/admin/send-notifications', authenticateAdmin, async (req, res) => {
  try {
    const now = new Date();
    const dueNotifications = await Notification.find({
      status: 'pending',
      scheduledFor: { $lte: now }
    }).populate('userId', 'phone name').populate('bookingId');

    let sent = 0;
    let failed = 0;

    for (const notification of dueNotifications) {
      try {
        console.log(`Sending ${notification.type} to ${notification.phone}`);

        await Notification.findByIdAndUpdate(notification._id, {
          status: 'sent',
          sentAt: now
        });
        sent++;
      } catch (error) {
        await Notification.findByIdAndUpdate(notification._id, {
          status: 'failed',
          error: error.message
        });
        failed++;
      }
    }

    res.json({
      totalProcessed: dueNotifications.length,
      sent,
      failed
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to send notifications' });
  }
});

// Auto notification scheduler
setInterval(async () => {
  try {
    const now = new Date();
    const dueNotifications = await Notification.find({
      status: 'pending',
      scheduledFor: { $lte: now }
    }).populate('userId', 'phone name').populate('bookingId', 'slot dateString');

    for (const notification of dueNotifications) {
      try {
        console.log(`\n📱 Sending ${notification.type} to ${notification.phone}`);
        console.log(`   Message: ${notification.message}`);

        await Notification.findByIdAndUpdate(notification._id, {
          status: 'sent',
          sentAt: now
        });
      } catch (error) {
        console.error(`Failed to send notification:`, error.message);
        await Notification.findByIdAndUpdate(notification._id, {
          status: 'failed',
          error: error.message
        });
      }
    }
  } catch (error) {
    console.error('Notification scheduler error:', error);
  }
}, 60000);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

// Serve index.html for all non-API routes (SPA fallback)
app.get('*', (req, res) => {
  // Don't serve HTML for API routes
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(__dirname + '/index.html');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 http://localhost:${PORT}`);
});