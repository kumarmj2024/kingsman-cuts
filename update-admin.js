const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/kingsman-cuts';

const adminSchema = new mongoose.Schema({
    username: { type: String, unique: true, required: true },
    password: { type: String, required: true },
    email: String,
    role: { type: String, default: 'admin' },
    createdAt: { type: Date, default: Date.now },
});

const Admin = mongoose.model('Admin', adminSchema);

async function updateAdmin() {
    try {
        await mongoose.connect(MONGODB_URI);
        console.log('✅ Connected to MongoDB');

        const username = process.argv[2];
        const newPassword = process.argv[3];

        if (!username || !newPassword) {
            console.log('\n❌ Usage: node update-admin.js <username> <new_password>');
            console.log('Example: node update-admin.js admin MySecretPass123\n');
            process.exit(1);
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        const result = await Admin.findOneAndUpdate(
            { username: username },
            { password: hashedPassword },
            { new: true }
        );

        if (result) {
            console.log(`\n✅ Password updated successfully for user: ${username}`);
        } else {
            console.log(`\n❌ Admin user "${username}" not found.`);
            console.log('Creating new admin user...');

            await Admin.create({
                username: username,
                password: hashedPassword,
                email: 'admin@kingsman.com',
                role: 'admin'
            });
            console.log(`✅ Created new admin user: ${username}`);
        }

    } catch (error) {
        console.error('❌ Error:', error.message);
    } finally {
        await mongoose.disconnect();
        console.log('👋 Disconnected');
        process.exit(0);
    }
}

updateAdmin();
