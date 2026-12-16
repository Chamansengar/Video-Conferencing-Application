import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useWebRTC } from '../hooks/useWebRTC.js';
import { mixAudioStreams } from '../utils/audioMixer.js';
import { VIDEO_EFFECTS, createVideoEffectProcessor } from '../utils/videoEffects.js';
import { ToastContainer, useToast } from './Toast.jsx';
import {
  BrandMark,
  VideoIcon,
  VideoOffIcon,
  MicIcon,
  MicOffIcon,
  MonitorIcon,
  RecordDotIcon,
  LockIcon,
  ShieldCheckIcon,
  LinkIcon,
  CopyIcon,
  CheckIcon,
  ClockIcon,
  UsersIcon,
  MessageSquareIcon,
  SendIcon,
  PhoneOffIcon,
  UploadIcon,
  CloseIcon,
  HandIcon,
  ThumbsUpIcon,
  SparklesIcon,
  AwardIcon,
  ZapIcon,
  PinIcon,
  LayoutGridIcon,
  ColumnsIcon,
  PictureInPictureIcon,
  RepeatIcon,
  MaximizeIcon,
  MinimizeIcon,
  KeyboardIcon,
  SlidersIcon,
  EyeIcon,
  EyeOffIcon,
  ArrowRightIcon
} from './Icons.jsx';

const SIGNAL_OPTIONS = [
  { id: 'approve', label: 'Approve', Icon: ThumbsUpIcon },
  { id: 'celebrate', label: 'Celebrate', Icon: SparklesIcon },
  { id: 'applaud', label: 'Applaud', Icon: AwardIcon },
  { id: 'energize', label: 'Agree', Icon: ZapIcon }
];

function VideoFeed({ stream, muted = false }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (el && stream && el.srcObject !== stream) {
      el.srcObject = stream;
    }
  }, [stream]);

  return <video ref={videoRef} autoPlay playsInline muted={muted} />;
}

function ConnectionSignal({ quality, rttMs }) {
  const config = {
    ready: { label: 'Ready', bars: 3, cls: 'excellent' },
    connecting: { label: 'Connecting', bars: 1, cls: 'connecting' },
    excellent: { label: 'Excellent', bars: 3, cls: 'excellent' },
    good: { label: 'Good', bars: 2, cls: 'good' },
    fair: { label: 'Fair', bars: 1, cls: 'fair' }
  };
  const info = config[quality] || config.ready;
  const titleText = rttMs != null ? `Connection: ${info.label} (${rttMs} ms)` : `Connection: ${info.label}`;

  return (
    <span className={`signal-indicator ${info.cls}`} title={titleText}>
      <span className="signal-bars" aria-hidden="true">
        <span className={`signal-bar b1 ${info.bars >= 1 ? 'active' : ''}`} />
        <span className={`signal-bar b2 ${info.bars >= 2 ? 'active' : ''}`} />
        <span className={`signal-bar b3 ${info.bars >= 3 ? 'active' : ''}`} />
      </span>
      <span>{info.label}</span>
    </span>
  );
}

function SignalReactions({ onReact }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className={`control-btn ${isOpen ? 'active' : ''}`}
        data-tooltip="Quick Signals"
        aria-label="Send quick signal"
        aria-expanded={isOpen}
      >
        <SparklesIcon size={18} />
      </button>
      {isOpen && (
        <div className="signal-reaction-container" role="menu">
          {SIGNAL_OPTIONS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className="signal-btn"
              onClick={() => {
                onReact(id);
                setIsOpen(false);
              }}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PreCallLobby({
  roomId,
  meetingDetails,
  user,
  onJoin,
  onCancel
}) {
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [audioDevices, setAudioDevices] = useState([]);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [selectedEffect, setSelectedEffect] = useState('none');
  const [micLevel, setMicLevel] = useState(0);
  const [previewStream, setPreviewStream] = useState(null);
  const [permissionError, setPermissionError] = useState('');

  const rawStreamRef = useRef(null);
  const processorRef = useRef(null);
  const audioCtxRef = useRef(null);

  const stopPreviewMedia = () => {
    if (processorRef.current) {
      processorRef.current.cleanup();
      processorRef.current = null;
    }
    if (rawStreamRef.current) {
      rawStreamRef.current.getTracks().forEach((t) => t.stop());
      rawStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  // Acquire lobby preview stream whenever selected device changes
  useEffect(() => {
    let cancelled = false;
    let rafTimer = null;

    const initPreview = async () => {
      stopPreviewMedia();
      setPermissionError('');

      try {
        const videoConstraint = selectedVideoId
          ? { deviceId: { exact: selectedVideoId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } };
        const audioConstraint = selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: audioConstraint
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        rawStreamRef.current = stream;

        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = micEnabled;
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) videoTrack.enabled = camEnabled;

        // Enumerate devices once permissions are granted
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (!cancelled) {
          const mics = devices.filter((d) => d.kind === 'audioinput');
          const cams = devices.filter((d) => d.kind === 'videoinput');
          setAudioDevices(mics);
          setVideoDevices(cams);
          if (!selectedAudioId && mics[0]?.deviceId) setSelectedAudioId(mics[0].deviceId);
          if (!selectedVideoId && cams[0]?.deviceId) setSelectedVideoId(cams[0].deviceId);
        }

        // Apply selected video effect to preview
        if (selectedEffect !== 'none' && videoTrack) {
          const proc = createVideoEffectProcessor(stream);
          if (proc) {
            processorRef.current = proc;
            proc.setEffect(selectedEffect);
            setPreviewStream(new MediaStream([proc.processedTrack, ...stream.getAudioTracks()]));
          } else {
            setPreviewStream(stream);
          }
        } else {
          setPreviewStream(stream);
        }

        // Live Mic Level Meter
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass && audioTrack) {
          const ctx = new AudioContextClass();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);

          rafTimer = setInterval(() => {
            if (!rawStreamRef.current?.getAudioTracks()?.[0]?.enabled) {
              setMicLevel(0);
              return;
            }
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const avg = sum / data.length;
            setMicLevel(Math.min(100, Math.round((avg / 60) * 100)));
          }, 80);
        }
      } catch (err) {
        console.warn('[Lobby] Media permission warning:', err);
        setPermissionError('Camera or microphone access unavailable. You can still check permissions and join.');
      }
    };

    initPreview();

    return () => {
      cancelled = true;
      if (rafTimer) clearInterval(rafTimer);
      stopPreviewMedia();
    };
  }, [selectedAudioId, selectedVideoId]);

  // Apply effect changes without re-acquiring hardware
  useEffect(() => {
    const raw = rawStreamRef.current;
    if (!raw) return;
    const videoTrack = raw.getVideoTracks()[0];
    if (!videoTrack) return;

    if (selectedEffect === 'none') {
      if (processorRef.current) processorRef.current.setEffect('none');
      setPreviewStream(raw);
    } else {
      if (!processorRef.current) {
        processorRef.current = createVideoEffectProcessor(raw);
      }
      if (processorRef.current) {
        processorRef.current.setEffect(selectedEffect);
        setPreviewStream(new MediaStream([processorRef.current.processedTrack, ...raw.getAudioTracks()]));
      }
    }
  }, [selectedEffect]);

  const toggleLobbyMic = () => {
    setMicEnabled((prev) => {
      const next = !prev;
      const track = rawStreamRef.current?.getAudioTracks()?.[0];
      if (track) track.enabled = next;
      return next;
    });
  };

  const toggleLobbyCam = () => {
    setCamEnabled((prev) => {
      const next = !prev;
      const track = rawStreamRef.current?.getVideoTracks()?.[0];
      if (track) track.enabled = next;
      return next;
    });
  };

  const handleJoinClick = () => {
    stopPreviewMedia();
    onJoin({
      initialMicEnabled: micEnabled,
      initialCamEnabled: camEnabled,
      audioDeviceId: selectedAudioId,
      videoDeviceId: selectedVideoId,
      initialVideoEffect: selectedEffect
    });
  };

  return (
    <div className="lobby-container slide-up-in">
      <div className="lobby-grid">
        {/* Left: Live Camera & Mic Test */}
        <div className="lobby-preview-card glass-panel">
          <div className="lobby-video-wrap">
            {camEnabled && previewStream ? (
              <VideoFeed stream={previewStream} muted />
            ) : (
              <div className="avatar-placeholder">
                <div className="circle">{(user?.username || 'U').substring(0, 1).toUpperCase()}</div>
                <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {permissionError ? 'Preview unavailable' : 'Camera is off'}
                </span>
              </div>
            )}

            <div className="lobby-controls-overlay">
              <button
                type="button"
                onClick={toggleLobbyMic}
                className={`control-btn ${micEnabled ? '' : 'muted'}`}
                style={{ width: '42px', height: '42px' }}
                title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
              >
                {micEnabled ? <MicIcon size={18} /> : <MicOffIcon size={18} />}
              </button>
              <button
                type="button"
                onClick={toggleLobbyCam}
                className={`control-btn ${camEnabled ? '' : 'muted'}`}
                style={{ width: '42px', height: '42px' }}
                title={camEnabled ? 'Turn off camera' : 'Turn on camera'}
                aria-label={camEnabled ? 'Turn off camera' : 'Turn on camera'}
              >
                {camEnabled ? <VideoIcon size={18} /> : <VideoOffIcon size={18} />}
              </button>
            </div>
          </div>

          <div className="lobby-mic-meter-row">
            <span style={{ color: micEnabled ? 'var(--primary-light)' : 'var(--danger)', display: 'inline-flex' }}>
              {micEnabled ? <MicIcon size={16} /> : <MicOffIcon size={16} />}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
              {micEnabled ? 'Mic input level' : 'Microphone muted'}
            </span>
            <div className="lobby-mic-track" aria-label="Microphone input level">
              <div className="lobby-mic-fill" style={{ width: `${micLevel}%` }} />
            </div>
          </div>

          {permissionError && (
            <div style={{ fontSize: '0.78rem', color: 'var(--warning)' }}>
              {permissionError}
            </div>
          )}
        </div>

        {/* Right: Device & Effect Setup + Join */}
        <div className="lobby-panel glass-panel">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BrandMark size={24} />
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Pre-Call Lobby</span>
              </div>
              {meetingDetails?.isEncrypted ? (
                <span className="room-badge encrypted">
                  <LockIcon size={11} />
                  <span>E2EE</span>
                </span>
              ) : (
                <span className="room-badge srtp">
                  <ShieldCheckIcon size={11} />
                  <span>SRTP</span>
                </span>
              )}
            </div>

            <h2 style={{ fontSize: '1.4rem', marginBottom: '4px' }}>{meetingDetails?.title || 'Conference Room'}</h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
              Room ID: {roomId} | Joining as {user?.username}
            </p>

            <div className="form-group">
              <label htmlFor="lobby-mic-select" className="form-label">Microphone</label>
              <select
                id="lobby-mic-select"
                className="glass-input"
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
              >
                {audioDevices.length === 0 ? (
                  <option value="">Default Microphone</option>
                ) : (
                  audioDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Microphone ${idx + 1}`}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="lobby-cam-select" className="form-label">Camera</label>
              <select
                id="lobby-cam-select"
                className="glass-input"
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
              >
                {videoDevices.length === 0 ? (
                  <option value="">Default Camera</option>
                ) : (
                  videoDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Camera ${idx + 1}`}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <span className="form-label">Camera Effect</span>
              <div className="effect-pills">
                {VIDEO_EFFECTS.map((eff) => (
                  <button
                    key={eff.id}
                    type="button"
                    className={`effect-pill ${selectedEffect === eff.id ? 'active' : ''}`}
                    onClick={() => setSelectedEffect(eff.id)}
                  >
                    {eff.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
            <button type="button" onClick={onCancel} className="btn-secondary" style={{ flex: 1 }}>
              Back
            </button>
            <button id="join-meeting-lobby-btn" type="button" onClick={handleJoinClick} className="btn-primary" style={{ flex: 2 }}>
              <span>Join Meeting</span>
              <ArrowRightIcon size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function MeetingRoom() {
  const { roomId } = useParams();
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const { toasts, addToast, dismissToast } = useToast();
  const roomContainerRef = useRef(null);

  // Room verification & E2EE & Lobby
  const [roomVerified, setRoomVerified] = useState(false);
  const [hasJoinedCall, setHasJoinedCall] = useState(false);
  const [lobbyOptions, setLobbyOptions] = useState({});
  const [meetingDetails, setMeetingDetails] = useState(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [activePasscode, setActivePasscode] = useState('');
  const [needsPasscodeEntry, setNeedsPasscodeEntry] = useState(false);

  // Layout & Panels — default drawer closed so video canvas is dominant
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState('chat'); // 'chat' | 'participants'
  const [unreadCount, setUnreadCount] = useState(0);
  const [layoutMode, setLayoutMode] = useState('auto'); // 'auto' | 'grid' | 'spotlight'
  const [pinnedId, setPinnedId] = useState(null);
  const [pipSwapped, setPipSwapped] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showInviteCard, setShowInviteCard] = useState(true);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showEffectsPopover, setShowEffectsPopover] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);

  // Chat & Typing cues
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [typingUsers, setTypingUsers] = useState(new Map()); // socketId -> username
  const typingTimeoutRef = useRef(null);
  const isTypingSelfRef = useRef(false);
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

  // Floating signals
  const [floatingSignals, setFloatingSignals] = useState([]);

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
        console.error('Room verification failed:', e);
        navigate('/');
      }
    };

    verifyRoom();
  }, [roomId, navigate, addToast]);

  // 2. WebRTC (starts only after user clicks Join in Pre-Call Lobby)
  const webrtc = useWebRTC(
    roomVerified && hasJoinedCall ? roomId : null,
    user,
    activePasscode,
    lobbyOptions
  );

  const {
    localStream,
    peers,
    peerStreams,
    socket,
    isMicEnabled,
    isCamEnabled,
    isScreenSharing,
    isHandRaised,
    videoEffect,
    connectionQuality,
    peerQualities,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    toggleHand,
    applyVideoEffect,
    leaveRoom
  } = webrtc;

  // Call duration clock
  useEffect(() => {
    if (!hasJoinedCall) return;
    const timer = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [hasJoinedCall]);

  const spawnFloatingSignal = (signalId, senderLabel) => {
    const found = SIGNAL_OPTIONS.find((s) => s.id === signalId);
    if (!found) return;
    const id = Date.now() + Math.random();
    const xPos = 25 + Math.random() * 50;
    setFloatingSignals((prev) => [...prev, { id, signalId, label: found.label, sender: senderLabel, x: xPos }]);
    setTimeout(() => {
      setFloatingSignals((prev) => prev.filter((item) => item.id !== id));
    }, 2400);
  };

  // Socket chat, typing & signal reactions
  useEffect(() => {
    if (!socket) return;

    const handleHistory = (history) => {
      setChatMessages(history);
    };

    const handleNewMessage = (newMessage) => {
      setChatMessages((prev) => [...prev, newMessage]);
      if (!isDrawerOpen || drawerTab !== 'chat') {
        setUnreadCount((c) => c + 1);
      }
    };

    const handlePeerSignal = ({ socketId, trackType, isEnabled }) => {
      const peer = peers.find((p) => p.socketId === socketId);
      const name = peer?.username || 'Participant';

      if (trackType === 'signal-reaction') {
        spawnFloatingSignal(isEnabled, name);
      } else if (trackType === 'typing') {
        setTypingUsers((prev) => {
          const next = new Map(prev);
          if (isEnabled) {
            next.set(socketId, name);
          } else {
            next.delete(socketId);
          }
          return next;
        });
      }
    };

    socket.on('chat-history', handleHistory);
    socket.on('chat-message', handleNewMessage);
    socket.on('peer-media-toggled', handlePeerSignal);

    return () => {
      socket.off('chat-history', handleHistory);
      socket.off('chat-message', handleNewMessage);
      socket.off('peer-media-toggled', handlePeerSignal);
    };
  }, [socket, isDrawerOpen, drawerTab, peers]);

  // Clear typing user if they disconnect
  useEffect(() => {
    const activeIds = new Set(peers.map((p) => p.socketId));
    setTypingUsers((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const id of next.keys()) {
        if (!activeIds.has(id)) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [peers]);

  useEffect(() => {
    if (isDrawerOpen && drawerTab === 'chat') {
      setUnreadCount(0);
    }
  }, [isDrawerOpen, drawerTab]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isDrawerOpen, drawerTab]);

  useEffect(() => {
    if (pinnedId && pinnedId !== 'local' && !peers.some((p) => p.socketId === pinnedId)) {
      setPinnedId(null);
      setLayoutMode('auto');
    }
  }, [peers, pinnedId]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    if (!hasJoinedCall) return;
    const handleKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'm') {
        toggleMic();
      } else if (key === 'v') {
        toggleCam();
      } else if (key === 'h') {
        toggleHand();
      } else if (key === 'c') {
        setIsDrawerOpen((open) => {
          if (!open) {
            setDrawerTab('chat');
            return true;
          }
          if (drawerTab !== 'chat') {
            setDrawerTab('chat');
            return true;
          }
          return false;
        });
      } else if (e.key === '?') {
        setShowShortcuts((v) => !v);
      } else if (e.key === 'Escape') {
        setShowShortcuts(false);
        setShowEffectsPopover(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasJoinedCall, toggleMic, toggleCam, toggleHand, drawerTab]);

  const handlePasscodeSubmit = (e) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    setActivePasscode(passcodeInput.trim());
    setNeedsPasscodeEntry(false);
    setRoomVerified(true);
  };

  const emitTyping = (typingState) => {
    if (!socket || isTypingSelfRef.current === typingState) return;
    isTypingSelfRef.current = typingState;
    socket.emit('toggle-media', { trackType: 'typing', isEnabled: typingState });
  };

  const handleChatInputChange = (e) => {
    const val = e.target.value;
    setChatInput(val);

    if (val.trim()) {
      emitTyping(true);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        emitTyping(false);
      }, 2000);
    } else {
      emitTyping(false);
    }
  };

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !socket) return;
    socket.emit('chat-message', chatInput.trim());
    setChatInput('');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    emitTyping(false);
  };

  const handleCopyInvite = () => {
    const url = `${window.location.origin}/room/${roomId}`;
    navigator.clipboard.writeText(url).then(() => {
      setInviteCopied(true);
      addToast('Meeting invite link copied', 'success');
      setTimeout(() => setInviteCopied(false), 2000);
    });
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      roomContainerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const openDrawerTab = (tab) => {
    if (isDrawerOpen && drawerTab === tab) {
      setIsDrawerOpen(false);
    } else {
      setDrawerTab(tab);
      setIsDrawerOpen(true);
    }
  };

  const handleTogglePin = (id) => {
    if (pinnedId === id) {
      setPinnedId(null);
      setLayoutMode('auto');
    } else {
      setPinnedId(id);
      setLayoutMode('spotlight');
    }
  };

  const cycleLayoutMode = () => {
    setPinnedId(null);
    setLayoutMode((prev) => {
      if (prev === 'auto') return 'grid';
      if (prev === 'grid') return 'spotlight';
      return 'auto';
    });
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
    if (!audioContextRef.current || !hasJoinedCall) return;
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
    peers.forEach((p) => {
      const stream = peerStreams.get(p.socketId);
      if (stream) attachAnalyser(p.socketId, stream);
    });

    const currentIds = new Set(['local', ...peers.map((p) => p.socketId)]);
    for (const [id] of analysersRef.current.entries()) {
      if (!currentIds.has(id)) {
        analysersRef.current.get(id).disconnect();
        analysersRef.current.delete(id);
      }
    }
  }, [hasJoinedCall, localStream, peers, peerStreams]);

  // VAD: Polling
  useEffect(() => {
    if (!hasJoinedCall) return;
    vadIntervalRef.current = setInterval(() => {
      setSpeakingPeers((prev) => {
        const next = new Set();
        for (const [id, analyser] of analysersRef.current.entries()) {
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          if (avg > 15) next.add(id);
        }
        if (prev.size !== next.size || [...prev].some((id) => !next.has(id))) return next;
        return prev;
      });
    }, 100);
    return () => clearInterval(vadIntervalRef.current);
  }, [hasJoinedCall]);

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
      const recordingStreamTracks = [];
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
        videoRecordStream.getTracks().forEach((track) => track.stop());
        if (mixerCleanupRef.current) {
          mixerCleanupRef.current();
          mixerCleanupRef.current = null;
        }
        setRecordingTitle(`${meetingDetails?.title || 'Convo Session'} - ${new Date().toLocaleDateString()}`);
        setShowRecordingSaveModal(true);
      };

      recorder.start(1000);
      setIsRecording(true);
      addToast('Recording started', 'info');

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (error) {
      console.error('Recording start failed:', error);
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
        addToast('Recording uploaded to dashboard', 'success');
        setShowRecordingSaveModal(false);
      } else {
        const errorData = await res.json();
        addToast(errorData.message || 'Upload failed', 'error');
      }
    } catch (e) {
      console.error('Error saving recording:', e);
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

  const handleSignalReact = (signalId) => {
    spawnFloatingSignal(signalId, 'You');
    if (socket) {
      socket.emit('toggle-media', {
        trackType: 'signal-reaction',
        isEnabled: signalId
      });
    }
  };

  const formatDuration = (secs) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const allTiles = useMemo(() => {
    const localTile = {
      id: 'local',
      isLocal: true,
      username: user?.username || 'You',
      displayName: `You (${user?.username || 'Host'})`,
      stream: localStream,
      videoEnabled: isCamEnabled,
      audioEnabled: isMicEnabled,
      screenEnabled: isScreenSharing,
      handEnabled: isHandRaised,
      isSpeaking: speakingPeers.has('local') && isMicEnabled
    };

    const remoteTiles = peers.map((peer) => ({
      id: peer.socketId,
      isLocal: false,
      username: peer.username,
      displayName: peer.username,
      stream: peerStreams.get(peer.socketId),
      videoEnabled: peer.videoEnabled,
      audioEnabled: peer.audioEnabled,
      screenEnabled: peer.screenEnabled,
      handEnabled: Boolean(peer.handEnabled),
      isSpeaking: speakingPeers.has(peer.socketId) && peer.audioEnabled,
      qualityInfo: peerQualities.get(peer.socketId)
    }));

    return [localTile, ...remoteTiles];
  }, [user, localStream, isCamEnabled, isMicEnabled, isScreenSharing, isHandRaised, speakingPeers, peers, peerStreams, peerQualities]);

  const totalParticipants = allTiles.length;
  const gridClass = `grid-${totalParticipants <= 4 ? totalParticipants : 4}`;

  // Determine effective layout: 'pip' | 'spotlight' | 'grid'
  const effectiveLayout = useMemo(() => {
    if (pinnedId && totalParticipants > 1) return 'spotlight';
    if (layoutMode === 'auto') {
      return totalParticipants === 2 ? 'pip' : 'grid';
    }
    return layoutMode;
  }, [layoutMode, pinnedId, totalParticipants]);

  const primaryTile = useMemo(() => {
    if (pinnedId) {
      const found = allTiles.find((t) => t.id === pinnedId);
      if (found) return found;
    }
    // Auto-spotlight active remote speaker if speaking, else first remote peer
    const activeRemote = allTiles.find((t) => !t.isLocal && t.isSpeaking);
    return activeRemote || allTiles[1] || allTiles[0];
  }, [allTiles, pinnedId]);

  const secondaryTiles = useMemo(() => {
    if (!primaryTile) return [];
    return allTiles.filter((t) => t.id !== primaryTile.id);
  }, [allTiles, primaryTile]);

  const typingText = useMemo(() => {
    const names = Array.from(typingUsers.values());
    if (names.length === 0) return '';
    if (names.length === 1) return `${names[0]} is typing`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
    return `${names.length} people are typing`;
  }, [typingUsers]);

  const renderVideoTile = (tile, { isPipCorner = false } = {}) => (
    <div
      key={tile.id}
      className={`video-card ${tile.isSpeaking ? 'speaking-glow' : ''}`}
    >
      {tile.videoEnabled && tile.stream ? (
        <VideoFeed stream={tile.stream} muted={tile.isLocal} />
      ) : (
        <div className="avatar-placeholder">
          <div className={`circle ${tile.isSpeaking ? 'speaking-glow' : ''}`} style={isPipCorner ? { width: '48px', height: '48px', fontSize: '1.2rem' } : undefined}>
            {(tile.username || 'U').substring(0, 1).toUpperCase()}
          </div>
          {!isPipCorner && (
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {tile.isLocal ? 'Camera Disabled' : 'Camera Off'}
            </span>
          )}
        </div>
      )}

      {tile.handEnabled && (
        <div className="hand-raised-badge">
          <HandIcon size={13} />
          {!isPipCorner && <span>Hand Raised</span>}
        </div>
      )}

      {totalParticipants > 1 && (
        <div className={`video-tile-actions ${pinnedId === tile.id ? 'pinned' : ''}`}>
          {effectiveLayout === 'pip' && isPipCorner && (
            <button
              type="button"
              onClick={() => setPipSwapped((v) => !v)}
              className="tile-pin-btn"
              title="Swap main and picture-in-picture view"
              aria-label="Swap main and picture-in-picture view"
            >
              <RepeatIcon size={14} />
            </button>
          )}
          {effectiveLayout !== 'pip' && (
            <button
              type="button"
              onClick={() => handleTogglePin(tile.id)}
              className={`tile-pin-btn ${pinnedId === tile.id ? 'active' : ''}`}
              title={pinnedId === tile.id ? 'Unpin tile' : 'Pin to spotlight'}
              aria-label={pinnedId === tile.id ? 'Unpin tile' : 'Pin to spotlight'}
            >
              <PinIcon size={14} />
            </button>
          )}
        </div>
      )}

      <div className="video-overlay-details">
        <span>{isPipCorner && tile.isLocal ? 'You' : tile.displayName}</span>
        {!tile.audioEnabled && (
          <span className="mic-indicator-muted">
            <MicOffIcon size={12} />
            {!isPipCorner && <span>Muted</span>}
          </span>
        )}
        {tile.screenEnabled && (
          <span style={{ color: 'var(--accent-light)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <MonitorIcon size={12} />
            {!isPipCorner && <span>Presenting</span>}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div ref={roomContainerRef} className="room-container">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Floating Signal Pills */}
      {floatingSignals.map((item) => {
        const SignalDef = SIGNAL_OPTIONS.find((s) => s.id === item.signalId);
        const IconComp = SignalDef ? SignalDef.Icon : SparklesIcon;
        return (
          <div
            key={item.id}
            className="floating-signal-pill"
            style={{ left: `${item.x}%`, bottom: '92px' }}
          >
            <IconComp size={15} style={{ color: 'var(--accent)' }} />
            <span>{item.sender}: {item.label}</span>
          </div>
        );
      })}

      {/* E2EE Passcode Dialog */}
      {needsPasscodeEntry && (
        <div className="modal-overlay">
          <div className="modal-content-card glass-panel slide-up-in" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.3rem' }}>
                  <LockIcon size={20} style={{ color: 'var(--accent-light)' }} />
                  Encrypted Conference
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginTop: '6px', lineHeight: 1.5 }}>
                  This session uses peer-to-peer E2EE. Enter the shared passcode to decrypt audio and video frames.
                </p>
              </div>
            </div>
            <form onSubmit={handlePasscodeSubmit}>
              <div className="form-group">
                <label htmlFor="passcode-input" className="form-label" style={{ color: 'var(--accent-light)' }}>
                  Shared E2EE Passcode
                </label>
                <div className="input-action-wrap">
                  <input
                    id="passcode-input"
                    type={showPasscode ? 'text' : 'password'}
                    className="glass-input"
                    placeholder="Enter shared passcode"
                    required
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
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
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => navigate('/')} className="btn-secondary">
                  Back to Dashboard
                </button>
                <button
                  id="unlock-call-btn"
                  type="submit"
                  className="btn-primary"
                  style={{ background: 'var(--accent)', borderColor: 'var(--accent)' }}
                >
                  <LockIcon size={15} />
                  <span>Continue to Lobby</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pre-Call Lobby */}
      {roomVerified && !hasJoinedCall && (
        <PreCallLobby
          roomId={roomId}
          meetingDetails={meetingDetails}
          user={user}
          onCancel={() => navigate('/')}
          onJoin={(opts) => {
            setLobbyOptions(opts);
            setHasJoinedCall(true);
          }}
        />
      )}

      {/* Active Call */}
      {roomVerified && hasJoinedCall && (
        <>
          <header className="room-header">
            <div className="room-title-info">
              <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>{meetingDetails?.title || 'Conference'}</h3>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="room-badge"
                style={{ cursor: 'pointer' }}
                title="Copy meeting invite link"
              >
                <LinkIcon size={12} />
                <span>{roomId}</span>
                {inviteCopied ? <CheckIcon size={12} style={{ color: 'var(--success)' }} /> : <CopyIcon size={12} />}
              </button>

              {meetingDetails?.isEncrypted ? (
                <span className="room-badge encrypted" title="End-to-End Encrypted">
                  <LockIcon size={12} />
                  <span>E2EE</span>
                </span>
              ) : (
                <span className="room-badge srtp" title="Standard WebRTC SRTP Encryption">
                  <ShieldCheckIcon size={12} />
                  <span>SRTP</span>
                </span>
              )}

              <ConnectionSignal quality={connectionQuality} />

              <span className="room-badge" title="Call elapsed time">
                <ClockIcon size={12} />
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatDuration(callSeconds)}</span>
              </span>
            </div>

            <div className="room-header-actions">
              {isRecording && (
                <div
                  className="room-badge"
                  style={{
                    background: '#fef2f2',
                    borderColor: '#fecaca',
                    color: '#b91c1c'
                  }}
                >
                  <span className="recording-dot" />
                  <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                    REC {formatDuration(recordingDuration)}
                  </span>
                </div>
              )}

              {totalParticipants > 1 && (
                <button
                  type="button"
                  onClick={cycleLayoutMode}
                  className="btn-secondary"
                  style={{ padding: '6px 11px', fontSize: '0.78rem' }}
                  title="Cycle layout (Auto / Grid / Spotlight)"
                >
                  {effectiveLayout === 'pip' && <PictureInPictureIcon size={14} />}
                  {effectiveLayout === 'grid' && <LayoutGridIcon size={14} />}
                  {effectiveLayout === 'spotlight' && <ColumnsIcon size={14} />}
                  <span>
                    {layoutMode === 'auto'
                      ? (totalParticipants === 2 ? '1:1 PiP' : 'Auto Grid')
                      : layoutMode === 'grid' ? 'Grid' : 'Spotlight'}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="participant-count"
                onClick={() => openDrawerTab('participants')}
                title="View participants"
              >
                <span className="dot" />
                <UsersIcon size={13} />
                <span>{totalParticipants}</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="btn-secondary"
                style={{ padding: '6px 9px' }}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              >
                {isFullscreen ? <MinimizeIcon size={15} /> : <MaximizeIcon size={15} />}
              </button>
            </div>
          </header>

          <div className="room-workspace">
            <div className="video-stage">
              {/* 1:1 Picture-in-Picture Mode */}
              {effectiveLayout === 'pip' && totalParticipants === 2 && (
                <div className="pip-layout">
                  <div className="pip-primary-stage">
                    {renderVideoTile(pipSwapped ? allTiles[0] : allTiles[1])}
                  </div>
                  <div className="pip-floating-tile">
                    {renderVideoTile(pipSwapped ? allTiles[1] : allTiles[0], { isPipCorner: true })}
                  </div>
                </div>
              )}

              {/* Spotlight Mode */}
              {effectiveLayout === 'spotlight' && totalParticipants > 1 && primaryTile && (
                <div className="spotlight-layout">
                  <div className="spotlight-main">
                    {renderVideoTile(primaryTile)}
                  </div>
                  <div className="spotlight-strip">
                    {secondaryTiles.map((tile) => renderVideoTile(tile))}
                  </div>
                </div>
              )}

              {/* Grid Mode */}
              {effectiveLayout === 'grid' && (
                <div className={`video-grid-container ${gridClass}`}>
                  {allTiles.map((tile) => renderVideoTile(tile))}
                </div>
              )}

              {/* Solo Call Invite Card */}
              {totalParticipants === 1 && showInviteCard && (
                <div className="floating-invite-card glass-panel slide-up-in">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>Waiting for participants</span>
                    <button
                      type="button"
                      onClick={() => setShowInviteCard(false)}
                      className="toast-dismiss"
                      aria-label="Dismiss invite prompt"
                    >
                      <CloseIcon size={14} />
                    </button>
                  </div>
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Share the room link so others can join this call.
                  </p>
                  <button type="button" onClick={handleCopyInvite} className="btn-primary" style={{ padding: '8px 12px', fontSize: '0.8rem' }}>
                    {inviteCopied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    <span>{inviteCopied ? 'Invite Link Copied' : 'Copy Invite Link'}</span>
                  </button>
                </div>
              )}

              {/* Floating Thumb-Friendly Bottom Dock */}
              <div className="control-dock-wrap">
                <div className="control-bar">
                  {/* Core Thumb-Friendly Primary Controls */}
                  <button
                    id="toggle-mic-btn"
                    type="button"
                    onClick={toggleMic}
                    className={`control-btn primary-action ${isMicEnabled ? '' : 'muted'}`}
                    data-tooltip={isMicEnabled ? 'Mute (M)' : 'Unmute (M)'}
                    aria-label={isMicEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
                  >
                    {isMicEnabled ? <MicIcon size={20} /> : <MicOffIcon size={20} />}
                  </button>

                  <button
                    id="toggle-cam-btn"
                    type="button"
                    onClick={toggleCam}
                    className={`control-btn primary-action ${isCamEnabled ? '' : 'muted'}`}
                    data-tooltip={isCamEnabled ? 'Stop Video (V)' : 'Start Video (V)'}
                    aria-label={isCamEnabled ? 'Disable Camera' : 'Enable Camera'}
                  >
                    {isCamEnabled ? <VideoIcon size={20} /> : <VideoOffIcon size={20} />}
                  </button>

                  <button
                    id="toggle-screen-btn"
                    type="button"
                    onClick={toggleScreenShare}
                    className={`control-btn primary-action ${isScreenSharing ? 'active' : ''}`}
                    data-tooltip={isScreenSharing ? 'Stop Share' : 'Share Screen'}
                    aria-label={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
                  >
                    <MonitorIcon size={20} />
                  </button>

                  <button
                    id="toggle-chat-btn"
                    type="button"
                    onClick={() => openDrawerTab('chat')}
                    className={`control-btn primary-action ${isDrawerOpen && drawerTab === 'chat' ? 'active' : ''}`}
                    data-tooltip="Chat (C)"
                    aria-label="Toggle Chat"
                  >
                    <MessageSquareIcon size={19} />
                    {unreadCount > 0 && (
                      <span className="control-btn-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                    )}
                  </button>

                  <div className="dock-divider" />

                  {/* Secondary Contextual Controls */}
                  <button
                    type="button"
                    onClick={toggleHand}
                    className={`control-btn ${isHandRaised ? 'hand-active' : ''}`}
                    data-tooltip={isHandRaised ? 'Lower Hand (H)' : 'Raise Hand (H)'}
                    aria-label={isHandRaised ? 'Lower Hand' : 'Raise Hand'}
                  >
                    <HandIcon size={18} />
                  </button>

                  <SignalReactions onReact={handleSignalReact} />

                  <div style={{ position: 'relative' }}>
                    <button
                      type="button"
                      onClick={() => setShowEffectsPopover((v) => !v)}
                      className={`control-btn ${videoEffect !== 'none' || showEffectsPopover ? 'active' : ''}`}
                      data-tooltip="Video Effects"
                      aria-label="Video Effects"
                      aria-expanded={showEffectsPopover}
                    >
                      <SlidersIcon size={17} />
                    </button>
                    {showEffectsPopover && (
                      <div className="effects-popover" role="menu">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Camera Effects</span>
                          <button type="button" onClick={() => setShowEffectsPopover(false)} className="toast-dismiss" aria-label="Close effects">
                            <CloseIcon size={13} />
                          </button>
                        </div>
                        {VIDEO_EFFECTS.map((eff) => (
                          <button
                            key={eff.id}
                            type="button"
                            className={`effect-option-btn ${videoEffect === eff.id ? 'active' : ''}`}
                            onClick={() => {
                              applyVideoEffect(eff.id);
                              setShowEffectsPopover(false);
                            }}
                          >
                            <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{eff.label}</span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{eff.description}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    id="toggle-recording-btn"
                    type="button"
                    onClick={isRecording ? stopRecordingCallDirectly : startRecordingCall}
                    className={`control-btn ${isRecording ? 'active recording' : ''}`}
                    data-tooltip={isRecording ? 'Stop Recording' : 'Record'}
                    aria-label={isRecording ? 'Stop Recording' : 'Record Session'}
                  >
                    <RecordDotIcon size={18} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowShortcuts((v) => !v)}
                    className={`control-btn ${showShortcuts ? 'active' : ''}`}
                    data-tooltip="Shortcuts (?)"
                    aria-label="Keyboard Shortcuts"
                  >
                    <KeyboardIcon size={17} />
                  </button>

                  <div className="dock-divider" />

                  <button id="leave-call-btn" type="button" onClick={handleLeave} className="btn-leave-meeting">
                    <PhoneOffIcon size={17} />
                    <span>Leave</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right Drawer: Chat & Participants */}
            {isDrawerOpen && (
              <aside className="chat-drawer">
                <div className="chat-header">
                  <div className="drawer-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={drawerTab === 'chat'}
                      className={`drawer-tab-btn ${drawerTab === 'chat' ? 'active' : ''}`}
                      onClick={() => setDrawerTab('chat')}
                    >
                      <MessageSquareIcon size={14} />
                      <span>Chat</span>
                      {chatMessages.length > 0 && <span>({chatMessages.length})</span>}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={drawerTab === 'participants'}
                      className={`drawer-tab-btn ${drawerTab === 'participants' ? 'active' : ''}`}
                      onClick={() => setDrawerTab('participants')}
                    >
                      <UsersIcon size={14} />
                      <span>People ({totalParticipants})</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    className="modal-close"
                    style={{ width: '28px', height: '28px' }}
                    aria-label="Close panel"
                  >
                    <CloseIcon size={14} />
                  </button>
                </div>

                {drawerTab === 'chat' ? (
                  <>
                    <div className="chat-messages-scroll">
                      {chatMessages.length === 0 ? (
                        <div className="empty-state" style={{ padding: '32px 16px' }}>
                          <div className="empty-state-icon" style={{ width: '46px', height: '46px' }}>
                            <MessageSquareIcon size={20} />
                          </div>
                          <span className="empty-state-title" style={{ fontSize: '0.88rem' }}>No messages yet</span>
                          <span className="empty-state-desc" style={{ fontSize: '0.78rem' }}>
                            Messages sent here are visible to everyone in the room.
                          </span>
                        </div>
                      ) : (
                        chatMessages.map((msg, index) => {
                          const isSelf = msg.senderId === user.id;
                          return (
                            <div key={msg._id || index} className={`chat-bubble-card ${isSelf ? 'self' : ''}`}>
                              <div className="bubble-meta">
                                <span>{isSelf ? 'You' : msg.senderName}</span>
                                <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                              <div>{msg.message}</div>
                            </div>
                          );
                        })
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    {typingText && (
                      <div className="typing-indicator" aria-live="polite">
                        <span className="typing-dots" aria-hidden="true">
                          <span /><span /><span />
                        </span>
                        <span>{typingText}...</span>
                      </div>
                    )}

                    <form onSubmit={handleSendChat} className="chat-composer-bar">
                      <input
                        id="chat-input"
                        type="text"
                        className="glass-input"
                        placeholder="Send a message..."
                        value={chatInput}
                        onChange={handleChatInputChange}
                        style={{ padding: '9px 12px', fontSize: '0.86rem' }}
                      />
                      <button
                        id="send-chat-btn"
                        type="submit"
                        className="btn-primary"
                        style={{ padding: '9px 14px' }}
                        disabled={!chatInput.trim()}
                        aria-label="Send message"
                      >
                        <SendIcon size={16} />
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="participants-list">
                    {allTiles.map((tile) => (
                      <div key={tile.id} className="participant-row">
                        <div className="participant-row-info">
                          <span className="avatar-circle" style={{ width: '32px', height: '32px', fontSize: '0.8rem' }}>
                            {(tile.username || 'U').substring(0, 1).toUpperCase()}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="participant-row-name">{tile.displayName}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              {tile.screenEnabled
                                ? 'Presenting screen'
                                : tile.qualityInfo
                                  ? `${tile.qualityInfo.quality}${tile.qualityInfo.rttMs != null ? ` (${tile.qualityInfo.rttMs} ms)` : ''}`
                                  : tile.isLocal ? 'Local participant' : 'Connected'}
                            </div>
                          </div>
                        </div>

                        <div className="participant-row-status">
                          {tile.handEnabled && (
                            <span title="Hand raised" style={{ color: 'var(--warning)', display: 'inline-flex' }}>
                              <HandIcon size={15} />
                            </span>
                          )}
                          <span style={{ color: tile.audioEnabled ? 'var(--text-secondary)' : 'var(--danger)', display: 'inline-flex' }}>
                            {tile.audioEnabled ? <MicIcon size={15} /> : <MicOffIcon size={15} />}
                          </span>
                          <span style={{ color: tile.videoEnabled ? 'var(--text-secondary)' : 'var(--danger)', display: 'inline-flex' }}>
                            {tile.videoEnabled ? <VideoIcon size={15} /> : <VideoOffIcon size={15} />}
                          </span>
                          {totalParticipants > 1 && (
                            <button
                              type="button"
                              onClick={() => handleTogglePin(tile.id)}
                              className={`tile-pin-btn ${pinnedId === tile.id ? 'active' : ''}`}
                              style={{ width: '26px', height: '26px' }}
                              title={pinnedId === tile.id ? 'Unpin' : 'Pin'}
                              aria-label={pinnedId === tile.id ? 'Unpin participant' : 'Pin participant'}
                            >
                              <PinIcon size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </aside>
            )}
          </div>

          {/* Shortcuts Popover */}
          {showShortcuts && (
            <div className="shortcut-popover slide-up-in" role="dialog" aria-label="Keyboard shortcuts">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>Keyboard Shortcuts</span>
                <button type="button" onClick={() => setShowShortcuts(false)} className="toast-dismiss" aria-label="Close shortcuts">
                  <CloseIcon size={14} />
                </button>
              </div>
              <div className="shortcut-row"><span>Toggle Microphone</span><kbd className="kbd">M</kbd></div>
              <div className="shortcut-row"><span>Toggle Camera</span><kbd className="kbd">V</kbd></div>
              <div className="shortcut-row"><span>Raise / Lower Hand</span><kbd className="kbd">H</kbd></div>
              <div className="shortcut-row"><span>Toggle Chat</span><kbd className="kbd">C</kbd></div>
              <div className="shortcut-row"><span>Show Shortcuts</span><kbd className="kbd">?</kbd></div>
            </div>
          )}
        </>
      )}

      {/* Save Recording Modal */}
      {showRecordingSaveModal && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isUploading) {
              setShowRecordingSaveModal(false);
              recordedChunksRef.current = [];
            }
          }}
        >
          <div className="modal-content-card glass-panel slide-up-in" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 style={{ fontSize: '1.3rem' }}>Save Session Recording</h2>
            </div>

            <form onSubmit={handleSaveRecording}>
              <div className="form-group">
                <label htmlFor="recording-title-input" className="form-label">Recording Title</label>
                <input
                  id="recording-title-input"
                  type="text"
                  className="glass-input"
                  required
                  value={recordingTitle}
                  onChange={(e) => setRecordingTitle(e.target.value)}
                />
              </div>

              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '22px', lineHeight: 1.55 }}>
                Duration: <strong style={{ color: 'var(--primary-light)' }}>{formatDuration(recordingDuration)}</strong>
                <br />
                The recording will be uploaded and made accessible on the dashboard.
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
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
                  id="save-recording-btn"
                  type="submit"
                  className="btn-primary"
                  disabled={isUploading}
                >
                  {isUploading ? 'Uploading...' : (
                    <>
                      <span>Save &amp; Upload</span>
                      <UploadIcon size={15} />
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
