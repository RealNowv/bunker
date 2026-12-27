import React, { useEffect, useRef, useState } from 'react';

const gifPosterCache = new Map(); // url -> dataUrl | 'tainted'

function isGifUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /^data:image\/gif/i.test(url) || /\.gif(?:$|[?#])/i.test(url);
}

function drawCoverImage(ctx, img, targetSize) {
  const iw = img.naturalWidth || img.width || targetSize;
  const ih = img.naturalHeight || img.height || targetSize;
  const scale = Math.max(targetSize / iw, targetSize / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (targetSize - dw) / 2;
  const dy = (targetSize - dh) / 2;
  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, dx, dy, dw, dh);
}

export default function Avatar({
  name = '?',
  color = '#5865f2',
  url = null,
  size = 34,
  className = '',
  style = {},
  animateGif = true,
}) {
  const [failed, setFailed] = useState(false);
  const [posterUrl, setPosterUrl] = useState(() => {
    const cached = url ? gifPosterCache.get(url) : null;
    return cached && cached !== 'tainted' ? cached : null;
  });
  const [useTaintedCanvas, setUseTaintedCanvas] = useState(() => (url ? gifPosterCache.get(url) === 'tainted' : false));
  const canvasRef = useRef(null);

  const shouldFreezeGif = Boolean(url && !failed && !animateGif && isGifUrl(url));

  useEffect(() => {
    setFailed(false);
    const cached = url ? gifPosterCache.get(url) : null;
    setPosterUrl(cached && cached !== 'tainted' ? cached : null);
    setUseTaintedCanvas(cached === 'tainted');
  }, [url]);

  // Capture static first frame of GIF once per URL (with CORS cache + non-CORS canvas fallback)
  useEffect(() => {
    if (!shouldFreezeGif || !url) return;
    const cached = gifPosterCache.get(url);
    if (cached && cached !== 'tainted') {
      setPosterUrl(cached);
      return;
    }
    if (cached === 'tainted') {
      setUseTaintedCanvas(true);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const dim = 128;
        const c = document.createElement('canvas');
        c.width = dim;
        c.height = dim;
        const ctx = c.getContext('2d');
        drawCoverImage(ctx, img, dim);
        const dataUrl = c.toDataURL('image/png');
        gifPosterCache.set(url, dataUrl);
        setPosterUrl(dataUrl);
      } catch {
        gifPosterCache.set(url, 'tainted');
        setUseTaintedCanvas(true);
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      // Retry without CORS -> draw directly onto visible canvas (freezes frame 1 even without CORS headers)
      gifPosterCache.set(url, 'tainted');
      setUseTaintedCanvas(true);
    };
    img.src = url;

    return () => {
      cancelled = true;
    };
  }, [shouldFreezeGif, url]);

  // Non-CORS fallback: draw first frame directly onto inline canvas element
  useEffect(() => {
    if (!shouldFreezeGif || !useTaintedCanvas || !url) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      drawCoverImage(ctx, img, canvas.width);
    };
    img.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [shouldFreezeGif, useTaintedCanvas, url, size]);

  const showImg = Boolean(url && !failed);
  const initials = (name || '?').trim().slice(0, 2).toUpperCase() || '?';
  const fontSize = Math.max(9, Math.round(size * 0.36));
  const canvasPx = Math.max(48, Math.round(size * 2));

  return (
    <div
      className={`avatar-circle ${className}`.trim()}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        backgroundColor: showImg ? 'transparent' : color || '#5865f2',
        fontSize: `${fontSize}px`,
        ...style,
      }}
    >
      {showImg ? (
        shouldFreezeGif && useTaintedCanvas ? (
          <canvas
            ref={canvasRef}
            width={canvasPx}
            height={canvasPx}
            className="avatar-img"
            aria-hidden="true"
          />
        ) : (
          <img
            src={shouldFreezeGif && posterUrl ? posterUrl : url}
            alt=""
            className="avatar-img"
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
          />
        )
      ) : (
        initials
      )}
    </div>
  );
}
