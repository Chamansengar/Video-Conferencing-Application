import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Dashboard() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();

  const [meetings, setMeetings] = useState([]);
  const [recordings, setRecordings] = useState([]);
  
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [activeRecording, setActiveRecording] = useState(null);

  // Scheduling Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [duration, setDuration] = useState('30');
  const [passcode, setPasscode] = useState('');
  const [isE2EE, setIsE2EE] = useState(false);
  const [roomUrlInput, setRoomUrlInput] = useState('');

  // Fetch Dashboard details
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

  // Generate random room code
  const makeInstantRoom = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyz';
    const part = () => Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    const code = `${part()}-${part()}-${part()}`;
    navigate(`/room/${code}`);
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
        // Clear form
        setTitle('');
        setDescription('');
        setDateTime('');
        setDuration('30');
        setPasscode('');
        setIsE2EE(false);
        
        fetchMeetings();
      } else {
        const data = await res.json();
        alert(data.message || "Failed to schedule meeting");
      }
    } catch (error) {
      console.error("Schedule error:", error);
    }
  };

  // Calendar Export Integration (.ics format)
  const downloadCalendarInvite = (meeting) => {
    const dateObj = new Date(meeting.dateTime);
    
    // Format date as YYYYMMDDTHHMMSSZ (UTC)
    const formatToICSDate = (date) => {
      return date.toISOString().replace(/-|:|\.\d\d\d/g, "");
    };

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
  };

  const handleJoinByUrl = (e) => {
    e.preventDefault();
    if (!roomUrlInput.trim()) return;
    
    // Extract room ID if it is a full URL or keep raw code
    const codePattern = /([a-z]{3}-[a-z]{3}-[a-z]{3})/;
    const match = roomUrlInput.match(codePattern);
    const roomId = match ? match[1] : roomUrlInput.trim();
    
    navigate(`/room/${roomId}`);
  };

  return (
    <div className="dashboard-container slide-up-in">
      {/* Navigation Header */}
      <div className="nav-bar glass-panel">
        <div className="nav-logo">
          <svg viewBox="0 0 24 24">
            <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
          </svg>
          <span className="gradient-text">Convo</span>
        </div>
        <div className="user-profile-widget">
          <span className="avatar-circle">
            {(user?.username || 'U').substring(0, 1).toUpperCase()}
          </span>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{user?.username}</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              {user?.isGuest ? 'Guest User' : 'Host Account'}
            </span>
          </div>
          <button onClick={logout} className="btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem', marginLeft: '12px' }}>
            Sign Out
          </button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="dash-grid">
        
        {/* Left Side: Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '30px' }}>
          
          {/* Welcome Banner */}
          <div className="dash-main-card glass-panel" style={{
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.15) 0%, rgba(236, 72, 153, 0.15) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.08)'
          }}>
            <h1 className="gradient-text" style={{ fontSize: '2.2rem', marginBottom: '10px', lineHeight: 1.2 }}>
              Plan, Record & Encrypt Peer Video Calls
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', maxWidth: '500px', lineHeight: 1.5 }}>
              Convo delivers bulletproof, zero-lag WebRTC feeds encrypted end-to-end with high-fidelity Web Audio recordings.
            </p>
          </div>

          {/* Action Boxes */}
          <div className="dash-actions-panel">
            <div onClick={makeInstantRoom} className="action-btn-card glass-panel">
              <div className="action-icon">
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="action-title neon-text-primary">Instant Meeting</h3>
              <p className="action-desc">Launch a secure peer-to-peer visual call instantly. Invite anyone with a link.</p>
            </div>

            <div onClick={() => setIsScheduleOpen(true)} className="action-btn-card glass-panel">
              <div className="action-icon secondary">
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="action-title neon-text-secondary">Schedule Room</h3>
              <p className="action-desc">Arrange conferences, enforce custom keys, and generate downloadable calendar integrations.</p>
            </div>
          </div>

          {/* Enter Room via URL */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ marginBottom: '16px', fontSize: '1.1rem' }}>Join an Existing Meeting</h3>
            <form onSubmit={handleJoinByUrl} style={{ display: 'flex', gap: '12px' }}>
              <input 
                type="text" 
                className="glass-input" 
                placeholder="Enter meeting room code or link (e.g., abc-def-ghi)"
                value={roomUrlInput}
                onChange={(e) => setRoomUrlInput(e.target.value)}
              />
              <button type="submit" className="btn-primary" style={{ padding: '12px 30px' }}>
                Join
              </button>
            </form>
          </div>

        </div>

        {/* Right Side: Sidebar - Scheduled Meetings */}
        <div className="sidebar-panel glass-panel">
          <div className="panel-header">
            <h3>Scheduled Calls</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {meetings.length} Total
            </span>
          </div>

          <div className="meeting-list-container">
            {meetings.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 0', fontSize: '0.9rem' }}>
                No upcoming scheduled calls.
              </div>
            ) : (
              meetings.map((meeting) => (
                <div key={meeting._id} className="meeting-item-card">
                  <div className="meeting-meta">
                    <span className="meeting-title-item">{meeting.title}</span>
                    <span className="meeting-time-item">
                      {new Date(meeting.dateTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} ({meeting.duration}m)
                    </span>
                    {meeting.passcode && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--secondary)', display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg> E2EE Active (Key: {meeting.passcode})
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <button 
                      onClick={() => downloadCalendarInvite(meeting)} 
                      className="btn-secondary" 
                      title="Download Calendar Invite (.ics)"
                      style={{ padding: '6px 10px', fontSize: '0.85rem' }}
                    >
                      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                    </button>
                    <button 
                      onClick={() => navigate(`/room/${meeting.roomId}`)} 
                      className="btn-join-meeting"
                    >
                      Join
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Past Recordings Section (Full Width) */}
        <div className="recordings-section">
          <div className="panel-header">
            <h2 className="gradient-text" style={{ fontSize: '1.4rem' }}>Past Call Recordings</h2>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Stored on server</span>
          </div>

          {recordings.length === 0 ? (
            <div className="glass-panel" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '60px 0', marginTop: '20px' }}>
              No recorded calls saved yet. Start a recording inside any call to populate this list!
            </div>
          ) : (
            <div className="recordings-grid">
              {recordings.map((rec) => (
                <div key={rec._id} onClick={() => {
                  setActiveRecording(rec);
                  setIsPlayerOpen(true);
                }} className="recording-card glass-panel glass-panel-hover">
                  <div className="recording-play-overlay">
                    <div className="play-ring"><svg width="24" height="24" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></div>
                  </div>
                  <div>
                    <h4 className="recording-title-header">{rec.title}</h4>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Room: {rec.roomId}</span>
                  </div>
                  <div className="recording-info-row">
                    <span>⏱ {Math.round(rec.duration)}s</span>
                    <span>📂 {(rec.fileSize / (1024 * 1024)).toFixed(2)} MB</span>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    By {rec.recordedBy} on {new Date(rec.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* SCHEDULE MEETING MODAL */}
      {isScheduleOpen && (
        <div className="modal-overlay">
          <div className="modal-content-card glass-panel slide-up-in">
            <div className="modal-header">
              <h2 className="gradient-text">Schedule Secure Call</h2>
              <button onClick={() => setIsScheduleOpen(false)} className="modal-close">×</button>
            </div>
            
            <form onSubmit={handleScheduleSubmit}>
              <div className="form-group">
                <label className="form-label">Meeting Title</label>
                <input 
                  type="text" 
                  className="glass-input" 
                  placeholder="Marketing Synch" 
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
                  <label className="form-label">Duration (m)</label>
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

              {/* End-to-End Encryption Custom Feature Toggle */}
              <div className="glass-panel" style={{ padding: '16px', background: 'rgba(236, 72, 153, 0.04)', borderColor: 'rgba(236, 72, 153, 0.15)', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'between', alignItems: 'center' }}>
                  <div style={{ flex: 1 }}>
                    <h4 style={{ fontSize: '0.9rem', color: '#fbcfe8', fontWeight: 600 }}>End-to-End Encryption (P2P E2EE)</h4>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      Encrypt video frames with Insertable Streams via passcode.
                    </p>
                  </div>
                  <input 
                    type="checkbox" 
                    checked={isE2EE}
                    onChange={(e) => setIsE2EE(e.target.checked)}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                </div>
                
                {isE2EE && (
                  <div style={{ marginTop: '12px' }} className="slide-up-in">
                    <label className="form-label" style={{ color: 'var(--secondary)' }}>Set Shared E2EE Passcode</label>
                    <input 
                      type="password" 
                      className="glass-input" 
                      placeholder="Minimum 6 characters"
                      required={isE2EE}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      style={{ borderColor: 'rgba(236, 72, 153, 0.3)' }}
                    />
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setIsScheduleOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Create Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECORDING PLAYBACK MODAL */}
      {isPlayerOpen && activeRecording && (
        <div className="modal-overlay">
          <div className="modal-content-card glass-panel slide-up-in" style={{ maxWidth: '750px' }}>
            <div className="modal-header">
              <div>
                <h2 className="gradient-text">{activeRecording.title}</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Room Code: {activeRecording.roomId} • Recorded by {activeRecording.recordedBy}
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
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                File: {activeRecording.fileName} ({(activeRecording.fileSize / (1024 * 1024)).toFixed(2)} MB)
              </span>
              <a 
                href={`/api/recordings/stream/${activeRecording.fileName}`} 
                download={activeRecording.title + '.webm'}
                className="btn-primary" 
                style={{ padding: '8px 20px', fontSize: '0.85rem', textDecoration: 'none' }}
              >
                <div style={{display:'flex', alignItems:'center', gap:'6px'}}>Download Recording <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg></div>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
