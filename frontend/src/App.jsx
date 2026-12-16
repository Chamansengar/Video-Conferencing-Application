import React, { useState, useMemo } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Dashboard from './components/Dashboard.jsx';
import MeetingRoom from './components/MeetingRoom.jsx';
import {
  BrandMark,
  UserIcon,
  KeyIcon,
  UserPlusIcon,
  AlertCircleIcon,
  CloseIcon,
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  VideoIcon,
  MonitorIcon,
  RecordDotIcon
} from './components/Icons.jsx';

function ProtectedRoute({ children }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', flexDirection: 'column', gap: '16px' }}>
        <div style={{ width: '42px', height: '42px', borderRadius: '50%', border: '3px solid rgba(124, 58, 237, 0.18)', borderTopColor: 'var(--primary-light)', animation: 'spin-slow 0.8s linear infinite' }} />
        <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Restoring secure session...</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function PasswordStrength({ password }) {
  const strength = useMemo(() => {
    if (!password) return { level: 0, label: '', color: 'muted', hint: '' };
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 10) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    if (score <= 1) return { level: 1, label: 'Weak', color: 'danger', hint: 'Add uppercase, numbers, or symbols' };
    if (score <= 2) return { level: 2, label: 'Fair', color: 'warning', hint: 'Use 10+ chars for stronger security' };
    if (score <= 3) return { level: 3, label: 'Good', color: 'warning', hint: 'Add a symbol or number' };
    if (score <= 4) return { level: 4, label: 'Strong', color: 'success', hint: 'Recommended security' };
    return { level: 5, label: 'Very Strong', color: 'success', hint: 'High entropy' };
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
      <div className="password-strength" aria-label="Password strength">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className={barClass(i)} />)}
      </div>
      <div className="password-strength-meta">
        <span style={{ color: `var(--${strength.color})`, fontWeight: 600 }}>{strength.label}</span>
        <span>{strength.hint}</span>
      </div>
    </>
  );
}

function AuthPortal() {
  const { user, login, register, loginAsGuest } = useAuth();
  const [activeTab, setActiveTab] = useState('guest');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);

  const [regUser, setRegUser] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPass, setRegPass] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);

  const [guestName, setGuestName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const switchTab = (tab) => {
    setActiveTab(tab);
    setErrorMsg('');
  };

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
        <div className="auth-header">
          <div className="auth-logo">
            <BrandMark size={34} />
            <span className="gradient-text">Convo</span>
          </div>
          <p className="auth-subtitle">
            Encrypted peer-to-peer video conferencing for teams
          </p>
        </div>

        <div className="auth-tab-buttons" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guest'}
            onClick={() => switchTab('guest')}
            className={`auth-tab-btn ${activeTab === 'guest' ? 'active' : ''}`}
          >
            <UserIcon size={15} />
            Guest
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'login'}
            onClick={() => switchTab('login')}
            className={`auth-tab-btn ${activeTab === 'login' ? 'active' : ''}`}
          >
            <KeyIcon size={15} />
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'register'}
            onClick={() => switchTab('register')}
            className={`auth-tab-btn ${activeTab === 'register' ? 'active' : ''}`}
          >
            <UserPlusIcon size={15} />
            Register
          </button>
        </div>

        {errorMsg && (
          <div className="alert-banner" role="alert">
            <div className="alert-banner-content">
              <AlertCircleIcon size={16} />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="toast-dismiss"
              aria-label="Dismiss error"
            >
              <CloseIcon size={14} />
            </button>
          </div>
        )}

        {activeTab === 'guest' && (
          <form onSubmit={handleGuest} className="slide-up-in">
            <div className="form-group">
              <label htmlFor="guest-name-input" className="form-label">Display Name</label>
              <input
                id="guest-name-input"
                type="text"
                className="glass-input"
                placeholder="Enter your name"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </div>
            <button
              id="guest-submit-btn"
              type="submit"
              className="btn-primary"
              style={{ width: '100%', marginTop: '6px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Entering Workspace...' : (
                <>
                  <span>Continue as Guest</span>
                  <ArrowRightIcon size={16} />
                </>
              )}
            </button>
          </form>
        )}

        {activeTab === 'login' && (
          <form onSubmit={handleLogin} className="slide-up-in">
            <div className="form-group">
              <label htmlFor="login-email-input" className="form-label">Email Address</label>
              <input
                id="login-email-input"
                type="email"
                className="glass-input"
                placeholder="Enter your email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="login-password-input" className="form-label">Password</label>
              <div className="input-action-wrap">
                <input
                  id="login-password-input"
                  type={showLoginPass ? 'text' : 'password'}
                  className="glass-input"
                  placeholder="Enter your password"
                  required
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                />
                <button
                  type="button"
                  className="input-action-btn"
                  onClick={() => setShowLoginPass((v) => !v)}
                  aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                >
                  {showLoginPass ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                </button>
              </div>
            </div>
            <button
              id="login-submit-btn"
              type="submit"
              className="btn-primary"
              style={{ width: '100%', marginTop: '6px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Signing in...' : (
                <>
                  <span>Sign In to Workspace</span>
                  <KeyIcon size={16} />
                </>
              )}
            </button>
          </form>
        )}

        {activeTab === 'register' && (
          <form onSubmit={handleRegister} className="slide-up-in">
            <div className="form-group">
              <label htmlFor="register-username-input" className="form-label">Username</label>
              <input
                id="register-username-input"
                type="text"
                className="glass-input"
                placeholder="Enter username"
                required
                value={regUser}
                onChange={(e) => setRegUser(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="register-email-input" className="form-label">Email Address</label>
              <input
                id="register-email-input"
                type="email"
                className="glass-input"
                placeholder="Enter your email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="register-password-input" className="form-label">Password</label>
              <div className="input-action-wrap">
                <input
                  id="register-password-input"
                  type={showRegPass ? 'text' : 'password'}
                  className="glass-input"
                  placeholder="Minimum 6 characters"
                  required
                  minLength={6}
                  value={regPass}
                  onChange={(e) => setRegPass(e.target.value)}
                />
                <button
                  type="button"
                  className="input-action-btn"
                  onClick={() => setShowRegPass((v) => !v)}
                  aria-label={showRegPass ? 'Hide password' : 'Show password'}
                >
                  {showRegPass ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                </button>
              </div>
              <PasswordStrength password={regPass} />
            </div>
            <button
              id="register-submit-btn"
              type="submit"
              className="btn-primary"
              style={{ width: '100%', marginTop: '6px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating account...' : (
                <>
                  <span>Create Host Account</span>
                  <ArrowRightIcon size={16} />
                </>
              )}
            </button>
          </form>
        )}

        <div className="auth-features">
          <span className="feature-badge">
            <LockIcon size={12} />
            E2EE
          </span>
          <span className="feature-badge">
            <VideoIcon size={12} />
            WebRTC P2P
          </span>
          <span className="feature-badge">
            <MonitorIcon size={12} />
            Screen Share
          </span>
          <span className="feature-badge">
            <RecordDotIcon size={12} />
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
