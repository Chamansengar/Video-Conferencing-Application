import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

// ── Toast Notification System ──
function ToastContainer({ toasts, removeToast }) {
  return (
    <div className="toast-container">
      {toasts.map(t => (
        <div 
          key={t.id} 
          className={`toast ${t.type} ${t.exiting ? 'toast-exit' : ''}`}
        >
          <span className="toast-icon">
            {t.type === 'success' && '✓'}
            {t.type === 'error' && '✕'}
            {t.type === 'info' && 'ℹ'}
          </span>
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}

function useToast() {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, type, exiting: false }]);
    setTimeout(() => {
      setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t));
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, 300);
    }, 3500);
  }, []);

  return { toasts, addToast };
}

// ── Copy Button ──
function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <button onClick={handleCopy} className={`copy-btn ${copied ? 'copied' : ''}`} title="Copy to clipboard">
      {copied ? (
        <>
          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
          Copied
        </>
      ) : (
        <>
          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
          Copy
        </>
      )}
    </button>
  );
}

// ── Live Clock ──
function LiveClock() {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="live-clock">
      <span className="clock-dot" />
      <span>{time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
        {time.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
      </span>
    </div>
  );
}

export default function Dashboard() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const { toasts, addToast } = useToast();

  const [meetings, setMeetings] = useState([]);
  const [recordings, setRecordings] = useState([]);
  
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [activeRecording, setActiveRecording] = useState(null);

  // Schedule form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [duration, setDuration] = useState('30');
  const [passcode, setPasscode] = useState('');
  const [isE2EE, setIsE2EE] = useState(false);
  const [roomUrlInput, setRoomUrlInput] = useState('');

  useEffect(() => {
    fetchMeetings();
    fetchRecordings();
  }, [token]);

  const fetchMeetings = async () => {
    try {
      const res = await fetch('/api/meetings/list', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMeetings(data);
      }
    } catch (e) {
      console.error("Error fetching meetings:", e);
    }
  };

  const fetchRecordings = async () => {
    try {
      const res = await fetch('/api/recordings/list', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setRecordings(data);
      }
    } catch (e) {
      console.error("Error fetching recordings:", e);
    }
  };

  const makeInstantRoom = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyz';
    const part = () => Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    const code = `${part()}-${part()}-${part()}`;
    addToast(`Launching room ${code}...`, 'info');
    setTimeout(() => navigate(`/room/${code}`), 400);
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/meetings/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          title,
          description,
          dateTime,
          duration: parseInt(duration),
          passcode: isE2EE ? passcode : ''
        })
      });

      if (res.ok) {
        setIsScheduleOpen(false);
        setTitle('');
        setDescription('');
        setDateTime('');
        setDuration('30');
        setPasscode('');
        setIsE2EE(false);
        fetchMeetings();
        addToast('Meeting scheduled successfully!', 'success');
      } else {
        const data = await res.json();
        addToast(data.message || 'Failed to schedule meeting', 'error');
      }
    } catch (error) {
      console.error("Schedule error:", error);
      addToast('Network error scheduling meeting', 'error');
    }
  };

  const downloadCalendarInvite = (meeting) => {
    const dateObj = new Date(meeting.dateTime);
    const formatToICSDate = (date) => date.toISOString().replace(/-|:|\.\d\d\d/g, "");
    const start = formatToICSDate(dateObj);
    const end = formatToICSDate(new Date(dateObj.getTime() + meeting.duration * 60000));
    
    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Convo//Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:REQUEST',
      'BEGIN:VEVENT',
      `UID:${meeting._id}@convo.com`,
      `DTSTAMP:${formatToICSDate(new Date())}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${meeting.title}`,
      `DESCRIPTION:Join Convo Secure Call: http://localhost:5173/room/${meeting.roomId}\\n\\n${meeting.description || ''}\\n\\n${meeting.passcode ? 'End-to-End Encrypted Passcode: ' + meeting.passcode : ''}`,
      `LOCATION:Convo Web Conference (http://localhost:5173/room/${meeting.roomId})`,
      `URL:http://localhost:5173/room/${meeting.roomId}`,
      'STATUS:CONFIRMED',
      'SEQUENCE:0',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${meeting.title.replace(/\s+/g, '_')}_Invite.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Calendar invite downloaded!', 'success');
  };

  const handleJoinByUrl = (e) => {
    e.preventDefault();
    if (!roomUrlInput.trim()) return;
    const codePattern = /([a-z]{3}-[a-z]{3}-[a-z]{3})/;
    const match = roomUrlInput.match(codePattern);
    const roomId = match ? match[1] : roomUrlInput.trim();
    navigate(`/room/${roomId}`);
  };

  return (
    <div className="dashboard-container slide-up-in">
      <ToastContainer toasts={toasts} />

      {/* Navigation */}
      <div className="nav-bar glass-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
          <div className="nav-logo">
            <svg viewBox="0 0 24 24">
              <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
            </svg>
            <span className="gradient-text">Convo</span>
          </div>
          <LiveClock />
        </div>
        <div className="user-profile-widget">
          <span className="avatar-circle">
            {(user?.username || 'U').substring(0, 1).toUpperCase()}
          </span>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{user?.username}</span>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {user?.isGuest ? '⚡ Guest Session' : '🔑 Host Account'}
            </span>
          </div>
          <button id="sign-out-btn" onClick={logout} className="btn-secondary" style={{ padding: '6px 14px', fontSize: '0.8rem', marginLeft: '8px' }}>
            Sign Out
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="stat-cards-row">
        <div className="stat-card glass-panel">
          <div className="stat-icon purple">
            <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          </div>
          <div>
            <div className="stat-value gradient-text">{meetings.length}</div>
            <div className="stat-label">Scheduled Calls</div>
          </div>
        </div>
        <div className="stat-card glass-panel">
          <div className="stat-icon cyan">
            <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>
          </div>
          <div>
            <div className="stat-value gradient-text">{recordings.length}</div>
            <div className="stat-label">Recordings</div>
          </div>
        </div>
        <div className="stat-card glass-panel">
          <div className="stat-icon green">
            <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>
          </div>
          <div>
            <div className="stat-value gradient-text">P2P</div>
            <div className="stat-label">Encryption Active</div>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="dash-grid">
        
        {/* Left Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* Welcome Banner */}
          <div className="dash-main-card glass-panel" style={{
            background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.12) 0%, rgba(6, 182, 212, 0.08) 100%)',
            border: '1px solid rgba(139, 92, 246, 0.15)'
          }}>
            <h1 className="gradient-text" style={{ fontSize: '2rem', marginBottom: '10px', lineHeight: 1.2 }}>
              Plan, Record & Encrypt
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', maxWidth: '500px', lineHeight: 1.6 }}>
              Launch bulletproof, zero-lag WebRTC calls encrypted end-to-end with high-fidelity recording capabilities.
            </p>
          </div>

          {/* Action Cards */}
          <div className="dash-actions-panel">
            <div id="instant-meeting-btn" onClick={makeInstantRoom} className="action-btn-card glass-panel">
              <div className="action-icon">
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="action-title neon-text-primary">Instant Meeting</h3>
              <p className="action-desc">Launch a secure P2P call instantly and invite anyone with a link.</p>
            </div>

            <div id="schedule-meeting-btn" onClick={() => setIsScheduleOpen(true)} className="action-btn-card glass-panel">
              <div className="action-icon secondary">
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="action-title neon-text-secondary">Schedule Room</h3>
              <p className="action-desc">Plan conferences with custom encryption and calendar integration.</p>
            </div>
          </div>

          {/* Join Existing */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ marginBottom: '14px', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"/></svg>
              Join Existing Meeting
            </h3>
            <form onSubmit={handleJoinByUrl} style={{ display: 'flex', gap: '12px' }}>
              <input 
                id="join-room-input"
                type="text" 
                className="glass-input" 
                placeholder="Room code or link (e.g., abc-def-ghi)"
                value={roomUrlInput}
                onChange={(e) => setRoomUrlInput(e.target.value)}
              />
              <button id="join-room-btn" type="submit" className="btn-primary" style={{ padding: '12px 28px', whiteSpace: 'nowrap' }}>
                Join
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Sidebar */}
        <div className="sidebar-panel glass-panel">
          <div className="panel-header">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg width="18" height="18" fill="none" stroke="var(--primary-light)" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              Scheduled Calls
            </h3>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', background: 'var(--primary-glow)', padding: '3px 10px', borderRadius: 'var(--radius-full)', border: '1px solid rgba(139, 92, 246, 0.12)' }}>
              {meetings.length}
            </span>
          </div>

          <div className="meeting-list-container">
            {meetings.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <svg width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                </div>
                <span className="empty-state-title">No upcoming calls</span>
                <span className="empty-state-desc">Schedule a meeting to see it here with calendar export support.</span>
              </div>
            ) : (
              meetings.map((meeting, index) => (
                <div key={meeting._id} className="meeting-item-card" style={{ animationDelay: `${index * 0.05}s` }}>
                  <div className="meeting-meta">
                    <span className="meeting-title-item">{meeting.title}</span>
                    <span className="meeting-time-item">
                      {new Date(meeting.dateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} ({meeting.duration}m)
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                      {meeting.passcode && (
                        <span style={{ fontSize: '0.7rem', color: 'var(--accent-light)', display: 'flex', alignItems: 'center', gap: '3px' }}>
                          <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                          E2EE
                        </span>
                      )}
                      <CopyButton text={`http://localhost:5173/room/${meeting.roomId}`} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <button 
                      onClick={() => downloadCalendarInvite(meeting)} 
                      className="btn-secondary" 
                      title="Download Calendar Invite"
                      style={{ padding: '6px 10px', fontSize: '0.85rem' }}
                    >
                      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                    </button>
                    <button 
                      onClick={() => navigate(`/room/${meeting.roomId}`)} 
                      className="btn-join-meeting"
                    >
                      Join →
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recordings Section */}
        <div className="recordings-section">
          <div className="panel-header">
            <h2 className="gradient-text" style={{ fontSize: '1.3rem', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>
              Past Call Recordings
            </h2>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {recordings.length} saved
            </span>
          </div>

          {recordings.length === 0 ? (
            <div className="glass-panel" style={{ marginTop: '20px' }}>
              <div className="empty-state">
                <div className="empty-state-icon">
                  <svg width="28" height="28" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>
                </div>
                <span className="empty-state-title">No recordings yet</span>
                <span className="empty-state-desc">Start recording during any call to save sessions here for playback.</span>
              </div>
            </div>
          ) : (
            <div className="recordings-grid">
              {recordings.map((rec) => (
                <div key={rec._id} onClick={() => {
                  setActiveRecording(rec);
                  setIsPlayerOpen(true);
                }} className="recording-card glass-panel glass-panel-hover">
                  <div className="recording-play-overlay">
                    <div className="play-ring">
                      <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                    </div>
                  </div>
                  <div>
                    <h4 className="recording-title-header">{rec.title}</h4>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                      Room: {rec.roomId}
                      <CopyButton text={rec.roomId} />
                    </span>
                  </div>
                  <div className="recording-info-row">
                    <span>⏱ {Math.round(rec.duration)}s</span>
                    <span>📂 {(rec.fileSize / (1024 * 1024)).toFixed(2)} MB</span>
                  </div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    By {rec.recordedBy} • {new Date(rec.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* Schedule Modal */}
      {isScheduleOpen && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setIsScheduleOpen(false); }}>
          <div className="modal-content-card glass-panel slide-up-in">
            <div className="modal-header">
              <h2 className="gradient-text">Schedule Secure Call</h2>
              <button onClick={() => setIsScheduleOpen(false)} className="modal-close">×</button>
            </div>
            
            <form onSubmit={handleScheduleSubmit}>
              <div className="form-group">
                <label className="form-label">Meeting Title</label>
                <input 
                  id="schedule-title-input"
                  type="text" 
                  className="glass-input" 
                  placeholder="Marketing Sync" 
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Description (Optional)</label>
                <textarea 
                  className="glass-input" 
                  placeholder="Discussing Q3 milestones..."
                  style={{ minHeight: '80px', resize: 'vertical' }}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label">Date & Time</label>
                  <input 
                    type="datetime-local" 
                    className="glass-input" 
                    required
                    value={dateTime}
                    onChange={(e) => setDateTime(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Duration</label>
                  <select 
                    className="glass-input" 
                    value={duration} 
                    onChange={(e) => setDuration(e.target.value)}
                  >
                    <option value="15">15 min</option>
                    <option value="30">30 min</option>
                    <option value="45">45 min</option>
                    <option value="60">1 hour</option>
                    <option value="90">1.5 hours</option>
                  </select>
                </div>
              </div>

              {/* E2EE Toggle */}
              <div className="glass-panel" style={{ padding: '16px', background: 'rgba(6, 182, 212, 0.04)', borderColor: 'rgba(6, 182, 212, 0.15)', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ flex: 1 }}>
                    <h4 style={{ fontSize: '0.9rem', color: 'var(--accent-light)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                      End-to-End Encryption
                    </h4>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Encrypt video frames via Insertable Streams
                    </p>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={isE2EE}
                    onChange={(e) => setIsE2EE(e.target.checked)}
                    style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--accent)' }}
                  />
                </div>
                
                {isE2EE && (
                  <div style={{ marginTop: '12px' }} className="slide-up-in">
                    <label className="form-label" style={{ color: 'var(--accent-light)' }}>Shared E2EE Passcode</label>
                    <input 
                      type="password" 
                      className="glass-input" 
                      placeholder="Minimum 6 characters"
                      required={isE2EE}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      style={{ borderColor: 'rgba(6, 182, 212, 0.3)' }}
                    />
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setIsScheduleOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button id="create-event-btn" type="submit" className="btn-primary">
                  Create Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recording Playback Modal */}
      {isPlayerOpen && activeRecording && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) { setActiveRecording(null); setIsPlayerOpen(false); }}}>
          <div className="modal-content-card glass-panel slide-up-in" style={{ maxWidth: '750px' }}>
            <div className="modal-header">
              <div>
                <h2 className="gradient-text">{activeRecording.title}</h2>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                  Room: {activeRecording.roomId} • By {activeRecording.recordedBy}
                  <CopyButton text={activeRecording.roomId} />
                </span>
              </div>
              <button onClick={() => {
                setActiveRecording(null);
                setIsPlayerOpen(false);
              }} className="modal-close">×</button>
            </div>
            
            <div className="custom-video-player">
              <video 
                src={`/api/recordings/stream/${activeRecording.fileName}`}
                controls 
                autoPlay
                playsInline
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '20px', alignItems: 'center' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {activeRecording.fileName} ({(activeRecording.fileSize / (1024 * 1024)).toFixed(2)} MB)
              </span>
              <a 
                href={`/api/recordings/stream/${activeRecording.fileName}`} 
                download={activeRecording.title + '.webm'}
                className="btn-primary" 
                style={{ padding: '8px 20px', fontSize: '0.85rem', textDecoration: 'none' }}
              >
                <div style={{display:'flex', alignItems:'center', gap:'6px'}}>
                  Download
                  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                </div>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
