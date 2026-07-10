import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useWebRTC } from '../hooks/useWebRTC.js';
import { mixAudioStreams } from '../utils/audioMixer.js';

// ── Toast System ──
function ToastContainer({ toasts }) {
  return (
    <div className="toast-container">
      {toasts.map(t => (
        <div key={t.id} className={`toast ${t.type} ${t.exiting ? 'toast-exit' : ''}`}>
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
      setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 300);
    }, 3500);
  }, []);
  return { toasts, addToast };
}

// ── Emoji Reactions ──
const EMOJI_LIST = ['👍', '❤️', '😂', '👏', '🎉', '🔥'];

function EmojiReactions({ onReact }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div style={{ position: 'relative' }}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="control-btn"
        title="Send Reaction"
        style={{ fontSize: '1.1rem' }}
      >
        😊
      </button>
      {isOpen && (
        <div className="emoji-reaction-container" style={{ position: 'absolute', bottom: '60px', left: '50%', transform: 'translateX(-50%)' }}>
          {EMOJI_LIST.map(emoji => (
            <button 
              key={emoji} 
              className="emoji-btn"
              onClick={() => { onReact(emoji); setIsOpen(false); }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MeetingRoom() {
  const { roomId } = useParams();
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const { toasts, addToast } = useToast();

  // Room verification & E2EE
  const [roomVerified, setRoomVerified] = useState(false);
  const [meetingDetails, setMeetingDetails] = useState(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [activePasscode, setActivePasscode] = useState('');
  const [needsPasscodeEntry, setNeedsPasscodeEntry] = useState(false);

  // Chat
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const chatEndRef = useRef(null);

  // Recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [showRecordingSaveModal, setShowRecordingSaveModal] = useState(false);
  const [recordingTitle, setRecordingTitle] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const mixerCleanupRef = useRef(null);
  const recordingMimeTypeRef = useRef('video/webm');

  // VAD
  const [speakingPeers, setSpeakingPeers] = useState(new Set());
  const audioContextRef = useRef(null);
  const analysersRef = useRef(new Map());
  const vadIntervalRef = useRef(null);

  // Floating emojis
  const [floatingEmojis, setFloatingEmojis] = useState([]);

  // 1. Verify Room
  useEffect(() => {
    const verifyRoom = async () => {
      try {
        const res = await fetch(`/api/meetings/verify/${roomId}`);
        if (!res.ok) {
          addToast('Invalid Room ID format', 'error');
          navigate('/');
          return;
        }

        const data = await res.json();
        setMeetingDetails(data);

        if (data.isEncrypted) {
          setNeedsPasscodeEntry(true);
        } else {
          setRoomVerified(true);
        }
      } catch (e) {
        console.error("Room verification failed:", e);
        navigate('/');
      }
    };

    verifyRoom();
  }, [roomId, navigate]);

  // 2. WebRTC
  const webrtc = useWebRTC(
    roomVerified ? roomId : null,
    user,
    activePasscode
  );

  const {
    localStream,
    peers,
    peerStreams,
    socket,
    isMicEnabled,
    isCamEnabled,
    isScreenSharing,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    leaveRoom
  } = webrtc;

  // Socket chat events
  useEffect(() => {
    if (!socket) return;

    socket.on('chat-history', (history) => {
      setChatMessages(history);
    });

    socket.on('chat-message', (newMessage) => {
      setChatMessages(prev => [...prev, newMessage]);
    });

    return () => {
      socket.off('chat-history');
      socket.off('chat-message');
    };
  }, [socket]);

  // Scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handlePasscodeSubmit = (e) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    setActivePasscode(passcodeInput.trim());
    setNeedsPasscodeEntry(false);
    setRoomVerified(true);
  };

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !socket) return;
    socket.emit('chat-message', chatInput.trim());
    setChatInput('');
  };

  // VAD: AudioContext
  useEffect(() => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioContextRef.current = new AudioContextClass();
    }
    return () => {
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close();
      }
    };
  }, []);

  // VAD: Attach analysers
  useEffect(() => {
    if (!audioContextRef.current) return;
    const ctx = audioContextRef.current;

    const attachAnalyser = (id, stream) => {
      if (!stream || stream.getAudioTracks().length === 0) return;
      if (analysersRef.current.has(id)) return;
      try {
        const source = ctx.createMediaStreamSource(new MediaStream([stream.getAudioTracks()[0]]));
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.4;
        source.connect(analyser);
        analysersRef.current.set(id, analyser);
      } catch (e) {
        console.warn('VAD attach error:', e);
      }
    };

    if (localStream) attachAnalyser('local', localStream);
    peers.forEach(p => {
      const stream = peerStreams.get(p.socketId);
      if (stream) attachAnalyser(p.socketId, stream);
    });

    // Cleanup old
    const currentIds = new Set(['local', ...peers.map(p => p.socketId)]);
    for (const [id] of analysersRef.current.entries()) {
      if (!currentIds.has(id)) {
        analysersRef.current.get(id).disconnect();
        analysersRef.current.delete(id);
      }
    }
  }, [localStream, peers, peerStreams]);

  // VAD: Polling
  useEffect(() => {
    vadIntervalRef.current = setInterval(() => {
      setSpeakingPeers(prev => {
        const next = new Set();
        for (const [id, analyser] of analysersRef.current.entries()) {
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          if (avg > 15) next.add(id);
        }
        if (prev.size !== next.size || [...prev].some(id => !next.has(id))) return next;
        return prev;
      });
    }, 100);
    return () => clearInterval(vadIntervalRef.current);
  }, []);

  // 3. Recording
  const startRecordingCall = async () => {
    try {
      recordedChunksRef.current = [];
      setRecordingDuration(0);

      const videoRecordStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: false
      });

      const mixedAudioInfo = mixAudioStreams(localStream, peerStreams);
      let recordingStreamTracks = [];
      const videoTrack = videoRecordStream.getVideoTracks()[0];
      recordingStreamTracks.push(videoTrack);

      if (mixedAudioInfo && mixedAudioInfo.mixedStream) {
        const audioTrack = mixedAudioInfo.mixedStream.getAudioTracks()[0];
        recordingStreamTracks.push(audioTrack);
        mixerCleanupRef.current = mixedAudioInfo.close;
      }

      const compositeStream = new MediaStream(recordingStreamTracks);
      let mimeType = 'video/webm;codecs=vp8,opus';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'video/webm';
        if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/mp4';
      }
      recordingMimeTypeRef.current = mimeType;

      const recorder = new MediaRecorder(compositeStream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) recordedChunksRef.current.push(event.data);
      };

      videoTrack.onended = () => stopRecordingCallDirectly();

      recorder.onstop = () => {
        clearInterval(recordingTimerRef.current);
        videoRecordStream.getTracks().forEach(track => track.stop());
        if (mixerCleanupRef.current) { mixerCleanupRef.current(); mixerCleanupRef.current = null; }
        setRecordingTitle(`${meetingDetails?.title || 'Convo Call'} - ${new Date().toLocaleDateString()}`);
        setShowRecordingSaveModal(true);
      };

      recorder.start(1000);
      setIsRecording(true);
      addToast('Recording started', 'info');

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);

    } catch (error) {
      console.error("Recording start failed:", error);
      addToast('Failed to start recording', 'error');
    }
  };

  const stopRecordingCallDirectly = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  // 4. Upload Recording
  const handleSaveRecording = async (e) => {
    e.preventDefault();
    if (!recordingTitle.trim() || recordedChunksRef.current.length === 0) return;

    setIsUploading(true);
    try {
      const mimeType = recordingMimeTypeRef.current || 'video/webm';
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const recordingBlob = new Blob(recordedChunksRef.current, { type: mimeType });
      const recordingFile = new File([recordingBlob], `${roomId}-rec.${ext}`, { type: mimeType });

      const formData = new FormData();
      formData.append('recording', recordingFile);
      formData.append('roomId', roomId);
      formData.append('title', recordingTitle.trim());
      formData.append('duration', recordingDuration.toString());

      const res = await fetch('/api/recordings/upload', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });

      if (res.ok) {
        addToast('Recording saved! Check your dashboard.', 'success');
        setShowRecordingSaveModal(false);
      } else {
        const errorData = await res.json();
        addToast(errorData.message || 'Upload failed', 'error');
      }
    } catch (e) {
      console.error("Error saving recording:", e);
      addToast('Error saving recording file', 'error');
    } finally {
      setIsUploading(false);
      recordedChunksRef.current = [];
    }
  };

  const handleLeave = () => {
    leaveRoom();
    navigate('/');
  };

  // Emoji reaction
  const handleEmojiReact = (emoji) => {
    const id = Date.now();
    const xPos = 30 + Math.random() * 40; // 30-70% from left
    setFloatingEmojis(prev => [...prev, { id, emoji, x: xPos }]);
    setTimeout(() => {
      setFloatingEmojis(prev => prev.filter(e => e.id !== id));
    }, 2500);
  };

  const totalParticipants = peers.length + 1;
  const gridClass = `grid-${totalParticipants <= 4 ? totalParticipants : 4}`;

  // Format recording duration
  const formatDuration = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="room-container">
      <ToastContainer toasts={toasts} />

      {/* Floating Emojis */}
      {floatingEmojis.map(e => (
        <div key={e.id} className="floating-emoji" style={{ left: `${e.x}%`, bottom: '100px' }}>
          {e.emoji}
        </div>
      ))}

      {/* E2EE Passcode Dialog */}
      {needsPasscodeEntry && (
        <div className="modal-overlay">
          <div className="modal-content-card glass-panel slide-up-in">
            <div className="modal-header">
              <h2 className="gradient-text" style={{display:'flex', alignItems:'center', gap:'8px'}}>
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                Encrypted Conference
              </h2>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '20px', lineHeight: 1.6 }}>
              This conference is secured with peer-to-peer E2EE. Enter the shared passcode to decrypt media streams.
            </p>
            <form onSubmit={handlePasscodeSubmit}>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--accent-light)' }}>Shared E2EE Passcode</label>
                <input 
                  id="passcode-input"
                  type="password" 
                  className="glass-input" 
                  placeholder="Enter shared passcode"
                  required
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  style={{ borderColor: 'rgba(6, 182, 212, 0.3)' }}
                />
              </div>
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => navigate('/')} className="btn-secondary">
                  Back
                </button>
                <button id="unlock-call-btn" type="submit" className="btn-primary" style={{ background: 'linear-gradient(135deg, var(--accent) 0%, #0e7490 100%)', boxShadow: '0 4px 15px rgba(6, 182, 212, 0.3)' }}>
                  Unlock Call
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Active Call */}
      {roomVerified && (
        <>
          {/* Header */}
          <div className="room-header">
            <div className="room-title-info">
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{meetingDetails?.title || 'Conference'}</h3>
              <span className="room-badge">
                <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101"/></svg>
                {roomId}
              </span>
              {meetingDetails?.isEncrypted ? (
                <span className="room-badge encrypted" title={`Passcode: ${activePasscode}`}>
                  <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                  E2EE
                </span>
              ) : (
                <span className="room-badge" style={{ background: 'rgba(16, 185, 129, 0.08)', borderColor: 'rgba(16, 185, 129, 0.2)', color: 'var(--success)' }}>
                  <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>
                  SRTP
                </span>
              )}
              <span className="participant-count">
                <span className="dot" />
                {totalParticipants} participant{totalParticipants !== 1 ? 's' : ''}
              </span>
            </div>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {isRecording && (
                <div className="glass-panel" style={{ padding: '5px 14px', background: 'rgba(239, 68, 68, 0.08)', borderColor: 'rgba(239, 68, 68, 0.2)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="recording-pulse">●</span>
                  <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--danger)', fontFamily: 'monospace' }}>
                    REC {formatDuration(recordingDuration)}
                  </span>
                </div>
              )}
              <button id="toggle-chat-btn" onClick={() => setIsChatOpen(!isChatOpen)} className="btn-secondary" style={{ padding: '7px 14px', fontSize: '0.82rem', display:'flex', alignItems:'center', gap:'6px' }}>
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
                Chat
                {chatMessages.length > 0 && (
                  <span style={{ background: 'var(--primary)', color: '#fff', borderRadius: 'var(--radius-full)', padding: '0 6px', fontSize: '0.7rem', fontWeight: 700 }}>
                    {chatMessages.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="room-workspace">
            {/* Video Grid — FIXED: Removed nested video-grid-container */}
            <div className={`video-grid-container ${gridClass}`}>
              
              {/* Local Video */}
              <div className={`video-card ${speakingPeers.has('local') && isMicEnabled ? 'speaking-glow' : ''}`}>
                {isCamEnabled && localStream ? (
                  <video 
                    ref={(el) => { if (el) el.srcObject = localStream; }} 
                    autoPlay 
                    playsInline 
                    muted 
                  />
                ) : (
                  <div className="avatar-placeholder">
                    <div className={`circle ${speakingPeers.has('local') && isMicEnabled ? 'speaking-glow' : ''}`}>
                      {(user?.username || 'H').substring(0, 1).toUpperCase()}
                    </div>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Camera Disabled</span>
                  </div>
                )}
                <div className="video-overlay-details">
                  <span>You ({user?.username})</span>
                  {!isMicEnabled && <span className="mic-indicator-muted" style={{display:'flex', alignItems:'center', gap:'3px'}}>
                    <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg>
                    Muted
                  </span>}
                  {isScreenSharing && <span style={{ color: 'var(--accent-light)', display:'flex', alignItems:'center', gap:'3px' }}>
                    <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                    Sharing
                  </span>}
                </div>
              </div>

              {/* Remote Peers */}
              {peers.map((peer) => {
                const peerStream = peerStreams.get(peer.socketId);
                return (
                  <div key={peer.socketId} className={`video-card ${speakingPeers.has(peer.socketId) && peer.audioEnabled ? 'speaking-glow' : ''}`}>
                    {peer.videoEnabled && peerStream ? (
                      <video 
                        ref={(el) => { if (el) el.srcObject = peerStream; }} 
                        autoPlay 
                        playsInline 
                      />
                    ) : (
                      <div className="avatar-placeholder">
                        <div className={`circle ${speakingPeers.has(peer.socketId) && peer.audioEnabled ? 'speaking-glow' : ''}`}>
                          {peer.username.substring(0, 1).toUpperCase()}
                        </div>
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Camera Off</span>
                      </div>
                    )}
                    <div className="video-overlay-details">
                      <span>{peer.username}</span>
                      {!peer.audioEnabled && <span className="mic-indicator-muted" style={{display:'flex', alignItems:'center', gap:'3px'}}>
                        <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg>
                        Muted
                      </span>}
                      {peer.screenEnabled && <span style={{ color: 'var(--accent-light)', display:'flex', alignItems:'center', gap:'3px' }}>
                        <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                        Sharing
                      </span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Chat Sidebar */}
            {isChatOpen && (
              <div className="chat-drawer">
                <div className="chat-header">
                  <h3 style={{display:'flex', alignItems:'center', gap:'8px', fontSize: '1rem'}}>
                    <svg width="18" height="18" fill="none" stroke="var(--primary-light)" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
                    Meeting Chat
                  </h3>
                  <button onClick={() => setIsChatOpen(false)} className="modal-close" style={{ width: '28px', height: '28px', fontSize: '1rem' }}>×</button>
                </div>
                
                <div className="chat-messages-scroll">
                  {chatMessages.length === 0 ? (
                    <div className="empty-state" style={{ padding: '32px 16px' }}>
                      <div className="empty-state-icon" style={{ width: '48px', height: '48px' }}>
                        <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
                      </div>
                      <span className="empty-state-title" style={{ fontSize: '0.88rem' }}>No messages yet</span>
                      <span className="empty-state-desc" style={{ fontSize: '0.78rem' }}>Send a message to get started</span>
                    </div>
                  ) : (
                    chatMessages.map((msg, index) => {
                      const isSelf = msg.senderId === user.id;
                      return (
                        <div key={msg._id || index} className={`chat-bubble-card ${isSelf ? 'self' : ''}`}>
                          <div className="bubble-meta">
                            <span>{msg.senderName}</span>
                            <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <div>{msg.message}</div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form onSubmit={handleSendChat} className="chat-composer-bar">
                  <input 
                    id="chat-input"
                    type="text" 
                    className="glass-input" 
                    placeholder="Type a message..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    style={{ padding: '10px 14px' }}
                  />
                  <button id="send-chat-btn" type="submit" className="btn-primary" style={{ padding: '10px 16px', display:'flex', alignItems:'center', justifyContent:'center' }}>
                    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Control Bar */}
          <div className="control-bar">
            <button 
              id="toggle-mic-btn"
              onClick={toggleMic} 
              className={`control-btn ${isMicEnabled ? '' : 'muted'}`}
              title={isMicEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            >
              {isMicEnabled ? (
                <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg>
              ) : (
                <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/><line x1="2" y1="2" x2="22" y2="22" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
              )}
            </button>

            <button 
              id="toggle-cam-btn"
              onClick={toggleCam} 
              className={`control-btn ${isCamEnabled ? '' : 'muted'}`}
              title={isCamEnabled ? 'Disable Camera' : 'Enable Camera'}
            >
              {isCamEnabled ? (
                <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
              ) : (
                <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/><line x1="2" y1="2" x2="22" y2="22" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
              )}
            </button>

            <button 
              id="toggle-screen-btn"
              onClick={toggleScreenShare} 
              className={`control-btn ${isScreenSharing ? 'active' : ''}`}
              title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
            >
              <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
            </button>

            <button 
              id="toggle-recording-btn"
              onClick={isRecording ? stopRecordingCallDirectly : startRecordingCall} 
              className={`control-btn ${isRecording ? 'active recording' : ''}`}
              title={isRecording ? 'Stop Recording' : 'Record Session'}
            >
              <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>
            </button>

            <EmojiReactions onReact={handleEmojiReact} />

            <div style={{ width: '1px', height: '30px', background: 'var(--border-light)', margin: '0 4px' }} />

            <button id="leave-call-btn" onClick={handleLeave} className="btn-leave-meeting">
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
              Leave
            </button>
          </div>
        </>
      )}

      {/* Save Recording Modal */}
      {showRecordingSaveModal && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !isUploading) { setShowRecordingSaveModal(false); recordedChunksRef.current = []; }}}>
          <div className="modal-content-card glass-panel slide-up-in">
            <div className="modal-header">
              <h2 className="gradient-text">Save Recording</h2>
            </div>
            
            <form onSubmit={handleSaveRecording}>
              <div className="form-group">
                <label className="form-label">Recording Title</label>
                <input 
                  id="recording-title-input"
                  type="text" 
                  className="glass-input" 
                  required
                  value={recordingTitle}
                  onChange={(e) => setRecordingTitle(e.target.value)}
                />
              </div>

              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: 1.6 }}>
                Duration: <strong style={{ color: 'var(--primary-light)' }}>{formatDuration(recordingDuration)}</strong>
                <br />
                The session will be uploaded and available for all participants to play back from the dashboard.
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button 
                  type="button" 
                  onClick={() => { setShowRecordingSaveModal(false); recordedChunksRef.current = []; }} 
                  className="btn-secondary"
                  disabled={isUploading}
                >
                  Discard
                </button>
                <button 
                  id="save-recording-btn"
                  type="submit" 
                  className="btn-primary"
                  disabled={isUploading}
                  style={{display:'flex', alignItems:'center', gap:'6px'}}
                >
                  {isUploading ? 'Uploading...' : (
                    <>
                      Save & Upload
                      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
