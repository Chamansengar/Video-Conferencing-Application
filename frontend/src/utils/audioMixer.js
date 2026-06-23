/**
 * Web Audio Mixer Utility
 * Combines multiple audio MediaStreams (local mic + remote peers) into a single mixed MediaStream track
 */
export const mixAudioStreams = (localStream, remoteStreamsMap) => {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      console.warn("Web Audio API is not supported in this browser");
      return null;
    }

    const audioCtx = new AudioContextClass();
    const destination = audioCtx.createMediaStreamDestination();
    let sources = [];
    let hasAudio = false;

    // 1. Add local microphone audio if available
    if (localStream && localStream.getAudioTracks().length > 0) {
      const micStream = new MediaStream([localStream.getAudioTracks()[0]]);
      const source = audioCtx.createMediaStreamSource(micStream);
      source.connect(destination);
      sources.push(source);
      hasAudio = true;
    }

    // 2. Add all remote peer audios
    remoteStreamsMap.forEach((peerStream) => {
      if (peerStream && peerStream.getAudioTracks().length > 0) {
        const peerAudioStream = new MediaStream([peerStream.getAudioTracks()[0]]);
        const source = audioCtx.createMediaStreamSource(peerAudioStream);
        source.connect(destination);
        sources.push(source);
        hasAudio = true;
      }
    });

    if (!hasAudio) {
      console.log("[AudioMixer] No audio tracks found to mix");
      return null;
    }

    console.log(`[AudioMixer] Successfully mixed ${sources.length} audio sources`);
    return {
      mixedStream: destination.stream,
      close: () => {
        // Cleanup resources
        sources.forEach(src => src.disconnect());
        audioCtx.close();
        console.log("[AudioMixer] Closed audio context");
      }
    };
  } catch (error) {
    console.error("[AudioMixer] Error mixing audio streams:", error);
    return null;
  }
};
