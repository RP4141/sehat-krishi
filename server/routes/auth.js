import express from 'express';
import { db } from '../db.js';

const router = express.Router();

// In-memory OTP storage for password resets (10 min expiry)
// Key: identifier (lowercase email or 10-digit phone), Value: { otp, expiresAt, userId }
const otpStore = new Map();

// Register new farmer account
router.post('/register', (req, res) => {
  try {
    const { name, email, phone, password, state, district, primaryCrops } = req.body;

    if (!name || (!email && !phone) || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email or phone, and password are required.'
      });
    }

    if (email) {
      const existingEmail = db.findUserByEmail(email);
      if (existingEmail) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email address already exists.'
        });
      }
    }

    if (phone) {
      const existingPhone = db.findUserByEmailOrPhone(phone);
      if (existingPhone) {
        return res.status(409).json({
          success: false,
          message: 'An account with this phone number already exists.'
        });
      }
    }

    const newUser = {
      id: `usr_${Date.now()}`,
      name: name.trim(),
      email: email ? email.trim().toLowerCase() : '',
      phone: phone ? phone.trim() : '',
      password: password,
      state: state || 'Gujarat',
      district: district || 'Rajkot',
      primaryCrops: Array.isArray(primaryCrops) ? primaryCrops : (primaryCrops ? [primaryCrops] : ['Cotton', 'Groundnut'])
    };

    db.saveUser(newUser);

    const { password: _, ...safeUser } = newUser;
    res.json({
      success: true,
      message: 'Account created successfully!',
      user: safeUser,
      token: `token_${newUser.id}_${Date.now()}`
    });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ success: false, message: 'Registration failed due to internal error.' });
  }
});

// Login farmer via Email OR Phone Number
router.post('/login', (req, res) => {
  try {
    const { identifier, email, password } = req.body;
    const loginId = identifier || email;

    if (!loginId || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email or Mobile number and password are required.'
      });
    }

    const user = db.findUserByEmailOrPhone(loginId);
    if (!user || user.password !== password) {
      return res.status(401).json({
        success: false,
        message: 'Invalid Email/Mobile number or password.'
      });
    }

    const { password: _, ...safeUser } = user;
    res.json({
      success: true,
      message: 'Logged in successfully.',
      user: safeUser,
      token: `token_${user.id}_${Date.now()}`
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'Login failed due to internal error.' });
  }
});

// Helper: Send Real SMS OTP via Fast2SMS (India) or Twilio if configured in .env
async function sendSmsOtp(phone, otp) {
  const cleanPhone = String(phone).replace(/[^0-9]/g, '').slice(-10);
  if (cleanPhone.length !== 10) {
    return { sent: false, reason: 'Invalid 10-digit Indian mobile number.' };
  }

  // Option 1: SMSHorizon API v2
  if (process.env.SMSHORIZON_API_KEY) {
    try {
      const endpoint = process.env.SMSHORIZON_URL || 'https://smshorizon.com/api/v2/sendsms.php';
      const senderId = process.env.SMSHORIZON_SENDER_ID || 'HORIZN';
      const templateId = process.env.SMSHORIZON_TID || '';
      const message = process.env.SMSHORIZON_TEMPLATE
        ? process.env.SMSHORIZON_TEMPLATE.replace('{#var#}', otp).replace('{otp}', otp)
        : `Your SEHAT-KRISHI AI password reset OTP is ${otp}. Valid for 10 minutes.`;

      const params = new URLSearchParams({
        ...(process.env.SMSHORIZON_USER ? { user: process.env.SMSHORIZON_USER } : {}),
        apikey: process.env.SMSHORIZON_API_KEY,
        mobile: `91${cleanPhone}`,
        senderid: senderId,
        message,
        type: 'txt',
        ...(templateId ? { tid: templateId } : {})
      });

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SMSHORIZON_API_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString(),
        signal: AbortSignal.timeout(10000)
      });

      const rawText = await response.text();
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { raw: rawText };
      }

      if (response.ok && (data.msgid || data.status === 'queued' || data.status === 'success' || /^\d+$/.test(rawText.trim()))) {
        return { sent: true, provider: 'SMSHorizon v2' };
      }
      return { sent: false, reason: data.message || data.error || rawText || `SMSHorizon HTTP ${response.status}` };
    } catch (err) {
      return { sent: false, reason: err.message };
    }
  }

  // Option 2: Fast2SMS (India)
  if (process.env.FAST2SMS_API_KEY) {
    try {
      const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: process.env.FAST2SMS_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: otp,
          numbers: cleanPhone
        }),
        signal: AbortSignal.timeout(10000)
      });
      const data = await response.json();
      if (response.ok && data.return) {
        return { sent: true, provider: 'Fast2SMS' };
      }
      return { sent: false, reason: data.message || 'Fast2SMS failed' };
    } catch (err) {
      return { sent: false, reason: err.message };
    }
  }

  // Option 2: Twilio SMS
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER) {
    try {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const params = new URLSearchParams({
        To: `+91${cleanPhone}`,
        From: process.env.TWILIO_PHONE_NUMBER,
        Body: `Your SEHAT-KRISHI AI password reset OTP is ${otp}. Valid for 10 minutes.`
      });
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString(),
        signal: AbortSignal.timeout(10000)
      });
      const data = await response.json();
      if (response.ok && data.sid) {
        return { sent: true, provider: 'Twilio' };
      }
      return { sent: false, reason: data.message || 'Twilio failed' };
    } catch (err) {
      return { sent: false, reason: err.message };
    }
  }

  return { sent: false, reason: 'NO_SMS_GATEWAY_CONFIGURED' };
}

// 0. Check if farmer account exists before triggering client-side Firebase Phone Auth
router.post('/check-account', (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier || !identifier.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your registered Email or Mobile number.'
      });
    }
    const user = db.findUserByEmailOrPhone(identifier.trim());
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered farmer account found with this Email or Mobile number.'
      });
    }
    res.json({
      success: true,
      phone: user.phone || '',
      email: user.email || ''
    });
  } catch (err) {
    console.error('Check account error:', err);
    res.status(500).json({ success: false, message: 'Failed to verify account.' });
  }
});

// 1. Request OTP for Forgot Password (SMSHorizon / Fast2SMS / Twilio fallback)
router.post('/forgot-password/request-otp', async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier || !identifier.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your registered Email or Mobile number.'
      });
    }

    const user = db.findUserByEmailOrPhone(identifier.trim());
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered farmer account found with this Email or Mobile number.'
      });
    }

    // Generate secure 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

    const key = (identifier.trim()).toLowerCase();
    otpStore.set(key, { otp, expiresAt, userId: user.id });

    const isEmailTarget = identifier.includes('@');
    let smsResult = { sent: false, reason: 'EMAIL_TARGET' };

    if (!isEmailTarget && user.phone) {
      smsResult = await sendSmsOtp(user.phone, otp);
    }

    // Console log for local demonstration & debugging
    console.log(`\n========================================`);
    console.log(`🔑 [SEHAT-KRISHI OTP] Verification Code: ${otp}`);
    console.log(`👤 Target User: ${user.name} (${user.email || user.phone})`);
    console.log(`📱 SMS Gateway Status: ${smsResult.sent ? `SENT via ${smsResult.provider}` : smsResult.reason}`);
    console.log(`⏳ Valid for: 10 minutes`);
    console.log(`========================================\n`);

    if (smsResult.sent) {
      return res.json({
        success: true,
        smsSent: true,
        message: `6-digit OTP sent via SMS (${smsResult.provider}) to ${user.phone}!`,
        target: user.phone
      });
    }

    // If an SMS gateway key is configured but sending failed, return the exact gateway error instead of fake demo OTP
    if (!isEmailTarget && (process.env.SMSHORIZON_API_KEY || process.env.FAST2SMS_API_KEY || process.env.TWILIO_ACCOUNT_SID)) {
      return res.status(400).json({
        success: false,
        smsSent: false,
        message: `SMS could not be sent (${smsResult.reason}). Please check SMSHorizon Username / Sender ID / DLT Template ID in .env.`
      });
    }

    res.json({
      success: true,
      smsSent: false,
      message: isEmailTarget
        ? `OTP generated for ${user.email}. Check server console or configure SMTP.`
        : `OTP generated for ${user.phone}. Configure SMS gateway keys in .env to deliver SMS.`,
      target: isEmailTarget ? user.email : user.phone
    });
  } catch (err) {
    console.error('Request OTP error:', err);
    res.status(500).json({ success: false, message: 'Failed to generate OTP.' });
  }
});

// 2. Verify OTP & Reset Password
router.post('/forgot-password/reset-password', (req, res) => {
  try {
    const { identifier, otp, newPassword } = req.body;

    if (!identifier || !otp || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Email/Mobile, OTP, and new password are required.'
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.'
      });
    }

    const key = (identifier.trim()).toLowerCase();
    const record = otpStore.get(key);

    if (!record) {
      return res.status(400).json({
        success: false,
        message: 'No OTP request found for this account. Please request a new OTP.'
      });
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(key);
      return res.status(400).json({
        success: false,
        message: 'OTP has expired. Please request a fresh OTP.'
      });
    }

    if (record.otp !== otp.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Incorrect OTP. Please enter the valid 6-digit code.'
      });
    }

    // OTP is valid! Update password
    const success = db.updateUserPassword(record.userId, newPassword);
    if (!success) {
      return res.status(500).json({
        success: false,
        message: 'Failed to update user password.'
      });
    }

    // Clear used OTP
    otpStore.delete(key);

    res.json({
      success: true,
      message: 'Password reset successfully! You can now log in with your new password.'
    });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ success: false, message: 'Failed to reset password.' });
  }
});

// 3. Reset Password via Firebase Phone Auth Verified ID Token
router.post('/forgot-password/firebase-reset', async (req, res) => {
  try {
    const { identifier, firebaseIdToken, newPassword } = req.body;
    if (!identifier || !firebaseIdToken || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Identifier, Firebase verification token, and new password are required.'
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.'
      });
    }

    const firebaseApiKey = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY;
    if (!firebaseApiKey) {
      return res.status(500).json({
        success: false,
        message: 'Firebase API key is not configured on the server.'
      });
    }

    // Verify Firebase ID Token using Google Identity Toolkit
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: firebaseIdToken }),
        signal: AbortSignal.timeout(10000)
      }
    );

    const verifyData = await verifyRes.json();
    if (!verifyRes.ok || !verifyData.users || !verifyData.users[0]) {
      return res.status(401).json({
        success: false,
        message: verifyData.error?.message || 'Invalid or expired Firebase verification token.'
      });
    }

    const verifiedPhone = (verifyData.users[0].phoneNumber || '').replace(/[^0-9]/g, '').slice(-10);
    const user = db.findUserByEmailOrPhone(identifier.trim());
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Registered farmer account not found.'
      });
    }

    const userPhone = (user.phone || '').replace(/[^0-9]/g, '').slice(-10);
    if (!verifiedPhone || !userPhone || verifiedPhone !== userPhone) {
      return res.status(403).json({
        success: false,
        message: 'Verified phone number does not match the registered account.'
      });
    }

    const updated = db.updateUserPassword(user.id, newPassword);
    if (!updated) {
      return res.status(500).json({
        success: false,
        message: 'Failed to update user password.'
      });
    }

    res.json({
      success: true,
      message: 'Password reset successfully via Firebase OTP! You can now log in.'
    });
  } catch (err) {
    console.error('Firebase reset error:', err);
    res.status(500).json({ success: false, message: 'Failed to reset password via Firebase.' });
  }
});

// Current user check
router.get('/me', (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.json({ authenticated: false, user: null });
  }
  const token = authHeader.replace('Bearer ', '');
  const parts = token.split('_');
  const userId = parts[1];
  if (!userId) {
    return res.json({ authenticated: false, user: null });
  }
  const user = db.findUserById(userId);
  if (!user) {
    return res.json({ authenticated: false, user: null });
  }
  const { password: _, ...safeUser } = user;
  res.json({ authenticated: true, user: safeUser });
});

export default router;
