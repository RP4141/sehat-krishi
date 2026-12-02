import React, { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  User, 
  Lock, 
  ArrowRight, 
  AlertTriangle, 
  Sprout, 
  ShieldCheck, 
  Eye, 
  EyeOff, 
  Phone, 
  Mail, 
  KeyRound, 
  CheckCircle2, 
  RefreshCw,
  X
} from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs';
import { useAuth } from '../context/AuthContext';
import { auth, isFirebaseConfigured, RecaptchaVerifier, signInWithPhoneNumber } from '../firebase';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  // Mode: 'farmer' | 'admin'
  const [loginMode, setLoginMode] = useState('farmer');

  // Farmer login fields (Email or Mobile)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Admin login fields
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // =====================================
  // Forgot Password & OTP Modal States
  // =====================================
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState(1); // 1: Enter email/phone, 2: Enter OTP & New Password
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [demoReceivedOtp, setDemoReceivedOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState(null);
  const [forgotSuccess, setForgotSuccess] = useState(null);
  const [firebaseConfirmResult, setFirebaseConfirmResult] = useState(null);
  const recaptchaVerifierRef = useRef(null);

  const handleFarmerSubmit = async (e) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('Please provide your registered Email or Mobile number and password.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await login(identifier.trim(), password);
      navigate('/my-farm');
    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e) => {
    e.preventDefault();
    if (!adminPassword.trim()) {
      setError('Please enter the administrator password.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: adminUsername.trim(),
          password: adminPassword.trim()
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Access Denied: Invalid admin password.');
      }

      sessionStorage.setItem('sehat_admin_token', data.token);
      navigate('/admin');
    } catch (err) {
      setError(err.message || 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  // 1. Send OTP Request (Firebase Phone Auth when configured, else backend SMS/OTP)
  const handleRequestOtp = async (e) => {
    e.preventDefault();
    if (!forgotIdentifier.trim()) {
      setForgotError('Please enter your registered Email or Mobile number.');
      return;
    }

    setForgotLoading(true);
    setForgotError(null);
    setForgotSuccess(null);
    setDemoReceivedOtp('');
    setOtpInput('');
    setFirebaseConfirmResult(null);

    const trimmedId = forgotIdentifier.trim();
    const isPhoneFlow = isFirebaseConfigured && auth && !trimmedId.includes('@');

    try {
      if (isPhoneFlow) {
        // Verify account exists in backend DB first
        const checkRes = await fetch('/api/auth/check-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: trimmedId })
        });
        const checkData = await checkRes.json();
        if (!checkRes.ok || !checkData.success) {
          throw new Error(checkData.message || 'Account not found.');
        }

        const cleanPhone = (checkData.phone || trimmedId).replace(/[^0-9]/g, '').slice(-10);
        if (cleanPhone.length !== 10) {
          throw new Error('Please enter a valid 10-digit Indian mobile number.');
        }

        if (recaptchaVerifierRef.current) {
          try { recaptchaVerifierRef.current.clear(); } catch { /* ignore */ }
        }
        recaptchaVerifierRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible'
        });

        const formattedPhone = `+91${cleanPhone}`;
        const confirmationResult = await signInWithPhoneNumber(auth, formattedPhone, recaptchaVerifierRef.current);
        setFirebaseConfirmResult(confirmationResult);
        setForgotSuccess(`6-digit OTP sent via Firebase SMS to ${formattedPhone}!`);
        setForgotStep(2);
      } else {
        const res = await fetch('/api/auth/forgot-password/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: trimmedId })
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Failed to send OTP.');
        }

        setForgotSuccess(data.message);
        setForgotStep(2);
      }
    } catch (err) {
      setForgotError(err.message || 'Failed to send OTP.');
    } finally {
      setForgotLoading(false);
    }
  };

  // 2. Verify OTP & Submit New Password
  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!otpInput.trim() || !newPassword) {
      setForgotError('Please enter the 6-digit OTP and your new password.');
      return;
    }
    if (newPassword.length < 6) {
      setForgotError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setForgotError('Passwords do not match.');
      return;
    }

    setForgotLoading(true);
    setForgotError(null);

    try {
      let data;
      if (firebaseConfirmResult) {
        const userCred = await firebaseConfirmResult.confirm(otpInput.trim());
        const firebaseIdToken = await userCred.user.getIdToken();

        const res = await fetch('/api/auth/forgot-password/firebase-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: forgotIdentifier.trim(),
            firebaseIdToken,
            newPassword
          })
        });
        data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Password reset failed.');
        }
      } else {
        const res = await fetch('/api/auth/forgot-password/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: forgotIdentifier.trim(),
            otp: otpInput.trim(),
            newPassword
          })
        });
        data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Password reset failed.');
        }
      }

      setForgotSuccess('Password changed successfully! You can now log in.');
      setTimeout(() => {
        setShowForgotModal(false);
        setForgotStep(1);
        setForgotIdentifier('');
        setOtpInput('');
        setNewPassword('');
        setConfirmPassword('');
        setFirebaseConfirmResult(null);
        setForgotSuccess(null);
      }, 2000);
    } catch (err) {
      setForgotError(err.message || 'Invalid OTP or password reset failed.');
    } finally {
      setForgotLoading(false);
    }
  };

  const openForgotModal = () => {
    setForgotIdentifier(identifier.trim());
    setForgotStep(1);
    setForgotError(null);
    setForgotSuccess(null);
    setShowForgotModal(true);
  };

  return (
    <div className="container page-container">
      <Breadcrumbs items={[{ label: loginMode === 'admin' ? 'Admin Login' : 'Farmer Login' }]} />

      <div style={{ maxWidth: '440px', margin: '40px auto' }}>
        <div className="card" style={{ padding: '36px', boxShadow: '0 12px 32px rgba(22, 101, 52, 0.08)' }}>
          {/* Mode Switcher Tabs */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', background: '#F0FDF4', padding: '4px', borderRadius: '12px', marginBottom: '24px', border: '1px solid #DCFCE7' }}>
            <button
              type="button"
              onClick={() => { setLoginMode('farmer'); setError(null); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '8px 12px',
                border: 'none',
                borderRadius: '8px',
                fontSize: '0.86rem',
                fontWeight: '700',
                cursor: 'pointer',
                background: loginMode === 'farmer' ? '#ffffff' : 'transparent',
                color: loginMode === 'farmer' ? '#166534' : '#64748B',
                boxShadow: loginMode === 'farmer' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              <Sprout size={16} />
              <span>Farmer Login</span>
            </button>

            <button
              type="button"
              onClick={() => { setLoginMode('admin'); setError(null); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '8px 12px',
                border: 'none',
                borderRadius: '8px',
                fontSize: '0.86rem',
                fontWeight: '700',
                cursor: 'pointer',
                background: loginMode === 'admin' ? '#ffffff' : 'transparent',
                color: loginMode === 'admin' ? '#166534' : '#64748B',
                boxShadow: loginMode === 'admin' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              <ShieldCheck size={16} />
              <span>Admin Portal</span>
            </button>
          </div>

          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ width: '48px', height: '48px', background: '#DCFCE7', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', color: '#166534' }}>
              {loginMode === 'farmer' ? <Sprout size={24} /> : <ShieldCheck size={24} />}
            </div>
            <h1 style={{ fontSize: '1.6rem', color: '#14532D', marginBottom: '4px' }}>
              {loginMode === 'farmer' ? 'Farmer Account Login' : 'Admin Security Access'}
            </h1>
            <p style={{ color: '#647067', margin: 0, fontSize: '0.9rem' }}>
              {loginMode === 'farmer'
                ? 'Sign in using your Email or Registered Mobile number'
                : 'Authorized personnel and agronomist operations'}
            </p>
          </div>

          {error && (
            <div className="alert-banner warning" style={{ marginBottom: '20px', padding: '12px', fontSize: '0.88rem' }}>
              <AlertTriangle size={18} />
              <div>{error}</div>
            </div>
          )}

          {/* FARMER LOGIN FORM */}
          {loginMode === 'farmer' ? (
            <form onSubmit={handleFarmerSubmit}>
              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" style={{ fontWeight: '600' }}>Email Address or Mobile Number</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 9876543210 or ramesh.patel@gujarat.in"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="form-input"
                    style={{ paddingLeft: '38px', width: '100%' }}
                  />
                  <div style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }}>
                    {identifier.includes('@') ? <Mail size={17} /> : <Phone size={17} />}
                  </div>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" style={{ fontWeight: '600' }}>Password</label>
                  <button
                    type="button"
                    onClick={openForgotModal}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#15803D',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    Forgot Password?
                  </button>
                </div>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="form-input"
                    style={{ paddingLeft: '38px', paddingRight: '40px', width: '100%' }}
                  />
                  <Lock size={17} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }} />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', padding: 0 }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ marginTop: '20px' }}>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
                >
                  {loading ? 'Signing in...' : 'Sign In as Farmer'}
                  <ArrowRight size={16} />
                </button>
              </div>

              <div style={{ marginTop: '24px', textAlign: 'center', fontSize: '0.9rem', color: '#647067' }}>
                New to SEHAT-KRISHI AI?{' '}
                <Link to="/register" style={{ color: '#166534', fontWeight: '700' }}>
                  Create an Account
                </Link>
              </div>
            </form>
          ) : (
            /* ADMIN LOGIN FORM */
            <form onSubmit={handleAdminSubmit}>
              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" style={{ fontWeight: '600' }}>Admin Username</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="form-input"
                    style={{ paddingLeft: '38px', width: '100%' }}
                  />
                  <ShieldCheck size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }} />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" style={{ fontWeight: '600' }}>Admin Security Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showAdminPass ? 'text' : 'password'}
                    required
                    placeholder="Enter admin password (default: admin@123)"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="form-input"
                    style={{ paddingLeft: '38px', paddingRight: '40px', width: '100%' }}
                  />
                  <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }} />
                  <button
                    type="button"
                    onClick={() => setShowAdminPass(!showAdminPass)}
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', padding: 0 }}
                  >
                    {showAdminPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ marginTop: '20px' }}>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
                >
                  {loading ? 'Authenticating...' : 'Enter Admin Console'}
                  <ShieldCheck size={16} />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* ================================================= */}
      {/* FORGOT PASSWORD + OTP VERIFICATION MODAL          */}
      {/* ================================================= */}
      {showForgotModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '16px'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '460px',
            width: '100%',
            padding: '28px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            position: 'relative'
          }}>
            <button
              onClick={() => setShowForgotModal(false)}
              style={{
                position: 'absolute',
                top: '20px',
                right: '20px',
                background: '#F1F5F9',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#64748B'
              }}
            >
              <X size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: '#DCFCE7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#166534' }}>
                <KeyRound size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#14532D' }}>Forgot Password</h3>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748B' }}>
                  {forgotStep === 1 ? 'Step 1 of 2: Request OTP' : 'Step 2 of 2: Verify OTP & Set Password'}
                </p>
              </div>
            </div>

            <div id="recaptcha-container"></div>

            {forgotError && (
              <div className="alert-banner warning" style={{ marginBottom: '16px', padding: '10px 14px', fontSize: '0.86rem' }}>
                <AlertTriangle size={16} />
                <div>{forgotError}</div>
              </div>
            )}

            {forgotSuccess && (
              <div className="alert-banner success" style={{ marginBottom: '16px', padding: '10px 14px', fontSize: '0.86rem' }}>
                <CheckCircle2 size={16} />
                <div>{forgotSuccess}</div>
              </div>
            )}

            {/* STEP 1: Enter Email or Phone to receive OTP */}
            {forgotStep === 1 && (
              <form onSubmit={handleRequestOtp}>
                <p style={{ fontSize: '0.9rem', color: '#475569', marginBottom: '16px', lineHeight: '1.5' }}>
                  Enter your registered <strong>Email Address</strong> or <strong>10-digit Mobile Number</strong>. We will send a 6-digit OTP verification code.
                </p>

                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label className="form-label" style={{ fontWeight: '600' }}>Registered Email or Mobile</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 9876543210 or ramesh.patel@gujarat.in"
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      className="form-input"
                      style={{ paddingLeft: '38px', width: '100%' }}
                    />
                    <div style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }}>
                      {forgotIdentifier.includes('@') ? <Mail size={16} /> : <Phone size={16} />}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="btn btn-secondary btn-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="btn btn-primary btn-sm"
                    style={{ minWidth: '130px', justifyContent: 'center' }}
                  >
                    {forgotLoading ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Sending OTP...</span>
                      </>
                    ) : (
                      <>
                        <span>Send 6-Digit OTP</span>
                        <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 2: Enter OTP and New Password */}
            {forgotStep === 2 && (
              <form onSubmit={handleResetPassword}>
                {demoReceivedOtp && (
                  <div style={{ background: '#FEF3C7', border: '1px solid #FCD34D', borderRadius: '8px', padding: '10px 14px', marginBottom: '16px', fontSize: '0.85rem', color: '#92400E' }}>
                    <strong>Demo Mode Active:</strong> Your 6-digit OTP is <code style={{ background: '#ffffff', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold' }}>{demoReceivedOtp}</code>
                  </div>
                )}

                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label className="form-label" style={{ fontWeight: '600' }}>Enter 6-Digit OTP</label>
                  <input
                    type="text"
                    name="otp"
                    autoComplete="one-time-code"
                    required
                    maxLength={6}
                    placeholder="123456"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/[^0-9]/g, ''))}
                    className="form-input"
                    style={{ fontSize: '1.2rem', letterSpacing: '4px', textAlign: 'center', fontWeight: '700' }}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <label className="form-label" style={{ fontWeight: '600' }}>New Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      placeholder="Minimum 6 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="form-input"
                      style={{ paddingRight: '40px', width: '100%' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8' }}
                    >
                      {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label className="form-label" style={{ fontWeight: '600' }}>Confirm New Password</label>
                  <input
                    type="password"
                    required
                    placeholder="Re-type new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="form-input"
                    style={{ width: '100%' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '10px', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setForgotStep(1)}
                    className="btn btn-secondary btn-sm"
                  >
                    Back
                  </button>

                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="btn btn-primary btn-sm"
                    style={{ minWidth: '150px', justifyContent: 'center' }}
                  >
                    {forgotLoading ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={15} />
                        <span>Reset Password</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
