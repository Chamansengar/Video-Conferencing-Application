export const VIDEO_EFFECTS = [
  { id: 'none', label: 'Original', description: 'Unfiltered camera feed' },
  { id: 'soft-blur', label: 'Backdrop Blur', description: 'Softens surrounding background' },
  { id: 'studio', label: 'Studio Light', description: 'Balanced contrast and vignette' },
  { id: 'warm', label: 'Warm Tone', description: 'Soft natural warm lighting' },
  { id: 'mono', label: 'Monochrome', description: 'High-contrast grayscale' }
];

/**
 * Creates a Canvas2D-backed video track processor for real-time client-side effects.
 * Zero external CDN/ML model dependencies; works offline and across all modern browsers.
 */
export function createVideoEffectProcessor(rawStream) {
  const videoTrack = rawStream?.getVideoTracks()?.[0];
  if (!videoTrack) {
    return null;
  }

  const settings = videoTrack.getSettings ? videoTrack.getSettings() : {};
  const width = settings.width || 1280;
  const height = settings.height || 720;

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([videoTrack]);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  let currentEffect = 'none';
  let timerId = null;
  let destroyed = false;

  const drawFrame = () => {
    if (destroyed) return;
    if (video.readyState >= 2 && ctx) {
      const w = canvas.width;
      const h = canvas.height;
      ctx.save();
      ctx.clearRect(0, 0, w, h);

      if (currentEffect === 'soft-blur') {
        // Draw blurred ambient backdrop
        ctx.filter = 'blur(14px) brightness(0.92)';
        ctx.drawImage(video, -20, -20, w + 40, h + 40);

        // Clip crisp center portrait oval
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.52, w * 0.27, h * 0.44, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.filter = 'contrast(1.04) brightness(1.03)';
        ctx.drawImage(video, 0, 0, w, h);
        ctx.restore();

        // Subtle feathered radial mask transition
        const grad = ctx.createRadialGradient(w / 2, h * 0.52, w * 0.18, w / 2, h * 0.52, w * 0.36);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(7,8,15,0.18)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else if (currentEffect === 'studio') {
        ctx.filter = 'contrast(1.08) brightness(1.06) saturate(1.05)';
        ctx.drawImage(video, 0, 0, w, h);
        const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.72);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(0,0,0,0.34)');
        ctx.filter = 'none';
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      } else if (currentEffect === 'warm') {
        ctx.filter = 'sepia(0.16) saturate(1.12) brightness(1.04) contrast(1.03)';
        ctx.drawImage(video, 0, 0, w, h);
      } else if (currentEffect === 'mono') {
        ctx.filter = 'grayscale(1) contrast(1.12) brightness(1.02)';
        ctx.drawImage(video, 0, 0, w, h);
      } else {
        ctx.filter = 'none';
        ctx.drawImage(video, 0, 0, w, h);
      }

      ctx.restore();
    }
  };

  const processedStream = canvas.captureStream(30);
  const processedTrack = processedStream.getVideoTracks()[0];

  const startLoop = () => {
    if (timerId) return;
    video.play().catch(() => {});
    timerId = setInterval(drawFrame, 1000 / 30);
  };

  const stopLoop = () => {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  };

  const setEffect = (effectId) => {
    currentEffect = effectId || 'none';
    if (currentEffect === 'none') {
      stopLoop();
    } else {
      startLoop();
    }
  };

  const cleanup = () => {
    destroyed = true;
    stopLoop();
    processedTrack.stop();
    video.srcObject = null;
  };

  return {
    processedTrack,
    setEffect,
    cleanup
  };
}
