import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useWebRTC } from '../hooks/useWebRTC.js';
import { mixAudioStreams } from '../utils/audioMixer.js';

export default function MeetingRoom() {
  const { roomId } = useParams();
  const { user, token } = useAuth();
  const navigate = useNavigate();

  // Verification & E2EE passcode states
  const [roomVerified, setRoomVerified] = useState(false);
  const [meetingDetails, setMeetingDetails] = useState(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [activePasscode, setActivePasscode] = useState('');
  const [needsPasscodeEntry, setNeedsPasscodeEntry] = useState(false);

  // Chat states
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const chatEndRef = useRef(null);

  // AuraRecorder States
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

  // VAD States
  const [speakingPeers, setSpeakingPeers] = useState(new Set());
  const audioContextRef = useRef(null);
  const analysersRef = useRef(new Map());
  const vadIntervalRef = useRef(null);

  // 1. VERIFY ROOM IN BACKEND
  useEffect(() => {
    const verifyRoom = async () => {
      try {
        const res = await fetch(`/api/meetings/verify/${roomId}`);
        if (!res.ok) {
          alert("Invalid Room ID. Must be like xxx-xxx-xxx");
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

  // 2. CONNECT WEBRTC INSTANCE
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

  // Sync socket events for chat and users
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

  // Scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handlePasscodeSubmit = (e) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    
    // Pass passcode to hook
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

  // VAD: Initialize AudioContext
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

  // VAD: Set up analysers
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

    if (localStream) {
      attachAnalyser('local', localStream);
    }
    
    peers.forEach(p => {
      const stream = peerStreams.get(p.socketId);
      if (stream) attachAnalyser(p.socketId, stream);
    });

    // Cleanup old
    const currentIds = new Set(['local', ...peers.map(p => p.socketId)]);
    for (const [id, analyser] of analysersRef.current.entries()) {
      if (!currentIds.has(id)) {
        analyser.disconnect();
        analysersRef.current.delete(id);
      }
    }

  }, [localStream, peers, peerStreams]);

  // VAD: Polling loop
  useEffect(() => {
    vadIntervalRef.current = setInterval(() => {
      setSpeakingPeers(prev => {
        const next = new Set();
        for (const [id, analyser] of analysersRef.current.entries()) {
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i=0; i<dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          if (avg > 15) {
            next.add(id);
          }
        }
        
        if (prev.size !== next.size || [...prev].some(id => !next.has(id))) {
          return next;
        }
        return prev;
      });
    }, 100);

    return () => clearInterval(vadIntervalRef.current);
  }, []);

  // 3. START RECORDING (Video grid capture + Audio mix)
  const startRecordingCall = async () => {
    try {
      recordedChunksRef.current = [];
      setRecordingDuration(0);

      // Prompt screen capture for video grid layout
      const videoRecordStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: false // Handled by our Web Audio mixer
      });

      // Synthesize all audio streams
      const mixedAudioInfo = mixAudioStreams(localStream, peerStreams);
      let recordingStreamTracks = [];

      // Combine video track and mixed audio track
      const videoTrack = videoRecordStream.getVideoTracks()[0];
      recordingStreamTracks.push(videoTrack);

      if (mixedAudioInfo && mixedAudioInfo.mixedStream) {
        const audioTrack = mixedAudioInfo.mixedStream.getAudioTracks()[0];
        recordingStreamTracks.push(audioTrack);
        mixerCleanupRef.current = mixedAudioInfo.close;
      }

      const compositeStream = new MediaStream(recordingStreamTracks);
      
      // Instantiate recorder
      let mimeType = 'video/webm;codecs=vp8,opus';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'video/webm';
        if (!MediaRecorder.isTypeSupported(mimeType)) {
          mimeType = 'video/mp4'; // Fallback for Safari
        }
      }
      recordingMimeTypeRef.current = mimeType;
      
      const options = { mimeType };
      const recorder = new MediaRecorder(compositeStream, options);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      // Handle direct recording stop (e.g. if browser "stop sharing" is clicked)
      videoTrack.onended = () => {
        stopRecordingCallDirectly();
      };

      recorder.onstop = () => {
        // Stop timer
        clearInterval(recordingTimerRef.current);
        
        // Stop video record stream tracks
        videoRecordStream.getTracks().forEach(track => track.stop());

        // Cleanup audio mixer
        if (mixerCleanupRef.current) {
          mixerCleanupRef.current();
          mixerCleanupRef.current = null;
        }

        // Open save metadata dialog
        setRecordingTitle(`${meetingDetails?.title || 'Convo Call'} - ${new Date().toLocaleDateString()}`);
        setShowRecordingSaveModal(true);
      };

      // Start recording
      recorder.start(1000); // chunk every second
      setIsRecording(true);

      // Start timer
      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);

    } catch (error) {
      console.error("Recording start failed:", error);
    }
  };

  const stopRecordingCallDirectly = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  // 4. UPLOAD RECORDING TO BACKEND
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
        alert("Recording uploaded and saved successfully! Check it on the dashboard.");
        setShowRecordingSaveModal(false);
      } else {
        const errorData = await res.json();
        alert(errorData.message || "Failed to upload recording");
      }
    } catch (e) {
      console.error("Error saving recording file:", e);
      alert("Error saving recording file to server");
    } finally {
      setIsUploading(false);
      recordedChunksRef.current = [];
    }
  };

  const handleLeave = () => {
    leaveRoom();
    navigate('/');
  };

  // Determine grid template classes depending on count (local + peers)
  const totalParticipants = peers.length + 1;
  const gridClass = `grid-${totalParticipants <= 4 ? totalParticipants : 4}`;

  return (
    <div className="room-container">
      {/* E2EE PASSCODE DIALOG */}
      {needsPasscodeEntry && (
        <div className="modal-overlay">
          <div className="modal-content-card glass-panel slide-up-in">
            <div className="modal-header">
              <h2 className="gradient-text" style={{display:'flex', alignItems:'center', gap:'8px'}}>
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                Encrypted Conference
              </h2>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '20px', lineHeight: 1.5 }}>
              This conference is secured with peer-to-peer End-to-End Encryption (E2EE). Enter the shared passcode to decrypt video and audio streams.
            </p>
            <form onSubmit={handlePasscodeSubmit}>
              <div className="form-group">
                <label className="form-label" style={{ color: 'var(--secondary)' }}>Shared E2EE Passcode</label>
                <input 
                  type="password" 
                  className="glass-input" 
                  placeholder="Enter shared passcode"
                  required
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  style={{ borderColor: 'rgba(236, 72, 153, 0.4)', textLetterSpacing: '4px' }}
                />
              </div>
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => navigate('/')} className="btn-secondary">
                  Back
                </button>
                <button type="submit" className="btn-primary" style={{ background: 'linear-gradient(135deg, var(--secondary) 0%, #be185d 100%)', boxShadow: '0 4px 15px rgba(236, 72, 153, 0.3)' }}>
                  Unlock Call
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ACTIVE CALL WORKSPACE */}
      {roomVerified && (
        <>
          {/* Header Banner */}
          <div className="room-header">
            <div className="room-title-info">
              <h3 style={{ fontSize: '1.2rem' }}>{meetingDetails?.title || 'Conference'}</h3>
              <span className="room-badge">Code: {roomId}</span>
              {meetingDetails?.isEncrypted ? (
                <span className="room-badge encrypted" title={`Passcode: ${activePasscode}`}>
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg> E2EE SECURED
                </span>
              ) : (
                <span className="room-badge" style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)', display:'flex', alignItems:'center', gap:'4px' }}>
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"/></svg> Standard (SRTP)
                </span>
              )}
            </div>
            
            {isRecording && (
              <div className="glass-panel" style={{ padding: '6px 14px', background: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.3)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="recording-pulse">●</span>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--danger)', fontFamily: 'monospace' }}>
                  REC {Math.floor(recordingDuration / 60)}:{(recordingDuration % 60).toString().padStart(2, '0')}
                </span>
              </div>
            )}

            <button onClick={() => setIsChatOpen(!isChatOpen)} className="btn-secondary" style={{ padding: '8px 16px', fontSize: '0.85rem', display:'flex', alignItems:'center', gap:'6px' }}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg> Chat ({chatMessages.length})
            </button>
          </div>

          <div className="room-workspace">
            {/* 1. Video Grid Panel */}
            <div className="video-grid-container" style={{ flex: 1 }}>
              <div className={`video-grid-container ${gridClass}`}>
                
                {/* Local Host Video Frame */}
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
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Camera Disabled</span>
                    </div>
                  )}
                  <div className="video-overlay-details">
                    <span>You ({user?.username})</span>
                    {!isMicEnabled && <span className="mic-indicator-muted" style={{display:'flex', alignItems:'center', gap:'4px'}}>
                      <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg> Muted
                    </span>}
                    {isScreenSharing && <span style={{ color: 'var(--primary)', display:'flex', alignItems:'center', gap:'4px' }}>
                      <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg> Sharing Screen
                    </span>}
                  </div>
                </div>

                {/* Remote Participant Video Frames */}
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
                          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Camera Off</span>
                        </div>
                      )}
                      <div className="video-overlay-details">
                        <span>{peer.username}</span>
                        {!peer.audioEnabled && <span className="mic-indicator-muted" style={{display:'flex', alignItems:'center', gap:'4px'}}>
                          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg> Muted
                        </span>}
                        {peer.screenEnabled && <span style={{ color: 'var(--primary)', display:'flex', alignItems:'center', gap:'4px' }}>
                          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg> Sharing Screen
                        </span>}
                      </div>
                    </div>
                  );
                })}

              </div>
            </div>

            {/* 2. Chat Sidebar Panel Drawer */}
            {isChatOpen && (
              <div className="chat-drawer slide-up-in">
                <div className="chat-header">
                  <h3 style={{display:'flex', alignItems:'center', gap:'6px'}}>
                    <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
                    Meeting Chat
                  </h3>
                  <button onClick={() => setIsChatOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '1.2rem', cursor: 'pointer' }}>×</button>
                </div>
                
                <div className="chat-messages-scroll">
                  {chatMessages.length === 0 ? (
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem', padding: '40px 0' }}>
                      No messages yet. Send a message to start conversing!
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
                    type="text" 
                    className="glass-input" 
                    placeholder="Type message..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    style={{ padding: '10px 14px' }}
                  />
                  <button type="submit" className="btn-primary" style={{ padding: '10px 16px', display:'flex', alignItems:'center', justifyContent:'center' }}>
                    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Call Controls Panel Footer */}
          <div className="control-bar">
            {/* Mic Toggle */}
            <button 
              onClick={toggleMic} 
              className={`control-btn ${isMicEnabled ? '' : 'muted'}`}
              title={isMicEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            >
              {isMicEnabled ? (
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg>
              ) : (
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/><line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
              )}
            </button>

            {/* Camera Toggle */}
            <button 
              onClick={toggleCam} 
              className={`control-btn ${isCamEnabled ? '' : 'muted'}`}
              title={isCamEnabled ? 'Disable Camera' : 'Enable Camera'}
            >
              {isCamEnabled ? (
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
              ) : (
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/><line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
              )}
            </button>

            {/* Screen Share Toggle */}
            <button 
              onClick={toggleScreenShare} 
              className={`control-btn ${isScreenSharing ? 'active' : ''}`}
              title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
            >
              <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
            </button>

            {/* AuraRecorder Button */}
            <button 
              onClick={isRecording ? stopRecordingCallDirectly : startRecordingCall} 
              className={`control-btn ${isRecording ? 'active recording' : ''}`}
              title={isRecording ? 'Stop Recording' : 'Record Session'}
            >
              <svg width="24" height="24" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>
            </button>

            <button onClick={handleLeave} className="btn-leave-meeting">
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
              Leave Call
            </button>
          </div>
        </>
      )}

      {/* SAVE RECORDING MODAL */}
      {showRecordingSaveModal && (
        <div className="modal-overlay">
          <div className="modal-content-card glass-panel slide-up-in">
            <div className="modal-header">
              <h2 className="gradient-text">Save Recording</h2>
            </div>
            
            <form onSubmit={handleSaveRecording}>
              <div className="form-group">
                <label className="form-label">Recording Title</label>
                <input 
                  type="text" 
                  className="glass-input" 
                  required
                  value={recordingTitle}
                  onChange={(e) => setRecordingTitle(e.target.value)}
                />
              </div>

              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '24px' }}>
                Duration: <strong style={{ color: '#fff' }}>{Math.round(recordingDuration)} seconds</strong>. 
                <br />
                The recorded session will be uploaded to the server and listed in the dashboard for all participants to access and play back.
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <button 
                  type="button" 
                  onClick={() => {
                    setShowRecordingSaveModal(false);
                    recordedChunksRef.current = [];
                  }} 
                  className="btn-secondary"
                  disabled={isUploading}
                >
                  Discard
                </button>
                <button 
                  type="submit" 
                  className="btn-primary"
                  disabled={isUploading}
                  style={{display:'flex', alignItems:'center', gap:'6px'}}
                >
                  {isUploading ? 'Uploading...' : <>Save & Upload <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg></>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
