import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { ToastContainer, useToast } from './Toast.jsx';
import {
  BrandMark,
  CalendarIcon,
  ClockIcon,
  HardDriveIcon,
  CopyIcon,
  CheckIcon,
  ArrowRightIcon,
  DownloadIcon,
  VideoIcon,
  LogInIcon,
  LogOutIcon,
  LockIcon,
  ShieldCheckIcon,
  UserIcon,
  KeyIcon,
  PlayIcon,
  RecordDotIcon,
  CloseIcon,
  SearchIcon,
  EyeIcon,
  EyeOffIcon,
  RefreshIcon
} from './Icons.jsx';

function CopyButton({ text, label = 'Copy', onCopied }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      if (onCopied) onCopied();
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`copy-btn ${copied ? 'copied' : ''}`}
      title="Copy to clipboard"
    >
      {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
}

function LiveClock() {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="live-clock" aria-label="Current time">
      <span className="clock-dot" />
      <span>{time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      <span style={{ color: 'var(--text-muted)' }}>
        {time.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
      </span>
    </div>
  );
}

const DURATION_OPTIONS = [
  { value: '15', label: '15m' },
  { value: '30', label: '30m' },
  { value: '45', label: '45m' },
  { value: '60', label: '1h' },
  { value: '90', label: '1.5h' }
];

export default function Dashboard() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const { toasts, addToast, dismissToast } = useToast();

  const [meetings, setMeetings] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [meetingSearch, setMeetingSearch] = useState('');
  const [meetingFilter, setMeetingFilter] = useState('all');
  const [recordingSearch, setRecordingSearch] = useState('');

  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [activeRecording, setActiveRecording] = useState(null);

  // Schedule form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [duration, setDuration] = useState('30');
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [isE2EE, setIsE2EE] = useState(false);
  const [isSubmittingSchedule, setIsSubmittingSchedule] = useState(false);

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
      console.error('Error fetching meetings:', e);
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
      console.error('Error fetching recordings:', e);
    }
  };

  const handleRefreshAll = async () => {
    setIsRefreshing(true);
    await Promise.all([fetchMeetings(), fetchRecordings()]);
    setTimeout(() => setIsRefreshing(false), 300);
    addToast('Workspace synced', 'info');
  };

  const makeInstantRoom = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyz';
    const part = () => Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    const code = `${part()}-${part()}-${part()}`;
    addToast(`Launching room ${code}...`, 'info');
    setTimeout(() => navigate(`/room/${code}`), 300);
  };

  const generateRandomPasscode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const generated = Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    setPasscode(generated);
    setShowPasscode(true);
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmittingSchedule(true);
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
          duration: parseInt(duration, 10),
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
        setShowPasscode(false);
        setIsE2EE(false);
        fetchMeetings();
        addToast('Meeting scheduled successfully', 'success');
      } else {
        const data = await res.json();
        addToast(data.message || 'Failed to schedule meeting', 'error');
      }
    } catch (error) {
      console.error('Schedule error:', error);
      addToast('Network error scheduling meeting', 'error');
    } finally {
      setIsSubmittingSchedule(false);
    }
  };

  const downloadCalendarInvite = (meeting) => {
    const dateObj = new Date(meeting.dateTime);
    const formatToICSDate = (date) => date.toISOString().replace(/-|:|\.\d\d\d/g, '');
    const start = formatToICSDate(dateObj);
    const end = formatToICSDate(new Date(dateObj.getTime() + meeting.duration * 60000));
    const roomUrl = `${window.location.origin}/room/${meeting.roomId}`;

    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Convo//Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:REQUEST',
      'BEGIN:VEVENT',
      `UID:${meeting._id}@convo.app`,
      `DTSTAMP:${formatToICSDate(new Date())}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${meeting.title}`,
      `DESCRIPTION:Join Convo Secure Call: ${roomUrl}\\n\\n${meeting.description || ''}\\n\\n${meeting.passcode ? 'End-to-End Encrypted Passcode: ' + meeting.passcode : ''}`,
      `LOCATION:Convo Web Conference (${roomUrl})`,
      `URL:${roomUrl}`,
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
    URL.revokeObjectURL(url);
    addToast('Calendar invite downloaded', 'success');
  };

  const detectedRoomCode = useMemo(() => {
    const match = roomUrlInput.trim().match(/([a-z]{3}-[a-z]{3}-[a-z]{3})/);
    return match ? match[1] : null;
  }, [roomUrlInput]);

  const handleJoinByUrl = (e) => {
    e.preventDefault();
    if (!roomUrlInput.trim()) {
      addToast('Enter a room code or invite link', 'error');
      return;
    }
    const roomId = detectedRoomCode || roomUrlInput.trim();
    navigate(`/room/${roomId}`);
  };

  const filteredMeetings = useMemo(() => {
    const now = Date.now();
    return meetings.filter((m) => {
      const matchesSearch =
        !meetingSearch.trim() ||
        m.title.toLowerCase().includes(meetingSearch.toLowerCase()) ||
        m.roomId.toLowerCase().includes(meetingSearch.toLowerCase());
      const meetingEnd = new Date(m.dateTime).getTime() + (m.duration || 30) * 60000;
      const isUpcoming = meetingEnd >= now;
      if (meetingFilter === 'upcoming' && !isUpcoming) return false;
      return matchesSearch;
    });
  }, [meetings, meetingSearch, meetingFilter]);

  const filteredRecordings = useMemo(() => {
    if (!recordingSearch.trim()) return recordings;
    const q = recordingSearch.toLowerCase();
    return recordings.filter(
      (rec) =>
        rec.title.toLowerCase().includes(q) ||
        rec.roomId.toLowerCase().includes(q) ||
        (rec.recordedBy || '').toLowerCase().includes(q)
    );
  }, [recordings, recordingSearch]);

  const upcomingCount = useMemo(() => {
    const now = Date.now();
    return meetings.filter((m) => new Date(m.dateTime).getTime() + (m.duration || 30) * 60000 >= now).length;
  }, [meetings]);

  return (
    <div className="dashboard-container slide-up-in">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Navigation */}
      <header className="nav-bar glass-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <div className="nav-logo">
            <BrandMark size={28} />
            <span className="gradient-text">Convo</span>
          </div>
          <LiveClock />
        </div>

        <div className="user-profile-widget">
          <button
            type="button"
            onClick={handleRefreshAll}
            className="btn-secondary"
            style={{ padding: '7px 11px' }}
            title="Sync meetings and recordings"
            aria-label="Sync meetings and recordings"
          >
            <RefreshIcon
              size={15}
              style={isRefreshing ? { animation: 'spin-slow 0.6s linear infinite' } : undefined}
            />
          </button>

          <span className="avatar-circle">
            {(user?.username || 'U').substring(0, 1).toUpperCase()}
          </span>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 600, lineHeight: 1.2 }}>{user?.username}</span>
            <span className="user-role-tag">
              {user?.isGuest ? <UserIcon size={11} /> : <KeyIcon size={11} />}
              {user?.isGuest ? 'Guest Session' : 'Host Account'}
            </span>
          </div>
          <button
            id="sign-out-btn"
            type="button"
            onClick={logout}
            className="btn-secondary"
            style={{ padding: '7px 13px', fontSize: '0.8rem', marginLeft: '4px' }}
          >
            <LogOutIcon size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Stat Cards */}
      <div className="stat-cards-row">
        <div className="stat-card glass-panel">
          <div className="stat-icon purple">
            <CalendarIcon size={21} />
          </div>
          <div>
            <div className="stat-value">{meetings.length}</div>
            <div className="stat-label">Scheduled Calls ({upcomingCount} upcoming)</div>
          </div>
        </div>
        <div className="stat-card glass-panel">
          <div className="stat-icon cyan">
            <RecordDotIcon size={21} />
          </div>
          <div>
            <div className="stat-value">{recordings.length}</div>
            <div className="stat-label">Saved Recordings</div>
          </div>
        </div>
        <div className="stat-card glass-panel">
          <div className="stat-icon green">
            <ShieldCheckIcon size={21} />
          </div>
          <div>
            <div className="stat-value">WebRTC</div>
            <div className="stat-label">P2P SRTP &amp; Optional E2EE</div>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="dash-grid">
        {/* Left Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="dash-main-card glass-panel">
            <h1 className="gradient-text" style={{ fontSize: '1.85rem', marginBottom: '8px' }}>
              Meetings, Recording &amp; E2EE
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: '520px' }}>
              Start direct peer-to-peer video conferences with optional frame-level encryption, screen sharing, and session recording.
            </p>
          </div>

          <div className="dash-actions-panel">
            <button
              id="instant-meeting-btn"
              type="button"
              onClick={makeInstantRoom}
              className="action-btn-card"
            >
              <div className="action-icon">
                <VideoIcon size={22} />
              </div>
              <h3 className="action-title">Instant Meeting</h3>
              <p className="action-desc">Create a private peer-to-peer room immediately and share the invite link.</p>
            </button>

            <button
              id="schedule-meeting-btn"
              type="button"
              onClick={() => setIsScheduleOpen(true)}
              className="action-btn-card"
            >
              <div className="action-icon secondary">
                <CalendarIcon size={22} />
              </div>
              <h3 className="action-title">Schedule Room</h3>
              <p className="action-desc">Plan a call with custom duration, E2EE passcode, and calendar invite export.</p>
            </button>
          </div>

          <div className="glass-panel" style={{ padding: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <LogInIcon size={18} />
                Join Existing Meeting
              </h3>
              {detectedRoomCode && (
                <span className="badge-e2ee" style={{ color: 'var(--primary-light)', borderColor: 'var(--border-accent)', background: 'var(--primary-glow)' }}>
                  Room: {detectedRoomCode}
                </span>
              )}
            </div>
            <form onSubmit={handleJoinByUrl} style={{ display: 'flex', gap: '10px' }}>
              <input
                id="join-room-input"
                type="text"
                className="glass-input"
                placeholder="Enter room code or link"
                value={roomUrlInput}
                onChange={(e) => setRoomUrlInput(e.target.value)}
              />
              <button
                id="join-room-btn"
                type="submit"
                className="btn-primary"
                style={{ whiteSpace: 'nowrap', padding: '11px 22px' }}
              >
                <span>Join</span>
                <ArrowRightIcon size={15} />
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Scheduled Calls */}
        <div className="sidebar-panel glass-panel">
          <div className="panel-header">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.05rem' }}>
              <CalendarIcon size={18} style={{ color: 'var(--primary-light)' }} />
              Scheduled Calls
            </h3>
            <div className="filter-pills" role="group" aria-label="Filter meetings">
              <button
                type="button"
                className={`filter-pill ${meetingFilter === 'all' ? 'active' : ''}`}
                onClick={() => setMeetingFilter('all')}
              >
                All ({meetings.length})
              </button>
              <button
                type="button"
                className={`filter-pill ${meetingFilter === 'upcoming' ? 'active' : ''}`}
                onClick={() => setMeetingFilter('upcoming')}
              >
                Upcoming ({upcomingCount})
              </button>
            </div>
          </div>

          {meetings.length > 0 && (
            <div className="search-input-wrap">
              <span className="search-icon"><SearchIcon size={14} /></span>
              <input
                type="text"
                className="glass-input"
                placeholder="Filter by title or room ID..."
                value={meetingSearch}
                onChange={(e) => setMeetingSearch(e.target.value)}
              />
            </div>
          )}

          <div className="meeting-list-container">
            {filteredMeetings.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <CalendarIcon size={24} />
                </div>
                <span className="empty-state-title">
                  {meetings.length === 0 ? 'No scheduled calls' : 'No matching calls'}
                </span>
                <span className="empty-state-desc">
                  {meetings.length === 0
                    ? 'Schedule a meeting to see it here with one-click invite export.'
                    : 'Try adjusting your search query or filter.'}
                </span>
              </div>
            ) : (
              filteredMeetings.map((meeting) => {
                const isUpcoming = new Date(meeting.dateTime).getTime() + (meeting.duration || 30) * 60000 >= Date.now();
                return (
                  <div key={meeting._id} className="meeting-item-card">
                    <div className="meeting-meta">
                      <div className="meeting-title-row">
                        <span className="meeting-title-item">{meeting.title}</span>
                        <span className={`status-pill ${isUpcoming ? 'upcoming' : 'past'}`}>
                          {isUpcoming ? 'Upcoming' : 'Past'}
                        </span>
                      </div>
                      <span className="meeting-time-item">
                        <ClockIcon size={12} />
                        {new Date(meeting.dateTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} ({meeting.duration}m)
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '3px', flexWrap: 'wrap' }}>
                        {meeting.passcode && (
                          <span className="badge-e2ee">
                            <LockIcon size={11} />
                            E2EE
                          </span>
                        )}
                        <CopyButton
                          text={`${window.location.origin}/room/${meeting.roomId}`}
                          label="Copy Link"
                          onCopied={() => addToast('Invite link copied', 'success')}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => downloadCalendarInvite(meeting)}
                        className="btn-secondary"
                        title="Download .ics Calendar Invite"
                        aria-label="Download calendar invite"
                        style={{ padding: '7px 10px' }}
                      >
                        <DownloadIcon size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/room/${meeting.roomId}`)}
                        className="btn-join-meeting"
                      >
                        <span>Join</span>
                        <ArrowRightIcon size={13} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Recordings Section */}
        <div className="recordings-section">
          <div className="panel-header">
            <h2 style={{ fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <RecordDotIcon size={20} style={{ color: 'var(--accent-light)' }} />
              Call Recordings
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {recordings.length > 0 && (
                <div className="search-input-wrap" style={{ width: '230px' }}>
                  <span className="search-icon"><SearchIcon size={14} /></span>
                  <input
                    type="text"
                    className="glass-input"
                    placeholder="Search recordings..."
                    value={recordingSearch}
                    onChange={(e) => setRecordingSearch(e.target.value)}
                  />
                </div>
              )}
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {filteredRecordings.length} of {recordings.length}
              </span>
            </div>
          </div>

          {filteredRecordings.length === 0 ? (
            <div className="glass-panel" style={{ marginTop: '14px' }}>
              <div className="empty-state">
                <div className="empty-state-icon">
                  <RecordDotIcon size={24} />
                </div>
                <span className="empty-state-title">
                  {recordings.length === 0 ? 'No recordings yet' : 'No matching recordings'}
                </span>
                <span className="empty-state-desc">
                  {recordings.length === 0
                    ? 'Record any meeting session from the call controls to review and download it here.'
                    : 'No recordings matched your search.'}
                </span>
              </div>
            </div>
          ) : (
            <div className="recordings-grid">
              {filteredRecordings.map((rec) => (
                <div
                  key={rec._id}
                  onClick={() => {
                    setActiveRecording(rec);
                    setIsPlayerOpen(true);
                  }}
                  className="recording-card glass-panel glass-panel-hover"
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveRecording(rec);
                      setIsPlayerOpen(true);
                    }
                  }}
                >
                  <div className="recording-play-overlay">
                    <div className="play-ring">
                      <PlayIcon size={18} />
                    </div>
                  </div>
                  <div>
                    <h4 className="recording-title-header">{rec.title}</h4>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                      <span>Room: {rec.roomId}</span>
                      <CopyButton text={rec.roomId} label="Copy ID" />
                    </span>
                  </div>
                  <div className="recording-info-row">
                    <span className="recording-meta-chip">
                      <ClockIcon size={13} />
                      {Math.round(rec.duration)}s
                    </span>
                    <span className="recording-meta-chip">
                      <HardDriveIcon size={13} />
                      {(rec.fileSize / (1024 * 1024)).toFixed(2)} MB
                    </span>
                  </div>
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                    Recorded by {rec.recordedBy} on {new Date(rec.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Schedule Modal */}
      {isScheduleOpen && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsScheduleOpen(false);
          }}
        >
          <div className="modal-content-card glass-panel slide-up-in" role="dialog" aria-modal="true" aria-labelledby="schedule-modal-title">
            <div className="modal-header">
              <div>
                <h2 id="schedule-modal-title" style={{ fontSize: '1.35rem' }}>Schedule Secure Call</h2>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  Configure meeting details and optional end-to-end encryption.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsScheduleOpen(false)}
                className="modal-close"
                aria-label="Close modal"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <form onSubmit={handleScheduleSubmit}>
              <div className="form-group">
                <label htmlFor="schedule-title-input" className="form-label">Meeting Title</label>
                <input
                  id="schedule-title-input"
                  type="text"
                  className="glass-input"
                  placeholder="Enter meeting title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="schedule-desc-input" className="form-label">Agenda / Description (Optional)</label>
                <textarea
                  id="schedule-desc-input"
                  className="glass-input"
                  placeholder="Add meeting description"
                  style={{ minHeight: '76px', resize: 'vertical' }}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="schedule-datetime-input" className="form-label">Date &amp; Time</label>
                <input
                  id="schedule-datetime-input"
                  type="datetime-local"
                  className="glass-input"
                  required
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                />
              </div>

              <div className="form-group">
                <span className="form-label">Duration</span>
                <div className="duration-pills" role="group" aria-label="Meeting duration">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`duration-pill ${duration === opt.value ? 'active' : ''}`}
                      onClick={() => setDuration(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className="glass-panel"
                style={{
                  padding: '14px 16px',
                  background: '#f8fafc',
                  borderColor: isE2EE ? '#93c5fd' : 'var(--border-subtle)',
                  marginBottom: '22px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                  <div style={{ flex: 1 }}>
                    <h4 style={{ fontSize: '0.88rem', color: 'var(--accent-light)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <LockIcon size={15} />
                      End-to-End Encryption (E2EE)
                    </h4>
                    <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Encrypt media frames client-side using Insertable Streams
                    </p>
                  </div>
                  <label className="toggle-switch" aria-label="Toggle End-to-End Encryption">
                    <input
                      type="checkbox"
                      checked={isE2EE}
                      onChange={(e) => setIsE2EE(e.target.checked)}
                    />
                    <span className="toggle-slider" />
                  </label>
                </div>

                {isE2EE && (
                  <div style={{ marginTop: '12px' }}>
                    <div className="form-label" style={{ color: 'var(--accent-light)' }}>
                      <span>Shared E2EE Passcode</span>
                      <button
                        type="button"
                        onClick={generateRandomPasscode}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--accent-light)',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          textDecoration: 'underline'
                        }}
                      >
                        Generate Strong Passcode
                      </button>
                    </div>
                    <div className="input-action-wrap">
                      <input
                        type={showPasscode ? 'text' : 'password'}
                        className="glass-input"
                        placeholder="Minimum 6 characters"
                        required={isE2EE}
                        minLength={6}
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        style={{ borderColor: '#93c5fd' }}
                      />
                      <button
                        type="button"
                        className="input-action-btn"
                        onClick={() => setShowPasscode((v) => !v)}
                        aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                      >
                        {showPasscode ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setIsScheduleOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button id="create-event-btn" type="submit" className="btn-primary" disabled={isSubmittingSchedule}>
                  {isSubmittingSchedule ? 'Scheduling...' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recording Playback Modal */}
      {isPlayerOpen && activeRecording && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setActiveRecording(null);
              setIsPlayerOpen(false);
            }
          }}
        >
          <div className="modal-content-card glass-panel slide-up-in" style={{ maxWidth: '760px' }} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: '1.25rem' }}>{activeRecording.title}</h2>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                  <span>Room: {activeRecording.roomId} | Recorded by {activeRecording.recordedBy}</span>
                  <CopyButton text={activeRecording.roomId} label="Copy ID" />
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveRecording(null);
                  setIsPlayerOpen(false);
                }}
                className="modal-close"
                aria-label="Close playback"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="custom-video-player">
              <video
                src={`/api/recordings/stream/${activeRecording.fileName}`}
                controls
                autoPlay
                playsInline
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '18px', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {activeRecording.fileName} ({(activeRecording.fileSize / (1024 * 1024)).toFixed(2)} MB)
              </span>
              <a
                href={`/api/recordings/stream/${activeRecording.fileName}`}
                download={`${activeRecording.title}.webm`}
                className="btn-primary"
                style={{ padding: '9px 18px', fontSize: '0.84rem', textDecoration: 'none' }}
              >
                <span>Download Recording</span>
                <DownloadIcon size={15} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
