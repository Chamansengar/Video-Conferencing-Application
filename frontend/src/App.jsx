import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Dashboard from './components/Dashboard.jsx';
import MeetingRoom from './components/MeetingRoom.jsx';

// SECURE AUTHENTICATION GATE (Route Guard)
function ProtectedRoute({ children }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', background: '#050505', flexDirection: 'column', gap: '15px' }}>
        <div className="recording-pulse" style={{ fontSize: '2.5rem', color: 'var(--primary)' }}>●</div>
        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Decrypting session...</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

// GLORIOUS tabbed signup/login & guest access portal
function AuthPortal() {
  const { user, login, register, loginAsGuest } = useAuth();
  const [activeTab, setActiveTab] = useState('guest'); // 'guest', 'login', 'register'
  
  // Login Form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');

  // Register Form
  const [regUser, setRegUser] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPass, setRegPass] = useState('');

  // Guest Form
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
        
        {/* Header Branding */}
        <div className="auth-header">
          <div className="auth-logo">
            <svg viewBox="0 0 24 24">
              <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
            </svg>
            <span className="gradient-text">Convo</span>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            High-fidelity peer-to-peer visual call channels
          </p>
        </div>

        {/* Tab Selection */}
        <div className="auth-tab-buttons">
          <button 
            type="button" 
            onClick={() => { setActiveTab('guest'); setErrorMsg(''); }}
            className={`auth-tab-btn ${activeTab === 'guest' ? 'active' : ''}`}
          >
            Guest Entry
          </button>
          <button 
            type="button" 
            onClick={() => { setActiveTab('login'); setErrorMsg(''); }}
            className={`auth-tab-btn ${activeTab === 'login' ? 'active' : ''}`}
          >
            Log In
          </button>
          <button 
            type="button" 
            onClick={() => { setActiveTab('register'); setErrorMsg(''); }}
            className={`auth-tab-btn ${activeTab === 'register' ? 'active' : ''}`}
          >
            Register
          </button>
        </div>

        {errorMsg && (
          <div style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#fca5a5', padding: '10px 14px', borderRadius: 'var(--radius-sm)', marginBottom: '16px', fontSize: '0.85rem', textAlign: 'center' }}>
            ⚠️ {errorMsg}
          </div>
        )}

        {/* 1. GUEST ACCESS PANEL */}
        {activeTab === 'guest' && (
          <form onSubmit={handleGuest}>
            <div className="form-group">
              <label className="form-label">Choose a Display Name</label>
              <input 
                type="text" 
                className="glass-input" 
                placeholder="Enter display name (e.g. Sumit S.)" 
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </div>
            <button 
              type="submit" 
              className="btn-primary" 
              style={{ width: '100%', marginTop: '10px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Entering Convo...' : <div style={{display:'flex', alignItems:'center', justifyContent:'center'}}>Enter as Guest <svg style={{marginLeft:'6px'}} width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"/></svg></div>}
            </button>
          </form>
        )}

        {/* 2. LOG IN ACCESS PANEL */}
        {activeTab === 'login' && (
          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input 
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
                type="password" 
                className="glass-input" 
                placeholder="••••••••" 
                required
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
              />
            </div>
            <button 
              type="submit" 
              className="btn-primary" 
              style={{ width: '100%', marginTop: '10px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Logging in...' : <div style={{display:'flex', alignItems:'center', justifyContent:'center'}}>Sign In <svg style={{marginLeft:'6px'}} width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"/></svg></div>}
            </button>
          </form>
        )}

        {/* 3. REGISTER ACCESS PANEL */}
        {activeTab === 'register' && (
          <form onSubmit={handleRegister}>
            <div className="form-group">
              <label className="form-label">Username</label>
              <input 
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
                type="password" 
                className="glass-input" 
                placeholder="••••••••" 
                required
                value={regPass}
                onChange={(e) => setRegPass(e.target.value)}
              />
            </div>
            <button 
              type="submit" 
              className="btn-primary" 
              style={{ width: '100%', marginTop: '10px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating account...' : <div style={{display:'flex', alignItems:'center', justifyContent:'center'}}>Create Host Account <svg style={{marginLeft:'6px'}} width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg></div>}
            </button>
          </form>
        )}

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
          {/* Fallback routing */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  );
}
