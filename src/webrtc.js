// WebRTC Mesh Manager
// Perfect Negotiation + Opus Bitrate/FEC Tuning + Web Audio DSP Chain (High-Pass Filter, Compressor,
// Input Gain 0-200%, Smooth Noise Gate) + Master Output Gain 0-200% + Output Device (setSinkId) +
// Per-User Gain + Webcam + Screen Share

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 4,
};

export const NOISE_SUPPRESSION_PROFILES = {
  standard: {
    hpFreq: 75,
    lpFreq: 16500,
    gateMarginDb: 5,
    minGateDb: -60,
    voiceRatioMin: 0.10,
    holdMs: 450,
  },
  strong: {
    hpFreq: 90,
    lpFreq: 15000,
    gateMarginDb: 6,
    minGateDb: -56,
    voiceRatioMin: 0.14,
    holdMs: 420,
  },
  aggressive: {
    hpFreq: 110,
    lpFreq: 13500,
    gateMarginDb: 8,
    minGateDb: -50,
    voiceRatioMin: 0.20,
    holdMs: 360,
  },
};

export const DEFAULT_VOICE_SETTINGS = {
  pttEnabled: false,
  pttKey: 'KeyV',
  muteShortcut: 'Ctrl+Shift+M',
  deafenShortcut: 'Ctrl+Shift+D',
  overlayEnabled: true,
  overlayOnlySpeaking: false,
  overlayShortcut: 'Ctrl+Shift+O',
  audioDeviceId: '',
  audioOutputDeviceId: '',
  inputVolume: 100, // 0..200 (%)
  outputVolume: 100, // 0..200 (%)
  noiseSuppression: true,
  noiseSuppressionLevel: 'strong', // 'standard' | 'strong' | 'aggressive'
  echoCancellation: true,
  autoGainControl: true,
  voiceCompressor: true,
  autoSensitivity: true,
  sensitivityDb: -52, // -80..-10 dB when autoSensitivity === false
  voiceQuality: 'high', // 'standard' (64k) | 'high' (128k) | 'studio' (192k)
  voiceSfx: 'police_radio',
  voiceSfxVolume: 40, // 0..100 (%)
  screenResolution: '1080p', // '720p' | '1080p' | '1440p'
  screenFps: 30, // 30 | 60 | 120
  screenAudio: true,
};

const MODIFIER_CODES = new Set([
  'ControlLeft', 'ControlRight',
  'ShiftLeft', 'ShiftRight',
  'AltLeft', 'AltRight',
  'MetaLeft', 'MetaRight',
]);

function codeToShortToken(code) {
  if (!code) return '';
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function formatKeyEventToShortcut(e) {
  if (!e || MODIFIER_CODES.has(e.code)) return null;
  const keyToken = codeToShortToken(e.code);
  if (!keyToken) return null;
  const parts = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(keyToken);
  return parts.join('+');
}

export function matchesShortcut(e, shortcutStr) {
  if (!shortcutStr || typeof shortcutStr !== 'string') return false;
  const parts = shortcutStr.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  const needCtrl = parts.includes('Ctrl');
  const needAlt = parts.includes('Alt');
  const needShift = parts.includes('Shift');
  const keyPart = parts[parts.length - 1];
  if (e.ctrlKey !== needCtrl || e.altKey !== needAlt || e.shiftKey !== needShift) return false;
  return codeToShortToken(e.code).toUpperCase() === keyPart.toUpperCase();
}

export function formatShortcutLabel(shortcutStr) {
  if (!shortcutStr) return 'Atanmadı';
  return shortcutStr.split('+').join(' + ');
}

export const SCREEN_RESOLUTION_PRESETS = {
  '720p': { width: 1280, height: 720, label: '720p' },
  '1080p': { width: 1920, height: 1080, label: '1080p' },
  '1440p': { width: 2560, height: 1440, label: '1440p' },
};

function getScreenTargetBitrate(resolution = '1080p', fps = 30) {
  const f = Number(fps) || 30;
  if (resolution === '720p') {
    if (f >= 120) return 5_000_000;
    if (f >= 60) return 4_000_000;
    return 2_800_000;
  }
  if (resolution === '1440p') {
    if (f >= 120) return 11_000_000;
    if (f >= 60) return 9_000_000;
    return 6_500_000;
  }
  // 1080p default
  if (f >= 120) return 8_500_000;
  if (f >= 60) return 6_500_000;
  return 4_500_000;
}

const QUALITY_BITRATES = {
  standard: 64000,
  high: 128000,
  studio: 192000,
};

function enhanceOpusSdp(sdp, quality = 'high') {
  if (!sdp || typeof sdp !== 'string') return sdp;
  const bitrate = QUALITY_BITRATES[quality] || 128000;
  const stereo = quality === 'studio';
  const lines = sdp.split('\r\n');
  let opusPayload = null;

  for (const line of lines) {
    const m = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i);
    if (m) {
      opusPayload = m[1];
      break;
    }
  }
  if (!opusPayload) return sdp;

  const extraParams = [
    'useinbandfec=1',
    'usedtx=0',
    'minptime=20',
    `maxaveragebitrate=${bitrate}`,
    ...(stereo ? ['stereo=1', 'sprop-stereo=1'] : []),
  ];

  let foundFmtp = false;
  const out = lines.map((line) => {
    if (line.startsWith(`a=fmtp:${opusPayload} `)) {
      foundFmtp = true;
      let existing = line.slice(`a=fmtp:${opusPayload} `.length);
      for (const param of extraParams) {
        const key = param.split('=')[0];
        const re = new RegExp(`(?:^|;)\\s*${key}=[^;]*`, 'i');
        if (re.test(existing)) {
          existing = existing.replace(re, (match) => (match.startsWith(';') ? `;${param}` : param));
        } else {
          existing = existing ? `${existing};${param}` : param;
        }
      }
      return `a=fmtp:${opusPayload} ${existing}`;
    }
    return line;
  });

  if (!foundFmtp) {
    const idx = out.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayload} `));
    if (idx >= 0) {
      out.splice(idx + 1, 0, `a=fmtp:${opusPayload} ${extraParams.join(';')}`);
    }
  }
  return out.join('\r\n');
}

// Keep screen-share video crisp from second 1 by setting Chromium BWE start/min/max bitrates on H264/VP9/VP8/AV1
export function enhanceVideoSdp(sdp, { startKbps = 2500, minKbps = 1200, maxKbps = 8000 } = {}) {
  if (!sdp || typeof sdp !== 'string' || !sdp.includes('m=video')) return sdp;
  const lines = sdp.split('\r\n');
  const videoPayloads = new Set();
  let inVideo = false;
  for (const line of lines) {
    if (line.startsWith('m=')) {
      inVideo = line.startsWith('m=video');
      continue;
    }
    if (!inVideo) continue;
    const m = line.match(/^a=rtpmap:(\d+)\s+(H264|VP9|VP8|AV1)\//i);
    if (m) videoPayloads.add(m[1]);
  }
  if (videoPayloads.size === 0) return sdp;

  const extraParams = [
    `x-google-start-bitrate=${Math.round(startKbps)}`,
    `x-google-min-bitrate=${Math.round(minKbps)}`,
    `x-google-max-bitrate=${Math.round(maxKbps)}`,
  ];

  const seenFmtp = new Set();
  const out = [];
  for (const line of lines) {
    const fm = line.match(/^a=fmtp:(\d+)\s+(.*)$/);
    if (fm && videoPayloads.has(fm[1])) {
      seenFmtp.add(fm[1]);
      let existing = fm[2];
      for (const param of extraParams) {
        const key = param.split('=')[0];
        const re = new RegExp(`(?:^|;)\\s*${key}=[^;]*`, 'i');
        if (re.test(existing)) {
          existing = existing.replace(re, (match) => (match.startsWith(';') ? `;${param}` : param));
        } else {
          existing = existing ? `${existing};${param}` : param;
        }
      }
      out.push(`a=fmtp:${fm[1]} ${existing}`);
    } else {
      out.push(line);
    }
  }

  for (const pt of videoPayloads) {
    if (seenFmtp.has(pt)) continue;
    const idx = out.findIndex((l) => l.startsWith(`a=rtpmap:${pt} `));
    if (idx >= 0) {
      out.splice(idx + 1, 0, `a=fmtp:${pt} ${extraParams.join(';')}`);
    }
  }
  return out.join('\r\n');
}

// Detect whether the captured screen audio track already excludes Bunker's own voice output
// (Chrome/Edge 141+ & Bunker Desktop Build 8+ Electron 44 WASAPI process exclusion, or single non-self tab share).
export function isScreenAudioOwnExcluded(stream) {
  const audioTrack = stream?.getAudioTracks?.()?.[0];
  if (!audioTrack) return false;
  const aSettings = typeof audioTrack.getSettings === 'function' ? audioTrack.getSettings() || {} : {};
  if (aSettings.restrictOwnAudio === true) return true;
  const videoTrack = stream?.getVideoTracks?.()?.[0];
  const vSettings = typeof videoTrack?.getSettings === 'function' ? videoTrack.getSettings() || {} : {};
  if (vSettings.displaySurface === 'browser') return true;
  if (typeof window !== 'undefined' && window.bunkerDesktop?.supportsRestrictOwnAudio === true) {
    return true;
  }
  return false;
}

// Prefer hardware-accelerated H.264 (NVENC/AMF/QSV) -> VP9 -> AV1 -> VP8 while preserving RTX/RED/ULPFEC
function preferHardwareVideoCodecs(pc, videoSender) {
  if (!pc || !videoSender || typeof pc.getTransceivers !== 'function') return;
  if (typeof RTCRtpSender === 'undefined' || typeof RTCRtpSender.getCapabilities !== 'function') return;
  try {
    const transceiver = pc.getTransceivers().find((t) => t.sender === videoSender);
    if (!transceiver || typeof transceiver.setCodecPreferences !== 'function') return;
    const caps = RTCRtpSender.getCapabilities('video');
    if (!caps?.codecs?.length) return;

    const rank = (mime) => {
      const m = (mime || '').toLowerCase();
      if (m === 'video/h264') return 0;
      if (m === 'video/vp9') return 1;
      if (m === 'video/av1') return 2;
      if (m === 'video/vp8') return 3;
      if (m === 'video/rtx' || m === 'video/red' || m === 'video/ulpfec') return 4;
      return 5;
    };

    const sorted = [...caps.codecs].sort((a, b) => rank(a.mimeType) - rank(b.mimeType));
    transceiver.setCodecPreferences(sorted);
  } catch {
    // Ignore on browsers where setCodecPreferences rejects specific profiles
  }
}

export function rmsToDb(rms) {
  if (!rms || rms <= 0.00001) return -100;
  return Math.max(-100, Math.min(0, 20 * Math.log10(rms)));
}

// Fast G.711 mu-law codec (8-bit @ 16kHz = ~16KB/s) for automatic WS voice relay fallback when P2P ICE is blocked by CGNAT
const MULAW_BIAS = 0x84;
const MULAW_MAX = 32635;
const MULAW_DECODE_TABLE = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const mu = (~i) & 0xff;
  const sign = mu & 0x80;
  const exponent = (mu >> 4) & 0x07;
  const mantissa = mu & 0x0f;
  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  MULAW_DECODE_TABLE[i] = (sign ? -sample : sample) / 32768;
}

function encodeMuLawSample(floatSample) {
  let s = Math.max(-1, Math.min(1, floatSample)) * 32767;
  const sign = s < 0 ? 0x80 : 0;
  if (s < 0) s = -s;
  if (s > MULAW_MAX) s = MULAW_MAX;
  s += MULAW_BIAS;
  let exponent = 7;
  for (let expMask = 0x4000; exponent > 0 && (s & expMask) === 0; exponent--, expMask >>= 1) {}
  const mantissa = (s >> (exponent + 3)) & 0x0f;
  return (~(sign | (exponent << 4) | mantissa)) & 0xff;
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export class VoiceMeshManager {
  constructor({
    sendSignal,
    sendRelayState,
    sendRelayAudio,
    onSpeakingChange,
    onRemoteScreensChange,
    onRemoteCamerasChange,
    onLocalScreenChange,
    onLocalCameraChange,
    onWatchingStreamsChange,
    onStatusMessage,
  }) {
    this.sendSignal = sendSignal;
    this.sendRelayState = sendRelayState;
    this.sendRelayAudio = sendRelayAudio;
    this.onSpeakingChange = onSpeakingChange;
    this.onRemoteScreensChange = onRemoteScreensChange;
    this.onRemoteCamerasChange = onRemoteCamerasChange;
    this.onLocalScreenChange = onLocalScreenChange;
    this.onLocalCameraChange = onLocalCameraChange;
    this.onWatchingStreamsChange = onWatchingStreamsChange;
    this.onStatusMessage = onStatusMessage;

    this.rtcConfig = { ...RTC_CONFIG };
    this.iceServersLoaded = false;

    this.myClientId = null;
    this.rawMicStream = null;
    this.localAudioStream = null; // Processed outbound stream sent to WebRTC peers
    this.localScreenStream = null;
    this.localCameraStream = null;
    this.micReadyPromise = null;
    this.joinSeq = 0;

    // Opt-in stream watching ("İzle" button): only send screen tracks to peers who clicked İzle!
    this.screenWatchers = new Set(); // broadcaster-side: peerIds watching our screen
    this.watchingStreams = new Set(); // viewer-side: peerIds whose stream we are watching
    this.mutedScreenAudioPeers = new Set(); // viewer-side: peerIds whose stream audio we muted
    this.peerScreenVolumes = new Map(); // viewer-side: peerId -> 0..2 (0%..200%, independent of voice volume!)
    this.localScreenAudioClean = false; // broadcaster-side: true when OS/browser excluded Bunker's own voice audio
    this.peerScreenAudioClean = new Map(); // viewer-side: peerId -> boolean

    // Legacy outbound screen-audio tracking fields (kept clean; never hard-mute rawScreenAudio!)
    this.screenAudioSourceNode = null;
    this.screenAudioGainNode = null;
    this.screenAudioDestNode = null;
    this.outboundScreenAudioTrack = null;
    this.remoteDuckHoldUntil = 0;
    this.outboundScreenDucked = false;

    this.settings = { ...DEFAULT_VOICE_SETTINGS };
    this.selectedAudioDeviceId = '';
    this.muted = false;
    this.deafened = false;

    // Input DSP nodes
    this.inputSourceNode = null;
    this.highPassNode = null;
    this.lowPassNode = null;
    this.deMudNode = null;
    this.presenceNode = null;
    this.compressorNode = null;
    this.inputGainNode = null;
    this.gateGainNode = null;
    this.processedDestNode = null;
    this.localAnalyser = null;
    this.relayProcessorNode = null;
    this.relaySilentGain = null;
    this.gateOpen = true;
    this.gateHoldUntil = 0;
    this.noiseFloorDb = -62;

    // Output master bus (for master volume 0..200% + setSinkId output device routing)
    this.masterOutputGain = null;
    this.masterOutputDest = null;
    this.masterOutputEl = null;

    // peerId -> { peerId, pc, polite, makingOffer, ignoreOffer, signalQueue, pendingCandidates, iceRecoveryTimer, connectWatchdog, audioSender, screenSenders, cameraSenders, audioTracks, videoStreams, wsRelayActive, relayGainNode, relayNextPlayTime, relaySpeakingUntil }
    this.peers = new Map();
    this.peerUids = new Map(); // peerId -> uid (used to clean stale peer connections on rapid reconnect)
    this.peerVolumes = new Map(); // peerId -> 0..2
    this.peerStreamRoles = new Map(); // peerId -> { screenStreamId, cameraStreamId }
    this.speaking = new Map(); // clientId -> boolean

    this.audioCtx = null;
    this.meterTimer = null;

    this._onUserGestureUnlock = () => {
      this.unlockAudioPlayback();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this._onUserGestureUnlock, { passive: true });
      window.addEventListener('keydown', this._onUserGestureUnlock, { passive: true });
    }
  }

  async loadIceServers() {
    if (this.iceServersLoaded) return;
    try {
      const res = await fetch('/api/ice-servers', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          this.rtcConfig = { ...RTC_CONFIG, iceServers: data.iceServers };
          this.iceServersLoaded = true;
        }
      }
    } catch {
      // Keep default STUN servers; WS audio relay will seamlessly cover CGNAT peers
    }
  }

  getRemoteAudioContainer() {
    if (typeof document === 'undefined' || !document.body) return null;
    let root = document.getElementById('bunker-remote-audio-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'bunker-remote-audio-root';
      root.setAttribute('aria-hidden', 'true');
      root.style.cssText =
        'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;';
      document.body.appendChild(root);
    }
    return root;
  }

  unlockAudioPlayback() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    if (this.masterOutputEl && this.masterOutputEl.paused) {
      this.masterOutputEl.play().catch(() => {});
    }
    for (const entry of this.peers.values()) {
      for (const tObj of entry.audioTracks?.values() || []) {
        if (tObj.audioEl && tObj.audioEl.paused) {
          tObj.audioEl.play().catch(() => {});
        }
      }
    }
  }

  isScreenAudioTrack(peerId, tObj) {
    if (!tObj) return false;
    const roles = this.peerStreamRoles.get(peerId);
    if (roles?.screenStreamId && tObj.streamId) {
      return tObj.streamId === roles.screenStreamId;
    }
    return Boolean(tObj.isExtraAudioTrack);
  }

  syncRemoteTrackOutput(peerId, tObj) {
    if (!tObj) return;
    const isScreenAudio = this.isScreenAudioTrack(peerId, tObj);
    const peerVol = isScreenAudio
      ? (this.peerScreenVolumes.get(peerId) ?? 1)
      : (this.peerVolumes.get(peerId) ?? 1);
    const screenAudioMuted = isScreenAudio && this.mutedScreenAudioPeers.has(peerId);
    // Broadcasters with OS-level restrictOwnAudio (Chrome/Edge 141+, tab share, Desktop Build 8+)
    // never echo voice chat -> keep stream audio at 100% continuously!
    // Legacy broadcasters without restrictOwnAudio get a gentle 25% dip while viewer talks (never a hard cut!).
    const needsLegacyDuck =
      isScreenAudio && this.localScreenAudioDucking && this.peerScreenAudioClean.get(peerId) !== true;
    const duckMultiplier = needsLegacyDuck ? 0.25 : 1;
    const effectiveGain =
      this.deafened || screenAudioMuted
        ? 0
        : Math.max(0, Math.min(4, peerVol * this.getEffectiveOutputGain() * duckMultiplier));
    const useBoost = effectiveGain > 1.001 && Boolean(tObj.gainNode && this.audioCtx && this.masterOutputGain);

    if (useBoost) {
      if (tObj.audioEl) {
        tObj.audioEl.muted = true;
      }
      tObj.gainNode.gain.setTargetAtTime(effectiveGain, this.audioCtx.currentTime, 0.015);
    } else {
      if (tObj.gainNode && this.audioCtx) {
        tObj.gainNode.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.01);
      }
      if (tObj.audioEl) {
        tObj.audioEl.muted = this.deafened || screenAudioMuted || effectiveGain <= 0.0001;
        tObj.audioEl.volume = Math.max(0, Math.min(1, effectiveGain));
        if (!tObj.audioEl.muted && tObj.audioEl.paused) {
          tObj.audioEl.play().catch(() => {});
        }
      }
    }
  }

  setPeerScreenVolume(peerId, volumeRatio) {
    if (!peerId) return 1;
    const clamped = Math.max(0, Math.min(2, Number(volumeRatio) || 0));
    this.peerScreenVolumes.set(peerId, clamped);
    if (clamped > 0 && this.mutedScreenAudioPeers.has(peerId)) {
      this.mutedScreenAudioPeers.delete(peerId);
    }
    this.syncScreenAudioTracksOnly();
    return clamped;
  }

  togglePeerScreenAudioMuted(peerId) {
    if (!peerId) return false;
    if (this.mutedScreenAudioPeers.has(peerId)) {
      this.mutedScreenAudioPeers.delete(peerId);
      if ((this.peerScreenVolumes.get(peerId) ?? 1) <= 0) {
        this.peerScreenVolumes.set(peerId, 1);
      }
    } else {
      this.mutedScreenAudioPeers.add(peerId);
    }
    this.syncScreenAudioTracksOnly();
    return this.mutedScreenAudioPeers.has(peerId);
  }

  syncScreenAudioTracksOnly() {
    for (const [peerId, entry] of this.peers.entries()) {
      for (const tObj of entry.audioTracks?.values() || []) {
        if (this.isScreenAudioTrack(peerId, tObj)) {
          this.syncRemoteTrackOutput(peerId, tObj);
        }
      }
    }
  }

  syncAllRemoteTrackOutputs() {
    for (const [peerId, entry] of this.peers.entries()) {
      for (const tObj of entry.audioTracks?.values() || []) {
        this.syncRemoteTrackOutput(peerId, tObj);
      }
      if (entry.relayGainNode && this.audioCtx) {
        const peerVol = this.peerVolumes.get(peerId) ?? 1;
        const effectiveGain = this.deafened ? 0 : Math.max(0, Math.min(4, peerVol * this.getEffectiveOutputGain()));
        entry.relayGainNode.gain.setTargetAtTime(effectiveGain, this.audioCtx.currentTime, 0.015);
      }
    }
  }

  ensureAudioContext() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        // Use 'balanced' (~20-30ms) instead of 'interactive' (~3ms) so Windows CPU/GPU spikes
        // during gaming NEVER cause WASAPI buffer underruns / metallic crackling!
        this.audioCtx = new Ctx({ latencyHint: 'balanced' });
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    this.ensureMasterOutputBus();
    return this.audioCtx;
  }

  ensureMasterOutputBus() {
    const ctx = this.audioCtx;
    if (!ctx || this.masterOutputGain) return;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1;
    this.masterOutputGain = masterGain;

    // If an explicit output device is selected and supported, route via setSinkId
    const sinkId = this.settings.audioOutputDeviceId || '';
    if (sinkId && typeof ctx.setSinkId === 'function') {
      masterGain.connect(ctx.destination);
      ctx.setSinkId(sinkId).catch(() => {});
    } else if (sinkId && typeof HTMLMediaElement !== 'undefined' && typeof HTMLMediaElement.prototype.setSinkId === 'function') {
      try {
        const dest = ctx.createMediaStreamDestination();
        masterGain.connect(dest);
        const el = document.createElement('audio');
        el.autoplay = true;
        el.playsInline = true;
        el.srcObject = dest.stream;
        const root = this.getRemoteAudioContainer();
        if (root) root.appendChild(el);
        el.setSinkId(sinkId).catch(() => {});
        el.play().catch(() => {});
        this.masterOutputDest = dest;
        this.masterOutputEl = el;
      } catch {
        masterGain.connect(ctx.destination);
      }
    } else {
      masterGain.connect(ctx.destination);
    }
  }

  getEffectiveOutputGain() {
    if (this.deafened) return 0;
    const pct = Number(this.settings.outputVolume);
    const ratio = Number.isFinite(pct) ? Math.max(0, Math.min(2, pct / 100)) : 1;
    return ratio;
  }

  getEffectiveInputGain() {
    const pct = Number(this.settings.inputVolume);
    return Number.isFinite(pct) ? Math.max(0, Math.min(2, pct / 100)) : 1;
  }

  async setAudioOutputDevice(deviceId) {
    this.settings.audioOutputDeviceId = deviceId || '';
    const sinkId = this.settings.audioOutputDeviceId;

    // Apply directly to all active remote <audio> elements (primary playback path for 0-100%)
    for (const entry of this.peers.values()) {
      for (const tObj of entry.audioTracks?.values() || []) {
        if (tObj.audioEl && typeof tObj.audioEl.setSinkId === 'function') {
          tObj.audioEl.setSinkId(sinkId).catch(() => {});
        }
      }
    }

    const ctx = this.audioCtx;
    if (!ctx) return;

    // Preferred modern Chrome/Edge Web Audio AudioContext.setSinkId (for >100% boost path)
    if (typeof ctx.setSinkId === 'function') {
      try {
        await ctx.setSinkId(sinkId);
        return;
      } catch {
        // Fallback below
      }
    }

    // Fallback: route masterOutputGain through hidden <audio> element with setSinkId
    if (this.masterOutputGain && typeof HTMLMediaElement !== 'undefined' && typeof HTMLMediaElement.prototype.setSinkId === 'function') {
      try {
        if (!this.masterOutputDest) {
          this.masterOutputGain.disconnect();
          const dest = ctx.createMediaStreamDestination();
          this.masterOutputGain.connect(dest);
          const el = document.createElement('audio');
          el.autoplay = true;
          el.playsInline = true;
          el.srcObject = dest.stream;
          const root = this.getRemoteAudioContainer();
          if (root) root.appendChild(el);
          el.play().catch(() => {});
          this.masterOutputDest = dest;
          this.masterOutputEl = el;
        }
        await this.masterOutputEl.setSinkId(sinkId);
      } catch {
        // Ignore unsupported browser
      }
    }
  }

  getNoiseProfile() {
    return NOISE_SUPPRESSION_PROFILES[this.settings.noiseSuppressionLevel] || NOISE_SUPPRESSION_PROFILES.strong;
  }

  async applyVoiceSettings(nextSettings = {}) {
    const prev = { ...this.settings };
    this.settings = { ...DEFAULT_VOICE_SETTINGS, ...this.settings, ...nextSettings };
    this.selectedAudioDeviceId = this.settings.audioDeviceId || '';

    // 1. Update live input/output gain & DSP nodes immediately (or hot-swap between Direct Bypass and DSP)
    const ctx = this.audioCtx;
    const now = ctx ? ctx.currentTime : 0;
    const profile = this.getNoiseProfile();
    const shouldBypassNow = this.shouldUseDirectMicBypass();
    if (this.rawMicStream && Boolean(this.usingDirectMicBypass) !== shouldBypassNow) {
      await this.rebuildInputChainAndReplace();
    } else {
      if (this.inputGainNode && ctx) {
        this.inputGainNode.gain.setTargetAtTime(this.getEffectiveInputGain(), now, 0.02);
      }
      if (this.highPassNode && ctx) {
        this.highPassNode.frequency.setTargetAtTime(this.settings.noiseSuppression ? profile.hpFreq : 10, now, 0.02);
      }
      if (this.lowPassNode && ctx) {
        this.lowPassNode.frequency.setTargetAtTime(this.settings.noiseSuppression ? profile.lpFreq : 20000, now, 0.02);
      }
      if (this.compressorNode && ctx) {
        if (this.settings.voiceCompressor) {
          this.compressorNode.threshold.setTargetAtTime(-18, now, 0.02);
          this.compressorNode.ratio.setTargetAtTime(3.5, now, 0.02);
        } else {
          this.compressorNode.threshold.setTargetAtTime(-2, now, 0.02);
          this.compressorNode.ratio.setTargetAtTime(1, now, 0.02);
        }
      }
    }
    this.syncAllRemoteTrackOutputs();

    // 2. Output device switch
    if (prev.audioOutputDeviceId !== this.settings.audioOutputDeviceId) {
      await this.setAudioOutputDevice(this.settings.audioOutputDeviceId);
    }

    // 3. Bitrate update on active senders
    if (prev.voiceQuality !== this.settings.voiceQuality) {
      this.applySenderBitrates();
    }

    // 3b. Live screen share quality update if currently sharing
    if (
      this.localScreenStream &&
      (prev.screenResolution !== this.settings.screenResolution ||
        Number(prev.screenFps) !== Number(this.settings.screenFps))
    ) {
      await this.updateScreenShareQuality({
        resolution: this.settings.screenResolution,
        fps: this.settings.screenFps,
      });
    }

    // 4. Hardware mic constraints changed -> hot-swap mic stream seamlessly
    const needsMicReacquire =
      Boolean(this.rawMicStream) &&
      (prev.audioDeviceId !== this.settings.audioDeviceId ||
        prev.noiseSuppression !== this.settings.noiseSuppression ||
        prev.echoCancellation !== this.settings.echoCancellation ||
        prev.autoGainControl !== this.settings.autoGainControl ||
        prev.voiceQuality !== this.settings.voiceQuality);

    if (needsMicReacquire) {
      await this.reacquireAndReplaceMic();
    }
  }

  shouldUseDirectMicBypass() {
    const pct = Number(this.settings.inputVolume);
    const isUnityGain = !Number.isFinite(pct) || Math.abs(pct - 100) <= 2;
    const usesManualGate = !this.settings.pttEnabled && !this.settings.autoSensitivity;
    // Bypass Renderer Web Audio MediaStreamAudioDestinationNode whenever unity gain + no manual JS gate:
    // keeps outbound mic 100% inside Chromium's high-priority C++ Audio/WebRTC thread so fullscreen games NEVER cause choppy voice!
    return isUnityGain && !usesManualGate;
  }

  async rebuildInputChainAndReplace() {
    if (!this.rawMicStream) return;
    this.localAudioStream = this.buildInputDspChain(this.rawMicStream);
    this.applyMuteState();
    const newTrack = this.localAudioStream?.getAudioTracks?.()[0];
    if (!newTrack) return;
    for (const entry of this.peers.values()) {
      if (entry.audioSender && typeof entry.audioSender.replaceTrack === 'function') {
        try {
          await entry.audioSender.replaceTrack(newTrack);
        } catch {}
      }
    }
    this.applySenderBitrates();
  }

  async acquireMic(deviceId = this.settings.audioDeviceId) {
    const ns = Boolean(this.settings.noiseSuppression);
    const ec = Boolean(this.settings.echoCancellation);
    const agc = Boolean(this.settings.autoGainControl);
    const audioConstraints = {
      echoCancellation: ec,
      noiseSuppression: ns,
      autoGainControl: agc,
      googEchoCancellation: ec,
      googNoiseSuppression: ns,
      googNoiseSuppression2: ns,
      googHighpassFilter: ns,
      googTypingNoiseDetection: ns,
      googAutoGainControl: agc,
      sampleRate: { ideal: 48000 },
      channelCount: { ideal: this.settings.voiceQuality === 'studio' ? 2 : 1 },
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
    } catch (err) {
      // If exact deviceId failed (e.g. unplugged headset), fall back to default mic
      if (deviceId) {
        const fallback = { ...audioConstraints };
        delete fallback.deviceId;
        return navigator.mediaDevices.getUserMedia({ audio: fallback, video: false });
      }
      throw err;
    }
  }

  buildInputDspChain(rawStream) {
    this.teardownInputDspChain();
    const ctx = this.ensureAudioContext();
    if (!ctx || !rawStream) {
      this.usingDirectMicBypass = true;
      return rawStream;
    }

    // FAST PATH (Direct Hardware Bypass): send rawStream straight to WebRTC C++ Audio/VoiceEngine!
    // Only attach a passive, read-only AnalyserNode tap for speaking indicator, overlay & optional WS relay.
    if (this.shouldUseDirectMicBypass()) {
      try {
        const src = ctx.createMediaStreamSource(rawStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.25;
        src.connect(analyser);

        this.inputSourceNode = src;
        this.localAnalyser = analyser;
        this.usingDirectMicBypass = true;
        this.gateOpen = true;
        this.gateHoldUntil = 0;
        this.noiseFloorDb = -62;

        this.syncRelayCapture();
      } catch {
        this.usingDirectMicBypass = true;
      }
      return rawStream;
    }

    try {
      const profile = this.getNoiseProfile();
      const src = ctx.createMediaStreamSource(rawStream);

      // 1. High-pass filter (75-110Hz) removes fan rumble, desk thumps, AC hum, and breath pops
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = this.settings.noiseSuppression ? profile.hpFreq : 10;
      hp.Q.value = 0.707;

      // 1b. Gentle low-pass filter (14-16.5kHz) attenuates ultrasonic hiss without muffling speech
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = this.settings.noiseSuppression ? profile.lpFreq : 20000;
      lp.Q.value = 0.707;

      // 2. User Input Volume gain (0..200%) placed BEFORE compressor & limiter so boosting never clips!
      const inGain = ctx.createGain();
      inGain.gain.value = this.getEffectiveInputGain();

      // 3. Smooth broadcast voice compressor evens out volume peaks without pumping noise
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = this.settings.voiceCompressor ? -18 : -2;
      comp.knee.value = 24;
      comp.ratio.value = this.settings.voiceCompressor ? 3.5 : 1;
      comp.attack.value = 0.005;
      comp.release.value = 0.14;

      // 4. Analyser sits BEFORE the noise gate so we always measure true mic level & voice band ratio
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.25;

      // 5. Smooth Adaptive Noise Gate gain node (start open so initial speech is never clipped)
      const gateGain = ctx.createGain();
      gateGain.gain.value = 1;

      // 6. Brickwall safety limiter prevents harsh digital clipping/crackling at 0 dBFS even at 200% gain
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 6;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.06;

      const dest = ctx.createMediaStreamDestination();

      src.connect(hp);
      hp.connect(lp);
      lp.connect(inGain);
      inGain.connect(comp);
      comp.connect(analyser);
      analyser.connect(gateGain);
      gateGain.connect(limiter);
      limiter.connect(dest);

      this.inputSourceNode = src;
      this.highPassNode = hp;
      this.lowPassNode = lp;
      this.deMudNode = null;
      this.presenceNode = null;
      this.compressorNode = comp;
      this.inputGainNode = inGain;
      this.localAnalyser = analyser;
      this.gateGainNode = gateGain;
      this.safetyLimiterNode = limiter;
      this.processedDestNode = dest;
      this.usingDirectMicBypass = false;
      this.gateOpen = true;
      this.gateHoldUntil = 0;
      this.noiseFloorDb = -62;

      this.syncRelayCapture();

      return dest.stream;
    } catch {
      this.usingDirectMicBypass = true;
      return rawStream;
    }
  }

  teardownInputDspChain() {
    this.stopRelayCapture();
    try {
      this.inputSourceNode?.disconnect();
      this.highPassNode?.disconnect();
      this.lowPassNode?.disconnect();
      this.deMudNode?.disconnect();
      this.presenceNode?.disconnect();
      this.compressorNode?.disconnect();
      this.inputGainNode?.disconnect();
      this.localAnalyser?.disconnect();
      this.gateGainNode?.disconnect();
      this.safetyLimiterNode?.disconnect();
    } catch {}
    this.inputSourceNode = null;
    this.highPassNode = null;
    this.lowPassNode = null;
    this.deMudNode = null;
    this.presenceNode = null;
    this.compressorNode = null;
    this.inputGainNode = null;
    this.localAnalyser = null;
    this.gateGainNode = null;
    this.safetyLimiterNode = null;
    this.processedDestNode = null;
    this.usingDirectMicBypass = false;
  }

  async reacquireAndReplaceMic() {
    try {
      const nextRaw = await this.acquireMic(this.settings.audioDeviceId);
      const oldRaw = this.rawMicStream;
      this.rawMicStream = nextRaw;
      this.localAudioStream = this.buildInputDspChain(nextRaw);
      this.applyMuteState();

      const newTrack = this.localAudioStream?.getAudioTracks()[0];
      for (const entry of this.peers.values()) {
        if (entry.audioSender && newTrack) {
          await entry.audioSender.replaceTrack(newTrack);
        }
      }
      this.applySenderBitrates();
      if (oldRaw) {
        for (const t of oldRaw.getTracks()) t.stop();
      }
    } catch {
      this.onStatusMessage?.('Seçilen mikrofon veya ses ayarlarına geçilemedi.');
    }
  }

  async setAudioInputDevice(deviceId) {
    await this.applyVoiceSettings({ audioDeviceId: deviceId || '' });
  }

  applySenderBitrates() {
    const maxBitrate = QUALITY_BITRATES[this.settings.voiceQuality] || 128000;
    for (const entry of this.peers.values()) {
      const sender = entry.audioSender;
      if (!sender || typeof sender.getParameters !== 'function') continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = maxBitrate;
        params.encodings[0].priority = 'high';
        params.encodings[0].networkPriority = 'high';
        sender.setParameters(params).catch(() => {
          try {
            const fallback = sender.getParameters();
            if (!fallback.encodings || fallback.encodings.length === 0) fallback.encodings = [{}];
            fallback.encodings[0].maxBitrate = maxBitrate;
            sender.setParameters(fallback).catch(() => {});
          } catch {}
        });
      } catch {}
    }
  }

  updatePeerStreamRoles(presenceList) {
    for (const p of presenceList || []) {
      if (p.clientId) {
        if (p.uid) this.peerUids.set(p.clientId, p.uid);
        this.peerStreamRoles.set(p.clientId, {
          screenStreamId: p.screenStreamId || null,
          cameraStreamId: p.cameraStreamId || null,
        });
      }
    }
    this.emitRemoteVideos();
  }

  cleanupStalePeerForUid(uid, activePeerId) {
    if (!uid) return;
    for (const [existingId, existingUid] of this.peerUids.entries()) {
      if (existingUid === uid && existingId !== activePeerId && this.peers.has(existingId)) {
        this.removePeer(existingId);
      }
    }
  }

  attachLocalTracksToPeer(entry) {
    if (!entry || !entry.pc || entry.pc.signalingState === 'closed') return;
    const { pc } = entry;

    if (this.localAudioStream && !entry.audioSender) {
      const audioTrack = this.localAudioStream.getAudioTracks()[0];
      if (audioTrack && audioTrack.readyState !== 'ended') {
        try {
          entry.audioSender = pc.addTrack(audioTrack, this.localAudioStream);
          this.applySenderBitrates();
        } catch {}
      }
    } else if (entry.audioSender && typeof pc.getTransceivers === 'function') {
      try {
        const transceiver = pc.getTransceivers().find((t) => t.sender === entry.audioSender);
        if (transceiver && (transceiver.direction === 'recvonly' || transceiver.direction === 'inactive')) {
          transceiver.direction = 'sendrecv';
        }
      } catch {}
    }

    if (this.localCameraStream && entry.cameraSenders.length === 0) {
      for (const track of this.localCameraStream.getTracks()) {
        if (track.readyState !== 'ended') {
          try {
            entry.cameraSenders.push(pc.addTrack(track, this.localCameraStream));
          } catch {}
        }
      }
    }

    if (this.localScreenStream && entry.screenSenders.length === 0 && entry.peerId && this.screenWatchers.has(entry.peerId)) {
      this.attachScreenTracksToPeer(entry);
    }
  }

  attachScreenTracksToPeer(entry) {
    if (!entry || !entry.pc || entry.pc.signalingState === 'closed' || !this.localScreenStream) return;
    if (entry.screenSenders.length > 0) return;
    // Send raw native screen tracks directly (NEVER pipe Windows WASAPI loopback through WebAudio
    // MediaStreamAudioDestinationNode, which outputs silence in Chromium/Electron!).
    const tracksToSend = this.localScreenStream.getTracks().filter((t) => t.readyState !== 'ended');
    for (const track of tracksToSend) {
      try {
        const sender = entry.pc.addTrack(track, this.localScreenStream);
        entry.screenSenders.push(sender);
        if (track.kind === 'video') {
          preferHardwareVideoCodecs(entry.pc, sender);
        }
      } catch {}
    }
    if (entry.peerId) {
      this.sendSignal?.(entry.peerId, { screenAudioClean: Boolean(this.localScreenAudioClean) });
    }
    this.applySenderBitrates();
    this.applyScreenSenderParameters();
  }

  setPeerScreenWatching(peerId, watching) {
    if (!peerId) return;
    const entry = this.peers.get(peerId);
    if (watching) {
      this.screenWatchers.add(peerId);
      if (entry && this.localScreenStream) {
        this.attachScreenTracksToPeer(entry);
      }
    } else {
      this.screenWatchers.delete(peerId);
      if (entry && entry.screenSenders.length > 0) {
        for (const sender of entry.screenSenders) {
          try {
            entry.pc.removeTrack(sender);
          } catch {}
        }
        entry.screenSenders = [];
        if (this.localScreenStream) {
          this.applyScreenSenderParameters();
        }
      }
    }
  }

  watchPeerScreen(peerId) {
    if (!peerId) return;
    this.watchingStreams.add(peerId);
    this.sendSignal(peerId, { screenWatch: true });
    this.onWatchingStreamsChange?.(new Set(this.watchingStreams));
  }

  stopWatchingPeerScreen(peerId) {
    if (!peerId) return;
    const had = this.watchingStreams.delete(peerId);
    this.mutedScreenAudioPeers.delete(peerId);
    this.peerScreenAudioClean.delete(peerId);
    this.sendSignal(peerId, { screenWatch: false });
    const entry = this.peers.get(peerId);
    if (entry) {
      const roles = this.peerStreamRoles.get(peerId) || {};
      if (roles.screenStreamId && entry.videoStreams.has(roles.screenStreamId)) {
        entry.videoStreams.delete(roles.screenStreamId);
      } else {
        for (const [sid] of Array.from(entry.videoStreams.entries())) {
          if (!roles.cameraStreamId || sid !== roles.cameraStreamId) {
            entry.videoStreams.delete(sid);
          }
        }
      }
      for (const [trackId, tObj] of Array.from(entry.audioTracks.entries())) {
        if (this.isScreenAudioTrack(peerId, tObj)) {
          this.removeRemoteAudioTrack(entry, trackId);
        }
      }
      this.emitRemoteVideos();
    }
    if (had) {
      this.onWatchingStreamsChange?.(new Set(this.watchingStreams));
    }
  }

  async join(myClientId, existingPeers = []) {
    const seq = ++this.joinSeq;
    this.myClientId = myClientId;
    this.ensureAudioContext();

    // Acquire mic inside a shared promise so incoming SDP offers wait for localAudioStream before answering
    const acquirePromise = (async () => {
      try {
        const raw = await this.acquireMic();
        if (seq !== this.joinSeq) {
          for (const t of raw.getTracks()) t.stop();
          return;
        }
        this.rawMicStream = raw;
        this.localAudioStream = this.buildInputDspChain(raw);
        this.applyMuteState();
        // Attach newly acquired mic to any peer that arrived while acquireMic was running
        for (const entry of this.peers.values()) {
          this.attachLocalTracksToPeer(entry);
        }
      } catch {
        if (seq !== this.joinSeq) return;
        this.rawMicStream = null;
        this.localAudioStream = null;
        this.onStatusMessage?.('Mikrofon erişimi alınamadı — dinleyici modunda katıldınız.');
      }
    })();

    this.micReadyPromise = acquirePromise;
    await acquirePromise;
    if (this.micReadyPromise === acquirePromise) {
      this.micReadyPromise = null;
    }
    if (seq !== this.joinSeq) return;

    this.startSpeakingMeter();

    for (const peer of existingPeers) {
      if (peer.clientId && peer.clientId !== this.myClientId) {
        this.peerStreamRoles.set(peer.clientId, {
          screenStreamId: peer.screenStreamId || null,
          cameraStreamId: peer.cameraStreamId || null,
        });
        this.createPeer(peer.clientId, peer.uid || null);
      }
    }
  }

  async rejoin(myClientId, existingPeers = []) {
    if (!this.rawMicStream || this.rawMicStream.getAudioTracks().every((t) => t.readyState === 'ended')) {
      return this.join(myClientId, existingPeers);
    }
    this.myClientId = myClientId;
    this.ensureAudioContext();

    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.speaking.clear();
    this.onSpeakingChange?.(new Map());
    this.startSpeakingMeter();

    for (const peer of existingPeers) {
      if (peer.clientId && peer.clientId !== this.myClientId) {
        this.peerStreamRoles.set(peer.clientId, {
          screenStreamId: peer.screenStreamId || null,
          cameraStreamId: peer.cameraStreamId || null,
        });
        this.createPeer(peer.clientId, peer.uid || null);
      }
    }
  }

  startSpeakingMeter() {
    if (this.meterTimer) clearInterval(this.meterTimer);
    const buf = new Float32Array(512);
    const freqBuf = new Uint8Array(256);
    let tickCount = 0;

    const measureRms = (analyser) => {
      if (!analyser) return 0;
      const len = Math.min(buf.length, analyser.fftSize);
      const slice = buf.subarray(0, len);
      analyser.getFloatTimeDomainData(slice);
      let sum = 0;
      for (let i = 0; i < len; i++) {
        sum += slice[i] * slice[i];
      }
      return Math.sqrt(sum / len);
    };

    const measureVoiceBandRatio = (analyser, sampleRate) => {
      if (!analyser) return 1;
      const binCount = Math.min(freqBuf.length, analyser.frequencyBinCount);
      analyser.getByteFrequencyData(freqBuf);
      const hzPerBin = (sampleRate || 48000) / (analyser.fftSize || 512);
      const lowBin = Math.max(1, Math.floor(260 / hzPerBin));
      const highBin = Math.min(binCount - 1, Math.ceil(3600 / hzPerBin));
      let voiceEnergy = 0;
      let totalEnergy = 0;
      for (let i = 1; i < binCount; i++) {
        const v = freqBuf[i] * freqBuf[i];
        totalEnergy += v;
        if (i >= lowBin && i <= highBin) {
          voiceEnergy += v;
        }
      }
      if (totalEnergy < 1) return 0;
      return voiceEnergy / totalEnergy;
    };

    this.meterTimer = setInterval(() => {
      tickCount += 1;
      let changed = false;
      const nowMs = Date.now();
      const ctx = this.audioCtx;
      // Keep AudioContext & remote <audio> elements awake if browser autoplay or OS briefly suspended them
      if (tickCount % 25 === 0) {
        this.unlockAudioPlayback();
      }
      const profile = this.getNoiseProfile();

      const localRms = !this.muted && !this.deafened && this.localAnalyser ? measureRms(this.localAnalyser) : 0;
      const localDb = rmsToDb(localRms);

      const useManualGate = !this.settings.pttEnabled && !this.settings.autoSensitivity;
      const useAdaptiveMeter = !this.settings.pttEnabled && this.settings.autoSensitivity && Boolean(this.settings.noiseSuppression);

      let localActive = false;
      if (!this.muted && !this.deafened && this.localAnalyser) {
        if (useManualGate) {
          const thresholdDb = Number(this.settings.sensitivityDb ?? -52);
          const closeDb = thresholdDb - 5;
          if (localDb >= thresholdDb || (this.gateOpen && localDb >= closeDb)) {
            this.gateHoldUntil = nowMs + 380;
            localActive = true;
          } else if (nowMs < this.gateHoldUntil) {
            localActive = true;
          }
        } else if (useAdaptiveMeter) {
          // Track speaking indicator smoothly without chopping outbound mic audio
          if (localDb > -95 && localDb < -28 && !localActive) {
            const clampedSample = Math.max(-72, Math.min(-38, localDb));
            const alpha = clampedSample < this.noiseFloorDb ? 0.08 : 0.02;
            this.noiseFloorDb = this.noiseFloorDb * (1 - alpha) + clampedSample * alpha;
          }
          const effectiveThreshold = Math.max(profile.minGateDb, this.noiseFloorDb + profile.gateMarginDb);
          if (localDb >= effectiveThreshold) {
            this.gateHoldUntil = nowMs + 300;
            localActive = true;
          } else if (nowMs < this.gateHoldUntil) {
            localActive = true;
          }
        } else {
          // PTT mode or Noise Suppression OFF + Auto Sensitivity ON
          if (localDb >= -48) {
            this.gateHoldUntil = nowMs + 260;
            localActive = true;
          } else if (nowMs < this.gateHoldUntil) {
            localActive = true;
          }
        }
      }

      // Only hard-gate outbound mic when user explicitly chose Manual Sensitivity mode.
      // In Auto mode, Chromium's native WebRTC noiseSuppression handles background noise cleanly with ZERO syllable chopping!
      if (this.gateGainNode && ctx) {
        const targetGain = !useManualGate || localActive ? 1 : 0;
        if (this.gateOpen !== Boolean(targetGain)) {
          this.gateOpen = Boolean(targetGain);
          const ramp = targetGain ? 0.012 : 0.08;
          this.gateGainNode.gain.setTargetAtTime(targetGain, ctx.currentTime, ramp);
        }
      }

      // Viewer-side gentle fallback ducking (only applies to legacy broadcasters without OS restrictOwnAudio;
      // Chrome/Edge 141+ & Bunker Desktop Build 8+ stay at 100% volume continuously!)
      if (localActive) {
        this.localDuckUntil = nowMs + 320;
      }
      const shouldDuckScreen = nowMs < (this.localDuckUntil || 0);
      if (Boolean(this.localScreenAudioDucking) !== shouldDuckScreen) {
        this.localScreenAudioDucking = shouldDuckScreen;
        this.syncScreenAudioTracksOnly();
      }

      // Broadcaster-side screen audio stays 100% continuous (NEVER toggle rawScreenAudioTrack.enabled = false!):
      // Echo is eliminated at the OS level via Windows WASAPI restrictOwnAudio (Chrome/Edge 141+ & Desktop Build 8+)
      // or via Chromium's C++ AEC3 fallback on legacy clients, so friends talking NEVER cut out game/video audio!
      this.outboundScreenDucked = false;

      if (this.myClientId && Boolean(this.speaking.get(this.myClientId)) !== Boolean(localActive)) {
        this.speaking.set(this.myClientId, Boolean(localActive));
        changed = true;
      }

      if (tickCount % 3 === 0) {
        for (const [peerId, entry] of this.peers.entries()) {
          let heardNow = false;
          if (!this.deafened && entry.audioTracks) {
            for (const tObj of entry.audioTracks.values()) {
              if (this.isScreenAudioTrack(peerId, tObj)) continue;
              if (tObj.analyser && rmsToDb(measureRms(tObj.analyser)) > -44) {
                heardNow = true;
                break;
              }
            }
          }
          if (heardNow) {
            entry.speakingHoldUntil = nowMs + 220;
          }
          const active = heardNow || nowMs < (entry.speakingHoldUntil || 0) || nowMs < (entry.relaySpeakingUntil || 0);
          if (Boolean(this.speaking.get(peerId)) !== Boolean(active)) {
            this.speaking.set(peerId, Boolean(active));
            changed = true;
          }
        }
      }

      if (changed) {
        this.onSpeakingChange?.(new Map(this.speaking));
      }
    }, 45);
  }

  createPeer(peerId, peerUid = null) {
    if (peerUid) {
      this.cleanupStalePeerForUid(peerUid, peerId);
      this.peerUids.set(peerId, peerUid);
    }
    if (this.peers.has(peerId)) {
      const existing = this.peers.get(peerId);
      this.attachLocalTracksToPeer(existing);
      return existing;
    }

    const pc = new RTCPeerConnection(this.rtcConfig);
    const polite = String(this.myClientId) < String(peerId);
    const entry = {
      peerId,
      pc,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      negotiationQueued: false,
      signalQueue: Promise.resolve(),
      pendingCandidates: [],
      iceRecoveryTimer: null,
      connectWatchdog: null,
      audioSender: null,
      screenSenders: [],
      cameraSenders: [],
      audioTracks: new Map(), // trackId -> { stream, audioEl, sourceNode, gainNode, analyser }
      videoStreams: new Map(), // streamId -> MediaStream (video-only so audio isn't played twice)
      wsRelayActive: false,
      relayGainNode: null,
      relayNextPlayTime: 0,
      relaySpeakingUntil: 0,
    };
    this.peers.set(peerId, entry);

    const runOfferNegotiation = () => {
      entry.negotiationQueued = false;
      if (this.peers.get(peerId) !== entry || pc.signalingState === 'closed') return;
      entry.signalQueue = entry.signalQueue
        .then(async () => {
          if (this.peers.get(peerId) !== entry || pc.signalingState !== 'stable') return;
          try {
            entry.makingOffer = true;
            const offer = await pc.createOffer();
            if (pc.signalingState !== 'stable') return;
            const enhanced = {
              type: offer.type,
              sdp: enhanceVideoSdp(enhanceOpusSdp(offer.sdp, this.settings.voiceQuality)),
            };
            await pc.setLocalDescription(enhanced);
            this.sendSignal(peerId, { description: pc.localDescription });
          } catch (err) {
            console.warn('Negotiation error:', err);
          } finally {
            entry.makingOffer = false;
          }
        })
        .catch(() => {});
    };

    // Coalesce multiple synchronous addTrack/removeTrack calls (e.g. screen video + audio) into one clean offer
    pc.onnegotiationneeded = () => {
      if (entry.negotiationQueued) return;
      entry.negotiationQueued = true;
      queueMicrotask(runOfferNegotiation);
    };

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.sendSignal(peerId, { candidate });
      }
    };

    pc.ontrack = (event) => {
      const { track, streams } = event;
      if (track.kind === 'audio') {
        this.addRemoteAudioTrack(peerId, entry, track, streams[0]?.id || null);
      } else if (track.kind === 'video') {
        const streamKey = streams[0]?.id || track.id;
        // Keep video stream video-only; all audio tracks play cleanly through isolated Web Audio nodes
        const videoStream = new MediaStream([track]);
        entry.videoStreams.set(streamKey, videoStream);
        this.emitRemoteVideos();

        const handleVideoEnd = () => {
          if (entry.videoStreams.get(streamKey) === videoStream) {
            entry.videoStreams.delete(streamKey);
            this.emitRemoteVideos();
          }
        };
        track.onended = handleVideoEnd;
        track.onmute = () => {
          setTimeout(() => {
            if (track.readyState === 'ended') handleVideoEnd();
          }, 800);
        };
      }
    };

    const clearWatchdogs = () => {
      if (entry.iceRecoveryTimer) {
        clearTimeout(entry.iceRecoveryTimer);
        entry.iceRecoveryTimer = null;
      }
      if (entry.connectWatchdog) {
        clearTimeout(entry.connectWatchdog);
        entry.connectWatchdog = null;
      }
      if (entry.wsRelayActive) {
        this.setRelayForPeer(peerId, false, true);
      }
    };

    const scheduleIceRecovery = (immediate = false) => {
      if (entry.iceRecoveryTimer) {
        clearTimeout(entry.iceRecoveryTimer);
        entry.iceRecoveryTimer = null;
      }
      const doRestart = () => {
        if (this.peers.get(peerId) !== entry || pc.signalingState === 'closed') return;
        // Activate WS audio relay immediately so symmetric NAT / CGNAT peers hear each other right away
        this.setRelayForPeer(peerId, true, true);
        try {
          pc.restartIce?.();
        } catch {}
      };
      if (immediate) {
        doRestart();
        return;
      }
      entry.iceRecoveryTimer = setTimeout(() => {
        entry.iceRecoveryTimer = null;
        if (
          this.peers.get(peerId) === entry &&
          (pc.iceConnectionState === 'disconnected' ||
            pc.iceConnectionState === 'failed' ||
            pc.connectionState === 'disconnected' ||
            pc.connectionState === 'failed')
        ) {
          doRestart();
        }
      }, 2800);
    };

    // Watchdog: if initial P2P connection stalls > 5s (e.g. both peers behind CGNAT/Symmetric NAT), enable WS relay + ICE restart
    entry.connectWatchdog = setTimeout(() => {
      entry.connectWatchdog = null;
      if (
        this.peers.get(peerId) === entry &&
        pc.iceConnectionState !== 'connected' &&
        pc.iceConnectionState !== 'completed' &&
        pc.connectionState !== 'connected'
      ) {
        scheduleIceRecovery(true);
      }
    }, 5000);

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        clearWatchdogs();
      } else if (pc.iceConnectionState === 'failed') {
        scheduleIceRecovery(true);
      } else if (pc.iceConnectionState === 'disconnected') {
        scheduleIceRecovery(false);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        clearWatchdogs();
      } else if (pc.connectionState === 'failed') {
        scheduleIceRecovery(true);
      } else if (pc.connectionState === 'disconnected') {
        scheduleIceRecovery(false);
      }
    };

    // Attach all active local tracks AFTER listeners are wired
    this.attachLocalTracksToPeer(entry);
    // Re-scale video bitrates when peer count changes so upload bandwidth never starves voice
    if (this.localScreenStream) {
      this.applyScreenSenderParameters();
    }

    return entry;
  }

  // Dedicated, isolated audio pipeline per remote audio track (voice track and screen-audio track NEVER interfere!)
  addRemoteAudioTrack(peerId, entry, track, streamId = null) {
    if (!track || entry.audioTracks.has(track.id)) return;

    const isExtraAudioTrack = entry.audioTracks.size > 0;
    const singleStream = new MediaStream([track]);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    audioEl.srcObject = singleStream;

    const root = this.getRemoteAudioContainer();
    if (root) {
      root.appendChild(audioEl);
    }

    if (this.settings.audioOutputDeviceId && typeof audioEl.setSinkId === 'function') {
      audioEl.setSinkId(this.settings.audioOutputDeviceId).catch(() => {});
    }

    const trackEntry = {
      stream: singleStream,
      streamId,
      isExtraAudioTrack,
      audioEl,
      sourceNode: null,
      gainNode: null,
      analyser: null,
    };
    entry.audioTracks.set(track.id, trackEntry);

    const ctx = this.ensureAudioContext();
    if (ctx && this.masterOutputGain) {
      try {
        const src = ctx.createMediaStreamSource(singleStream);
        const gain = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;

        // Default to 0 so normal 0-100% audio plays directly via DOM <audio> (avoids Chromium WebAudio silent remote stream bug).
        // syncRemoteTrackOutput() raises this gain only when >100% boost is requested.
        gain.gain.value = 0;

        src.connect(analyser);
        analyser.connect(gain);
        gain.connect(this.masterOutputGain);

        trackEntry.sourceNode = src;
        trackEntry.gainNode = gain;
        trackEntry.analyser = analyser;
      } catch {
        // Fallback: direct <audio> playback still works without WebAudio analyser/boost
      }
    }

    this.syncRemoteTrackOutput(peerId, trackEntry);
    audioEl.play().catch(() => {});

    track.onunmute = () => {
      this.syncRemoteTrackOutput(peerId, trackEntry);
      if (audioEl.paused) {
        audioEl.play().catch(() => {});
      }
    };

    track.onended = () => {
      this.removeRemoteAudioTrack(entry, track.id);
    };
  }

  removeRemoteAudioTrack(entry, trackId) {
    const tObj = entry?.audioTracks?.get(trackId);
    if (!tObj) return;
    try {
      tObj.sourceNode?.disconnect();
      tObj.analyser?.disconnect();
      tObj.gainNode?.disconnect();
    } catch {}
    if (tObj.audioEl) {
      try {
        tObj.audioEl.pause();
        tObj.audioEl.srcObject = null;
        tObj.audioEl.remove();
      } catch {}
    }
    entry.audioTracks.delete(trackId);
  }

  async handleSignal(fromId, signal) {
    if (signal && typeof signal.screenWatch === 'boolean') {
      this.setPeerScreenWatching(fromId, signal.screenWatch);
      return;
    }
    if (signal && typeof signal.screenAudioClean === 'boolean') {
      this.peerScreenAudioClean.set(fromId, signal.screenAudioClean);
      this.syncScreenAudioTracksOnly();
      return;
    }
    const entry = this.createPeer(fromId);

    // Serialize every signal for this peer so concurrent SDP/ICE messages NEVER race or corrupt signaling state
    entry.signalQueue = entry.signalQueue
      .then(async () => {
        if (this.peers.get(fromId) !== entry) return;
        const { pc } = entry;
        if (pc.signalingState === 'closed') return;

        try {
          if (signal.description) {
            const desc = signal.description;

            // If we just joined and are still acquiring the mic, wait briefly so our SDP answer includes our mic track!
            if (desc.type === 'offer' && this.micReadyPromise) {
              await Promise.race([
                this.micReadyPromise,
                new Promise((resolve) => setTimeout(resolve, 2500)),
              ]);
              if (this.peers.get(fromId) !== entry || pc.signalingState === 'closed') return;
              this.attachLocalTracksToPeer(entry);
            }

            const offerCollision =
              desc.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');
            entry.ignoreOffer = !entry.polite && offerCollision;
            if (entry.ignoreOffer) return;

            if (offerCollision && pc.signalingState !== 'stable') {
              await pc.setLocalDescription({ type: 'rollback' });
            }

            await pc.setRemoteDescription(desc);

            // Flush any ICE candidates that arrived before remoteDescription was ready
            if (entry.pendingCandidates.length > 0) {
              const queued = entry.pendingCandidates.splice(0, entry.pendingCandidates.length);
              for (const cand of queued) {
                try {
                  await pc.addIceCandidate(cand);
                } catch {}
              }
            }

            if (desc.type === 'offer') {
              this.attachLocalTracksToPeer(entry);
              const answer = await pc.createAnswer();
              const enhanced = {
                type: answer.type,
                sdp: enhanceVideoSdp(enhanceOpusSdp(answer.sdp, this.settings.voiceQuality)),
              };
              await pc.setLocalDescription(enhanced);
              this.sendSignal(fromId, { description: pc.localDescription });
            }
            // Re-apply sender bitrates & maintain-resolution AFTER negotiation stabilizes so Chromium keeps them!
            if (pc.signalingState === 'stable') {
              this.applySenderBitrates();
              if (this.localScreenStream && entry.screenSenders.length > 0) {
                this.applyScreenSenderParameters();
              }
            }
          } else if (signal.candidate) {
            if (!pc.remoteDescription || !pc.remoteDescription.type) {
              entry.pendingCandidates.push(signal.candidate);
              return;
            }
            try {
              await pc.addIceCandidate(signal.candidate);
            } catch (err) {
              if (!entry.ignoreOffer) {
                console.warn('ICE error:', err);
              }
            }
          }
        } catch (err) {
          console.warn('WebRTC signal error:', err);
        }
      })
      .catch(() => {});

    return entry.signalQueue;
  }

  setRelayForPeer(peerId, active, notifyRemote = false) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    const next = Boolean(active);
    if (entry.wsRelayActive === next) return;
    entry.wsRelayActive = next;
    if (notifyRemote) {
      this.sendRelayState?.(peerId, next);
    }
    this.syncRelayCapture();
  }

  handleRelayState(fromId, active) {
    const entry = this.peers.get(fromId);
    if (!entry) return;
    // Ignore disable if our own ICE is still not connected
    if (!active && entry.pc && entry.pc.iceConnectionState !== 'connected' && entry.pc.iceConnectionState !== 'completed') {
      return;
    }
    this.setRelayForPeer(fromId, Boolean(active), false);
  }

  syncRelayCapture() {
    let anyRelay = false;
    for (const entry of this.peers.values()) {
      if (entry.wsRelayActive) {
        anyRelay = true;
        break;
      }
    }
    if (!anyRelay) {
      this.stopRelayCapture();
      return;
    }
    if (this.relayProcessorNode) return;
    const ctx = this.audioCtx;
    const sourceNode = this.gateGainNode || this.inputSourceNode;
    if (!ctx || !sourceNode) return;

    try {
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const silent = ctx.createGain();
      silent.gain.value = 0;

      const targetRate = 16000;
      processor.onaudioprocess = (ev) => {
        if (this.muted || this.deafened) return;
        const relayTargets = [];
        for (const [pid, entry] of this.peers.entries()) {
          if (entry.wsRelayActive) relayTargets.push(pid);
        }
        if (relayTargets.length === 0) return;

        const input = ev.inputBuffer.getChannelData(0);
        // DTX silence skip so we never waste bandwidth when quiet
        let sumSq = 0;
        for (let i = 0; i < input.length; i += 4) {
          sumSq += input[i] * input[i];
        }
        const rms = Math.sqrt(sumSq / (input.length / 4));
        if (rms < 0.001) return;

        const inRate = ctx.sampleRate || 48000;
        const ratio = inRate / targetRate;
        const outLen = Math.max(1, Math.floor(input.length / ratio));
        const encoded = new Uint8Array(outLen);
        // Boxcar-averaged downsampling eliminates aliasing hiss/crackling
        for (let i = 0; i < outLen; i++) {
          const start = Math.floor(i * ratio);
          const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
          let acc = 0;
          for (let j = start; j < end; j++) acc += input[j];
          encoded[i] = encodeMuLawSample(acc / (end - start));
        }
        const b64 = bytesToBase64(encoded);
        for (const pid of relayTargets) {
          this.sendRelayAudio?.(pid, b64, targetRate);
        }
      };

      sourceNode.connect(processor);
      processor.connect(silent);
      silent.connect(ctx.destination);

      this.relayProcessorNode = processor;
      this.relaySilentGain = silent;
    } catch {
      // Ignore if ScriptProcessor unavailable
    }
  }

  stopRelayCapture() {
    try {
      if (this.relayProcessorNode) {
        this.relayProcessorNode.onaudioprocess = null;
        this.relayProcessorNode.disconnect();
      }
      this.relaySilentGain?.disconnect();
    } catch {}
    this.relayProcessorNode = null;
    this.relaySilentGain = null;
  }

  handleRelayAudio(fromId, base64Data, sampleRate = 16000) {
    if (this.deafened || !base64Data) return;
    const entry = this.peers.get(fromId);
    if (!entry) return;
    // If peer is already receiving live P2P WebRTC audio and ICE is connected, skip relay duplicate
    if (
      !entry.wsRelayActive &&
      entry.pc &&
      (entry.pc.iceConnectionState === 'connected' || entry.pc.iceConnectionState === 'completed')
    ) {
      return;
    }
    if (!entry.wsRelayActive) {
      this.setRelayForPeer(fromId, true, false);
    }

    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    try {
      const bytes = base64ToBytes(base64Data);
      if (bytes.length === 0) return;
      const sr = Math.max(8000, Math.min(48000, Number(sampleRate) || 16000));
      const audioBuf = ctx.createBuffer(1, bytes.length, sr);
      const ch = audioBuf.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < bytes.length; i++) {
        const s = MULAW_DECODE_TABLE[bytes[i]];
        ch[i] = s;
        sumSq += s * s;
      }
      // Micro 2.5ms edge fade prevents clicks/pops if a relay packet arrives late
      const fadeSamples = Math.min(Math.floor(sr * 0.0025), Math.floor(bytes.length / 4));
      for (let i = 0; i < fadeSamples; i++) {
        const f = i / fadeSamples;
        ch[i] *= f;
        ch[bytes.length - 1 - i] *= f;
      }
      const rms = Math.sqrt(sumSq / bytes.length);
      if (rmsToDb(rms) > -46) {
        entry.relaySpeakingUntil = Date.now() + 260;
      }

      if (!entry.relayGainNode) {
        const gain = ctx.createGain();
        const peerVol = this.peerVolumes.get(fromId) ?? 1;
        gain.gain.value = this.deafened ? 0 : Math.max(0, Math.min(4, peerVol * this.getEffectiveOutputGain()));
        gain.connect(this.masterOutputGain || ctx.destination);
        entry.relayGainNode = gain;
      }

      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(entry.relayGainNode);

      const now = ctx.currentTime;
      // 110ms jitter buffer absorbs Turkey <-> US-East1 TCP/WS jitter without choppy silence gaps
      if (!entry.relayNextPlayTime || entry.relayNextPlayTime < now || entry.relayNextPlayTime - now > 0.50) {
        entry.relayNextPlayTime = now + 0.11;
      }
      src.start(entry.relayNextPlayTime);
      entry.relayNextPlayTime += audioBuf.duration;
    } catch {
      // Ignore malformed relay chunk
    }
  }

  removePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    if (entry.iceRecoveryTimer) {
      clearTimeout(entry.iceRecoveryTimer);
      entry.iceRecoveryTimer = null;
    }
    if (entry.connectWatchdog) {
      clearTimeout(entry.connectWatchdog);
      entry.connectWatchdog = null;
    }
    if (entry.audioTracks) {
      for (const trackId of Array.from(entry.audioTracks.keys())) {
        this.removeRemoteAudioTrack(entry, trackId);
      }
    }
    try {
      entry.relayGainNode?.disconnect();
    } catch {}
    entry.relayGainNode = null;
    try {
      entry.pc.close();
    } catch {}
    this.peers.delete(peerId);
    this.peerUids.delete(peerId);
    this.speaking.delete(peerId);
    this.screenWatchers.delete(peerId);
    this.mutedScreenAudioPeers.delete(peerId);
    this.peerScreenVolumes.delete(peerId);
    this.peerScreenAudioClean.delete(peerId);
    if (this.watchingStreams.delete(peerId)) {
      this.onWatchingStreamsChange?.(new Set(this.watchingStreams));
    }
    this.syncRelayCapture();
    this.onSpeakingChange?.(new Map(this.speaking));
    this.emitRemoteVideos();
    if (this.localScreenStream) {
      this.applyScreenSenderParameters();
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.applyMuteState();
  }

  setDeafened(deafened) {
    this.deafened = Boolean(deafened);
    this.applyMuteState();
    this.syncAllRemoteTrackOutputs();
  }

  applyMuteState() {
    const enabled = !this.muted && !this.deafened;
    if (this.localAudioStream) {
      for (const track of this.localAudioStream.getAudioTracks()) {
        track.enabled = enabled;
      }
    }
    if (this.rawMicStream) {
      for (const track of this.rawMicStream.getAudioTracks()) {
        track.enabled = enabled;
      }
    }
  }

  setPeerVolume(peerId, volumeRatio) {
    const clamped = Math.max(0, Math.min(2, Number(volumeRatio) || 0));
    this.peerVolumes.set(peerId, clamped);
    const entry = this.peers.get(peerId);
    if (!entry) return;
    for (const tObj of entry.audioTracks?.values() || []) {
      this.syncRemoteTrackOutput(peerId, tObj);
    }
    if (entry.relayGainNode && this.audioCtx) {
      const effectiveGain = this.deafened ? 0 : Math.max(0, Math.min(4, clamped * this.getEffectiveOutputGain()));
      entry.relayGainNode.gain.setTargetAtTime(effectiveGain, this.audioCtx.currentTime, 0.015);
    }
  }

  async startCamera() {
    if (this.localCameraStream) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } },
        audio: false,
      });
      this.localCameraStream = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => this.stopCamera();
      }
      for (const entry of this.peers.values()) {
        for (const t of stream.getTracks()) {
          entry.cameraSenders.push(entry.pc.addTrack(t, stream));
        }
      }
      this.onLocalCameraChange?.(stream);
      return true;
    } catch {
      this.onStatusMessage?.('Kamera erişimi alınamadı.');
      return false;
    }
  }

  stopCamera() {
    if (!this.localCameraStream) return;
    for (const entry of this.peers.values()) {
      for (const sender of entry.cameraSenders) {
        try {
          entry.pc.removeTrack(sender);
        } catch {}
      }
      entry.cameraSenders = [];
    }
    for (const track of this.localCameraStream.getTracks()) {
      track.stop();
    }
    this.localCameraStream = null;
    this.onLocalCameraChange?.(null);
  }

  applyScreenSenderParameters() {
    const resolution = this.settings.screenResolution || '1080p';
    const requestedFps = Math.max(15, Math.min(120, Number(this.settings.screenFps) || 30));
    const peerCount = Math.max(1, this.screenWatchers.size);
    // Only cap FPS to 30 when 5+ active viewers are watching simultaneously
    const effFps = peerCount >= 5 && requestedFps > 30 ? 30 : requestedFps;
    const singlePeerTarget = getScreenTargetBitrate(resolution, effFps);
    // Opt-in viewers only (typically 1-3 people): 9 Mbps total video budget with crisp 1.5 Mbps per-viewer floor
    const totalMeshVideoBudget = peerCount <= 1 ? singlePeerTarget : 9_000_000;
    const perPeerBitrate = Math.max(
      1_500_000,
      Math.min(singlePeerTarget, Math.floor(totalMeshVideoBudget / peerCount))
    );

    for (const entry of this.peers.values()) {
      for (const sender of entry.screenSenders) {
        if (!sender || typeof sender.getParameters !== 'function') continue;

        if (sender.track?.kind === 'audio') {
          try {
            const aParams = sender.getParameters();
            if (!aParams.encodings || aParams.encodings.length === 0) aParams.encodings = [{}];
            aParams.encodings[0].maxBitrate = 96_000;
            aParams.encodings[0].priority = 'medium';
            aParams.encodings[0].networkPriority = 'medium';
            sender.setParameters(aParams).catch(() => {
              try {
                const fb = sender.getParameters();
                if (!fb.encodings || fb.encodings.length === 0) fb.encodings = [{}];
                fb.encodings[0].maxBitrate = 96_000;
                sender.setParameters(fb).catch(() => {});
              } catch {}
            });
          } catch {}
          continue;
        }

        if (sender.track?.kind !== 'video') continue;
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = perPeerBitrate;
          params.encodings[0].maxFramerate = effFps;
          // Lock 1:1 native resolution so WebRTC never crushes 1080p down to blurry 360p pixel soup
          params.encodings[0].scaleResolutionDownBy = 1.0;
          // Video MUST stay strictly lower priority than voice audio so speech packets never stutter or drop
          params.encodings[0].priority = 'low';
          params.encodings[0].networkPriority = 'low';
          params.degradationPreference = 'maintain-resolution';
          sender.setParameters(params).catch(() => {
            try {
              const fb = sender.getParameters();
              if (!fb.encodings || fb.encodings.length === 0) fb.encodings = [{}];
              fb.encodings[0].maxBitrate = perPeerBitrate;
              fb.encodings[0].maxFramerate = effFps;
              fb.encodings[0].scaleResolutionDownBy = 1.0;
              fb.degradationPreference = 'maintain-resolution';
              sender.setParameters(fb).catch(() => {});
            } catch {}
          });
        } catch {}
      }
    }
  }

  async updateScreenShareQuality({ resolution, fps } = {}) {
    const nextRes = resolution || this.settings.screenResolution || '1080p';
    const nextFps = Math.max(15, Math.min(120, Number(fps ?? this.settings.screenFps) || 60));
    this.settings.screenResolution = nextRes;
    this.settings.screenFps = nextFps;

    const videoTrack = this.localScreenStream?.getVideoTracks()?.[0];
    if (videoTrack) {
      const preset = SCREEN_RESOLUTION_PRESETS[nextRes] || SCREEN_RESOLUTION_PRESETS['1080p'];
      try {
        if ('contentHint' in videoTrack) {
          videoTrack.contentHint = nextFps >= 60 ? 'motion' : 'detail';
        }
        await videoTrack.applyConstraints({
          width: { ideal: preset.width, max: preset.width },
          height: { ideal: preset.height, max: preset.height },
          frameRate: { ideal: nextFps, max: nextFps },
        });
      } catch {
        try {
          await videoTrack.applyConstraints({
            width: { ideal: preset.width },
            height: { ideal: preset.height },
            frameRate: { ideal: nextFps },
          });
        } catch {}
      }
    }
    this.applyScreenSenderParameters();
  }

  async startNativeAndroidScreenShare() {
    if (typeof window === 'undefined' || !window.BunkerAndroid?.startScreenShare) {
      return null;
    }
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof canvas.captureStream !== 'function') {
        reject(new Error('Canvas captureStream not supported'));
        return;
      }

      let settled = false;
      let stopped = false;
      let drawing = false;
      const img = new Image();

      const cleanupNativeHooks = () => {
        stopped = true;
        if (window.__bunkerOnNativeScreenFrame === onFrame) delete window.__bunkerOnNativeScreenFrame;
        if (window.__bunkerOnNativeScreenStarted === onStarted) delete window.__bunkerOnNativeScreenStarted;
        if (window.__bunkerOnNativeScreenError === onError) delete window.__bunkerOnNativeScreenError;
        if (window.__bunkerOnNativeScreenStopped === onStopped) delete window.__bunkerOnNativeScreenStopped;
      };

      const onFrame = (b64, w, h) => {
        if (stopped || drawing || !b64) return;
        drawing = true;
        if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
          canvas.width = w;
          canvas.height = h;
        }
        img.onload = () => {
          try {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          } catch {}
          drawing = false;
        };
        img.onerror = () => {
          drawing = false;
        };
        img.src = `data:image/jpeg;base64,${b64}`;
      };

      const onStarted = (w, h) => {
        if (settled) return;
        settled = true;
        if (w > 0 && h > 0) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.fillStyle = '#0d0f12';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const stream = canvas.captureStream(20);
        stream._isNativeAndroidScreen = true;
        stream._cleanupNative = cleanupNativeHooks;
        resolve(stream);
      };

      const onError = (reason) => {
        cleanupNativeHooks();
        if (!settled) {
          settled = true;
          const err = new Error(reason || 'Ekran paylaşımı reddedildi');
          if (reason === 'denied') err.name = 'NotAllowedError';
          reject(err);
        }
      };

      const onStopped = () => {
        cleanupNativeHooks();
        if (this.localScreenStream?._isNativeAndroidScreen) {
          this.stopScreenShare();
        }
      };

      window.__bunkerOnNativeScreenFrame = onFrame;
      window.__bunkerOnNativeScreenStarted = onStarted;
      window.__bunkerOnNativeScreenError = onError;
      window.__bunkerOnNativeScreenStopped = onStopped;

      try {
        window.BunkerAndroid.startScreenShare();
      } catch (err) {
        cleanupNativeHooks();
        reject(err);
      }
    });
  }

  async startScreenShare(options = {}) {
    if (this.localScreenStream) return true;
    const resolution = options.resolution || this.settings.screenResolution || '1080p';
    const fps = Math.max(15, Math.min(120, Number(options.fps ?? this.settings.screenFps) || 60));
    const shareAudio = options.audio !== undefined ? Boolean(options.audio) : this.settings.screenAudio !== false;

    this.settings.screenResolution = resolution;
    this.settings.screenFps = fps;
    this.settings.screenAudio = shareAudio;

    const preset = SCREEN_RESOLUTION_PRESETS[resolution] || SCREEN_RESOLUTION_PRESETS['1080p'];
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isMobileOrTablet = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);

    try {
      let stream = null;

      // 1. Native Bunker Android APK screen share bridge (MediaProjection -> canvas stream)
      if (typeof window !== 'undefined' && window.BunkerAndroid?.startScreenShare) {
        stream = await this.startNativeAndroidScreenShare();
      } else {
        // 2. Standard Web getDisplayMedia (desktop browsers + Android Chrome/Edge/Tablet browsers)
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
          this.onStatusMessage?.(
            'Bu tarayıcı ekran paylaşımını desteklemiyor. Android\'de Chrome veya Bunker Android uygulamasını kullan.'
          );
          return false;
        }

        const supportedConstraints =
          typeof navigator.mediaDevices.getSupportedConstraints === 'function'
            ? navigator.mediaDevices.getSupportedConstraints() || {}
            : {};
        const supportsRestrictOwn =
          Boolean(supportedConstraints.restrictOwnAudio) ||
          (typeof window !== 'undefined' && Boolean(window.bunkerDesktop?.supportsRestrictOwnAudio));

        const primaryConstraints = isMobileOrTablet
          ? {
              video: {
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { ideal: 30 },
              },
              audio: shareAudio,
            }
          : {
              video: {
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: fps, max: fps },
                cursor: 'always',
              },
              selfBrowserSurface: 'exclude',
              systemAudio: shareAudio ? 'include' : 'exclude',
              audio: shareAudio
                ? {
                    suppressLocalAudioPlayback: false,
                    restrictOwnAudio: true,
                    // With OS-level restrictOwnAudio (Chrome/Edge 141+ & Bunker Desktop Build 8+),
                    // keep AEC off for pure stereo game/music audio. On legacy clients without restrictOwnAudio,
                    // enable Chromium C++ AEC3 so voice echo is subtracted without cutting stream audio!
                    echoCancellation: !supportsRestrictOwn,
                    noiseSuppression: false,
                    autoGainControl: false,
                    sampleRate: 48000,
                  }
                : false,
            };

        try {
          stream = await navigator.mediaDevices.getDisplayMedia(primaryConstraints);
        } catch (firstErr) {
          if (firstErr?.name === 'NotAllowedError' || firstErr?.name === 'AbortError') {
            throw firstErr;
          }
          // Fallback 1: relax video/audio constraints (needed on many Android/tablet browsers)
          try {
            stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: shareAudio });
          } catch (secondErr) {
            if (secondErr?.name === 'NotAllowedError' || secondErr?.name === 'AbortError') {
              throw secondErr;
            }
            // Fallback 2: video-only screen share
            stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
          }
        }
      }

      if (!stream) return false;

      // Resume AudioContext immediately in case OS screen picker suspended it
      this.ensureAudioContext();

      this.localScreenStream = stream;
      this.localScreenAudioClean = isScreenAudioOwnExcluded(stream);
      this.screenWatchers.clear();
      this.remoteDuckHoldUntil = 0;
      this.outboundScreenDucked = false;
      this.outboundScreenAudioTrack = null;

      // Keep raw native screen audio track untouched (no WebAudio MediaStreamAudioDestinationNode,
      // which causes Chromium/Electron Windows WASAPI loopback to output silence!).
      const rawScreenAudio = stream.getAudioTracks()[0] || null;
      if (rawScreenAudio) {
        rawScreenAudio.enabled = true;
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        if ('contentHint' in videoTrack) {
          videoTrack.contentHint = fps >= 60 ? 'motion' : 'detail';
        }
        videoTrack.onended = () => {
          this.stopScreenShare();
        };
      }

      // Opt-in streaming: do NOT push video/audio to everyone in voice!
      // Only peers who click "İzle" send { screenWatch: true } and receive the stream.
      this.applySenderBitrates();
      this.onLocalScreenChange?.(stream);
      return true;
    } catch (err) {
      if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
        this.onStatusMessage?.('Ekran paylaşımı başlatılamadı.');
      }
      return false;
    }
  }

  stopScreenShare() {
    if (!this.localScreenStream) return;
    const wasNative = Boolean(this.localScreenStream._isNativeAndroidScreen);
    try {
      this.localScreenStream._cleanupNative?.();
    } catch {}
    if (wasNative && typeof window !== 'undefined' && window.BunkerAndroid?.stopScreenShare) {
      try {
        window.BunkerAndroid.stopScreenShare();
      } catch {}
    }
    try {
      this.screenAudioSourceNode?.disconnect();
      this.screenAudioGainNode?.disconnect();
    } catch {}
    this.screenAudioSourceNode = null;
    this.screenAudioGainNode = null;
    this.screenAudioDestNode = null;
    if (this.outboundScreenAudioTrack) {
      try {
        this.outboundScreenAudioTrack.stop();
      } catch {}
      this.outboundScreenAudioTrack = null;
    }
    this.screenWatchers.clear();
    this.localScreenAudioClean = false;
    this.outboundScreenDucked = false;
    for (const entry of this.peers.values()) {
      for (const sender of entry.screenSenders) {
        try {
          entry.pc.removeTrack(sender);
        } catch {}
      }
      entry.screenSenders = [];
    }
    for (const track of this.localScreenStream.getTracks()) {
      track.stop();
    }
    this.localScreenStream = null;
    this.onLocalScreenChange?.(null);
  }

  emitRemoteVideos() {
    const screens = new Map();
    const cameras = new Map();
    for (const [peerId, entry] of this.peers.entries()) {
      const roles = this.peerStreamRoles.get(peerId) || {};
      for (const [sid, stream] of entry.videoStreams.entries()) {
        const live = stream.getVideoTracks().some((t) => t.readyState === 'live');
        if (!live) continue;
        if (roles.cameraStreamId && sid === roles.cameraStreamId) {
          cameras.set(peerId, stream);
        } else if (roles.screenStreamId && sid === roles.screenStreamId) {
          screens.set(peerId, stream);
        } else if (!screens.has(peerId)) {
          screens.set(peerId, stream);
        } else {
          cameras.set(peerId, stream);
        }
      }
    }
    this.onRemoteScreensChange?.(screens);
    this.onRemoteCamerasChange?.(cameras);
  }

  leave() {
    this.joinSeq += 1;
    this.micReadyPromise = null;
    this.stopScreenShare();
    this.stopCamera();
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.peerUids.clear();
    this.teardownInputDspChain();
    if (this.rawMicStream) {
      for (const t of this.rawMicStream.getTracks()) t.stop();
      this.rawMicStream = null;
    }
    this.localAudioStream = null;
    this.speaking.clear();
    this.onSpeakingChange?.(new Map());
    this.onRemoteScreensChange?.(new Map());
    this.onRemoteCamerasChange?.(new Map());
  }
}
