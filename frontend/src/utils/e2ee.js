/**
 * WebRTC End-to-End Encryption (E2EE) using Insertable Streams
 * This module intercepts media frames and encrypts/decrypts their payloads using the user-defined passcode.
 */

// Derives a byte key from a string passcode
const getBytesKey = (passcode) => {
  if (!passcode) return null;
  return new TextEncoder().encode(passcode);
};

// Scrambles frame data bytes (XOR cipher)
// Skipping a few leading bytes allows RTP packets and codecs to identify frames
// without breaking WebRTC routing.
const transformFrame = (frame, keyBytes, isEncrypt) => {
  if (!keyBytes || !frame.data) return;

  const data = new Uint8Array(frame.data);
  const skip = frame.type === 'video' ? 10 : 4; // Skip headers (10 bytes for video, 4 for audio)
  
  if (data.length <= skip) return;

  const output = new Uint8Array(data.length);
  // Copy header bytes untouched
  output.set(data.subarray(0, skip), 0);

  // Scramble/Descramble the actual payload bytes
  for (let i = skip; i < data.length; i++) {
    const keyByte = keyBytes[(i - skip) % keyBytes.length];
    
    // In XOR cipher, encryption and decryption are identical operations: A ^ B ^ B = A
    output[i] = data[i] ^ keyByte;
  }

  frame.data = output.buffer;
};

/**
 * Setup End-to-End Encryption on a sender's tracks
 * @param {RTCRtpSender} sender - The peer connection's track sender
 * @param {string} passcode - The E2EE shared secret key
 */
export const setupSenderE2EE = (sender, passcode) => {
  if (!passcode || passcode.trim() === '') return;

  // Check browser support for Insertable Streams
  const supportsInsertableStreams = 
    !!sender.track && 
    (typeof sender.createEncodedStreams === 'function');

  if (!supportsInsertableStreams) {
    console.warn(`[E2EE] Browser does not support sender insertable streams for track: ${sender.track?.kind}`);
    return;
  }

  try {
    const { readable, writable } = sender.createEncodedStreams();
    const keyBytes = getBytesKey(passcode);

    const transformer = new TransformStream({
      transform(frame, controller) {
        transformFrame(frame, keyBytes, true);
        controller.enqueue(frame);
      }
    });

    readable.pipeThrough(transformer).pipeTo(writable);
    console.log(`[E2EE] Applied sender encryption to track: ${sender.track?.kind}`);
  } catch (error) {
    console.error('[E2EE] Error setting up sender encryption:', error);
  }
};

/**
 * Setup End-to-End Decryption on a receiver's tracks
 * @param {RTCRtpReceiver} receiver - The peer connection's track receiver
 * @param {string} passcode - The E2EE shared secret key
 */
export const setupReceiverE2EE = (receiver, passcode) => {
  if (!passcode || passcode.trim() === '') return;

  // Check browser support for Insertable Streams
  const supportsInsertableStreams = 
    !!receiver.track && 
    (typeof receiver.createEncodedStreams === 'function');

  if (!supportsInsertableStreams) {
    console.warn(`[E2EE] Browser does not support receiver insertable streams for track: ${receiver.track?.kind}`);
    return;
  }

  try {
    const { readable, writable } = receiver.createEncodedStreams();
    const keyBytes = getBytesKey(passcode);

    const transformer = new TransformStream({
      transform(frame, controller) {
        transformFrame(frame, keyBytes, false);
        controller.enqueue(frame);
      }
    });

    readable.pipeThrough(transformer).pipeTo(writable);
    console.log(`[E2EE] Applied receiver decryption to track: ${receiver.track?.kind}`);
  } catch (error) {
    console.error('[E2EE] Error setting up receiver decryption:', error);
  }
};
