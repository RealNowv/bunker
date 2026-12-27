import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Palette,
  Tv,
  Trash2,
  Play,
  Pause,
  Trophy,
  Send,
  RefreshCw,
  Pencil,
  Eraser,
  PaintBucket,
  Minus,
  Square,
  Circle,
  Undo2,
  Search,
  RotateCcw,
  RotateCw,
  ExternalLink,
  SkipForward,
  ListVideo,
  Plus,
  X,
  Flame,
  ArrowLeft,
  Home,
  Maximize2,
  Minimize2,
} from 'lucide-react';

let ytApiPromise = null;
function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prev?.();
      } catch {}
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

function formatSec(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

function YouTubeSyncPlayer({ watchParty, myClientId, onSyncWatch, onQueueNext, queueCount = 0 }) {
  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const suppressUntilRef = useRef(0);
  const loadedVideoIdRef = useRef(null);
  const lastUpdatedAtRef = useRef(0);
  const lastPolledTimeRef = useRef(0);
  const onSyncRef = useRef(onSyncWatch);
  onSyncRef.current = onSyncWatch;
  const onQueueNextRef = useRef(onQueueNext);
  onQueueNextRef.current = onQueueNext;
  const wpRef = useRef(watchParty);
  wpRef.current = watchParty;

  const [displayTime, setDisplayTime] = useState(0);
  const [isPlayingLocal, setIsPlayingLocal] = useState(Boolean(watchParty?.playing));

  const getTargetTime = useCallback((wp) => {
    if (!wp) return 0;
    const base = Number(wp.currentTime) || 0;
    if (!wp.playing || !wp.updatedAt) return base;
    const elapsed = Math.max(0, (Date.now() - wp.updatedAt) / 1000);
    return base + Math.min(elapsed, 60 * 60 * 6);
  }, []);

  const applyRemoteState = useCallback(
    (player, wp, force = false) => {
      if (!player || !wp?.videoId) return;
      const targetTime = getTargetTime(wp);
      const isVideoSwitch = loadedVideoIdRef.current !== wp.videoId;
      const isSelfUpdate = Boolean(wp.updatedByClientId && myClientId && wp.updatedByClientId === myClientId);

      if (!force && !isVideoSwitch && isSelfUpdate) {
        setIsPlayingLocal(Boolean(wp.playing));
        return;
      }

      suppressUntilRef.current = Date.now() + 1100;

      if (isVideoSwitch) {
        loadedVideoIdRef.current = wp.videoId;
        if (wp.playing) {
          player.loadVideoById({ videoId: wp.videoId, startSeconds: Math.floor(targetTime) });
        } else {
          player.cueVideoById({ videoId: wp.videoId, startSeconds: Math.floor(targetTime) });
        }
        setIsPlayingLocal(Boolean(wp.playing));
        lastPolledTimeRef.current = targetTime;
        setDisplayTime(targetTime);
        return;
      }

      const cur = typeof player.getCurrentTime === 'function' ? player.getCurrentTime() : 0;
      const drift = Math.abs(cur - targetTime);

      if (wp.playing) {
        if (drift > 1.4 || force) {
          player.seekTo(targetTime, true);
        }
        if (player.getPlayerState?.() !== 1) {
          player.playVideo();
        }
        setIsPlayingLocal(true);
      } else {
        if (player.getPlayerState?.() !== 2) {
          player.pauseVideo();
        }
        if (drift > 0.6 || force) {
          player.seekTo(targetTime, true);
        }
        setIsPlayingLocal(false);
      }
      lastPolledTimeRef.current = targetTime;
      setDisplayTime(targetTime);
    },
    [getTargetTime, myClientId]
  );

  // Initialize YT.Player once
  useEffect(() => {
    let cancelled = false;
    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || !hostRef.current || playerRef.current) return;
      const initWp = wpRef.current;
      const initVid = initWp?.videoId || 'jfKfPfyJRdk';
      loadedVideoIdRef.current = initVid;

      const player = new YT.Player(hostRef.current, {
        videoId: initVid,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: initWp?.playing ? 1 : 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            readyRef.current = true;
            const curWp = wpRef.current;
            if (curWp) {
              lastUpdatedAtRef.current = curWp.updatedAt || 0;
              applyRemoteState(ev.target, curWp, true);
            }
          },
          onStateChange: (ev) => {
            const state = ev.data;
            const p = ev.target;
            const curTime = typeof p.getCurrentTime === 'function' ? p.getCurrentTime() : 0;

            if (state === YT.PlayerState.PLAYING) {
              setIsPlayingLocal(true);
              lastPolledTimeRef.current = curTime;
            } else if (state === YT.PlayerState.PAUSED) {
              setIsPlayingLocal(false);
            }

            if (Date.now() < suppressUntilRef.current) return;
            const activeWp = wpRef.current;
            if (!activeWp?.videoId) return;

            if (state === YT.PlayerState.ENDED) {
              setIsPlayingLocal(false);
              if (Array.isArray(activeWp.queue) && activeWp.queue.length > 0) {
                onQueueNextRef.current?.(activeWp.videoId);
              }
              return;
            }

            if (state === YT.PlayerState.PAUSED) {
              onSyncRef.current?.({
                videoId: activeWp.videoId,
                playing: false,
                currentTime: curTime,
                action: 'pause',
              });
            } else if (state === YT.PlayerState.PLAYING) {
              onSyncRef.current?.({
                videoId: activeWp.videoId,
                playing: true,
                currentTime: curTime,
                action: 'play',
              });
            }
          },
        },
      });
      playerRef.current = player;
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      try {
        playerRef.current?.destroy?.();
      } catch {}
      playerRef.current = null;
    };
  }, [applyRemoteState]);

  // Apply incoming remote watchParty updates
  useEffect(() => {
    if (!readyRef.current || !playerRef.current || !watchParty?.videoId) return;
    if (watchParty.updatedAt && watchParty.updatedAt === lastUpdatedAtRef.current) return;
    lastUpdatedAtRef.current = watchParty.updatedAt || Date.now();
    applyRemoteState(playerRef.current, watchParty, false);
  }, [watchParty, applyRemoteState]);

  // Lightweight local clock + manual scrub/seek detection
  useEffect(() => {
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!readyRef.current || !p || typeof p.getCurrentTime !== 'function') return;
      const cur = p.getCurrentTime();
      setDisplayTime(cur);

      const st = p.getPlayerState?.();
      if (st === 1 && Date.now() >= suppressUntilRef.current) {
        const expected = lastPolledTimeRef.current + 1;
        if (Math.abs(cur - expected) > 2.6 && wpRef.current?.videoId) {
          onSyncRef.current?.({
            videoId: wpRef.current.videoId,
            playing: true,
            currentTime: cur,
            action: 'seek',
          });
        }
      }
      lastPolledTimeRef.current = cur;
    }, 1000);
    return () => clearInterval(id);
  }, []);

  function handleTogglePlay() {
    const p = playerRef.current;
    if (!readyRef.current || !p || !watchParty?.videoId) return;
    const cur = typeof p.getCurrentTime === 'function' ? p.getCurrentTime() : 0;
    const nextPlay = !isPlayingLocal;
    suppressUntilRef.current = Date.now() + 900;
    if (nextPlay) {
      p.playVideo();
    } else {
      p.pauseVideo();
    }
    setIsPlayingLocal(nextPlay);
    onSyncWatch({
      videoId: watchParty.videoId,
      playing: nextPlay,
      currentTime: cur,
      action: nextPlay ? 'play' : 'pause',
    });
  }

  function handleSkip(deltaSec) {
    const p = playerRef.current;
    if (!readyRef.current || !p || !watchParty?.videoId) return;
    const cur = typeof p.getCurrentTime === 'function' ? p.getCurrentTime() : 0;
    const next = Math.max(0, cur + deltaSec);
    suppressUntilRef.current = Date.now() + 900;
    p.seekTo(next, true);
    lastPolledTimeRef.current = next;
    setDisplayTime(next);
    onSyncWatch({
      videoId: watchParty.videoId,
      playing: isPlayingLocal,
      currentTime: next,
      action: 'seek',
    });
  }

  function handleResyncToRoom() {
    if (!readyRef.current || !playerRef.current || !watchParty) return;
    applyRemoteState(playerRef.current, watchParty, true);
  }

  return (
    <>
      <div className="watch-frame-wrap">
        <div ref={hostRef} style={{ width: '100%', height: '100%' }} />
      </div>

      <div className="watch-sync-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${isPlayingLocal ? 'btn-secondary' : 'btn-success'}`}
            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            onClick={handleTogglePlay}
          >
            {isPlayingLocal ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            {isPlayingLocal ? 'Herkeste Duraklat' : 'Herkeste Oynat'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '6px 9px', fontSize: '0.78rem' }}
            title="10 saniye geri sar (herkes için)"
            onClick={() => handleSkip(-10)}
          >
            <RotateCcw size={13} aria-hidden="true" />
            -10s
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '6px 9px', fontSize: '0.78rem' }}
            title="10 saniye ileri sar (herkes için)"
            onClick={() => handleSkip(10)}
          >
            <RotateCw size={13} aria-hidden="true" />
            +10s
          </button>
          {queueCount > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '6px 10px', fontSize: '0.78rem' }}
              title="Sıradaki videoya geç (herkes için)"
              onClick={() => onQueueNextRef.current?.()}
            >
              <SkipForward size={13} aria-hidden="true" />
              Sonraki ({queueCount})
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '6px 10px', fontSize: '0.78rem' }}
            title="Odanın mevcut saniyesine eşitle"
            onClick={handleResyncToRoom}
          >
            <RefreshCw size={13} aria-hidden="true" />
            Eşitle
          </button>
        </div>

        <div className="watch-sync-status">
          <span className={`watch-sync-dot ${watchParty?.playing ? 'playing' : 'paused'}`} />
          <span>
            {watchParty?.playing
              ? `Oynatılıyor · ${formatSec(displayTime)}`
              : `Duraklatıldı · ${formatSec(displayTime)}`}
            {watchParty?.updatedBy ? ` (${watchParty.updatedBy})` : ''}
          </span>
        </div>
      </div>
    </>
  );
}

function RealYouTubeWebview({ onPickVideo, pickMode, onTogglePickMode, onOpenPlayer, hasActiveVideo, queueCount }) {
  const wvRef = useRef(null);
  const onPickRef = useRef(onPickVideo);
  onPickRef.current = onPickVideo;
  const lastPickedRef = useRef({ id: '', at: 0 });
  const [statusNotice, setStatusNotice] = useState('');

  useEffect(() => {
    const wv = wvRef.current;
    if (!wv) return;

    const handleDomReady = () => {
      try {
        // Keep hover-preview videos muted while browsing YouTube Home
        wv.setAudioMuted(true);
      } catch {}
    };

    const handleUrl = (url) => {
      if (!url || typeof url !== 'string') return;
      const vid = extractYouTubeId(url);
      if (!vid) return;
      const now = Date.now();
      if (lastPickedRef.current.id === vid && now - lastPickedRef.current.at < 1800) {
        return;
      }
      lastPickedRef.current = { id: vid, at: now };

      let rawTitle = '';
      try {
        rawTitle = String(wv.getTitle?.() || '').replace(/\s*-\s*YouTube\s*$/i, '').trim();
      } catch {}
      const cleanTitle = rawTitle && rawTitle.toLowerCase() !== 'youtube' ? rawTitle : 'YouTube Videosu';

      try {
        wv.setAudioMuted(true);
        if (typeof wv.canGoBack === 'function' && wv.canGoBack()) {
          wv.goBack();
        } else {
          wv.loadURL('https://www.youtube.com');
        }
      } catch {}

      onPickRef.current?.({ videoId: vid, title: cleanTitle });
      setStatusNotice(`Seçildi: ${cleanTitle}`);
      setTimeout(() => setStatusNotice(''), 2500);
    };

    const onNavInPage = (ev) => handleUrl(ev?.url);
    const onNav = (ev) => handleUrl(ev?.url);

    wv.addEventListener('dom-ready', handleDomReady);
    wv.addEventListener('did-navigate-in-page', onNavInPage);
    wv.addEventListener('did-navigate', onNav);

    return () => {
      wv.removeEventListener('dom-ready', handleDomReady);
      wv.removeEventListener('did-navigate-in-page', onNavInPage);
      wv.removeEventListener('did-navigate', onNav);
    };
  }, []);

  const goBack = () => {
    try {
      if (wvRef.current?.canGoBack?.()) wvRef.current.goBack();
    } catch {}
  };
  const goHome = () => {
    try {
      wvRef.current?.loadURL?.('https://www.youtube.com');
    } catch {}
  };
  const reload = () => {
    try {
      wvRef.current?.reload?.();
    } catch {}
  };

  return (
    <div className="real-yt-wrap">
      <div className="real-yt-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span className="wt-yt-badge" aria-hidden="true">▶</span>
          <button type="button" className="btn btn-secondary" style={{ padding: '5px 9px', fontSize: '0.78rem' }} onClick={goBack} title="Geri">
            <ArrowLeft size={14} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-secondary" style={{ padding: '5px 9px', fontSize: '0.78rem' }} onClick={reload} title="Yenile">
            <RefreshCw size={14} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-secondary" style={{ padding: '5px 10px', fontSize: '0.78rem' }} onClick={goHome}>
            <Home size={14} aria-hidden="true" />
            Ana Sayfa
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {statusNotice && <span className="real-yt-toast">{statusNotice}</span>}
          <button
            type="button"
            className={`btn ${pickMode === 'play' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '5px 11px', fontSize: '0.78rem' }}
            onClick={onTogglePickMode}
            title="Videoya tıklayınca ne yapılsın?"
          >
            {pickMode === 'play' ? (
              <>
                <Play size={13} aria-hidden="true" />
                Tıklayınca: Herkeste Aç
              </>
            ) : (
              <>
                <Plus size={13} aria-hidden="true" />
                Tıklayınca: Sıraya Ekle
              </>
            )}
          </button>
          {hasActiveVideo && (
            <button
              type="button"
              className="btn btn-success"
              style={{ padding: '5px 12px', fontSize: '0.78rem' }}
              onClick={onOpenPlayer}
            >
              <Tv size={14} aria-hidden="true" />
              Oynatıcıya Dön {queueCount > 0 ? `(${queueCount})` : ''}
            </button>
          )}
        </div>
      </div>

      <div className="real-yt-viewport">
        <webview
          ref={wvRef}
          src="https://www.youtube.com"
          partition="persist:youtube"
          allowpopups="true"
          style={{ width: '100%', height: '100%', display: 'flex' }}
        />
      </div>
    </div>
  );
}

const BRUSH_COLORS = [
  '#111827', // Siyah
  '#4b5563', // Koyu Gri
  '#9ca3af', // Gri
  '#ffffff', // Beyaz
  '#ef4444', // Kırmızı
  '#991b1b', // Bordo
  '#f97316', // Turuncu
  '#facc15', // Sarı
  '#84cc16', // Açık Yeşil
  '#16a34a', // Yeşil
  '#14b8a6', // Turkuaz
  '#06b6d4', // Camgöbeği
  '#2563eb', // Mavi
  '#4f46e5', // Lacivert
  '#9333ea', // Mor
  '#ec4899', // Pembe
  '#92400e', // Kahverengi
  '#f5cba7', // Ten / Krem
];

const QUICK_SIZES = [3, 7, 14, 24];

const PRESET_VIDEOS = [
  { id: 'jfKfPfyJRdk', title: 'Lofi Beats — Oyun Arası' },
  { id: '4xDzrJKXOOY', title: 'Synthwave Radio — Gece Modu' },
  { id: 'dQw4w9WgXcQ', title: 'Klasik Sürpriz' },
];

function extractYouTubeId(input) {
  const trimmed = String(input || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace('/', '').slice(0, 11);
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const match = url.pathname.match(/\/(shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
    if (match) return match[2];
  } catch {}
  return null;
}

function hexToRgba(hex) {
  const clean = String(hex || '#111827').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b, 255];
}

function floodFillCanvas(ctx, w, h, normX, normY, fillHex) {
  const startX = Math.max(0, Math.min(w - 1, Math.floor(normX * w)));
  const startY = Math.max(0, Math.min(h - 1, Math.floor(normY * h)));

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const startOffset = (startY * w + startX) * 4;
  const tr = data[startOffset];
  const tg = data[startOffset + 1];
  const tb = data[startOffset + 2];

  const [fr, fg, fb] = hexToRgba(fillHex);
  if (Math.abs(tr - fr) <= 4 && Math.abs(tg - fg) <= 4 && Math.abs(tb - fb) <= 4) {
    return;
  }

  const tolerance = 44;
  const matchesTarget = (idx) =>
    Math.abs(data[idx] - tr) <= tolerance &&
    Math.abs(data[idx + 1] - tg) <= tolerance &&
    Math.abs(data[idx + 2] - tb) <= tolerance;

  const visited = new Uint8Array(w * h);
  const stack = [startX, startY];

  while (stack.length > 0) {
    const y = stack.pop();
    let x = stack.pop();
    if (y < 0 || y >= h || x < 0 || x >= w) continue;

    let pIdx = y * w + x;
    if (visited[pIdx] || !matchesTarget(pIdx * 4)) continue;

    // Move to left boundary of span
    while (x > 0 && !visited[y * w + (x - 1)] && matchesTarget((y * w + (x - 1)) * 4)) {
      x -= 1;
    }

    let spanAbove = false;
    let spanBelow = false;

    while (x < w) {
      pIdx = y * w + x;
      const off = pIdx * 4;
      if (visited[pIdx] || !matchesTarget(off)) break;

      visited[pIdx] = 1;
      data[off] = fr;
      data[off + 1] = fg;
      data[off + 2] = fb;
      data[off + 3] = 255;

      if (y > 0) {
        const upIdx = (y - 1) * w + x;
        const upMatch = !visited[upIdx] && matchesTarget(upIdx * 4);
        if (!spanAbove && upMatch) {
          stack.push(x, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }

      if (y < h - 1) {
        const dnIdx = (y + 1) * w + x;
        const dnMatch = !visited[dnIdx] && matchesTarget(dnIdx * 4);
        if (!spanBelow && dnMatch) {
          stack.push(x, y + 1);
          spanBelow = true;
        } else if (spanBelow && !dnMatch) {
          spanBelow = false;
        }
      }

      x += 1;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function renderDrawAction(ctx, w, h, s) {
  if (!s) return;
  const kind = s.kind || 'seg';

  if (kind === 'fill') {
    floodFillCanvas(ctx, w, h, s.x, s.y, s.color);
    return;
  }

  ctx.strokeStyle = s.color || '#111827';
  ctx.lineWidth = s.size || 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const x0 = s.x0 * w;
  const y0 = s.y0 * h;
  const x1 = s.x1 * w;
  const y1 = s.y1 * h;

  if (kind === 'rect') {
    ctx.beginPath();
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    return;
  }

  if (kind === 'circle') {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const rx = Math.abs(x1 - x0) / 2;
    const ry = Math.abs(y1 - y0) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  // 'seg' or 'line'
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  if (Math.hypot(x1 - x0, y1 - y0) < 0.5) {
    ctx.lineTo(x0 + 0.2, y0 + 0.2);
  } else {
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();
}

const YT_CATEGORIES = [
  { id: 'trending', label: '🔥 Trendler', query: 'türkiye trend videolar 2026' },
  { id: 'music', label: '🎵 Müzik', query: 'türkçe popüler şarkılar hit' },
  { id: 'gaming', label: '🎮 Oyun', query: 'türkçe oyun eğlence videoları' },
  { id: 'comedy', label: '😂 Komedi', query: 'türkçe komedi eğlence' },
  { id: 'sports', label: '⚽ Spor', query: 'süper lig maç özetleri goller' },
  { id: 'lofi', label: '🎧 Lo-Fi', query: 'lofi hip hop chill beats' },
];

export default function MiniGames({
  myClientId,
  myUserId,
  isAdmin = false,
  drawGame,
  drawFeed,
  scores,
  watchParty,
  onStartDraw,
  onStopDraw,
  onDrawPresence,
  onSendStroke,
  onUndoCanvas,
  onClearCanvas,
  onSendGuess,
  onSyncWatch,
  onQueueAdd,
  onQueueRemove,
  onQueuePlay,
  onQueueNext,
  onQueueClear,
}) {
  const [subTab, setSubTab] = useState('draw'); // 'draw' | 'watch'
  const [tool, setTool] = useState('pen'); // 'pen' | 'eraser' | 'fill' | 'line' | 'rect' | 'circle'
  const [color, setColor] = useState('#111827');
  const [brushSize, setBrushSize] = useState(6);
  const [shapePreview, setShapePreview] = useState(null);
  const [guessText, setGuessText] = useState('');
  const [ytInput, setYtInput] = useState('');
  const [ytResults, setYtResults] = useState([]);
  const [ytSearching, setYtSearching] = useState(false);
  const [ytSearchMsg, setYtSearchMsg] = useState('');
  const [ytCategory, setYtCategory] = useState('trending');
  const [watchSideTab, setWatchSideTab] = useState('browse'); // 'browse' | 'queue'
  const [watchView, setWatchView] = useState('home'); // 'home' | 'player'
  const [ytPickMode, setYtPickMode] = useState('play'); // 'play' | 'queue'
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [scoreTab, setScoreTab] = useState('round'); // 'round' | 'alltime'
  const [isDrawFullscreen, setIsDrawFullscreen] = useState(false);

  const isDesktopRealYT = Boolean(typeof window !== 'undefined' && window.bunkerDesktop?.supportsRealYouTube);

  const garticShellRef = useRef(null);
  const canvasRef = useRef(null);
  const baseCanvasRef = useRef(null);
  const drawnCountRef = useRef(0);
  const lastStrokesHeadRef = useRef(null);
  const lastMoveAtRef = useRef(0);
  const guessFeedRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef(null);
  const startPtRef = useRef(null);
  const strokeGidRef = useRef('');
  const initialYtLoadedRef = useRef(false);
  const lastWatchLoadAtRef = useRef(watchParty?.updatedAt || 0);
  const onDrawPresenceRef = useRef(onDrawPresence);
  onDrawPresenceRef.current = onDrawPresence;

  // Report live Çiz & Bil participation so only users actually in Çiz & Bil enter the drawing queue
  useEffect(() => {
    const active = subTab === 'draw';
    onDrawPresenceRef.current?.(active);
    return () => {
      if (active) {
        onDrawPresenceRef.current?.(false);
      }
    };
  }, [subTab, myClientId]);

  const isDrawer = Boolean(
    drawGame.active &&
      (drawGame.drawerUid && myUserId ? drawGame.drawerUid === myUserId : drawGame.drawerId === myClientId)
  );

  // Countdown timer
  useEffect(() => {
    if (!drawGame.active || !drawGame.roundEndsAt) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((drawGame.roundEndsAt - Date.now()) / 1000)));
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [drawGame.active, drawGame.roundEndsAt]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsDrawFullscreen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape' && isDrawFullscreen && !document.fullscreenElement) {
        setIsDrawFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onEsc);
    };
  }, [isDrawFullscreen]);

  const toggleDrawFullscreen = useCallback(async () => {
    if (isDrawFullscreen) {
      setIsDrawFullscreen(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {}
      }
      return;
    }
    setIsDrawFullscreen(true);
    const el = garticShellRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
      } catch {
        // Fallback CSS fullscreen (.is-fullscreen) is already active
      }
    }
  }, [isDrawFullscreen]);

  // Keep guess feed pinned to the newest bottom message
  useEffect(() => {
    if (subTab !== 'draw') return;
    const scrollToBottom = () => {
      const el = guessFeedRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    };
    scrollToBottom();
    const raf = requestAnimationFrame(scrollToBottom);
    return () => cancelAnimationFrame(raf);
  }, [drawFeed, subTab]);

  // Ctrl+Z / Cmd+Z shortcut for drawer undo
  useEffect(() => {
    if (!isDrawer || subTab !== 'draw') return;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = document.activeElement?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        onUndoCanvas?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDrawer, subTab, onUndoCanvas]);

  // Incremental high-FPS canvas renderer (never replays old strokes or flood-fills on new pen segments!)
  useEffect(() => {
    if (subTab !== 'draw') {
      drawnCountRef.current = 0;
      lastStrokesHeadRef.current = null;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;

    if (!baseCanvasRef.current) {
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      baseCanvasRef.current = off;
    }
    const baseCanvas = baseCanvasRef.current;
    if (baseCanvas.width !== w || baseCanvas.height !== h) {
      baseCanvas.width = w;
      baseCanvas.height = h;
      drawnCountRef.current = 0;
      lastStrokesHeadRef.current = null;
    }

    const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
    const strokes = drawGame.strokes || [];
    const head = strokes[0] || null;
    const needsFullReplay =
      drawnCountRef.current === 0 ||
      strokes.length < drawnCountRef.current ||
      (drawnCountRef.current > 0 && head !== lastStrokesHeadRef.current);

    if (needsFullReplay) {
      baseCtx.fillStyle = '#ffffff';
      baseCtx.fillRect(0, 0, w, h);
      for (let i = 0; i < strokes.length; i++) {
        renderDrawAction(baseCtx, w, h, strokes[i]);
      }
      drawnCountRef.current = strokes.length;
      lastStrokesHeadRef.current = head;
    } else if (strokes.length > drawnCountRef.current) {
      for (let i = drawnCountRef.current; i < strokes.length; i++) {
        renderDrawAction(baseCtx, w, h, strokes[i]);
      }
      drawnCountRef.current = strokes.length;
    }

    const ctx = canvas.getContext('2d');
    ctx.drawImage(baseCanvas, 0, 0);
    if (shapePreview) {
      renderDrawAction(ctx, w, h, shapePreview);
    }
  }, [drawGame.strokes, shapePreview, subTab]);

  const getNormPos = useCallback((e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }, []);

  function makeGid() {
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function handlePointerDown(e) {
    if (!isDrawer) return;
    e.preventDefault();
    const pt = getNormPos(e);
    const gid = makeGid();
    strokeGidRef.current = gid;
    lastMoveAtRef.current = performance.now();

    if (tool === 'fill') {
      onSendStroke({
        kind: 'fill',
        gid,
        x: pt.x,
        y: pt.y,
        color,
      });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPtRef.current = pt;
    startPtRef.current = pt;

    if (tool === 'pen' || tool === 'eraser') {
      const strokeColor = tool === 'eraser' ? '#ffffff' : color;
      const strokeSize = tool === 'eraser' ? Math.max(12, brushSize + 8) : brushSize;
      // Draw a dot immediately on pointer down so tapping draws cleanly
      onSendStroke({
        kind: 'seg',
        gid,
        x0: pt.x,
        y0: pt.y,
        x1: pt.x,
        y1: pt.y,
        color: strokeColor,
        size: strokeSize,
      });
    } else {
      setShapePreview({
        kind: tool,
        gid,
        x0: pt.x,
        y0: pt.y,
        x1: pt.x,
        y1: pt.y,
        color,
        size: brushSize,
      });
    }
  }

  function handlePointerMove(e) {
    if (!isDrawer || !drawingRef.current || !lastPtRef.current) return;
    const now = performance.now();
    // Cap stroke emission to ~60Hz so 1000Hz gaming mice never flood WS or lag low-end PCs
    if (now - lastMoveAtRef.current < 16) return;
    const pt = getNormPos(e);

    if (tool === 'pen' || tool === 'eraser') {
      const prev = lastPtRef.current;
      if (Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.0045) return;
      lastMoveAtRef.current = now;
      lastPtRef.current = pt;

      const strokeColor = tool === 'eraser' ? '#ffffff' : color;
      const strokeSize = tool === 'eraser' ? Math.max(12, brushSize + 8) : brushSize;
      onSendStroke({
        kind: 'seg',
        gid: strokeGidRef.current,
        x0: prev.x,
        y0: prev.y,
        x1: pt.x,
        y1: pt.y,
        color: strokeColor,
        size: strokeSize,
      });
    } else if (startPtRef.current) {
      lastMoveAtRef.current = now;
      setShapePreview({
        kind: tool,
        gid: strokeGidRef.current,
        x0: startPtRef.current.x,
        y0: startPtRef.current.y,
        x1: pt.x,
        y1: pt.y,
        color,
        size: brushSize,
      });
    }
  }

  function handlePointerUp(e) {
    if (!drawingRef.current) return;
    if (startPtRef.current && (tool === 'line' || tool === 'rect' || tool === 'circle')) {
      const pt = e?.clientX != null ? getNormPos(e) : shapePreview ? { x: shapePreview.x1, y: shapePreview.y1 } : startPtRef.current;
      onSendStroke({
        kind: tool,
        gid: strokeGidRef.current,
        x0: startPtRef.current.x,
        y0: startPtRef.current.y,
        x1: pt.x,
        y1: pt.y,
        color,
        size: brushSize,
      });
      setShapePreview(null);
    }
    drawingRef.current = false;
    lastPtRef.current = null;
    startPtRef.current = null;
  }

  function submitGuess(e) {
    e.preventDefault();
    const clean = guessText.trim();
    if (!clean) return;
    onSendGuess(clean);
    setGuessText('');
    requestAnimationFrame(() => {
      if (guessFeedRef.current) {
        guessFeedRef.current.scrollTop = guessFeedRef.current.scrollHeight;
      }
    });
  }

  const fetchYouTubeFeed = useCallback(async (query) => {
    const clean = String(query || '').trim();
    if (!clean) return;
    setYtSearching(true);
    setYtSearchMsg('');
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(clean)}`);
      const data = await res.json();
      const items = Array.isArray(data.items) ? data.items : [];
      setYtResults(items);
      if (items.length === 0) {
        setYtSearchMsg('Sonuç bulunamadı, farklı bir arama dene veya direkt YouTube linki yapıştır.');
      }
    } catch {
      setYtSearchMsg('YouTube araması şu an yapılamadı, direkt link yapıştırabilirsin.');
    } finally {
      setYtSearching(false);
    }
  }, []);

  // Auto-load YouTube discovery feed when Watch Party tab is opened (web fallback & player sidebar)
  useEffect(() => {
    if (subTab === 'watch' && !initialYtLoadedRef.current) {
      initialYtLoadedRef.current = true;
      fetchYouTubeFeed(YT_CATEGORIES[0].query);
    }
  }, [subTab, fetchYouTubeFeed]);

  // If someone in the room loads a brand-new video while we are browsing, jump straight into the synced player
  useEffect(() => {
    if (!watchParty?.updatedAt || watchParty.updatedAt === lastWatchLoadAtRef.current) return;
    if (watchParty.action === 'load') {
      lastWatchLoadAtRef.current = watchParty.updatedAt;
      setWatchView('player');
    }
  }, [watchParty?.updatedAt, watchParty?.action]);

  async function submitYouTube(e) {
    e.preventDefault();
    const raw = ytInput.trim();
    if (!raw) return;
    const id = extractYouTubeId(raw);
    if (id) {
      onSyncWatch({
        videoId: id,
        title: 'YouTube Videosu',
        channel: '',
        playing: true,
        currentTime: 0,
        action: 'load',
      });
      setWatchView('player');
      setYtInput('');
      setYtSearchMsg('');
      return;
    }

    setYtCategory('');
    setWatchSideTab('browse');
    await fetchYouTubeFeed(raw);
  }

  function handleSelectYouTubeResult(item) {
    if (!item?.id) return;
    onSyncWatch({
      videoId: item.id,
      title: item.title || 'YouTube Videosu',
      channel: item.channel || '',
      playing: true,
      currentTime: 0,
      action: 'load',
    });
    setWatchView('player');
  }

  function handleRealYouTubePick({ videoId, title }) {
    if (!videoId) return;
    if (ytPickMode === 'queue') {
      onQueueAdd?.({ videoId, title: title || 'YouTube Videosu', channel: '', duration: '' });
      return;
    }
    onSyncWatch({
      videoId,
      title: title || 'YouTube Videosu',
      channel: '',
      playing: true,
      currentTime: 0,
      action: 'load',
    });
    setWatchView('player');
  }

  function handleAddToQueue(item) {
    if (!item?.id) return;
    onQueueAdd?.({
      videoId: item.id,
      title: item.title || 'YouTube Videosu',
      channel: item.channel || '',
      duration: item.duration || '',
    });
  }

  function handleAddLinkToQueue() {
    const id = extractYouTubeId(ytInput);
    if (!id) return;
    onQueueAdd?.({
      videoId: id,
      title: 'YouTube Videosu',
      channel: '',
      duration: '',
    });
    setYtInput('');
    setWatchSideTab('queue');
  }

  const watchQueue = Array.isArray(watchParty?.queue) ? watchParty.queue : [];

  return (
    <div className="games-stage scroller">
      <div className="game-subtabs">
        <button
          type="button"
          className={`btn ${subTab === 'draw' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setSubTab('draw')}
        >
          <Palette size={16} aria-hidden="true" />
          Çiz &amp; Bil (Parti Oyunu)
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'watch' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setSubTab('watch')}
        >
          <Tv size={16} aria-hidden="true" />
          Ortak İzle (Watch Party)
        </button>
      </div>

      {subTab === 'draw' ? (() => {
        const roundScoreById = new Map((drawGame.roundScores || []).map((s) => [s.id, s]));
        const playersList = Array.isArray(drawGame.players) ? drawGame.players : [];
        const mergedPlayers = new Map();
        for (const p of playersList) {
          const sc = roundScoreById.get(p.uid);
          mergedPlayers.set(p.uid, {
            uid: p.uid,
            name: p.displayName || sc?.playerName || 'Oyuncu',
            color: p.avatarColor || '#5865f2',
            points: sc?.points || 0,
            isDrawing: Boolean(drawGame.active && drawGame.drawerUid === p.uid),
          });
        }
        for (const sc of drawGame.roundScores || []) {
          if (!mergedPlayers.has(sc.id)) {
            mergedPlayers.set(sc.id, {
              uid: sc.id,
              name: sc.playerName || 'Oyuncu',
              color: '#5865f2',
              points: sc.points || 0,
              isDrawing: Boolean(drawGame.active && drawGame.drawerUid === sc.id),
            });
          }
        }
        const sortedPlayers = Array.from(mergedPlayers.values()).sort(
          (a, b) => (b.points - a.points) || (b.isDrawing ? 1 : 0) - (a.isDrawing ? 1 : 0) || a.name.localeCompare(b.name, 'tr')
        );
        const timerPct = drawGame.active ? Math.max(0, Math.min(100, Math.round((secondsLeft / 85) * 100))) : 0;
        const timerUrgent = drawGame.active && secondsLeft <= 15;

        return (
        <div
          ref={garticShellRef}
          className={`gartic-shell ${isDrawFullscreen ? 'is-fullscreen' : ''}`}
        >
          {/* Gartic Klasik Top Word & Timer Bar */}
          <div className="gartic-topbar">
            <div className="gartic-topbar-left">
              <span className={`gartic-status-badge ${drawGame.active ? 'live' : ''}`}>
                {drawGame.active ? 'CANLI TUR' : 'ÇİZ & BİL'}
              </span>
              {drawGame.active ? (
                <span className="gartic-drawer-label">
                  Çizen: <strong>{drawGame.drawerName}</strong> ✏️
                </span>
              ) : (
                <span className="gartic-drawer-label">
                  Oda arkadaşlarınla Gartic tarzı çizim-tahmin oyunu başlat!
                </span>
              )}
            </div>

            <div className="gartic-topbar-center">
              {drawGame.active ? (
                isDrawer ? (
                  <div className="gartic-secret-word">
                    <span className="gartic-secret-tag">KELİMEN</span>
                    <strong>{drawGame.word}</strong>
                  </div>
                ) : (() => {
                  const rawHint = drawGame.hint || '_ _ _ _';
                  const wordGroups = rawHint.split('   ').filter(Boolean);
                  const counts = wordGroups.map((grp) => grp.split(' ').filter(Boolean).length);
                  return (
                    <div className="gartic-letter-tiles" aria-label="Kelime ipucu">
                      {wordGroups.map((grp, wIdx) => (
                        <React.Fragment key={wIdx}>
                          {wIdx > 0 && <span className="gartic-word-space" aria-hidden="true" />}
                          <span className="gartic-word-group">
                            {grp.split(' ').filter(Boolean).map((ch, cIdx) => (
                              <span
                                key={`${wIdx}-${cIdx}`}
                                className={`gartic-letter-tile ${ch !== '_' ? 'revealed' : ''}`}
                              >
                                {ch === '_' ? '\u00A0' : ch}
                              </span>
                            ))}
                          </span>
                        </React.Fragment>
                      ))}
                      <span className="gartic-letter-count">({counts.join(' + ')})</span>
                    </div>
                  );
                })()
              ) : null}
            </div>

            <div className="gartic-topbar-right">
              {drawGame.active && (
                <div className="gartic-timer-wrap" aria-label={`Kalan süre ${secondsLeft} saniye`}>
                  <div className="gartic-timer-track">
                    <div
                      className={`gartic-timer-fill ${timerUrgent ? 'urgent' : ''}`}
                      style={{ width: `${timerPct}%` }}
                    />
                  </div>
                  <span className={`gartic-timer-pill ${timerUrgent ? 'urgent' : ''}`}>{secondsLeft}s</span>
                </div>
              )}
              {!drawGame.active ? (
                <button type="button" className="btn btn-success" onClick={onStartDraw}>
                  <Play size={15} aria-hidden="true" />
                  Oyunu Başlat
                </button>
              ) : isAdmin ? (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button type="button" className="btn btn-success" style={{ padding: '6px 10px', fontSize: '0.78rem' }} onClick={onStartDraw}>
                    <Play size={14} aria-hidden="true" />
                    Yeni Tur
                  </button>
                  <button type="button" className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: '0.78rem' }} onClick={onStopDraw}>
                    Bitir
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                className="btn btn-secondary gartic-fs-btn"
                title={isDrawFullscreen ? 'Tam ekrandan çık (ESC)' : 'Tam ekran yap'}
                aria-label={isDrawFullscreen ? 'Tam ekrandan çık' : 'Tam ekran yap'}
                onClick={toggleDrawFullscreen}
              >
                {isDrawFullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
                <span>{isDrawFullscreen ? 'Küçült' : 'Tam Ekran'}</span>
              </button>
            </div>
          </div>

          {/* Gartic Klasik 3-Column Body */}
          <div className="gartic-body">
            {/* Left Column: Players & Live / All-Time Leaderboard */}
            <aside className="gartic-players-col">
              <div className="gartic-col-header">
                <div className="gartic-score-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scoreTab === 'round'}
                    className={`gartic-score-tab ${scoreTab === 'round' ? 'active' : ''}`}
                    onClick={() => setScoreTab('round')}
                  >
                    Oyuncular ({sortedPlayers.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scoreTab === 'alltime'}
                    className={`gartic-score-tab ${scoreTab === 'alltime' ? 'active' : ''}`}
                    onClick={() => setScoreTab('alltime')}
                  >
                    <Trophy size={12} aria-hidden="true" />
                    All-Time
                  </button>
                </div>
              </div>

              <div className="gartic-players-list scroller">
                {scoreTab === 'round' ? (
                  sortedPlayers.length === 0 ? (
                    <div className="gartic-empty-note">
                      Çiz &amp; Bil ekranına giren oyuncular burada görünür.
                    </div>
                  ) : (
                    sortedPlayers.map((p, idx) => (
                      <div
                        key={p.uid}
                        className={`gartic-player-card ${p.isDrawing ? 'drawing' : ''} ${p.points > 0 && !p.isDrawing ? 'scored' : ''}`}
                      >
                        <div className="gartic-player-avatar" style={{ background: p.color }}>
                          {(p.name || '?').trim().charAt(0).toUpperCase()}
                        </div>
                        <div className="gartic-player-meta">
                          <div className="gartic-player-name">
                            {p.name}
                            {p.isDrawing && <span className="gartic-drawing-tag"> ✏️</span>}
                          </div>
                          <div className="gartic-player-pts">
                            {p.points > 0 ? `${p.points} puan` : p.isDrawing ? 'Çiziyor...' : '0 puan'}
                          </div>
                        </div>
                        <span className={`gartic-player-rank ${idx === 0 && p.points > 0 ? 'first' : ''}`}>
                          #{idx + 1}
                        </span>
                      </div>
                    ))
                  )
                ) : scores.length === 0 ? (
                  <div className="gartic-empty-note">
                    Henüz tüm zamanlar skoru yok. Doğru tahmin edenler burada sıralanır!
                  </div>
                ) : (
                  scores.slice(0, 12).map((sc, idx) => (
                    <div key={sc.id} className={`gartic-player-card ${idx === 0 ? 'drawing' : ''}`}>
                      <div className="gartic-player-avatar" style={{ background: idx === 0 ? '#f59e0b' : '#3b82f6' }}>
                        {(sc.playerName || '?').trim().charAt(0).toUpperCase()}
                      </div>
                      <div className="gartic-player-meta">
                        <div className="gartic-player-name">{sc.playerName}</div>
                        <div className="gartic-player-pts" style={{ color: 'var(--accent-yellow)' }}>
                          {sc.points} puan
                        </div>
                      </div>
                      <span className={`gartic-player-rank ${idx === 0 ? 'first' : ''}`}>#{idx + 1}</span>
                    </div>
                  ))
                )}
              </div>
            </aside>

            {/* Center Column: Pure White Canvas + Floating Tool Dock */}
            <div className="gartic-stage-col">
              <div className="draw-canvas-wrap gartic-canvas-wrap">
                <canvas
                  ref={canvasRef}
                  width={900}
                  height={520}
                  className={`draw-canvas ${tool === 'fill' ? 'cursor-bucket' : ''}`}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                />
              </div>

              {isDrawer && (
                <div className="draw-toolbar gartic-tool-dock">
                  <div className="draw-tool-row">
                    <div className="draw-tool-group" role="group" aria-label="Çizim araçları">
                      <button
                        type="button"
                        className={`tool-btn ${tool === 'pen' ? 'active' : ''}`}
                        title="Kalem"
                        aria-label="Kalem"
                        onClick={() => setTool('pen')}
                      >
                        <Pencil size={15} aria-hidden="true" />
                        <span>Kalem</span>
                      </button>
                      <button
                        type="button"
                        className={`tool-btn ${tool === 'eraser' ? 'active' : ''}`}
                        title="Silgi"
                        aria-label="Silgi"
                        onClick={() => setTool('eraser')}
                      >
                        <Eraser size={15} aria-hidden="true" />
                        <span>Silgi</span>
                      </button>
                      <button
                        type="button"
                        className={`tool-btn ${tool === 'fill' ? 'active' : ''}`}
                        title="Boya Kovası (Alanı Doldur)"
                        aria-label="Boya Kovası"
                        onClick={() => setTool('fill')}
                      >
                        <PaintBucket size={15} aria-hidden="true" />
                        <span>Doldur</span>
                      </button>
                      <button
                        type="button"
                        className={`tool-btn ${tool === 'line' ? 'active' : ''}`}
                        title="Düz Çizgi"
                        aria-label="Düz Çizgi"
                        onClick={() => setTool('line')}
                      >
                        <Minus size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={`tool-btn ${tool === 'rect' ? 'active' : ''}`}
                        title="Dikdörtgen / Kare"
                        aria-label="Dikdörtgen"
                        onClick={() => setTool('rect')}
                      >
                        <Square size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={`tool-btn ${tool === 'circle' ? 'active' : ''}`}
                        title="Daire / Elips"
                        aria-label="Daire"
                        onClick={() => setTool('circle')}
                      >
                        <Circle size={14} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="draw-tool-group" role="group" aria-label="Fırça kalınlığı">
                      {QUICK_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          className={`size-dot-btn ${brushSize === sz ? 'active' : ''}`}
                          title={`Kalınlık ${sz}px`}
                          aria-label={`Kalınlık ${sz}`}
                          onClick={() => setBrushSize(sz)}
                        >
                          <span
                            style={{
                              width: `${Math.min(18, Math.max(5, Math.round(sz * 0.72)))}px`,
                              height: `${Math.min(18, Math.max(5, Math.round(sz * 0.72)))}px`,
                            }}
                          />
                        </button>
                      ))}
                      <input
                        type="range"
                        min="2"
                        max="34"
                        value={brushSize}
                        aria-label="Fırça kalınlığı ayarı"
                        style={{ width: '76px', accentColor: 'var(--accent-brand)' }}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                      />
                    </div>

                    <div className="draw-tool-group" style={{ marginInlineStart: 'auto' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                        disabled={(drawGame.strokes || []).length === 0}
                        title="Son hamleyi geri al (Ctrl+Z)"
                        onClick={onUndoCanvas}
                      >
                        <Undo2 size={14} aria-hidden="true" />
                        Geri Al
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '0.8rem', color: 'var(--accent-red)' }}
                        onClick={onClearCanvas}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        Temizle
                      </button>
                    </div>
                  </div>

                  <div className="color-palette" role="group" aria-label="Renk paleti">
                    {BRUSH_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`color-swatch ${color === c && tool !== 'eraser' ? 'active' : ''} ${
                          c === '#ffffff' ? 'swatch-white' : ''
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Kalem rengi ${c}`}
                        onClick={() => {
                          setColor(c);
                          if (tool === 'eraser') setTool('pen');
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Live Guess Chat */}
            <aside className="gartic-chat-col">
              <div className="gartic-col-header">
                <strong style={{ fontSize: '0.82rem', letterSpacing: '0.03em' }}>💬 TAHMİNLER</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Canlı</span>
              </div>
              <div ref={guessFeedRef} className="gartic-guess-feed scroller">
                {drawFeed.length === 0 && (
                  <div className="gartic-empty-note">Tahminler ve ipuçları burada görünür...</div>
                )}
                {drawFeed.map((item, idx) => (
                  <div
                    key={idx}
                    className={`gartic-feed-item ${
                      item.kind === 'correct' ? 'correct' : item.kind === 'notice' ? 'notice' : ''
                    }`}
                  >
                    {item.senderName ? <strong>{item.senderName}: </strong> : null}
                    <span>{item.text}</span>
                  </div>
                ))}
              </div>
              <form className="gartic-guess-form" onSubmit={submitGuess}>
                <input
                  className="text-input"
                  type="text"
                  maxLength={80}
                  placeholder={isDrawer ? 'Şu an sen çiziyorsun...' : 'Tahminini yaz...'}
                  disabled={isDrawer}
                  value={guessText}
                  onChange={(e) => setGuessText(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isDrawer || !guessText.trim()}
                  aria-label="Tahmin gönder"
                >
                  <Send size={15} aria-hidden="true" />
                </button>
              </form>
            </aside>
          </div>
        </div>
        );
      })() : watchView === 'home' ? (
        isDesktopRealYT ? (
          <RealYouTubeWebview
            onPickVideo={handleRealYouTubePick}
            pickMode={ytPickMode}
            onTogglePickMode={() => setYtPickMode((m) => (m === 'play' ? 'queue' : 'play'))}
            onOpenPlayer={() => setWatchView('player')}
            hasActiveVideo={Boolean(watchParty?.videoId)}
            queueCount={watchQueue.length}
          />
        ) : (
          <div className="watch-together-shell">
            <div className="wt-topbar">
              <div className="wt-brand">
                <span className="wt-yt-badge" aria-hidden="true">▶</span>
                <div>
                  <strong>YouTube Ana Sayfa</strong>
                  <span>Bir videoya tıkla, odadaki herkeste senkronize açılsın</span>
                </div>
              </div>

              <form onSubmit={submitYouTube} className="wt-search-form">
                <input
                  className="text-input wt-search-input"
                  type="text"
                  placeholder="YouTube'da ara veya video linki yapıştır..."
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                />
                {extractYouTubeId(ytInput) ? (
                  <>
                    <button type="submit" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: '0.8rem' }}>
                      <Play size={14} aria-hidden="true" />
                      Oynat
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '7px 11px', fontSize: '0.8rem' }}
                      onClick={handleAddLinkToQueue}
                    >
                      <Plus size={14} aria-hidden="true" />
                      Sıraya
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    className="btn btn-primary"
                    style={{ padding: '7px 14px', fontSize: '0.8rem' }}
                    disabled={!ytInput.trim() || ytSearching}
                  >
                    <Search size={14} aria-hidden="true" />
                    {ytSearching ? 'Aranıyor...' : 'Ara'}
                  </button>
                )}
                {watchParty?.videoId && (
                  <button
                    type="button"
                    className="btn btn-success"
                    style={{ padding: '7px 12px', fontSize: '0.8rem' }}
                    onClick={() => setWatchView('player')}
                  >
                    <Tv size={14} aria-hidden="true" />
                    Oynatıcıya Dön {watchQueue.length > 0 ? `(${watchQueue.length})` : ''}
                  </button>
                )}
              </form>
            </div>

            <div className="wt-cat-bar" style={{ padding: '0 0 6px', borderBlockEnd: 'none' }}>
              {YT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`wt-cat-chip ${ytCategory === cat.id ? 'active' : ''}`}
                  onClick={() => {
                    setYtCategory(cat.id);
                    setYtInput('');
                    fetchYouTubeFeed(cat.query);
                  }}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {ytSearchMsg && <div className="wt-empty-note">{ytSearchMsg}</div>}

            <div className="wt-home-grid">
              {ytSearching && ytResults.length === 0 ? (
                <div className="wt-empty-note">YouTube videoları yükleniyor...</div>
              ) : (
                ytResults.map((item) => (
                  <div key={item.id} className="wt-home-card">
                    <button
                      type="button"
                      className="wt-home-thumb"
                      onClick={() => handleSelectYouTubeResult(item)}
                      title={item.title}
                    >
                      <img src={item.thumbnail} alt="" loading="lazy" />
                      {item.duration && <span className="yt-result-dur">{item.duration}</span>}
                    </button>
                    <div className="wt-home-card-body">
                      <button
                        type="button"
                        className="wt-home-title"
                        onClick={() => handleSelectYouTubeResult(item)}
                        title={item.title}
                      >
                        {item.title}
                      </button>
                      {item.channel && <div className="wt-video-ch">{item.channel}</div>}
                      <div className="wt-video-actions" style={{ marginBlockStart: '6px' }}>
                        <button
                          type="button"
                          className="wt-mini-btn primary"
                          onClick={() => handleSelectYouTubeResult(item)}
                        >
                          <Play size={11} aria-hidden="true" />
                          Herkeste Oynat
                        </button>
                        <button
                          type="button"
                          className="wt-mini-btn"
                          onClick={() => handleAddToQueue(item)}
                        >
                          <Plus size={11} aria-hidden="true" />
                          Sıraya Ekle
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )
      ) : (
        <div className="watch-together-shell">
          {/* Discord Watch Together Top YouTube Bar */}
          <div className="wt-topbar">
            <div className="wt-brand">
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '6px 11px', fontSize: '0.8rem' }}
                onClick={() => setWatchView('home')}
                title="YouTube Ana Sayfaya Dön"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                YouTube Ana Sayfa
              </button>
              <span className="wt-yt-badge" aria-hidden="true">▶</span>
              <div>
                <strong>Watch Together</strong>
                <span>YouTube · Herkesle Anlık Senkron</span>
              </div>
            </div>

            <form onSubmit={submitYouTube} className="wt-search-form">
              <input
                className="text-input wt-search-input"
                type="text"
                placeholder="YouTube'da ara veya video linki yapıştır..."
                value={ytInput}
                onChange={(e) => setYtInput(e.target.value)}
              />
              {extractYouTubeId(ytInput) ? (
                <>
                  <button type="submit" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: '0.8rem' }}>
                    <Play size={14} aria-hidden="true" />
                    Oynat
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '7px 11px', fontSize: '0.8rem' }}
                    onClick={handleAddLinkToQueue}
                  >
                    <Plus size={14} aria-hidden="true" />
                    Sıraya Ekle
                  </button>
                </>
              ) : (
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: '7px 14px', fontSize: '0.8rem' }}
                  disabled={!ytInput.trim() || ytSearching}
                >
                  <Search size={14} aria-hidden="true" />
                  {ytSearching ? 'Aranıyor...' : 'Ara'}
                </button>
              )}
              <a
                href={
                  watchParty?.videoId
                    ? `https://www.youtube.com/watch?v=${watchParty.videoId}`
                    : 'https://www.youtube.com'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
                style={{ padding: '7px 10px', fontSize: '0.8rem' }}
                title="YouTube'da Yeni Sekmede Aç"
              >
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </form>
          </div>

          {/* 2-Column Discord Watch Together Layout: Player Left + Discovery/Queue Right */}
          <div className="wt-body">
            <div className="wt-stage">
              <YouTubeSyncPlayer
                watchParty={watchParty}
                myClientId={myClientId}
                onSyncWatch={onSyncWatch}
                onQueueNext={onQueueNext}
                queueCount={watchQueue.length}
              />

              <div className="wt-now-playing">
                <div style={{ minWidth: 0 }}>
                  <h2 className="wt-now-title">{watchParty?.title || 'YouTube Videosu'}</h2>
                  <p className="wt-now-meta">
                    {watchParty?.channel ? `${watchParty.channel} · ` : ''}
                    {watchParty?.updatedBy
                      ? `Son kontrol: ${watchParty.updatedBy} — Durdurunca/oynatınca herkeste senkronize olur`
                      : 'Videoyu durdurduğunda veya sardığında odadaki herkeste senkronize olur'}
                  </p>
                </div>
              </div>
            </div>

            <aside className="wt-sidebar">
              <div className="wt-side-tabs">
                <button
                  type="button"
                  className={`wt-side-tab ${watchSideTab === 'browse' ? 'active' : ''}`}
                  onClick={() => setWatchSideTab('browse')}
                >
                  <Flame size={14} aria-hidden="true" />
                  YouTube Keşfet
                </button>
                <button
                  type="button"
                  className={`wt-side-tab ${watchSideTab === 'queue' ? 'active' : ''}`}
                  onClick={() => setWatchSideTab('queue')}
                >
                  <ListVideo size={14} aria-hidden="true" />
                  Sıra ({watchQueue.length})
                </button>
              </div>

              {watchSideTab === 'browse' ? (
                <div className="wt-side-content">
                  <div className="wt-cat-bar">
                    {YT_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className={`wt-cat-chip ${ytCategory === cat.id ? 'active' : ''}`}
                        onClick={() => {
                          setYtCategory(cat.id);
                          setYtInput('');
                          fetchYouTubeFeed(cat.query);
                        }}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {ytSearchMsg && <div className="wt-empty-note">{ytSearchMsg}</div>}

                  <div className="wt-list scroller">
                    {ytSearching && ytResults.length === 0 ? (
                      <div className="wt-empty-note">YouTube videoları yükleniyor...</div>
                    ) : (
                      ytResults.map((item) => {
                        const isPlayingNow = watchParty?.videoId === item.id;
                        return (
                          <div key={item.id} className={`wt-video-row ${isPlayingNow ? 'playing' : ''}`}>
                            <button
                              type="button"
                              className="wt-thumb-btn"
                              onClick={() => handleSelectYouTubeResult(item)}
                              title="Herkeste hemen oynat"
                            >
                              <img src={item.thumbnail} alt="" loading="lazy" />
                              {item.duration && <span className="yt-result-dur">{item.duration}</span>}
                            </button>
                            <div className="wt-video-info">
                              <button
                                type="button"
                                className="wt-video-title-btn"
                                onClick={() => handleSelectYouTubeResult(item)}
                                title={item.title}
                              >
                                {item.title}
                              </button>
                              {item.channel && <div className="wt-video-ch">{item.channel}</div>}
                              <div className="wt-video-actions">
                                <button
                                  type="button"
                                  className="wt-mini-btn primary"
                                  onClick={() => handleSelectYouTubeResult(item)}
                                >
                                  <Play size={11} aria-hidden="true" />
                                  Oynat
                                </button>
                                <button
                                  type="button"
                                  className="wt-mini-btn"
                                  onClick={() => handleAddToQueue(item)}
                                >
                                  <Plus size={11} aria-hidden="true" />
                                  Sıraya Ekle
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <div className="wt-side-content">
                  <div className="wt-queue-head">
                    <span>Sıradaki Videolar ({watchQueue.length})</span>
                    {watchQueue.length > 0 && (
                      <button
                        type="button"
                        className="wt-mini-btn danger"
                        onClick={() => onQueueClear?.()}
                      >
                        <Trash2 size={11} aria-hidden="true" />
                        Temizle
                      </button>
                    )}
                  </div>

                  <div className="wt-list scroller">
                    {watchQueue.length === 0 ? (
                      <div className="wt-empty-note">
                        Sırada henüz video yok. <strong>YouTube Keşfet</strong> sekmesinden videolara <strong>+ Sıraya Ekle</strong> diyebilir veya üstten link ekleyebilirsin. Video bitince sıradaki otomatik başlar!
                      </div>
                    ) : (
                      watchQueue.map((q, idx) => (
                        <div key={q.queueId} className="wt-video-row">
                          <button
                            type="button"
                            className="wt-thumb-btn"
                            onClick={() => onQueuePlay?.(q.queueId)}
                            title="Hemen oynat"
                          >
                            <img src={q.thumbnail} alt="" loading="lazy" />
                            {q.duration && <span className="yt-result-dur">{q.duration}</span>}
                          </button>
                          <div className="wt-video-info">
                            <button
                              type="button"
                              className="wt-video-title-btn"
                              onClick={() => onQueuePlay?.(q.queueId)}
                              title={q.title}
                            >
                              {idx === 0 ? '⏭️ ' : `${idx + 1}. `}
                              {q.title}
                            </button>
                            <div className="wt-video-ch">
                              {q.channel ? `${q.channel} · ` : ''}Ekleyen: {q.addedBy}
                            </div>
                            <div className="wt-video-actions">
                              <button
                                type="button"
                                className="wt-mini-btn primary"
                                onClick={() => onQueuePlay?.(q.queueId)}
                              >
                                <Play size={11} aria-hidden="true" />
                                Hemen Aç
                              </button>
                              <button
                                type="button"
                                className="wt-mini-btn danger"
                                onClick={() => onQueueRemove?.(q.queueId)}
                                title="Sıradan kaldır"
                              >
                                <X size={11} aria-hidden="true" />
                                Kaldır
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
