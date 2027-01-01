import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  MonitorUp,
  MonitorOff,
  Video,
  VideoOff,
  PhoneOff,
  Maximize2,
  Minimize2,
  Volume1,
  Volume2,
  VolumeX,
  Play,
  X,
  Music2,
  Radio,
  UserX,
  MoreVertical,
  SlidersHorizontal,
} from 'lucide-react';
import { SOUNDS, SOUNDBOARD_ENABLED } from '../soundboard.js';
import Avatar from './Avatar.jsx';

function StreamVideo({ stream, muted = false, mirrored = false, className = '', onStats, onDoubleClick }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    el.srcObject = stream;

    if (!onStats) return undefined;
    const report = () => {
      const track = stream.getVideoTracks?.()?.[0];
      const s = track?.getSettings?.() || {};
      const width = el.videoWidth || s.width || 0;
      const height = el.videoHeight || s.height || 0;
      const frameRate = s.frameRate ? Math.round(s.frameRate) : 0;
      if (height > 0 || frameRate > 0) {
        onStats({ width, height, frameRate });
      }
    };
    el.addEventListener('loadedmetadata', report);
    el.addEventListener('resize', report);
    const id = setInterval(report, 1800);
    report();
    return () => {
      clearInterval(id);
      el.removeEventListener('loadedmetadata', report);
      el.removeEventListener('resize', report);
    };
  }, [stream, onStats]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      onDoubleClick={onDoubleClick}
      className={className}
      style={mirrored ? { transform: 'scaleX(-1)' } : undefined}
    />
  );
}

const SCREEN_RES_OPTIONS = [
  { id: '720p', label: '720p', sub: 'HD' },
  { id: '1080p', label: '1080p', sub: 'Full HD' },
  { id: '1440p', label: '1440p', sub: '2K' },
];

const SCREEN_FPS_OPTIONS = [
  { value: 30, label: '30 FPS', sub: 'Dengeli' },
  { value: 60, label: '60 FPS', sub: 'Akıcı' },
  { value: 120, label: '120 FPS', sub: 'Ultra Akıcı' },
];

export default function VoiceStage({
  activeVoiceChannel,
  voiceChannels,
  participants,
  myClientId,
  speakingMap,
  muted,
  serverMuted = false,
  deafened,
  isAdmin = false,
  pttEnabled = false,
  pttKeyLabel = 'V',
  pttActive = false,
  localScreenStream,
  localCameraStream,
  remoteScreens,
  remoteCameras,
  watchingStreams,
  mutedScreenAudioPeers,
  screenVolumes,
  peerVolumes,
  screenSettings = { resolution: '1080p', fps: 30, audio: true },
  onUpdateScreenSettings,
  onWatchStream,
  onStopWatchingStream,
  onScreenVolumeChange,
  onToggleStreamAudioMute,
  onJoinVoice,
  onLeaveVoice,
  onToggleMute,
  onToggleDeafen,
  onToggleScreenShare,
  onToggleCamera,
  onPeerVolumeChange,
  onPlaySound,
  onOpenVoiceSettings,
  onAdminMute,
  onAdminKick,
  onUserContextMenu,
}) {
  const [focusedStreamKey, setFocusedStreamKey] = useState(null);
  const [showSoundboard, setShowSoundboard] = useState(false);
  const [showScreenPicker, setShowScreenPicker] = useState(false);
  const [streamStats, setStreamStats] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isTheater, setIsTheater] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const spotlightRef = useRef(null);
  const hideTimerRef = useRef(null);

  const allStreams = [];
  if (localScreenStream) {
    allStreams.push({
      key: 'local',
      label: 'Senin Ekranın (Önizleme)',
      stream: localScreenStream,
      isLocal: true,
    });
  }
  for (const [peerId, stream] of remoteScreens.entries()) {
    if (watchingStreams && !watchingStreams.has(peerId)) continue;
    const peer = participants.find((p) => p.clientId === peerId);
    allStreams.push({
      key: peerId,
      label: `${peer?.displayName || 'Arkadaşın'} yayını`,
      stream,
      isLocal: false,
    });
  }

  const unwatchedLivePeers = participants.filter(
    (m) => m.clientId !== myClientId && (m.screenSharing || m.screenStreamId) && !watchingStreams?.has(m.clientId)
  );

  useEffect(() => {
    if (allStreams.length === 0) {
      setFocusedStreamKey(null);
      setStreamStats(null);
      setIsTheater(false);
      if (document.fullscreenElement === spotlightRef.current) {
        document.exitFullscreen?.().catch(() => {});
      }
    } else if (!focusedStreamKey || !allStreams.some((s) => s.key === focusedStreamKey)) {
      setFocusedStreamKey(allStreams[0].key);
    }
  }, [allStreams.length, focusedStreamKey]);

  const inExpandedMode = isFullscreen || isTheater;

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement && document.fullscreenElement === spotlightRef.current);
      setIsFullscreen(active);
      if (!active) setControlsHidden(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && isTheater) {
        setIsTheater(false);
        setControlsHidden(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [isTheater]);

  const handleSpotlightMouseMove = () => {
    if (!inExpandedMode) return;
    setControlsHidden(false);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setControlsHidden(true);
    }, 2600);
  };

  const focusedStream = allStreams.find((s) => s.key === focusedStreamKey) || null;
  const focusedStreamRawVol =
    focusedStream && !focusedStream.isLocal ? (screenVolumes?.get(focusedStream.key) ?? 1) : 1;
  const focusedStreamAudioMuted = Boolean(
    focusedStream &&
      !focusedStream.isLocal &&
      (mutedScreenAudioPeers?.has(focusedStream.key) || focusedStreamRawVol <= 0.0001)
  );
  const focusedStreamVolPct = focusedStreamAudioMuted ? 0 : Math.round(focusedStreamRawVol * 100);
  const statsBadgeLabel =
    streamStats && (streamStats.height || streamStats.frameRate)
      ? `${streamStats.height ? `${streamStats.height}p` : ''}${streamStats.height && streamStats.frameRate ? ' · ' : ''}${streamStats.frameRate ? `${streamStats.frameRate} FPS` : ''}`
      : focusedStream?.isLocal
        ? `${screenSettings.resolution} · ${screenSettings.fps} FPS`
        : '';

  async function toggleFullscreen() {
    const el = spotlightRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {}
      setIsTheater(false);
      setControlsHidden(false);
      return;
    }
    if (isTheater) {
      setIsTheater(false);
      setControlsHidden(false);
      return;
    }
    try {
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (typeof req === 'function') {
        await req.call(el);
        return;
      }
    } catch {}
    // Fallback to in-window full theater mode if native fullscreen is blocked
    setIsTheater(true);
  }

  if (!activeVoiceChannel) {
    return (
      <div className="voice-stage" style={{ justifyContent: 'center', alignItems: 'center', padding: '24px' }}>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Ses kanalına bağlanılıyor...</span>
      </div>
    );
  }

  return (
    <div className="voice-stage">
      {pttEnabled && !serverMuted && (
        <div className={`ptt-banner ${pttActive ? 'active' : ''}`}>
          {pttActive
            ? `🎙️ Bas-Konuş Aktif (${pttKeyLabel} basılı)`
            : `🎙️ Bas-Konuş Modu Açık — Konuşmak için [${pttKeyLabel}] tuşuna basılı tut`}
        </div>
      )}

      <div className="stage-content scroller">
        {unwatchedLivePeers.length > 0 && (
          <div className="live-watch-banner-stack">
            {unwatchedLivePeers.map((streamer) => (
              <div key={streamer.clientId} className="live-watch-banner">
                <span className="live-pill" style={{ marginInlineStart: 0 }}>CANLI</span>
                <span className="live-watch-banner-text">
                  <strong>{streamer.displayName}</strong> ekran paylaşıyor
                </span>
                <button
                  type="button"
                  className="btn btn-success live-watch-btn"
                  onClick={() => {
                    onWatchStream?.(streamer.clientId);
                    setFocusedStreamKey(streamer.clientId);
                  }}
                >
                  <Play size={13} aria-hidden="true" />
                  İzle
                </button>
              </div>
            ))}
          </div>
        )}

        {focusedStream && (
          <div
            ref={spotlightRef}
            className={`screen-spotlight ${isTheater ? 'theater-full' : ''} ${inExpandedMode && controlsHidden ? 'controls-hidden' : ''}`}
            onMouseMove={handleSpotlightMouseMove}
            onMouseLeave={() => {
              if (inExpandedMode) setControlsHidden(false);
            }}
          >
            <StreamVideo
              stream={focusedStream.stream}
              muted={true}
              onStats={setStreamStats}
              onDoubleClick={toggleFullscreen}
            />
            <div className="screen-toolbar">
              <div className="screen-switcher">
                <span className="live-pill" style={{ marginInlineStart: 0 }}>CANLI</span>
                {statsBadgeLabel && (
                  <span className="stream-quality-pill" title="Anlık yayın çözünürlüğü ve kare hızı">
                    {statsBadgeLabel}
                  </span>
                )}
                <strong>{focusedStream.label}</strong>
                {allStreams.length > 1 &&
                  allStreams.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      className={`btn ${s.key === focusedStream.key ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                      onClick={() => setFocusedStreamKey(s.key)}
                    >
                      {s.label}
                    </button>
                  ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {focusedStream.isLocal && !inExpandedMode && (
                  <button
                    type="button"
                    className={`btn ${showScreenPicker ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      setShowSoundboard(false);
                      setShowScreenPicker((v) => !v);
                    }}
                    title="Yayın çözünürlüğünü ve FPS değerini canlı değiştir"
                  >
                    <SlidersHorizontal size={14} aria-hidden="true" />
                    Kalite
                  </button>
                )}
                {!focusedStream.isLocal && (
                  <>
                    <div
                      className={`stream-volume-control ${focusedStreamAudioMuted ? 'is-muted' : ''}`}
                      title="Yayın sesini kıs/aç (kişinin mikrofon sesini etkilemez)"
                    >
                      <button
                        type="button"
                        className="stream-volume-mute-btn"
                        aria-label={focusedStreamAudioMuted ? 'Yayın sesini aç' : 'Yayın sesini kapat'}
                        onClick={() => onToggleStreamAudioMute?.(focusedStream.key)}
                      >
                        {focusedStreamAudioMuted ? (
                          <VolumeX size={15} aria-hidden="true" />
                        ) : focusedStreamVolPct <= 50 ? (
                          <Volume1 size={15} aria-hidden="true" />
                        ) : (
                          <Volume2 size={15} aria-hidden="true" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={1}
                        value={focusedStreamVolPct}
                        aria-label="Yayın sesi seviyesi"
                        className="stream-volume-slider"
                        onChange={(e) => {
                          const pct = Number(e.target.value);
                          onScreenVolumeChange?.(focusedStream.key, pct / 100);
                        }}
                      />
                      <span className="stream-volume-pct">{focusedStreamVolPct}%</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                      onClick={() => onStopWatchingStream?.(focusedStream.key)}
                      title="Yayını izlemeyi bırak"
                    >
                      <X size={14} aria-hidden="true" />
                      İzlemeyi Bırak
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className={`btn ${inExpandedMode ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={toggleFullscreen}
                  aria-label={inExpandedMode ? 'Tam ekrandan çık' : 'Tam ekran izle'}
                  title="Tam ekran aç/kapat (videoya çift tıklayarak da geçebilirsin)"
                >
                  {inExpandedMode ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
                  {inExpandedMode ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className={`participants-grid ${focusedStream ? 'compact' : ''}`}>
          {participants.map((member) => {
            const isSelf = member.clientId === myClientId;
            const isSpeaking = Boolean(speakingMap.get(member.clientId));
            const vol = peerVolumes.get(member.clientId) ?? 1;
            const volPct = Math.round(vol * 100);
            const camStream = isSelf ? localCameraStream : remoteCameras?.get(member.clientId) || null;
            const isLiveStreaming = Boolean(member.screenSharing || member.screenStreamId);
            const isWatchingThis = Boolean(watchingStreams?.has(member.clientId));

            return (
              <div
                key={member.clientId}
                className={`participant-card ${isSpeaking ? 'speaking' : ''}`}
                onContextMenu={(e) => onUserContextMenu?.(e, member)}
              >
                {onUserContextMenu && (
                  <button
                    type="button"
                    className="participant-menu-btn"
                    aria-label={`${member.displayName} seçenekleri`}
                    title="Kullanıcı menüsü (sağ tık)"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUserContextMenu(e, member);
                    }}
                  >
                    <MoreVertical size={15} aria-hidden="true" />
                  </button>
                )}

                {camStream ? (
                  <div className="participant-cam-wrap">
                    <StreamVideo stream={camStream} muted={true} mirrored={isSelf} className="participant-cam-video" />
                  </div>
                ) : (
                  <Avatar
                    name={member.displayName}
                    color={member.avatarColor || '#5865f2'}
                    url={member.avatarUrl}
                    size={focusedStream ? 52 : 72}
                    className="participant-avatar-comp"
                    animateGif={isSpeaking}
                  />
                )}

                <div className="participant-name-row">
                  {member.muted && <MicOff size={15} color="var(--accent-red)" aria-label="Mikrofon kapalı" style={{ flexShrink: 0 }} />}
                  {member.deafened && <HeadphoneOff size={15} color="var(--accent-red)" aria-label="Kulaklık kapalı" style={{ flexShrink: 0 }} />}
                  <span>
                    {member.displayName} {isSelf ? '(Sen)' : ''}
                  </span>
                  {member.serverMuted && <span className="muted-badge">SUSTURULDU</span>}
                  {isLiveStreaming && <span className="live-pill">YAYIN</span>}
                </div>

                {!isSelf ? (
                  <>
                    {isLiveStreaming && (
                      <button
                        type="button"
                        className={`btn ${isWatchingThis ? 'btn-danger' : 'btn-success'}`}
                        style={{ width: '100%', padding: '6px 10px', fontSize: '0.78rem', justifyContent: 'center' }}
                        onClick={() => {
                          if (isWatchingThis) {
                            onStopWatchingStream?.(member.clientId);
                          } else {
                            onWatchStream?.(member.clientId);
                            setFocusedStreamKey(member.clientId);
                          }
                        }}
                      >
                        {isWatchingThis ? <X size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                        {isWatchingThis ? 'İzlemeyi Bırak' : 'Yayını İzle'}
                      </button>
                    )}
                    <label className="volume-control">
                      <Volume2 size={14} aria-hidden="true" />
                      <input
                        type="range"
                        min="0"
                        max="200"
                        step="5"
                        value={volPct}
                        aria-label={`${member.displayName} ses seviyesi`}
                        onChange={(e) => onPeerVolumeChange(member.clientId, Number(e.target.value) / 100)}
                      />
                      <span style={{ minWidth: '38px', textAlign: 'end' }}>{volPct}%</span>
                    </label>
                    {isAdmin && !member.isAdmin && (
                      <div style={{ display: 'flex', gap: '6px', width: '100%' }}>
                        <button
                          type="button"
                          className={`btn ${member.serverMuted ? 'btn-success' : 'btn-secondary'}`}
                          style={{ flex: 1, padding: '6px 8px', fontSize: '0.76rem' }}
                          onClick={() => onAdminMute?.(member.uid, !member.serverMuted, member.displayName)}
                        >
                          {member.serverMuted ? <Mic size={13} aria-hidden="true" /> : <MicOff size={13} aria-hidden="true" />}
                          {member.serverMuted ? 'Sesi Aç' : 'Sustur'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                          onClick={() => onAdminKick?.(member.uid, member.displayName)}
                          aria-label={`${member.displayName} kullanıcısını odadan at`}
                        >
                          <UserX size={13} aria-hidden="true" />
                          At
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <span style={{ fontSize: '0.76rem', color: serverMuted ? 'var(--accent-red)' : isSpeaking ? 'var(--accent-green)' : 'var(--text-muted)' }}>
                    {serverMuted
                      ? 'Yönetici tarafından susturuldun'
                      : muted || deafened
                        ? pttEnabled
                          ? `Bas-Konuş (${pttKeyLabel}) bekleniyor`
                          : 'Mikrofon susturuldu'
                        : isSpeaking
                          ? 'Konuşuyor...'
                          : 'Ses bağlantısı hazır'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {showScreenPicker && (
        <div className="screen-picker-panel" aria-label="Ekran paylaşımı kalite ayarları">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <strong style={{ fontSize: '0.86rem', color: 'var(--text-primary)' }}>
              🖥️ Ekran Yayını Kalitesi {localScreenStream ? '(Canlı Değiştir)' : ''}
            </strong>
            <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
              {screenSettings.resolution} · {screenSettings.fps} FPS
            </span>
          </div>

          <div className="screen-picker-grid">
            <div className="screen-picker-group">
              <span className="screen-picker-label">Çözünürlük</span>
              <div className="screen-picker-pills">
                {SCREEN_RES_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`screen-pill-btn ${screenSettings.resolution === opt.id ? 'active' : ''}`}
                    onClick={() => onUpdateScreenSettings?.({ screenResolution: opt.id })}
                  >
                    <strong>{opt.label}</strong>
                    <span>{opt.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="screen-picker-group">
              <span className="screen-picker-label">Kare Hızı (FPS)</span>
              <div className="screen-picker-pills">
                {SCREEN_FPS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`screen-pill-btn ${Number(screenSettings.fps) === opt.value ? 'active' : ''}`}
                    onClick={() => onUpdateScreenSettings?.({ screenFps: opt.value })}
                  >
                    <strong>{opt.label}</strong>
                    <span>{opt.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="screen-picker-footer">
            {!localScreenStream ? (
              <label className="screen-audio-check">
                <input
                  type="checkbox"
                  checked={screenSettings.audio !== false}
                  onChange={(e) => onUpdateScreenSettings?.({ screenAudio: e.target.checked })}
                />
                <span>Sistem / oyun sesini de paylaş</span>
              </label>
            ) : (
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Seçtiğin çözünürlük ve FPS aktif yayına anında uygulanır.
              </span>
            )}

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                onClick={() => setShowScreenPicker(false)}
              >
                Kapat
              </button>
              {!localScreenStream && (
                <button
                  type="button"
                  className="btn btn-success"
                  style={{ padding: '6px 14px', fontSize: '0.82rem' }}
                  onClick={() => {
                    setShowScreenPicker(false);
                    onToggleScreenShare({
                      resolution: screenSettings.resolution,
                      fps: screenSettings.fps,
                      audio: screenSettings.audio !== false,
                    });
                  }}
                >
                  <MonitorUp size={15} aria-hidden="true" />
                  Yayını Başlat ({screenSettings.resolution} {screenSettings.fps} FPS)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {SOUNDBOARD_ENABLED && showSoundboard && (
        <div className="soundboard-panel" aria-label="Soundboard ses efektleri">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              🎛️ Soundboard — Tıkladığında odadaki herkes duyar
            </strong>
          </div>
          <div className="soundboard-grid">
            {SOUNDS.map((s) => (
              <button
                key={s.id}
                type="button"
                className="sound-btn"
                style={{ '--sound-accent': s.color }}
                onClick={() => onPlaySound(s.id)}
              >
                <span aria-hidden="true">{s.emoji}</span>
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="voice-dock">
        <button
          type="button"
          className={`dock-btn ${muted || serverMuted ? 'active-red' : ''}`}
          onClick={onToggleMute}
          disabled={serverMuted}
          aria-label={serverMuted ? 'Yönetici tarafından susturuldun' : muted ? 'Mikrofonu aç' : 'Mikrofonu sustur'}
          title={serverMuted ? 'Yönetici tarafından susturuldun' : muted ? 'Mikrofonu aç' : 'Mikrofonu sustur'}
        >
          {muted || serverMuted ? <MicOff size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`dock-btn ${deafened ? 'active-red' : ''}`}
          onClick={onToggleDeafen}
          aria-label={deafened ? 'Kulaklığı aç' : 'Sağırlaştır (sesi kapat)'}
          title={deafened ? 'Kulaklığı aç' : 'Sağırlaştır'}
        >
          {deafened ? <HeadphoneOff size={20} aria-hidden="true" /> : <Headphones size={20} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`dock-btn ${localCameraStream ? 'active-green' : ''}`}
          onClick={onToggleCamera}
          aria-label={localCameraStream ? 'Kamerayı kapat' : 'Kamera aç'}
          title={localCameraStream ? 'Kamerayı kapat' : 'Kamera aç'}
        >
          {localCameraStream ? <VideoOff size={20} aria-hidden="true" /> : <Video size={20} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`dock-btn ${localScreenStream ? 'active-green' : showScreenPicker ? 'active-brand' : ''}`}
          onClick={() => {
            if (localScreenStream) {
              setShowScreenPicker(false);
              onToggleScreenShare();
            } else {
              setShowSoundboard(false);
              setShowScreenPicker((v) => !v);
            }
          }}
          aria-label={localScreenStream ? 'Ekran paylaşımını durdur' : 'Ekran ve ses paylaş (1080p 60/120 FPS)'}
          title={localScreenStream ? 'Ekran paylaşımını durdur' : 'Ekran ve ses paylaş (1080p 60/120 FPS)'}
        >
          {localScreenStream ? <MonitorOff size={20} aria-hidden="true" /> : <MonitorUp size={20} aria-hidden="true" />}
        </button>

        {SOUNDBOARD_ENABLED && (
          <button
            type="button"
            className={`dock-btn ${showSoundboard ? 'active-brand' : ''}`}
            onClick={() => {
              setShowScreenPicker(false);
              setShowSoundboard((v) => !v);
            }}
            aria-label="Soundboard aç/kapat"
            title="Soundboard"
          >
            <Music2 size={20} aria-hidden="true" />
          </button>
        )}

        {onOpenVoiceSettings && (
          <button
            type="button"
            className="dock-btn"
            onClick={onOpenVoiceSettings}
            aria-label="Ses ve mikrofon ayarları"
            title="Ses & Mikrofon Ayarları (Aygıt / Gürültü Engelleme / Kalite)"
          >
            <SlidersHorizontal size={19} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          className="dock-btn active-red"
          onClick={onLeaveVoice}
          aria-label="Ses kanalından ayrıl"
          title="Bağlantıyı kes"
        >
          <PhoneOff size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
