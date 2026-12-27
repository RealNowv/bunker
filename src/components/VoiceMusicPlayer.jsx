import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Music2,
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  Search,
  Plus,
  Repeat,
  Square,
  ChevronUp,
  ChevronDown,
  X,
  ListMusic,
} from 'lucide-react';

const MUSIC_VOL_KEY = 'bunker_music_volume';
const MUSIC_MUTE_KEY = 'bunker_music_muted';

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
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      document.head.appendChild(s);
    }
  });
  return ytApiPromise;
}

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

function formatSec(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export default function VoiceMusicPlayer({
  music,
  deafened = false,
  openSignal = 0,
  onMusicAction,
}) {
  const [volume, setVolume] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(MUSIC_VOL_KEY));
      return Number.isFinite(saved) ? Math.max(0, Math.min(100, saved)) : 35;
    } catch {
      return 35;
    }
  });
  const [localMuted, setLocalMuted] = useState(() => {
    try {
      return localStorage.getItem(MUSIC_MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (openSignal > 0) {
      setExpanded(true);
    }
  }, [openSignal]);
  const [panelTab, setPanelTab] = useState('search'); // 'search' | 'queue'
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState('');
  const [curTime, setCurTime] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [drawerPos, setDrawerPos] = useState({ left: 76, bottom: 130 });

  const dockRef = useRef(null);
  const drawerRef = useRef(null);
  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const loadedVideoIdRef = useRef(null);
  const lastUpdatedAtRef = useRef(0);
  const musicRef = useRef(music);
  musicRef.current = music;
  const actionRef = useRef(onMusicAction);
  actionRef.current = onMusicAction;
  const volRef = useRef({ volume, localMuted, deafened });
  volRef.current = { volume, localMuted, deafened };

  useLayoutEffect(() => {
    if (!expanded) return;
    const updatePosition = () => {
      const rect = dockRef.current?.getBoundingClientRect();
      if (!rect) return;
      const drawerW = Math.min(350, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left + 8, window.innerWidth - drawerW - 12));
      const bottom = Math.max(12, window.innerHeight - rect.top + 8);
      setDrawerPos({ left, bottom });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (e) => {
      if (drawerRef.current?.contains(e.target) || dockRef.current?.contains(e.target)) return;
      setExpanded(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  const applyPlayerVolume = useCallback((p) => {
    if (!p || typeof p.setVolume !== 'function') return;
    const { volume: v, localMuted: lm, deafened: df } = volRef.current;
    const eff = df || lm ? 0 : Math.max(0, Math.min(100, Number(v) || 0));
    try {
      if (eff <= 0) {
        p.mute?.();
        p.setVolume(0);
      } else {
        p.unMute?.();
        p.setVolume(eff);
      }
    } catch {}
  }, []);

  const getTargetTime = useCallback((m) => {
    if (!m?.track) return 0;
    const base = Number(m.currentTime) || 0;
    if (!m.playing || !m.updatedAt) return base;
    const elapsed = Math.max(0, (Date.now() - m.updatedAt) / 1000);
    return base + Math.min(elapsed, 60 * 60 * 6);
  }, []);

  const syncPlayerToState = useCallback(
    (p, m, force = false) => {
      if (!p || !readyRef.current) return;
      applyPlayerVolume(p);
      const vid = m?.track?.videoId || null;
      if (!vid) {
        if (loadedVideoIdRef.current) {
          loadedVideoIdRef.current = null;
          try {
            p.stopVideo?.();
          } catch {}
        }
        setCurTime(0);
        setDurationSec(0);
        return;
      }

      const targetSec = getTargetTime(m);
      const videoChanged = loadedVideoIdRef.current !== vid;

      try {
        if (videoChanged) {
          loadedVideoIdRef.current = vid;
          if (m.playing) {
            p.loadVideoById({ videoId: vid, startSeconds: targetSec });
          } else {
            p.cueVideoById({ videoId: vid, startSeconds: targetSec });
          }
          setCurTime(targetSec);
          return;
        }

        const nowSec = typeof p.getCurrentTime === 'function' ? p.getCurrentTime() : 0;
        if (force || Math.abs(nowSec - targetSec) > 2.5) {
          p.seekTo(targetSec, true);
          setCurTime(targetSec);
        }

        const st = typeof p.getPlayerState === 'function' ? p.getPlayerState() : -1;
        if (m.playing) {
          if (st !== 1 && st !== 3) {
            p.playVideo();
          }
        } else {
          if (st === 1 || st === 3) {
            p.pauseVideo();
          }
        }
      } catch {}
    },
    [applyPlayerVolume, getTargetTime]
  );

  // Initialize lightweight hidden YT.Player once while connected to voice
  useEffect(() => {
    let cancelled = false;
    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || !hostRef.current) return;
      const el = document.createElement('div');
      hostRef.current.innerHTML = '';
      hostRef.current.appendChild(el);

      const player = new YT.Player(el, {
        width: '200',
        height: '200',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            readyRef.current = true;
            applyPlayerVolume(ev.target);
            const curM = musicRef.current;
            if (curM) {
              lastUpdatedAtRef.current = curM.updatedAt || 0;
              syncPlayerToState(ev.target, curM, true);
            }
          },
          onStateChange: (ev) => {
            if (ev.data === YT.PlayerState.PLAYING) {
              applyPlayerVolume(ev.target);
              const dur = typeof ev.target.getDuration === 'function' ? ev.target.getDuration() : 0;
              if (dur > 0) setDurationSec(dur);
            } else if (ev.data === YT.PlayerState.ENDED) {
              const curVid = musicRef.current?.track?.videoId;
              if (curVid) {
                actionRef.current?.({ type: 'music:skip', endedVideoId: curVid });
              }
            }
          },
        },
      });
      playerRef.current = player;
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      loadedVideoIdRef.current = null;
      try {
        playerRef.current?.destroy?.();
      } catch {}
      playerRef.current = null;
    };
  }, [applyPlayerVolume, syncPlayerToState]);

  // Sync incoming music state changes from server
  useEffect(() => {
    if (!readyRef.current || !playerRef.current) return;
    if (music?.updatedAt && music.updatedAt === lastUpdatedAtRef.current && loadedVideoIdRef.current === (music?.track?.videoId || null)) {
      return;
    }
    lastUpdatedAtRef.current = music?.updatedAt || Date.now();
    syncPlayerToState(playerRef.current, music, false);
  }, [music, syncPlayerToState]);

  // Apply personal volume / mute / deafen immediately
  useEffect(() => {
    try {
      localStorage.setItem(MUSIC_VOL_KEY, String(volume));
      localStorage.setItem(MUSIC_MUTE_KEY, localMuted ? '1' : '0');
    } catch {}
    if (readyRef.current && playerRef.current) {
      applyPlayerVolume(playerRef.current);
    }
  }, [volume, localMuted, deafened, applyPlayerVolume]);

  // Lightweight 1s clock update only while playing
  useEffect(() => {
    if (!music?.track) {
      setCurTime(0);
      setDurationSec(0);
      return undefined;
    }
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!readyRef.current || !p || typeof p.getCurrentTime !== 'function') return;
      setCurTime(p.getCurrentTime() || 0);
      const dur = typeof p.getDuration === 'function' ? p.getDuration() : 0;
      if (dur > 0) setDurationSec(dur);
    }, 1000);
    return () => clearInterval(id);
  }, [music?.track?.videoId, music?.playing]);

  async function handleSearch(e) {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;

    const directId = extractYouTubeId(raw);
    if (directId) {
      onMusicAction?.({
        type: 'music:play',
        videoId: directId,
        title: 'YouTube Şarkısı',
        channel: '',
        duration: '',
        playNow: !music?.track,
      });
      setQuery('');
      setSearchMsg('');
      return;
    }

    setSearching(true);
    setSearchMsg('');
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(raw)}`);
      const data = await res.json();
      const items = Array.isArray(data.items) ? data.items : [];
      setResults(items);
      if (items.length === 0) {
        setSearchMsg('Şarkı bulunamadı, başka bir arama dene veya YouTube linki yapıştır.');
      }
    } catch {
      setSearchMsg('Arama yapılamadı, direkt YouTube linki yapıştırabilirsin.');
    } finally {
      setSearching(false);
    }
  }

  const track = music?.track || null;
  const queue = Array.isArray(music?.queue) ? music.queue : [];
  const effectiveVol = deafened || localMuted ? 0 : volume;

  return (
    <div className="music-dock-wrap" ref={dockRef}>
      {/* Hidden 1x1 YouTube audio player — stays alive across Chat/Voice/Games */}
      <div
        ref={hostRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          width: '1px',
          height: '1px',
          opacity: 0.001,
          pointerEvents: 'none',
          insetBlockEnd: 0,
          insetInlineEnd: 0,
          overflow: 'hidden',
        }}
      />

      {/* Expandable Bunker DJ Drawer (portaled to body so sidebar overflow:hidden never clips it!) */}
      {expanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={drawerRef}
            className="music-drawer"
            role="region"
            aria-label="Bunker DJ Müzik Botu"
            style={{
              left: `${drawerPos.left}px`,
              bottom: `${drawerPos.bottom}px`,
            }}
          >
            <div className="music-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Music2 size={15} color="var(--accent-brand)" aria-hidden="true" />
                <strong>Bunker DJ</strong>
                <span className="music-bot-pill">SES ODASI</span>
              </div>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => setExpanded(false)}
                aria-label="Müzik panelini küçült"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSearch} className="music-search-row">
              <input
                type="text"
                className="text-input"
                style={{ flex: 1, padding: '6px 9px', fontSize: '0.8rem' }}
                placeholder="Şarkı ara veya YouTube linki..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary"
                style={{ padding: '6px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                disabled={!query.trim() || searching}
              >
                <Search size={13} aria-hidden="true" />
              </button>
            </form>

            {track && durationSec > 0 && (
              <div className="music-seek-row">
                <span>{formatSec(curTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.floor(durationSec)}
                  value={Math.min(Math.floor(curTime), Math.floor(durationSec))}
                  onChange={(e) => {
                    const sec = Number(e.target.value);
                    setCurTime(sec);
                    onMusicAction?.({ type: 'music:seek', currentTime: sec });
                  }}
                  aria-label="Şarkı konumu"
                />
                <span>{formatSec(durationSec)}</span>
              </div>
            )}

            <div className="music-drawer-tabs">
              <button
                type="button"
                className={`music-tab-btn ${panelTab === 'search' ? 'active' : ''}`}
                onClick={() => setPanelTab('search')}
              >
                <Search size={12} aria-hidden="true" />
                Ara
              </button>
              <button
                type="button"
                className={`music-tab-btn ${panelTab === 'queue' ? 'active' : ''}`}
                onClick={() => setPanelTab('queue')}
              >
                <ListMusic size={12} aria-hidden="true" />
                Sıra ({queue.length})
              </button>
              <div style={{ marginInlineStart: 'auto', display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  className={`icon-btn ${music?.loop ? 'active-brand' : ''}`}
                  style={{ width: 26, height: 26 }}
                  title={music?.loop ? 'Tekrar açık' : 'Bu şarkıyı tekrarla'}
                  onClick={() => onMusicAction?.({ type: 'music:loop' })}
                >
                  <Repeat size={13} aria-hidden="true" />
                </button>
                {track && (
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26, color: 'var(--accent-red)' }}
                    title="Müziği tamamen durdur"
                    onClick={() => onMusicAction?.({ type: 'music:stop' })}
                  >
                    <Square size={12} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="music-drawer-list scroller">
              {panelTab === 'search' ? (
                <>
                  {searchMsg && <div className="music-empty">{searchMsg}</div>}
                  {searching && results.length === 0 && <div className="music-empty">Şarkılar aranıyor...</div>}
                  {!searching && results.length === 0 && !searchMsg && (
                    <div className="music-empty">
                      Şarkı adı yaz veya YouTube linki yapıştır. Sohbette <code>!play şarkı adı</code> da yazabilirsin!
                    </div>
                  )}
                  {results.map((item) => (
                    <div key={item.id} className="music-item-row">
                      <img src={item.thumbnail} alt="" className="music-item-thumb" loading="lazy" />
                      <div className="music-item-meta">
                        <div className="music-item-title" title={item.title}>{item.title}</div>
                        <div className="music-item-sub">
                          {item.channel}{item.duration ? ` · ${item.duration}` : ''}
                        </div>
                      </div>
                      <div className="music-item-btns">
                        <button
                          type="button"
                          className="wt-mini-btn primary"
                          title="Hemen çal"
                          onClick={() =>
                            onMusicAction?.({
                              type: 'music:play',
                              videoId: item.id,
                              title: item.title,
                              channel: item.channel,
                              duration: item.duration,
                              playNow: true,
                            })
                          }
                        >
                          <Play size={11} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="wt-mini-btn"
                          title="Sıraya ekle"
                          onClick={() =>
                            onMusicAction?.({
                              type: 'music:play',
                              videoId: item.id,
                              title: item.title,
                              channel: item.channel,
                              duration: item.duration,
                              playNow: false,
                            })
                          }
                        >
                          <Plus size={11} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              ) : queue.length === 0 ? (
                <div className="music-empty">Sırada bekleyen şarkı yok.</div>
              ) : (
                queue.map((q, idx) => (
                  <div key={q.queueId} className="music-item-row">
                    <img src={q.thumbnail} alt="" className="music-item-thumb" loading="lazy" />
                    <div className="music-item-meta">
                      <div className="music-item-title" title={q.title}>
                        {idx + 1}. {q.title}
                      </div>
                      <div className="music-item-sub">Ekleyen: {q.addedBy}</div>
                    </div>
                    <div className="music-item-btns">
                      <button
                        type="button"
                        className="wt-mini-btn primary"
                        title="Hemen çal"
                        onClick={() => onMusicAction?.({ type: 'music:queue-play', queueId: q.queueId })}
                      >
                        <Play size={11} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="wt-mini-btn danger"
                        title="Kaldır"
                        onClick={() => onMusicAction?.({ type: 'music:queue-remove', queueId: q.queueId })}
                      >
                        <X size={11} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Always-visible Mini Music Dock inside Voice Sidebar */}
      <div className="music-mini-bar">
        <div className="music-mini-top">
          <button
            type="button"
            className="music-mini-info"
            onClick={() => setExpanded((v) => !v)}
            title="Bunker DJ Müzik Panelini Aç / Kapat"
          >
            {track ? (
              <img src={track.thumbnail} alt="" className="music-mini-thumb" />
            ) : (
              <span className="music-mini-icon">
                <Music2 size={14} aria-hidden="true" />
              </span>
            )}
            <div style={{ minWidth: 0, textAlign: 'start' }}>
              <div className="music-mini-title">
                {track ? track.title : 'Bunker DJ · Şarkı Aç'}
              </div>
              <div className="music-mini-sub">
                {track
                  ? `${music.playing ? '▶ Çalıyor' : '⏸ Duraklatıldı'}${queue.length > 0 ? ` · +${queue.length} sıra` : ''}`
                  : 'Ses odası ortak müzik botu'}
              </div>
            </div>
          </button>

          <div className="music-mini-controls">
            {track && (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => onMusicAction?.({ type: 'music:toggle' })}
                  title={music.playing ? 'Herkeste duraklat' : 'Herkeste devam ettir'}
                >
                  {music.playing ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => onMusicAction?.({ type: 'music:skip' })}
                  title="Sonraki şarkıya geç"
                >
                  <SkipForward size={13} aria-hidden="true" />
                </button>
              </>
            )}
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Paneli kapat' : 'Şarkı ara / sıra aç'}
            >
              {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Dedicated Personal Volume Slider (each user controls their own music loudness 0-100%) */}
        <div className="music-vol-row" title="Kişisel müzik ses seviyen (sadece senin için)">
          <button
            type="button"
            className="music-vol-mute"
            onClick={() => setLocalMuted((m) => !m)}
            aria-label={localMuted ? 'Müzik sesini aç' : 'Müziği kendin için sustur'}
          >
            {effectiveVol <= 0 ? (
              <VolumeX size={13} color="var(--accent-red)" aria-hidden="true" />
            ) : (
              <Volume2 size={13} color="var(--accent-brand)" aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={localMuted ? 0 : volume}
            onChange={(e) => {
              const next = Number(e.target.value);
              setVolume(next);
              if (next > 0 && localMuted) setLocalMuted(false);
            }}
            aria-label="Kişisel müzik ses seviyesi"
          />
          <span className="music-vol-pct">%{effectiveVol}</span>
        </div>
      </div>
    </div>
  );
}
