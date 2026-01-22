console.log('Starting test...');
try {
    const express = require('express');
    console.log('Express loaded');
    const app = express();

    const mongoose = require('mongoose');
    console.log('Mongoose loaded');

    const cors = require('cors');
    console.log('Cors loaded');

    const jwt = require('jsonwebtoken');
    console.log('JWT loaded');

    const bcrypt = require('bcryptjs');
    console.log('Bcrypt loaded');

    require('dotenv').config();
    console.log('Dotenv loaded');

    // const { OAuth2Client } = require('google-auth-library');
    // console.log('Google Auth loaded');

    console.log('All modules loaded successfully');
} catch (e) {
    console.error('Error loading module:', e);
}
