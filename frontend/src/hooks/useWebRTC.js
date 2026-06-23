import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { setupSenderE2EE, setupReceiverE2EE } from '../utils/e2ee.js';

const SIGNALING_SERVER = 'http://localhost:5000';

export const useWebRTC = (roomId, user, e2eePasscode) => {
  const [localStream, setLocalStream] = useState(null);
  const [peers, setPeers] = useState([]); // List of { socketId, userId, username, audioEnabled, videoEnabled, screenEnabled }
  const [peerStreams, setPeerStreams] = useState(new Map()); // Map of socketId -> MediaStream
  const [socketObj, setSocketObj] = useState(null);
  
  const socketRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peerConnectionsRef = useRef(new Map()); // Map of socketId -> RTCPeerConnection
  const peerStreamsRef = useRef(new Map()); // Map of socketId -> MediaStream

  const [isMicEnabled, setIsMicEnabled] = useState(true);
  const [isCamEnabled, setIsCamEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  // Helper: Get configuration for Peer Connections (STUN server is enough for local/lan environments)
  const getPeerConfig = () => ({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ],
    encodedInsertableStreams: !!e2eePasscode
  });

  // Force re-render of streams state
  const syncStreamsState = () => {
    setPeerStreams(new Map(peerStreamsRef.current));
  };

  // 1. CLEANUP UTILITY
  const leaveRoom = useCallback(() => {
    console.log('[WebRTC] Leaving room and cleaning up...');
    
    // Stop local camera/mic stream
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }

    // Stop screen share if any
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach(track => track.stop());
      screenStreamRef.current = null;
      setIsScreenSharing(false);
    }

    // Close all Peer Connections
    peerConnectionsRef.current.forEach((pc) => {
      pc.close();
    });
    peerConnectionsRef.current.clear();
    peerStreamsRef.current.clear();
    syncStreamsState();
    setPeers([]);

    // Disconnect socket
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, []);

  // 2. CREATE A NEW PEER CONNECTION
  const createPeerConnection = useCallback((peerSocketId, peerUsername, shouldCreateOffer) => {
    if (peerConnectionsRef.current.has(peerSocketId)) {
      return peerConnectionsRef.current.get(peerSocketId);
    }

    console.log(`[WebRTC] Creating RTCPeerConnection for ${peerUsername} (${peerSocketId})`);
    const pc = new RTCPeerConnection(getPeerConfig());
    
    peerConnectionsRef.current.set(peerSocketId, pc);

    // Track candidates to send
    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit('signal', {
          targetSocketId: peerSocketId,
          signalData: { type: 'candidate', candidate: event.candidate }
        });
      }
    };

    // Capture incoming remote tracks
    pc.ontrack = (event) => {
      console.log(`[WebRTC] Received remote track from ${peerUsername}: ${event.track.kind}`);
      
      let stream = peerStreamsRef.current.get(peerSocketId);
      if (!stream) {
        stream = new MediaStream();
        peerStreamsRef.current.set(peerSocketId, stream);
      }
      
      stream.addTrack(event.track);
      
      // Setup decryption if passcode is set
      if (e2eePasscode) {
        const receiver = pc.getReceivers().find(r => r.track && r.track.id === event.track.id);
        if (receiver) {
          setupReceiverE2EE(receiver, e2eePasscode);
        }
      }

      syncStreamsState();
    };

    // Handle connection state changes
    pc.onconnectionstatechange = () => {
      console.log(`[WebRTC] Connection state with ${peerUsername}: ${pc.connectionState}`);
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        // Peer disconnected
        closePeer(peerSocketId);
      }
    };

    // Attach local stream tracks to this peer connection
    const currentStream = screenStreamRef.current || localStreamRef.current;
    if (currentStream) {
      currentStream.getTracks().forEach(track => {
        const sender = pc.addTrack(track, currentStream);
        
        // Setup encryption if passcode is set
        if (e2eePasscode) {
          setupSenderE2EE(sender, e2eePasscode);
        }
      });
    }

    // If we are the initiating peer, create the Offer
    if (shouldCreateOffer) {
      pc.createOffer().then(offer => {
        return pc.setLocalDescription(offer);
      }).then(() => {
        if (socketRef.current) {
          socketRef.current.emit('signal', {
            targetSocketId: peerSocketId,
            signalData: pc.localDescription
          });
        }
      }).catch(err => {
        console.error(`[WebRTC] Error creating offer for ${peerUsername}:`, err);
      });
    }

    return pc;
  }, [e2eePasscode]);

  // 3. CLOSE AN ACTIVE PEER
  const closePeer = useCallback((peerSocketId) => {
    console.log(`[WebRTC] Closing connection for peer ${peerSocketId}`);
    
    const pc = peerConnectionsRef.current.get(peerSocketId);
    if (pc) {
      pc.close();
      peerConnectionsRef.current.delete(peerSocketId);
    }

    peerStreamsRef.current.delete(peerSocketId);
    syncStreamsState();

    setPeers(prev => prev.filter(p => p.socketId !== peerSocketId));
  }, []);

  // Initialize Socket.io signaling and GetUserMedia
  useEffect(() => {
    if (!roomId || !user) return;

    // Capture Local Camera & Microphone
    navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 }
      },
      audio: true
    }).then(stream => {
      console.log('[WebRTC] Captured local media successfully');
      localStreamRef.current = stream;
      setLocalStream(stream);

      // Connect to Socket.io Signaling Server
      const newSocket = io(SIGNALING_SERVER);
      socketRef.current = newSocket;
      setSocketObj(newSocket);

      // Join Room
      socketRef.current.emit('join-room', {
        roomId,
        userId: user.id,
        username: user.username
      });

      // Receive existing participants in the room
      socketRef.current.on('room-users', (users) => {
        console.log('[Room] Active participants:', users);
        setPeers(users.map(u => ({
          ...u,
          audioEnabled: true,
          videoEnabled: true,
          screenEnabled: false
        })));

        // Initiate WebRTC connection mesh to all existing participants (we are the offerer)
        users.forEach(u => {
          createPeerConnection(u.socketId, u.username, true);
        });
      });

      // Receive notice when a new peer joins
      socketRef.current.on('peer-joined', ({ socketId, userId, username }) => {
        console.log(`[Room] New peer joined: ${username} (${socketId})`);
        setPeers(prev => [
          ...prev.filter(p => p.socketId !== socketId),
          { socketId, userId, username, audioEnabled: true, videoEnabled: true, screenEnabled: false }
        ]);

        // Await their incoming offer (they will initiate connection to us, or we wait)
        createPeerConnection(socketId, username, false);
      });

      // Receive WebRTC signaling details
      socketRef.current.on('signal', async ({ senderSocketId, signalData }) => {
        const senderPeer = peers.find(p => p.socketId === senderSocketId);
        const username = senderPeer ? senderPeer.username : 'Unknown';
        
        let pc = peerConnectionsRef.current.get(senderSocketId);
        if (!pc) {
          pc = createPeerConnection(senderSocketId, username, false);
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
            
            socketRef.current.emit('signal', {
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

      // Receive participant state updates (mic toggle, camera toggle, screen-share toggle)
      socketRef.current.on('peer-media-toggled', ({ socketId, trackType, isEnabled }) => {
        setPeers(prev => prev.map(p => {
          if (p.socketId === socketId) {
            if (trackType === 'audio') return { ...p, audioEnabled: isEnabled };
            if (trackType === 'video') return { ...p, videoEnabled: isEnabled };
            if (trackType === 'screen') return { ...p, screenEnabled: isEnabled };
          }
          return p;
        }));
      });

      // Receive notice when a peer leaves
      socketRef.current.on('peer-left', ({ socketId }) => {
        closePeer(socketId);
      });

    }).catch(err => {
      console.error('[WebRTC] Error acquiring local camera/mic media:', err);
      alert("Failed to access camera and microphone. Please ensure permissions are granted!");
    });

    return () => {
      leaveRoom();
    };
  }, [roomId, user, e2eePasscode, createPeerConnection, closePeer, leaveRoom]);

  // 4. TOGGLE LOCAL MICROPHONE
  const toggleMic = useCallback(() => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        const nextState = !audioTrack.enabled;
        audioTrack.enabled = nextState;
        setIsMicEnabled(nextState);

        // Tell everyone in the room we toggled our microphone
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
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      if (videoTrack) {
        const nextState = !videoTrack.enabled;
        videoTrack.enabled = nextState;
        setIsCamEnabled(nextState);

        // Tell everyone in the room we toggled our camera
        if (socketRef.current) {
          socketRef.current.emit('toggle-media', {
            trackType: 'video',
            isEnabled: nextState
          });
        }
      }
    }
  }, []);

  // 6. TOGGLE SCREEN SHARING
  const toggleScreenShare = useCallback(() => {
    if (!isScreenSharing) {
      // START SCREEN SHARING
      navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false // We use Web Audio API to mix audio, capturing screen audio is optionally captured by system
      }).then(screenStream => {
        screenStreamRef.current = screenStream;
        setIsScreenSharing(true);

        const screenTrack = screenStream.getVideoTracks()[0];
        
        // Swap video tracks on all active Peer Connections
        peerConnectionsRef.current.forEach((pc) => {
          const senders = pc.getSenders();
          const videoSender = senders.find(s => s.track && s.track.kind === 'video');
          if (videoSender) {
            videoSender.replaceTrack(screenTrack);
          }
        });

        // Broadcast screen sharing state to peers
        if (socketRef.current) {
          socketRef.current.emit('toggle-media', {
            trackType: 'screen',
            isEnabled: true
          });
        }

        // Handle user stopping screen share from standard browser bar
        screenTrack.onended = () => {
          stopScreenShareDirectly();
        };

      }).catch(err => {
        console.error('[WebRTC] Error acquiring screen stream:', err);
      });
    } else {
      // STOP SCREEN SHARING
      stopScreenShareDirectly();
    }
  }, [isScreenSharing]);

  // Stop screen share and revert back to camera
  const stopScreenShareDirectly = () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach(track => track.stop());
      screenStreamRef.current = null;
    }
    
    setIsScreenSharing(false);

    // Revert video tracks back to camera on all peer connections
    if (localStreamRef.current) {
      const cameraTrack = localStreamRef.current.getVideoTracks()[0];
      peerConnectionsRef.current.forEach((pc) => {
        const senders = pc.getSenders();
        const videoSender = senders.find(s => s.track && s.track.kind === 'video');
        if (videoSender && cameraTrack) {
          videoSender.replaceTrack(cameraTrack);
        }
      });
    }

    // Broadcast change
    if (socketRef.current) {
      socketRef.current.emit('toggle-media', {
        trackType: 'screen',
        isEnabled: false
      });
    }
  };

  return {
    localStream,
    peers,
    peerStreams,
    socket: socketObj,
    isMicEnabled,
    isCamEnabled,
    isScreenSharing,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    leaveRoom
  };
};
