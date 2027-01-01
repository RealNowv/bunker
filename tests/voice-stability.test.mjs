import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function installBrowserMocks() {
  const connections = [];
  const createdCompressors = [];
  let ctxOptions = null;

  class FakeTrack {
    constructor(kind, id) {
      this.kind = kind;
      this.id = id;
      this.readyState = 'live';
      this.enabled = true;
    }
    stop() {
      this.readyState = 'ended';
    }
  }

  class FakeMediaStream {
    constructor(tracks = [], id = 'stream-' + Math.random().toString(36).slice(2, 7)) {
      this.id = id;
      this._tracks = tracks;
    }
    getTracks() {
      return this._tracks;
    }
    getVideoTracks() {
      return this._tracks.filter((t) => t.kind === 'video');
    }
    getAudioTracks() {
      return this._tracks.filter((t) => t.kind === 'audio');
    }
  }

  class FakeNode {
    constructor(name) {
      this._name = name;
      this.disconnected = false;
      this.gain = {
        value: 1,
        setTargetAtTime: (v) => {
          this.gain.value = v;
        },
      };
      this.frequency = { value: 0, setTargetAtTime: () => {} };
      this.Q = { value: 0 };
      this.threshold = { value: 0, setTargetAtTime: () => {} };
      this.knee = { value: 0 };
      this.ratio = { value: 1, setTargetAtTime: () => {} };
      this.attack = { value: 0 };
      this.release = { value: 0 };
    }
    connect(target) {
      if (target && target._name !== 'hw-dest') {
        connections.push([this._name, target._name]);
      }
      return target;
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  class FakeAudioContext {
    constructor(opts) {
      ctxOptions = opts;
      this.state = 'running';
      this.currentTime = 1.0;
      this.sampleRate = 48000;
      this.destination = new FakeNode('hw-dest');
    }
    resume() {
      return Promise.resolve();
    }
    createMediaStreamSource() {
      return new FakeNode('src');
    }
    createBiquadFilter() {
      return new FakeNode('biquad');
    }
    createGain() {
      return new FakeNode('gain');
    }
    createDynamicsCompressor() {
      const idx = createdCompressors.length;
      const n = new FakeNode(idx === 0 ? 'comp' : 'limiter');
      createdCompressors.push(n);
      return n;
    }
    createAnalyser() {
      const n = new FakeNode('analyser');
      n.fftSize = 512;
      n.getFloatTimeDomainData = (arr) => arr.fill(0.0001);
      return n;
    }
    createMediaStreamDestination() {
      const n = new FakeNode('dest');
      n.stream = new FakeMediaStream([new FakeTrack('audio', 'dsp-out-track-' + Math.random().toString(36).slice(2, 6))], 'dsp-dest');
      return n;
    }
    createBuffer(_ch, len, sr) {
      const d = new Float32Array(len);
      return { duration: len / sr, getChannelData: () => d };
    }
    createBufferSource() {
      return { buffer: null, connect: () => {}, start: () => {} };
    }
  }

  class FakePC {
    constructor() {
      this.signalingState = 'stable';
      this.iceConnectionState = 'connected';
      this.added = [];
      this.removed = [];
      this.replacedTracks = [];
    }
    addTrack(track, stream) {
      const sender = {
        track,
        stream,
        getParameters: () => ({ encodings: [{}] }),
        setParameters: async () => {},
        replaceTrack: async (nextTrack) => {
          sender.track = nextTrack;
          this.replacedTracks.push(nextTrack);
        },
      };
      this.added.push(sender);
      return sender;
    }
    removeTrack(sender) {
      this.removed.push(sender);
      this.added = this.added.filter((s) => s !== sender);
    }
    close() {
      this.signalingState = 'closed';
    }
  }

  globalThis.MediaStream = FakeMediaStream;
  globalThis.RTCPeerConnection = FakePC;
  globalThis.window = {
    AudioContext: FakeAudioContext,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.document = {
    createElement: () => ({
      autoplay: false,
      playsInline: false,
      muted: false,
      volume: 1,
      paused: false,
      style: {},
      setAttribute: () => {},
      appendChild: () => {},
      play: async () => {},
      pause: () => {},
      remove: () => {},
    }),
    getElementById: () => null,
    body: { appendChild: () => {} },
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) BunkerDesktop/1.1.0',
      mediaDevices: {
        getDisplayMedia: async () =>
          new FakeMediaStream(
            [new FakeTrack('video', 'screen-vid-1'), new FakeTrack('audio', 'raw-screen-aud-1')],
            'screen-stream-1'
          ),
      },
    },
  });

  return {
    FakeTrack,
    FakeMediaStream,
    connections,
    createdCompressors,
    getCtxOptions: () => ctxOptions,
  };
}

test('1. Default settings use Direct Hardware Mic Bypass (zero MediaStreamAudioDestinationNode in outbound path)', async () => {
  const env = installBrowserMocks();
  const { VoiceMeshManager } = await import('../src/webrtc.js');
  const mgr = new VoiceMeshManager({});

  const rawTrack = new env.FakeTrack('audio', 'hw-mic-track');
  const rawStream = new env.FakeMediaStream([rawTrack], 'hw-mic-stream');
  const out = mgr.buildInputDspChain(rawStream);

  assert.equal(out, rawStream, 'Default voice MUST send raw hardware stream directly to WebRTC');
  assert.equal(mgr.usingDirectMicBypass, true, 'usingDirectMicBypass flag must be true');
  assert.equal(mgr.processedDestNode, null, 'Must NOT allocate MediaStreamAudioDestinationNode in default bypass mode');
  assert.ok(mgr.localAnalyser, 'Passive read-only localAnalyser tap must still exist for speaking ring & overlay');
  assert.equal(env.getCtxOptions()?.latencyHint, 'balanced', 'AudioContext must use balanced latencyHint');
  assert.deepEqual(env.connections, [['src', 'analyser']], 'Only passive src->analyser tap should be connected');
});

test('2. Dynamic hot-swap between Direct Hardware Bypass and Web Audio DSP (inputVolume / manual gate)', async () => {
  const env = installBrowserMocks();
  const { VoiceMeshManager } = await import('../src/webrtc.js');
  const mgr = new VoiceMeshManager({});

  const rawTrack = new env.FakeTrack('audio', 'hw-mic-track');
  const rawStream = new env.FakeMediaStream([rawTrack], 'hw-mic-stream');
  mgr.rawMicStream = rawStream;
  mgr.localAudioStream = mgr.buildInputDspChain(rawStream);
  const peer = mgr.createPeer('friend-1');
  assert.equal(peer.audioSender.track.id, 'hw-mic-track', 'Peer must start on direct hardware mic track');

  // Boost volume to 150% -> hot-swaps to Web Audio DSP with brickwall safety limiter
  await mgr.applyVoiceSettings({ inputVolume: 150 });
  assert.equal(mgr.usingDirectMicBypass, false, '150% volume must engage DSP chain');
  assert.ok(mgr.processedDestNode, 'DSP chain must allocate MediaStreamAudioDestinationNode');
  assert.ok(mgr.safetyLimiterNode, 'DSP chain must include brickwall safety limiter');
  assert.equal(mgr.safetyLimiterNode.threshold.value, -1.5);
  assert.equal(mgr.safetyLimiterNode.ratio.value, 20);
  assert.ok(peer.audioSender.track.id.startsWith('dsp-out-track-'), 'Peer sender must hot-swap to DSP track');

  // Return volume to 100% -> hot-swaps right back to Direct Hardware Bypass
  await mgr.applyVoiceSettings({ inputVolume: 100 });
  assert.equal(mgr.usingDirectMicBypass, true, 'Returning to 100% must restore Direct Hardware Bypass');
  assert.equal(mgr.processedDestNode, null, 'MediaStreamAudioDestinationNode must be torn down');
  assert.equal(peer.audioSender.track.id, 'hw-mic-track', 'Peer sender must hot-swap back to direct hardware track');

  // Enable manual sensitivity gate -> hot-swaps to DSP; re-enable autoSensitivity -> back to Bypass
  await mgr.applyVoiceSettings({ autoSensitivity: false, sensitivityDb: -48 });
  assert.equal(mgr.usingDirectMicBypass, false, 'Manual sensitivity mode must engage DSP gate');
  await mgr.applyVoiceSettings({ autoSensitivity: true });
  assert.equal(mgr.usingDirectMicBypass, true, 'Auto sensitivity mode must restore Direct Hardware Bypass');
});

test('3. Mute and deafen cleanly toggle hardware mic track in Direct Bypass mode', async () => {
  const env = installBrowserMocks();
  const { VoiceMeshManager } = await import('../src/webrtc.js');
  const mgr = new VoiceMeshManager({});

  const rawTrack = new env.FakeTrack('audio', 'hw-mic-track');
  const rawStream = new env.FakeMediaStream([rawTrack], 'hw-mic-stream');
  mgr.rawMicStream = rawStream;
  mgr.localAudioStream = mgr.buildInputDspChain(rawStream);

  mgr.setMuted(true);
  assert.equal(rawTrack.enabled, false, 'Hardware track must be disabled on mute');
  mgr.setMuted(false);
  assert.equal(rawTrack.enabled, true, 'Hardware track must re-enable on unmute');
  mgr.setDeafened(true);
  assert.equal(rawTrack.enabled, false, 'Hardware track must be disabled on deafen');
});

test('4. Auto-sensitivity mode never chops quiet speech syllables & WS relay uses 110ms jitter buffer', async () => {
  installBrowserMocks();
  const { VoiceMeshManager } = await import('../src/webrtc.js');
  const mgr = new VoiceMeshManager({});
  mgr.ensureAudioContext();
  mgr.gateGainNode = mgr.audioCtx.createGain();
  mgr.localAnalyser = mgr.audioCtx.createAnalyser();
  mgr.startSpeakingMeter();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(mgr.gateGainNode.gain.value, 1, 'Auto mode must NEVER drop outbound mic gain to 0');
  clearInterval(mgr.meterTimer);

  const p = mgr.createPeer('cgnat-peer');
  p.wsRelayActive = true;
  const b64 = Buffer.from(new Uint8Array(682).fill(0x7f)).toString('base64');
  mgr.handleRelayAudio('cgnat-peer', b64, 16000);
  assert.ok(
    Math.abs(p.relayNextPlayTime - (1.0 + 0.11 + 682 / 16000)) < 0.002,
    'WS voice relay must maintain a 110ms jitter buffer cushion'
  );
});

test('5. Opt-in Watch Stream sends native screen audio (no silent WebAudio wrapper) & native track.enabled echo gate works', async () => {
  installBrowserMocks();
  const { VoiceMeshManager } = await import('../src/webrtc.js');
  const sent = [];
  const broadcaster = new VoiceMeshManager({
    sendSignal: (target, sig) => sent.push({ target, sig }),
    onLocalScreenChange: () => {},
  });
  broadcaster.myClientId = 'host';
  const p1 = broadcaster.createPeer('viewer-1');
  const p2 = broadcaster.createPeer('viewer-2');

  const ok = await broadcaster.startScreenShare({ resolution: '1080p', fps: 30, audio: true });
  assert.equal(ok, true);
  assert.equal(p1.screenSenders.length, 0, 'Non-watching peers must receive 0 screen tracks');
  assert.equal(p2.screenSenders.length, 0);

  await broadcaster.handleSignal('viewer-1', { screenWatch: true });
  assert.equal(p1.screenSenders.length, 2, 'Watching peer receives video + native screen audio');
  assert.equal(p1.screenSenders[1].track.id, 'raw-screen-aud-1', 'Must send native raw screen audio track directly (avoiding Chromium WebAudio loopback silence bug)');
  assert.equal(p1.screenSenders[1].track.enabled, true, 'Screen audio track must be enabled during normal playback');
  assert.equal(p2.screenSenders.length, 0, 'Other peer still receives 0 screen tracks');

  broadcaster.startSpeakingMeter();
  p2.relaySpeakingUntil = Date.now() + 100;
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(broadcaster.outboundScreenDucked, true, 'Broadcaster loopback track must mute when any friend speaks');
  assert.equal(p1.screenSenders[1].track.enabled, false, 'Native rawScreenAudio.enabled must be false while friend speaks');

  await new Promise((r) => setTimeout(r, 460));
  assert.equal(broadcaster.outboundScreenDucked, false, 'Broadcaster loopback track must unmute after friend stops speaking');
  assert.equal(p1.screenSenders[1].track.enabled, true, 'Native rawScreenAudio.enabled must return to true so viewers hear stream audio');

  broadcaster.stopScreenShare();
  clearInterval(broadcaster.meterTimer);
});

test('6. Electron desktop/main.js disables Windows 11 EcoQoS, occlusion throttling, and keeps build numbers in sync', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

  assert.match(mainSrc, /UseEcoQoSForBackgroundProcess/, 'Must disable Windows 11 EcoQoS background throttling');
  assert.match(mainSrc, /CalculateNativeWinOcclusion/, 'Must disable native window occlusion throttling');
  assert.match(mainSrc, /IntensiveWakeUpThrottling/, 'Must disable intensive wake-up throttling');
  assert.match(mainSrc, /disable-background-timer-throttling/, 'Must disable background timer throttling');
  assert.match(mainSrc, /disable-renderer-backgrounding/, 'Must disable renderer backgrounding');
  assert.match(mainSrc, /disable-backgrounding-occluded-windows/, 'Must disable occluded window backgrounding');
  assert.match(mainSrc, /backgroundThrottling:\s*false/, 'BrowserWindow webPreferences must set backgroundThrottling: false');
  assert.match(mainSrc, /setBackgroundThrottling\(false\)/, 'Must explicitly enforce setBackgroundThrottling(false)');
  assert.match(mainSrc, /powerSaveBlocker\.start\('prevent-app-suspension'\)/, 'Must prevent OS app suspension');
  assert.match(mainSrc, /PriorityClass\s*=\s*'BelowNormal'/, 'Game monitor PowerShell must run at BelowNormal priority');

  const mMain = mainSrc.match(/const DESKTOP_BUILD\s*=\s*(\d+)/);
  const mPreload = preloadSrc.match(/desktopBuild:\s*(\d+)/);
  const mServer = serverSrc.match(/desktopBuild:\s*(\d+)/);
  assert.ok(mMain && mPreload && mServer, 'All three files must declare desktopBuild');
  assert.equal(mMain[1], mPreload[1], 'desktop/main.js DESKTOP_BUILD must match desktop/preload.js desktopBuild');
  assert.equal(mMain[1], mServer[1], 'desktop/main.js DESKTOP_BUILD must match server.js desktopBuild');
});

test('7. Screen-share video quality: enhanceVideoSdp sets BWE floor and sender locks maintain-resolution + 1:1 scale', async () => {
  installBrowserMocks();
  const { VoiceMeshManager, enhanceVideoSdp } = await import('../src/webrtc.js');

  const sampleSdp = [
    'v=0',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=rtpmap:111 opus/48000/2',
    'm=video 9 UDP/TLS/RTP/SAVPF 102 103 96 97',
    'a=rtpmap:102 H264/90000',
    'a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f',
    'a=rtpmap:103 rtx/90000',
    'a=fmtp:103 apt=102',
    'a=rtpmap:96 VP9/90000',
    'a=rtpmap:97 rtx/90000',
    'a=fmtp:97 apt=96',
  ].join('\r\n');

  const outSdp = enhanceVideoSdp(sampleSdp);
  assert.match(outSdp, /a=fmtp:102 .*x-google-start-bitrate=2500/, 'H264 must get start-bitrate=2500');
  assert.match(outSdp, /a=fmtp:102 .*x-google-min-bitrate=1200/, 'H264 must get min-bitrate=1200');
  assert.match(outSdp, /a=fmtp:102 .*x-google-max-bitrate=8000/, 'H264 must get max-bitrate=8000');
  assert.match(outSdp, /a=fmtp:96 .*x-google-start-bitrate=2500/, 'VP9 must get injected fmtp with start-bitrate');
  assert.doesNotMatch(outSdp, /a=fmtp:103 .*x-google-start-bitrate/, 'RTX payload must NOT get bitrate params');

  let appliedVideoParams = null;
  const host = new VoiceMeshManager({ sendSignal: () => {}, onLocalScreenChange: () => {} });
  host.myClientId = 'host';
  const peer = host.createPeer('v1');
  const origAdd = peer.pc.addTrack.bind(peer.pc);
  peer.pc.addTrack = (track, stream) => {
    const sender = origAdd(track, stream);
    sender.setParameters = async (p) => {
      if (track.kind === 'video') appliedVideoParams = p;
    };
    return sender;
  };
  await host.startScreenShare({ resolution: '1080p', fps: 60, audio: true });
  await host.handleSignal('v1', { screenWatch: true });
  assert.ok(appliedVideoParams, 'Video sender parameters must be applied');
  assert.equal(appliedVideoParams.degradationPreference, 'maintain-resolution', 'Must lock maintain-resolution even at 60fps');
  assert.equal(appliedVideoParams.encodings[0].scaleResolutionDownBy, 1.0, 'Must lock 1:1 native scale');
  assert.equal(appliedVideoParams.encodings[0].maxBitrate, 6_500_000, '1080p/60 single viewer must get 6.5 Mbps');
  assert.equal(appliedVideoParams.encodings[0].priority, 'low', 'Video must stay lower priority than voice');
  host.stopScreenShare();
});
