import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { setupSenderE2EE, setupReceiverE2EE } from '../utils/e2ee.js';
import { createVideoEffectProcessor } from '../utils/videoEffects.js';

const SIGNALING_SERVER =
  import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV ? 'http://localhost:5000' : window.location.origin);

export const useWebRTC = (roomId, user, e2eePasscode, options = {}) => {
  const {
    initialMicEnabled = true,
    initialCamEnabled = true,
    audioDeviceId = '',
    videoDeviceId = '',
    initialVideoEffect = 'none'
  } = options;

  const [localStream, setLocalStream] = useState(null);
  const [peers, setPeers] = useState([]); // { socketId, userId, username, audioEnabled, videoEnabled, screenEnabled, handEnabled }
  const [peerStreams, setPeerStreams] = useState(new Map());
  const [socketObj, setSocketObj] = useState(null);

  const socketRef = useRef(null);
  const rawStreamRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const effectProcessorRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const peerStreamsRef = useRef(new Map());

  const [isMicEnabled, setIsMicEnabled] = useState(initialMicEnabled);
  const [isCamEnabled, setIsCamEnabled] = useState(initialCamEnabled);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [videoEffect, setVideoEffect] = useState(initialVideoEffect);

  const [connectionQuality, setConnectionQuality] = useState('ready'); // 'ready' | 'connecting' | 'excellent' | 'good' | 'fair'
  const [peerQualities, setPeerQualities] = useState(new Map());

  const micRef = useRef(initialMicEnabled);
  const camRef = useRef(initialCamEnabled);
  const handRef = useRef(false);
  const screenRef = useRef(false);

  useEffect(() => {
    micRef.current = isMicEnabled;
  }, [isMicEnabled]);

  useEffect(() => {
    camRef.current = isCamEnabled;
  }, [isCamEnabled]);

  useEffect(() => {
    handRef.current = isHandRaised;
  }, [isHandRaised]);

  useEffect(() => {
    screenRef.current = isScreenSharing;
  }, [isScreenSharing]);

  const getPeerConfig = () => ({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ],
    encodedInsertableStreams: !!e2eePasscode
  });

  const syncStreamsState = () => {
    setPeerStreams(new Map(peerStreamsRef.current));
  };

  // Helper to swap outgoing video track on all active RTCPeerConnections
  const replaceOutgoingVideoTrack = useCallback((newTrack) => {
    if (!newTrack) return;
    peerConnectionsRef.current.forEach((pc) => {
      const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (videoSender) {
        videoSender.replaceTrack(newTrack).catch((err) => {
          console.warn('[WebRTC] replaceTrack warning:', err);
        });
      }
    });
  }, []);

  const buildLocalStreamForEffect = useCallback((rawStream, effectId) => {
    if (!rawStream) return null;
    const audioTracks = rawStream.getAudioTracks();
    const rawVideoTrack = rawStream.getVideoTracks()[0];

    if (!effectId || effectId === 'none' || !rawVideoTrack) {
      if (effectProcessorRef.current) {
        effectProcessorRef.current.setEffect('none');
      }
      return rawStream;
    }

    if (!effectProcessorRef.current) {
      effectProcessorRef.current = createVideoEffectProcessor(rawStream);
    }
    if (!effectProcessorRef.current) {
      return rawStream;
    }

    effectProcessorRef.current.setEffect(effectId);
    const processedTrack = effectProcessorRef.current.processedTrack;
    return new MediaStream([processedTrack, ...audioTracks]);
  }, []);

  const applyVideoEffect = useCallback((effectId) => {
    setVideoEffect(effectId);
    if (!rawStreamRef.current) return;

    const updatedStream = buildLocalStreamForEffect(rawStreamRef.current, effectId);
    localStreamRef.current = updatedStream;
    setLocalStream(updatedStream);

    if (!screenRef.current) {
      const activeVideoTrack = updatedStream.getVideoTracks()[0];
      replaceOutgoingVideoTrack(activeVideoTrack);
    }
  }, [buildLocalStreamForEffect, replaceOutgoingVideoTrack]);

  // 1. CLEANUP UTILITY
  const leaveRoom = useCallback(() => {
    if (effectProcessorRef.current) {
      effectProcessorRef.current.cleanup();
      effectProcessorRef.current = null;
    }

    if (rawStreamRef.current) {
      rawStreamRef.current.getTracks().forEach((track) => track.stop());
      rawStreamRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      setIsScreenSharing(false);
    }

    peerConnectionsRef.current.forEach((pc) => pc.close());
    peerConnectionsRef.current.clear();
    peerStreamsRef.current.clear();
    syncStreamsState();
    setPeers([]);
    setPeerQualities(new Map());
    setConnectionQuality('ready');

    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, []);

  // 2. CLOSE AN ACTIVE PEER
  const closePeer = useCallback((peerSocketId) => {
    const pc = peerConnectionsRef.current.get(peerSocketId);
    if (pc) {
      pc.close();
      peerConnectionsRef.current.delete(peerSocketId);
    }

    peerStreamsRef.current.delete(peerSocketId);
    syncStreamsState();
    setPeers((prev) => prev.filter((p) => p.socketId !== peerSocketId));
    setPeerQualities((prev) => {
      const next = new Map(prev);
      next.delete(peerSocketId);
      return next;
    });
  }, []);

  // 3. CREATE A NEW PEER CONNECTION
  const createPeerConnection = useCallback((peerSocketId, peerUsername, shouldCreateOffer) => {
    if (peerConnectionsRef.current.has(peerSocketId)) {
      return peerConnectionsRef.current.get(peerSocketId);
    }

    const pc = new RTCPeerConnection(getPeerConfig());
    peerConnectionsRef.current.set(peerSocketId, pc);

    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit('signal', {
          targetSocketId: peerSocketId,
          signalData: { type: 'candidate', candidate: event.candidate }
        });
      }
    };

    pc.ontrack = (event) => {
      let stream = peerStreamsRef.current.get(peerSocketId);
      if (!stream) {
        stream = new MediaStream();
        peerStreamsRef.current.set(peerSocketId, stream);
      }

      stream.addTrack(event.track);

      if (e2eePasscode) {
        const receiver = pc.getReceivers().find((r) => r.track && r.track.id === event.track.id);
        if (receiver) {
          setupReceiverE2EE(receiver, e2eePasscode);
        }
      }

      syncStreamsState();
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        closePeer(peerSocketId);
      }
    };

    const currentStream = screenStreamRef.current || localStreamRef.current;
    if (currentStream) {
      currentStream.getTracks().forEach((track) => {
        const sender = pc.addTrack(track, currentStream);
        if (e2eePasscode) {
          setupSenderE2EE(sender, e2eePasscode);
        }
      });
    }

    if (shouldCreateOffer) {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          if (socketRef.current) {
            socketRef.current.emit('signal', {
              targetSocketId: peerSocketId,
              signalData: pc.localDescription
            });
          }
        })
        .catch((err) => {
          console.error(`[WebRTC] Error creating offer for ${peerUsername}:`, err);
        });
    }

    return pc;
  }, [e2eePasscode, closePeer]);

  // Broadcast current local media states (useful right after join)
  const broadcastLocalStates = useCallback(() => {
    if (!socketRef.current) return;
    if (!micRef.current) {
      socketRef.current.emit('toggle-media', { trackType: 'audio', isEnabled: false });
    }
    if (!camRef.current) {
      socketRef.current.emit('toggle-media', { trackType: 'video', isEnabled: false });
    }
    if (handRef.current) {
      socketRef.current.emit('toggle-media', { trackType: 'hand', isEnabled: true });
    }
  }, []);

  // Initialize Socket.io signaling and GetUserMedia
  useEffect(() => {
    if (!roomId || !user) return;
    let isCancelled = false;

    const acquireMedia = async () => {
      const videoConstraint = videoDeviceId
        ? { deviceId: { exact: videoDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
      const audioConstraint = audioDeviceId ? { deviceId: { exact: audioDeviceId } } : true;

      try {
        return await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: audioConstraint });
      } catch (err) {
        console.warn('[WebRTC] Exact device constraint fallback:', err);
        return await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }
    };

    acquireMedia()
      .then((stream) => {
        if (isCancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = initialMicEnabled;
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) videoTrack.enabled = initialCamEnabled;

        setIsMicEnabled(initialMicEnabled);
        setIsCamEnabled(initialCamEnabled);
        micRef.current = initialMicEnabled;
        camRef.current = initialCamEnabled;

        rawStreamRef.current = stream;
        const activeLocalStream = buildLocalStreamForEffect(stream, initialVideoEffect);
        localStreamRef.current = activeLocalStream;
        setLocalStream(activeLocalStream);

        const newSocket = io(SIGNALING_SERVER);
        socketRef.current = newSocket;
        setSocketObj(newSocket);

        newSocket.emit('join-room', {
          roomId,
          userId: user.id,
          username: user.username
        });

        newSocket.on('room-users', (users) => {
          setPeers(users.map((u) => ({
            ...u,
            audioEnabled: true,
            videoEnabled: true,
            screenEnabled: false,
            handEnabled: false
          })));

          users.forEach((u) => {
            createPeerConnection(u.socketId, u.username, true);
          });
          broadcastLocalStates();
        });

        newSocket.on('peer-joined', ({ socketId, userId, username }) => {
          setPeers((prev) => [
            ...prev.filter((p) => p.socketId !== socketId),
            { socketId, userId, username, audioEnabled: true, videoEnabled: true, screenEnabled: false, handEnabled: false }
          ]);

          createPeerConnection(socketId, username, false);
          broadcastLocalStates();
        });

        newSocket.on('signal', async ({ senderSocketId, signalData }) => {
          let pc = peerConnectionsRef.current.get(senderSocketId);
          if (!pc) {
            pc = createPeerConnection(senderSocketId, 'Participant', false);
          }

          const processCandidateQueue = async (peerConn) => {
            if (peerConn.candidateQueue) {
              for (const candidate of peerConn.candidateQueue) {
                try {
                  await peerConn.addIceCandidate(new RTCIceCandidate(candidate));
                } catch (e) {
                  console.error('[WebRTC] Queue candidate error:', e);
                }
              }
              peerConn.candidateQueue = [];
            }
          };

          try {
            if (signalData.type === 'offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(signalData));
              await processCandidateQueue(pc);

              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);

              newSocket.emit('signal', {
                targetSocketId: senderSocketId,
                signalData: pc.localDescription
              });
            } else if (signalData.type === 'answer') {
              await pc.setRemoteDescription(new RTCSessionDescription(signalData));
              await processCandidateQueue(pc);
            } else if (signalData.type === 'candidate') {
              if (pc.remoteDescription && pc.remoteDescription.type) {
                await pc.addIceCandidate(new RTCIceCandidate(signalData.candidate));
              } else {
                if (!pc.candidateQueue) pc.candidateQueue = [];
                pc.candidateQueue.push(signalData.candidate);
              }
            }
          } catch (error) {
            console.error('[WebRTC] Signaling parsing error:', error);
          }
        });

        newSocket.on('peer-media-toggled', ({ socketId, trackType, isEnabled }) => {
          setPeers((prev) => prev.map((p) => {
            if (p.socketId === socketId) {
              if (trackType === 'audio') return { ...p, audioEnabled: isEnabled };
              if (trackType === 'video') return { ...p, videoEnabled: isEnabled };
              if (trackType === 'screen') return { ...p, screenEnabled: isEnabled };
              if (trackType === 'hand') return { ...p, handEnabled: isEnabled };
            }
            return p;
          }));
        });

        newSocket.on('peer-left', ({ socketId }) => {
          closePeer(socketId);
        });
      })
      .catch((err) => {
        console.error('[WebRTC] Error acquiring local camera/mic media:', err);
      });

    return () => {
      isCancelled = true;
      leaveRoom();
    };
  }, [
    roomId,
    user,
    e2eePasscode,
    initialMicEnabled,
    initialCamEnabled,
    audioDeviceId,
    videoDeviceId,
    initialVideoEffect,
    buildLocalStreamForEffect,
    broadcastLocalStates,
    createPeerConnection,
    closePeer,
    leaveRoom
  ]);

  // Monitor WebRTC connection quality stats every 3s
  useEffect(() => {
    if (!roomId) return;
    const interval = setInterval(async () => {
      const entries = Array.from(peerConnectionsRef.current.entries());
      if (entries.length === 0) {
        setConnectionQuality('ready');
        setPeerQualities(new Map());
        return;
      }

      const nextMap = new Map();
      let worstRank = 3; // 3=excellent, 2=good, 1=fair, 0=connecting

      for (const [socketId, pc] of entries) {
        if (pc.connectionState !== 'connected') {
          nextMap.set(socketId, { quality: 'connecting', rttMs: null });
          worstRank = Math.min(worstRank, 0);
          continue;
        }

        try {
          const stats = await pc.getStats();
          let rttSeconds = null;
          stats.forEach((report) => {
            if (report.type === 'candidate-pair' && report.state === 'succeeded' && typeof report.currentRoundTripTime === 'number') {
              rttSeconds = report.currentRoundTripTime;
            }
          });

          if (rttSeconds === null) {
            nextMap.set(socketId, { quality: 'excellent', rttMs: null });
          } else {
            const rttMs = Math.round(rttSeconds * 1000);
            let q = 'excellent';
            let rank = 3;
            if (rttMs > 280) {
              q = 'fair';
              rank = 1;
            } else if (rttMs > 120) {
              q = 'good';
              rank = 2;
            }
            nextMap.set(socketId, { quality: q, rttMs });
            worstRank = Math.min(worstRank, rank);
          }
        } catch {
          nextMap.set(socketId, { quality: 'good', rttMs: null });
          worstRank = Math.min(worstRank, 2);
        }
      }

      const rankLabels = ['connecting', 'fair', 'good', 'excellent'];
      setPeerQualities(nextMap);
      setConnectionQuality(rankLabels[worstRank] || 'excellent');
    }, 3000);

    return () => clearInterval(interval);
  }, [roomId]);

  // 4. TOGGLE LOCAL MICROPHONE
  const toggleMic = useCallback(() => {
    const stream = rawStreamRef.current || localStreamRef.current;
    if (stream) {
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        const nextState = !audioTrack.enabled;
        audioTrack.enabled = nextState;
        setIsMicEnabled(nextState);

        if (socketRef.current) {
          socketRef.current.emit('toggle-media', {
            trackType: 'audio',
            isEnabled: nextState
          });
        }
      }
    }
  }, []);

  // 5. TOGGLE LOCAL CAMERA
  const toggleCam = useCallback(() => {
    const stream = rawStreamRef.current || localStreamRef.current;
    if (stream) {
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        const nextState = !videoTrack.enabled;
        videoTrack.enabled = nextState;
        setIsCamEnabled(nextState);

        if (socketRef.current) {
          socketRef.current.emit('toggle-media', {
            trackType: 'video',
            isEnabled: nextState
          });
        }
      }
    }
  }, []);

  // Stop screen share and revert back to camera
  const stopScreenShareDirectly = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }

    setIsScreenSharing(false);

    if (localStreamRef.current) {
      const cameraTrack = localStreamRef.current.getVideoTracks()[0];
      if (cameraTrack) {
        replaceOutgoingVideoTrack(cameraTrack);
      }
    }

    if (socketRef.current) {
      socketRef.current.emit('toggle-media', {
        trackType: 'screen',
        isEnabled: false
      });
    }
  }, [replaceOutgoingVideoTrack]);

  // 6. TOGGLE SCREEN SHARING
  const toggleScreenShare = useCallback(() => {
    if (!isScreenSharing) {
      navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false
      }).then((screenStream) => {
        screenStreamRef.current = screenStream;
        setIsScreenSharing(true);

        const screenTrack = screenStream.getVideoTracks()[0];
        replaceOutgoingVideoTrack(screenTrack);

        if (socketRef.current) {
          socketRef.current.emit('toggle-media', {
            trackType: 'screen',
            isEnabled: true
          });
        }

        screenTrack.onended = () => {
          stopScreenShareDirectly();
        };
      }).catch((err) => {
        console.error('[WebRTC] Error acquiring screen stream:', err);
      });
    } else {
      stopScreenShareDirectly();
    }
  }, [isScreenSharing, replaceOutgoingVideoTrack, stopScreenShareDirectly]);

  // 7. TOGGLE HAND RAISE
  const toggleHand = useCallback(() => {
    setIsHandRaised((prev) => {
      const next = !prev;
      if (socketRef.current) {
        socketRef.current.emit('toggle-media', {
          trackType: 'hand',
          isEnabled: next
        });
      }
      return next;
    });
  }, []);

  return {
    localStream,
    peers,
    peerStreams,
    socket: socketObj,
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
  };
};
