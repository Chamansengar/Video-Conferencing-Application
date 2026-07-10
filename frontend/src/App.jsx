import React, { useState, useMemo } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Dashboard from './components/Dashboard.jsx';
import MeetingRoom from './components/MeetingRoom.jsx';

// ── Route Guard ──
function ProtectedRoute({ children }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', flexDirection: 'column', gap: '16px' }}>
        <div style={{ width: '48px', height: '48px', borderRadius: '50%', border: '3px solid rgba(139, 92, 246, 0.15)', borderTopColor: 'var(--primary)', animation: 'spin-slow 0.8s linear infinite' }} />
        <span style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Decrypting session...</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

// ── Password Strength Meter ──
function PasswordStrength({ password }) {
  const strength = useMemo(() => {
    if (!password) return { level: 0, label: '', color: '' };
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 10) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    if (score <= 1) return { level: 1, label: 'Weak', color: 'danger' };
    if (score <= 2) return { level: 2, label: 'Fair', color: 'warning' };
    if (score <= 3) return { level: 3, label: 'Good', color: 'warning' };
    if (score <= 4) return { level: 4, label: 'Strong', color: 'success' };
    return { level: 5, label: 'Very Strong', color: 'success' };
  }, [password]);

  if (!password) return null;

  const barClass = (index) => {
    const base = 'bar';
    if (index < strength.level) {
      if (strength.color === 'success') return `${base} active strong`;
      if (strength.color === 'warning') return `${base} active medium`;
      return `${base} active`;
    }
    return base;
  };

  return (
    <>
      <div className="password-strength">
        {[0, 1, 2, 3, 4].map(i => <div key={i} className={barClass(i)} />)}
      </div>
      <div className="password-strength-label" style={{ color: `var(--${strength.color})` }}>
        {strength.label}
      </div>
    </>
  );
}

// ── Auth Portal ──
function AuthPortal() {
  const { user, login, register, loginAsGuest } = useAuth();
  const [activeTab, setActiveTab] = useState('guest');
  
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [regUser, setRegUser] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPass, setRegPass] = useState('');
  const [guestName, setGuestName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      await login(loginEmail, loginPass);
    } catch (err) {
      setErrorMsg(err.message || 'Login failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      await register(regUser, regEmail, regPass);
    } catch (err) {
      setErrorMsg(err.message || 'Registration failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGuest = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      await loginAsGuest(guestName);
    } catch (err) {
      setErrorMsg(err.message || 'Guest login failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card glass-panel slide-up-in">
        
        {/* Header */}
        <div className="auth-header">
          <div className="auth-logo">
            <svg viewBox="0 0 24 24">
              <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
            </svg>
            <span className="gradient-text">Convo</span>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            High-fidelity peer-to-peer encrypted video calls
          </p>
        </div>

        {/* Tabs */}
        <div className="auth-tab-buttons">
          <button 
            type="button" 
            onClick={() => { setActiveTab('guest'); setErrorMsg(''); }}
            className={`auth-tab-btn ${activeTab === 'guest' ? 'active' : ''}`}
          >
            ⚡ Guest
          </button>
          <button 
            type="button" 
            onClick={() => { setActiveTab('login'); setErrorMsg(''); }}
            className={`auth-tab-btn ${activeTab === 'login' ? 'active' : ''}`}
          >
            🔑 Log In
          </button>
          <button 
            type="button" 
            onClick={() => { setActiveTab('register'); setErrorMsg(''); }}
            className={`auth-tab-btn ${activeTab === 'register' ? 'active' : ''}`}
          >
            🚀 Register
          </button>
        </div>

        {/* Error */}
        {errorMsg && (
          <div style={{ 
            background: 'rgba(239, 68, 68, 0.08)', 
            border: '1px solid rgba(239, 68, 68, 0.2)', 
            color: '#fca5a5', 
            padding: '12px 16px', 
            borderRadius: 'var(--radius-sm)', 
            marginBottom: '20px', 
            fontSize: '0.85rem', 
            textAlign: 'center',
            animation: 'fade-in-up 0.3s ease' 
          }}>
            ⚠️ {errorMsg}
          </div>
        )}

        {/* Guest Tab */}
        {activeTab === 'guest' && (
          <form onSubmit={handleGuest} className="slide-up-in">
            <div className="form-group">
              <label className="form-label">Choose a Display Name</label>
              <input 
                id="guest-name-input"
                type="text" 
                className="glass-input" 
                placeholder="Enter display name (e.g. Sumit S.)" 
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </div>
            <button 
              id="guest-submit-btn"
              type="submit" 
              className="btn-primary" 
              style={{ width: '100%', marginTop: '10px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Entering Convo...' : (
                <div style={{display:'flex', alignItems:'center', justifyContent:'center', gap:'8px'}}>
                  Enter as Guest
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"/></svg>
                </div>
              )}
            </button>
          </form>
        )}

        {/* Login Tab */}
        {activeTab === 'login' && (
          <form onSubmit={handleLogin} className="slide-up-in">
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input 
                id="login-email-input"
                type="email" 
                className="glass-input" 
                placeholder="host@domain.com" 
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input 
                id="login-password-input"
                type="password" 
                className="glass-input" 
                placeholder="••••••••" 
                required
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
              />
            </div>
            <button 
              id="login-submit-btn"
              type="submit" 
              className="btn-primary" 
              style={{ width: '100%', marginTop: '10px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Signing in...' : (
                <div style={{display:'flex', alignItems:'center', justifyContent:'center', gap:'8px'}}>
                  Sign In
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"/></svg>
                </div>
              )}
            </button>
          </form>
        )}

        {/* Register Tab */}
        {activeTab === 'register' && (
          <form onSubmit={handleRegister} className="slide-up-in">
            <div className="form-group">
              <label className="form-label">Username</label>
              <input 
                id="register-username-input"
                type="text" 
                className="glass-input" 
                placeholder="sumitsengar" 
                required
                value={regUser}
                onChange={(e) => setRegUser(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input 
                id="register-email-input"
                type="email" 
                className="glass-input" 
                placeholder="host@domain.com" 
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input 
                id="register-password-input"
                type="password" 
                className="glass-input" 
                placeholder="Minimum 6 characters" 
                required
                minLength={6}
                value={regPass}
                onChange={(e) => setRegPass(e.target.value)}
              />
              <PasswordStrength password={regPass} />
            </div>
            <button 
              id="register-submit-btn"
              type="submit" 
              className="btn-primary" 
              style={{ width: '100%', marginTop: '10px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating account...' : (
                <div style={{display:'flex', alignItems:'center', justifyContent:'center', gap:'8px'}}>
                  Create Host Account
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
                </div>
              )}
            </button>
          </form>
        )}

        {/* Feature Badges */}
        <div className="auth-features">
          <span className="feature-badge">
            <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
            E2EE
          </span>
          <span className="feature-badge">
            <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
            WebRTC P2P
          </span>
          <span className="feature-badge">
            <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
            Screen Share
          </span>
          <span className="feature-badge">
            <svg width="12" height="12" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>
            Recording
          </span>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AuthPortal />} />
          <Route path="/" element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          } />
          <Route path="/room/:roomId" element={
            <ProtectedRoute>
              <MeetingRoom />
            </ProtectedRoute>
          } />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  );
}
