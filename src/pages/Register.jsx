import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Lock, ArrowRight, AlertTriangle, Sprout, Phone, Mail, Eye, EyeOff } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export default function Register() {
  const { register } = useAuth();
  const { language } = useLanguage();
  const navigate = useNavigate();

  const isGu = language === 'gu';

  const [name, setName] = useState('');
  const [mobileOrEmail, setMobileOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(isGu ? 'કૃપા કરીને તમારું પૂરું નામ દાખલ કરો.' : 'Please enter your Full Name.');
      return;
    }
    if (!mobileOrEmail.trim()) {
      setError(isGu ? 'કૃપા કરીને મોબાઈલ નંબર અથવા ઈમેલ દાખલ કરો.' : 'Please enter your Mobile Number or Email Address.');
      return;
    }
    if (!password || password.length < 6) {
      setError(isGu ? 'પાસવર્ડ ઓછામાં ઓછો 6 અક્ષરનો હોવો જોઈએ.' : 'Password must be at least 6 characters long.');
      return;
    }

    setLoading(true);
    setError(null);

    const val = mobileOrEmail.trim();
    const isEmail = val.includes('@');
    const email = isEmail ? val.toLowerCase() : '';
    const phone = !isEmail ? val : '';

    try {
      await register({
        name: name.trim(),
        email,
        phone,
        password,
        state: 'Gujarat',
        district: 'General',
        primaryCrops: ['Cotton', 'Groundnut']
      });
      navigate('/my-farm');
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container page-container">
      <Breadcrumbs items={[{ label: isGu ? 'ખેડૂત નોંધણી' : 'Farmer Registration' }]} />

      <div style={{ maxWidth: '440px', margin: '30px auto' }}>
        <div className="card" style={{ padding: '36px', boxShadow: '0 12px 32px rgba(22, 101, 52, 0.08)' }}>
          {/* Header Icon & Title */}
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ width: '52px', height: '52px', borderRadius: '16px', background: '#DCFCE7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#166534', margin: '0 auto 12px' }}>
              <Sprout size={28} />
            </div>
            <h1 style={{ fontSize: '1.6rem', color: '#14532D', margin: 0, fontWeight: '700' }}>
              {isGu ? 'ખેડૂત નોંધણી' : 'Create Farmer Account'}
            </h1>
            <p style={{ fontSize: '0.88rem', color: '#64748B', marginTop: '6px' }}>
              {isGu ? 'સરળ ખાતું બનાવો — માત્ર 1 મિનિટમાં' : 'Join SEHAT-KRISHI AI in 30 seconds'}
            </p>
          </div>

          {error && (
            <div className="alert-banner danger" style={{ padding: '12px 14px', marginBottom: '18px', fontSize: '0.88rem' }}>
              <AlertTriangle size={18} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {/* 1. Farmer Full Name */}
            <div className="form-group" style={{ marginBottom: '18px' }}>
              <label className="form-label" htmlFor="reg-name" style={{ fontWeight: '600', fontSize: '0.92rem' }}>
                {isGu ? 'ખેડૂતનું પૂરું નામ *' : 'Farmer Full Name *'}
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="reg-name"
                  type="text"
                  required
                  placeholder={isGu ? 'દા.ત. રમેશભાઈ પટેલ' : 'E.g., Bharatbhai Patel'}
                  className="form-input"
                  style={{ paddingLeft: '38px', width: '100%', fontSize: '0.95rem' }}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <User size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }} />
              </div>
            </div>

            {/* 2. Mobile Number or Email */}
            <div className="form-group" style={{ marginBottom: '18px' }}>
              <label className="form-label" htmlFor="reg-contact" style={{ fontWeight: '600', fontSize: '0.92rem' }}>
                {isGu ? 'મોબાઈલ નંબર અથવા ઈમેલ *' : 'Mobile Number or Email Address *'}
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="reg-contact"
                  type="text"
                  required
                  placeholder={isGu ? '9876543210 અથવા email@domain.com' : '9876543210 or farmer@example.com'}
                  className="form-input"
                  style={{ paddingLeft: '38px', width: '100%', fontSize: '0.95rem' }}
                  value={mobileOrEmail}
                  onChange={(e) => setMobileOrEmail(e.target.value)}
                />
                <div style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }}>
                  {mobileOrEmail.includes('@') ? <Mail size={18} /> : <Phone size={18} />}
                </div>
              </div>
              <span style={{ fontSize: '0.78rem', color: '#64748B', display: 'block', marginTop: '4px' }}>
                {isGu ? 'તમે આ નંબરથી જ સીધું લોગીન કરી શકશો' : 'You can log in directly using this mobile number or email'}
              </span>
            </div>

            {/* 3. Password */}
            <div className="form-group" style={{ marginBottom: '22px' }}>
              <label className="form-label" htmlFor="reg-password" style={{ fontWeight: '600', fontSize: '0.92rem' }}>
                {isGu ? 'પાસવર્ડ બનાવો *' : 'Create Password *'}
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder={isGu ? 'ઓછામાં ઓછા 6 અક્ષર' : 'Minimum 6 characters'}
                  className="form-input"
                  style={{ paddingLeft: '38px', paddingRight: '40px', width: '100%', fontSize: '0.95rem' }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Lock size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#166534' }} />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', padding: 0 }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '12px', fontSize: '1rem', fontWeight: '700', justifyContent: 'center' }}
              disabled={loading}
            >
              <span>{loading ? (isGu ? 'ખાતું બની રહ્યું છે...' : 'Creating Account...') : (isGu ? 'ખાતું બનાવો' : 'Create Account')}</span>
              <ArrowRight size={18} />
            </button>
          </form>

          <div style={{ textAlign: 'center', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #E2E8F0', fontSize: '0.9rem', color: '#64748B' }}>
            {isGu ? 'પહેલેથી ખાતું છે? ' : 'Already have an account? '}
            <Link to="/login" style={{ color: '#166534', fontWeight: '700' }}>
              {isGu ? 'અહીં લોગીન કરો' : 'Sign In Here'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
