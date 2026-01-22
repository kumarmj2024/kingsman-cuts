// createAdmin.js - Run this to create/update admin account
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const adminSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  email: String,
  role: { type: String, default: 'admin' },
  createdAt: { type: Date, default: Date.now },
});

const Admin = mongoose.model('Admin', adminSchema);

async function createAdmin() {
  try {
    // Get credentials from command line or use defaults
    const username = process.argv[2] || 'royalstyle_admin';
    const password = process.argv[3] || 'RoyalStyle@2024!Secure';

    console.log('\n🔐 Creating/Updating Admin Account...\n');

    // Connect to MongoDB
    const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/kingsman-cuts';
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    // Check if admin with this username already exists
    const existingAdmin = await Admin.findOne({ username });

    if (existingAdmin) {
      console.log(`⚠️  Admin "${username}" already exists. Updating password...`);

      // Hash the new password
      const hashedPassword = await bcrypt.hash(password, 10);

      // Update the password
      existingAdmin.password = hashedPassword;
      await existingAdmin.save();

      console.log('\n✅ Admin password updated successfully!');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log(`   Username: ${username}`);
      console.log(`   Password: ${password}`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('\n⚠️  IMPORTANT: Save these credentials securely!');
    } else {
      console.log(`Creating new admin account: "${username}"...`);

      // Hash the password
      const hashedPassword = await bcrypt.hash(password, 10);

      // Create admin
      const admin = await Admin.create({
        username,
        password: hashedPassword,
        email: 'admin@royalstyle.online',
        role: 'admin'
      });

      console.log('\n✅ Admin account created successfully!');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log(`   Username: ${username}`);
      console.log(`   Password: ${password}`);
      console.log(`   ID: ${admin._id}`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('\n⚠️  IMPORTANT: Save these credentials securely!');
    }

    // Close connection
    await mongoose.connection.close();
    console.log('\n✅ Setup complete! You can now login with these credentials.\n');
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    process.exit(1);
  }
}

createAdmin();