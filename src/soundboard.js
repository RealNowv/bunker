// Synthesized Web Audio API Soundboard — zero external asset dependencies
export const SOUNDBOARD_ENABLED = false;

export const SOUNDS = [
  { id: 'airhorn', label: 'Korna', emoji: '🎺', color: '#f0b232' },
  { id: 'applause', label: 'Alkış', emoji: '👏', color: '#23a559' },
  { id: 'badumtss', label: 'Ba-Dum-Tss', emoji: '🥁', color: '#5865f2' },
  { id: 'bruh', label: 'Fail', emoji: '💀', color: '#da373c' },
  { id: 'alert', label: 'Alarm', emoji: '🚨', color: '#e67e22' },
  { id: 'victory', label: 'Zafer', emoji: '🎉', color: '#1abc9c' },
  { id: 'ping', label: 'Ping', emoji: '🔔', color: '#9b59b6' },
  { id: 'boing', label: 'Boing', emoji: '🦆', color: '#3498db' },
];

let sharedCtx = null;

function getCtx() {
  if (!sharedCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function createNoiseBuffer(ctx, durationSec) {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

let activeNotifClip = null;
let notifBaseAudio = null;

export function playNotificationSound(volume = 0.65) {
  if (volume <= 0 || typeof Audio === 'undefined') return false;
  try {
    const url = '/sfx/notification.mp3?v=1';
    if (!notifBaseAudio) {
      notifBaseAudio = new Audio(url);
      notifBaseAudio.preload = 'auto';
    }
    if (activeNotifClip && !activeNotifClip.paused && !activeNotifClip.ended) {
      try {
        activeNotifClip.pause();
        activeNotifClip.currentTime = 0;
      } catch {}
    }
    const inst = notifBaseAudio.cloneNode(true);
    inst.volume = Math.min(1, Math.max(0, volume));
    activeNotifClip = inst;
    const clearActive = () => {
      if (activeNotifClip === inst) activeNotifClip = null;
    };
    inst.addEventListener('ended', clearActive, { once: true });
    inst.addEventListener('error', clearActive, { once: true });
    const p = inst.play();
    if (p && typeof p.catch === 'function') {
      p.catch(clearActive);
    }
    return true;
  } catch {
    return false;
  }
}

export function playSoundEffect(soundId, volume = 0.65) {
  if (volume <= 0) return;

  if (soundId === 'ping') {
    if (playNotificationSound(Math.min(1, volume * 1.4))) return;
  }

  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.min(1, Math.max(0, volume)), now);
  master.connect(ctx.destination);

  switch (soundId) {
    case 'airhorn': {
      // Classic 3-burst brass horn
      const bursts = [
        [0, 0.14],
        [0.18, 0.14],
        [0.36, 0.55],
      ];
      for (const [offset, dur] of bursts) {
        for (const freq of [466.16, 471, 587.33, 698.46]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, now + offset);
          g.gain.setValueAtTime(0.001, now + offset);
          g.gain.linearRampToValueAtTime(0.16, now + offset + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
          osc.connect(g);
          g.connect(master);
          osc.start(now + offset);
          osc.stop(now + offset + dur + 0.02);
        }
      }
      break;
    }

    case 'applause': {
      // Layered rhythmic claps using bandpass filtered noise
      for (let i = 0; i < 16; i++) {
        const t = now + i * 0.075 + Math.random() * 0.03;
        const src = ctx.createBufferSource();
        src.buffer = createNoiseBuffer(ctx, 0.09);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(900 + Math.random() * 700, t);
        filter.Q.setValueAtTime(1.5, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.28, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        src.connect(filter);
        filter.connect(g);
        g.connect(master);
        src.start(t);
      }
      break;
    }

    case 'badumtss': {
      // Kick + Snare + Hi-hat crash
      const playDrum = (t, startFreq, endFreq, dur) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(startFreq, t);
        osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
        g.gain.setValueAtTime(0.55, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.01);
      };
      playDrum(now, 170, 55, 0.14);
      playDrum(now + 0.18, 230, 80, 0.12);
      // Cymbal tss
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, 0.55);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(5500, now + 0.34);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.32, now + 0.34);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
      noise.connect(hp);
      hp.connect(cg);
      cg.connect(master);
      noise.start(now + 0.34);
      break;
    }

    case 'bruh': {
      // Sad trombone wah-wah-wah-waaaah
      const notes = [
        [293.66, 0, 0.25],
        [277.18, 0.28, 0.25],
        [261.63, 0.56, 0.25],
        [246.94, 0.84, 0.65],
      ];
      for (const [freq, offset, dur] of notes) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + offset);
        if (offset > 0.7) {
          osc.frequency.linearRampToValueAtTime(freq - 24, now + offset + dur);
        }
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(950, now + offset);
        g.gain.setValueAtTime(0.3, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(filter);
        filter.connect(g);
        g.connect(master);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      }
      break;
    }

    case 'alert': {
      // Dramatic tension pulse
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.22;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.setValueAtTime(660, t + 0.1);
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.21);
      }
      break;
    }

    case 'victory': {
      // Bright victory fanfare arpeggio
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.1;
        const dur = idx === notes.length - 1 ? 0.5 : 0.15;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.35, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
      break;
    }

    case 'ping': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, now);
      osc.frequency.exponentialRampToValueAtTime(1567.98, now + 0.08);
      g.gain.setValueAtTime(0.4, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.36);
      break;
    }

    case 'boing':
    default: {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.45);
      g.gain.setValueAtTime(0.42, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.5);
      break;
    }
  }
}

// ============================================================
// Realistic Handheld Radio / Walkie-Talkie Voice Join & Leave SFX
// ============================================================

export const DEFAULT_VOICE_SFX = 'police_real';

export const VOICE_SFX_PACKS = [
  { id: 'police_real', label: '🚔 Gerçek Polis Telsizi (Varsayılan)' },
  { id: 'pure_squelch', label: '📻 Doğal Telsiz (Mandal + Kşşh)' },
  { id: 'tactical_cs', label: '🎮 Oyun Telsizi (Taktik)' },
  { id: 'motorola_roger', label: '🪖 Askeri El Telsizi (Roger Beep)' },
  { id: 'mdc1200', label: '📡 Motorola Dijital (MDC Chirp)' },
  { id: 'cockpit_vhf', label: '🎧 Kokpit İnterkom (VHF)' },
  { id: 'off', label: '🔇 Kapalı (Sessiz)' },
];

const audioClipCache = new Map();

let activeVoiceClip = null;
let voiceSfxLockedUntil = 0;

function playAudioClip(url, volume = 0.72, { force = false } = {}) {
  try {
    if (activeVoiceClip && !activeVoiceClip.paused && !activeVoiceClip.ended) {
      if (!force) return true;
      try {
        activeVoiceClip.pause();
        activeVoiceClip.currentTime = 0;
      } catch {}
      activeVoiceClip = null;
    }

    let base = audioClipCache.get(url);
    if (!base) {
      base = new Audio(url);
      base.preload = 'auto';
      audioClipCache.set(url, base);
    }
    const inst = base.cloneNode(true);
    inst.volume = Math.min(1, Math.max(0, volume));
    activeVoiceClip = inst;
    const clearActive = () => {
      if (activeVoiceClip === inst) activeVoiceClip = null;
    };
    inst.addEventListener('ended', clearActive, { once: true });
    inst.addEventListener('error', clearActive, { once: true });

    const p = inst.play();
    if (p && typeof p.catch === 'function') {
      p.catch(clearActive);
    }
    return true;
  } catch {
    return false;
  }
}

function createRadioBus(ctx, volume = 0.72) {
  const input = ctx.createGain();

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 420;
  hp.Q.value = 0.9;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2900;
  lp.Q.value = 1.1;

  const peak = ctx.createBiquadFilter();
  peak.type = 'peaking';
  peak.frequency.value = 1550;
  peak.Q.value = 1.6;
  peak.gain.value = 5.5;

  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = (i * 2) / 256 - 1;
    curve[i] = Math.tanh(x * 2.4);
  }
  shaper.curve = curve;

  const out = ctx.createGain();
  out.gain.value = Math.min(1, Math.max(0, volume)) * 0.9;

  input.connect(hp);
  hp.connect(lp);
  lp.connect(peak);
  peak.connect(shaper);
  shaper.connect(out);
  out.connect(ctx.destination);
  return input;
}

function addSquelch(ctx, bus, { start = 0, dur = 0.1, level = 0.3, freq = 1700, q = 1.0, crackle = 0.022, tailDrop = false }) {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * dur));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    prev = 0.62 * prev + 0.38 * white;
    const pop = Math.random() < crackle ? (Math.random() * 2 - 1) * 1.4 : 0;
    data[i] = Math.max(-1, Math.min(1, prev + pop));
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  const now = ctx.currentTime + start;
  bp.frequency.setValueAtTime(freq, now);
  if (tailDrop) {
    bp.frequency.exponentialRampToValueAtTime(Math.max(450, freq * 0.45), now + dur);
  }
  bp.Q.value = q;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(level, now + 0.008);
  g.gain.setValueAtTime(level * 0.85, now + dur * 0.65);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  src.connect(bp);
  bp.connect(g);
  g.connect(bus);
  src.start(now);
  src.stop(now + dur + 0.01);
}

function addSwitchClick(ctx, bus, { start = 0, pitch = 2600, level = 0.55 }) {
  const now = ctx.currentTime + start;
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.012));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.exp(-i / (len * 0.22));
    d[i] = (Math.random() * 2 - 1) * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = pitch;
  bp.Q.value = 2.8;

  const g = ctx.createGain();
  g.gain.value = level;

  src.connect(bp);
  bp.connect(g);
  g.connect(bus);
  src.start(now);

  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(pitch * 0.14, now);
  osc.frequency.exponentialRampToValueAtTime(90, now + 0.014);
  og.gain.setValueAtTime(level * 0.45, now);
  og.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);
  osc.connect(og);
  og.connect(bus);
  osc.start(now);
  osc.stop(now + 0.02);
}

function addRadioTone(ctx, bus, { start = 0, dur = 0.07, f0 = 1200, f1 = f0, level = 0.22, type = 'sine' }) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, now);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, now + dur);

  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(level, now + 0.005);
  g.gain.setValueAtTime(level * 0.9, now + Math.max(0.006, dur - 0.012));
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(g);
  g.connect(bus);
  osc.start(now);
  osc.stop(now + dur + 0.01);
}

export function playVoiceSfx(kind = 'join', packId = DEFAULT_VOICE_SFX, volume = 0.16, { force = false } = {}) {
  if (!packId || packId === 'off' || volume <= 0) return;

  const nowMs = Date.now();
  const clipPlaying = Boolean(activeVoiceClip && !activeVoiceClip.paused && !activeVoiceClip.ended);
  if (!force && (clipPlaying || nowMs < voiceSfxLockedUntil)) {
    return;
  }

  if (packId === 'police_real') {
    voiceSfxLockedUntil = nowMs + 950;
    const url = kind === 'leave' ? '/sfx/police-leave.mp3?v=2' : '/sfx/police-join.mp3?v=3';
    const clipVol = kind === 'join' ? volume * 0.85 : volume;
    if (playAudioClip(url, clipVol, { force })) return;
  }

  voiceSfxLockedUntil = nowMs + 650;
  const ctx = getCtx();
  if (!ctx) return;

  const bus = createRadioBus(ctx, volume);
  const isJoin = kind === 'join';

  if (packId === 'motorola_roger') {
    if (isJoin) {
      addSwitchClick(ctx, bus, { start: 0, pitch: 2600, level: 0.5 });
      addSquelch(ctx, bus, { start: 0.008, dur: 0.075, level: 0.22, freq: 1700, q: 1.0 });
      addRadioTone(ctx, bus, { start: 0.04, dur: 0.055, f0: 1480, level: 0.24 });
      addRadioTone(ctx, bus, { start: 0.1, dur: 0.065, f0: 1960, level: 0.22 });
      addSquelch(ctx, bus, { start: 0.155, dur: 0.04, level: 0.12, freq: 1300, tailDrop: true });
    } else {
      addSquelch(ctx, bus, { start: 0, dur: 0.05, level: 0.16, freq: 1450 });
      addRadioTone(ctx, bus, { start: 0.025, dur: 0.055, f0: 1560, level: 0.2 });
      addRadioTone(ctx, bus, { start: 0.085, dur: 0.075, f0: 1040, level: 0.2 });
      addSquelch(ctx, bus, { start: 0.14, dur: 0.085, level: 0.22, freq: 1500, tailDrop: true });
      addSwitchClick(ctx, bus, { start: 0.21, pitch: 1800, level: 0.45 });
    }
    return;
  }

  if (packId === 'mdc1200') {
    const bits = isJoin
      ? [1200, 1800, 1200, 1800, 1800, 1200, 1800, 1200, 1800, 1800]
      : [1800, 1200, 1800, 1200, 1200, 1800, 1200];
    if (isJoin) {
      addSwitchClick(ctx, bus, { start: 0, pitch: 2900, level: 0.45 });
      addSquelch(ctx, bus, { start: 0.006, dur: 0.16, level: 0.14, freq: 1650 });
      bits.forEach((f, idx) => {
        addRadioTone(ctx, bus, { start: 0.015 + idx * 0.013, dur: 0.014, f0: f, level: 0.26, type: 'square' });
      });
      addSquelch(ctx, bus, { start: 0.15, dur: 0.045, level: 0.14, freq: 1300, tailDrop: true });
    } else {
      addSquelch(ctx, bus, { start: 0, dur: 0.14, level: 0.2, freq: 1550, tailDrop: true });
      bits.forEach((f, idx) => {
        addRadioTone(ctx, bus, { start: 0.01 + idx * 0.014, dur: 0.014, f0: f * 0.85, level: 0.18, type: 'square' });
      });
      addSwitchClick(ctx, bus, { start: 0.13, pitch: 1700, level: 0.45 });
    }
    return;
  }

  if (packId === 'tactical_cs') {
    if (isJoin) {
      addSwitchClick(ctx, bus, { start: 0, pitch: 3100, level: 0.58 });
      addSquelch(ctx, bus, { start: 0.008, dur: 0.095, level: 0.3, freq: 1900, q: 1.3, crackle: 0.025 });
      addRadioTone(ctx, bus, { start: 0.02, dur: 0.042, f0: 1760, level: 0.2 });
    } else {
      addSquelch(ctx, bus, { start: 0, dur: 0.085, level: 0.28, freq: 1600, q: 1.2, crackle: 0.02, tailDrop: true });
      addRadioTone(ctx, bus, { start: 0.015, dur: 0.045, f0: 1120, f1: 880, level: 0.16 });
      addSwitchClick(ctx, bus, { start: 0.075, pitch: 1650, level: 0.55 });
    }
    return;
  }

  if (packId === 'cockpit_vhf') {
    if (isJoin) {
      addSwitchClick(ctx, bus, { start: 0, pitch: 2100, level: 0.5 });
      addSquelch(ctx, bus, { start: 0.01, dur: 0.09, level: 0.18, freq: 1300, q: 1.4 });
      addRadioTone(ctx, bus, { start: 0.025, dur: 0.055, f0: 940, level: 0.22 });
      addRadioTone(ctx, bus, { start: 0.085, dur: 0.07, f0: 1260, level: 0.2 });
    } else {
      addSquelch(ctx, bus, { start: 0, dur: 0.095, level: 0.18, freq: 1250, q: 1.4, tailDrop: true });
      addRadioTone(ctx, bus, { start: 0.015, dur: 0.06, f0: 1080, level: 0.19 });
      addRadioTone(ctx, bus, { start: 0.075, dur: 0.075, f0: 760, level: 0.19 });
      addSwitchClick(ctx, bus, { start: 0.14, pitch: 1550, level: 0.45 });
    }
    return;
  }

  // Default: 'pure_squelch' — Doğal Telsiz (Sadece Mandal + Kşşh)
  if (isJoin) {
    addSwitchClick(ctx, bus, { start: 0, pitch: 2700, level: 0.58 });
    addSquelch(ctx, bus, { start: 0.01, dur: 0.11, level: 0.32, freq: 1750, q: 0.95, crackle: 0.025 });
  } else {
    addSquelch(ctx, bus, { start: 0, dur: 0.12, level: 0.3, freq: 1550, q: 1.0, crackle: 0.02, tailDrop: true });
    addSwitchClick(ctx, bus, { start: 0.105, pitch: 1600, level: 0.55 });
  }
}
