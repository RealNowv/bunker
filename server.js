import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { createClient } from '@supabase/supabase-js';
import { TURKISH_WORDS } from './drawWords.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://tkwqpgoiiypbayfeyite.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY || 'sb_publishable_hUZYMrzEmLzUDYErVfGsag_A02pgCQz';

function createScopedSupabase(accessToken) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  const p = (req.path || '').toLowerCase();
  if (
    p.endsWith('.map') ||
    p.startsWith('/src/') ||
    p.startsWith('/supabase/') ||
    p.includes('/.') ||
    p === '/server.js' ||
    p === '/package.json' ||
    p === '/vite.config.js'
  ) {
    return res.status(404).end();
  }
  return next();
});
app.use(express.json({ limit: '64kb' }));

const ADMIN_EMAIL = 'dingazemir7@gmail.com';

function isSiteAdmin(user) {
  if (!user) return false;
  return user.email?.toLowerCase() === ADMIN_EMAIL;
}

function isAuthorizedAccount(user) {
  if (!user) return false;
  if (isSiteAdmin(user)) return true;
  const provider = user.app_metadata?.provider;
  return provider === 'email';
}

// Verify Supabase JWT helper
async function verifyBearer(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Oturum doğrulanamadı.' });
  }
  const token = header.slice(7).trim();
  try {
    const sb = createScopedSupabase(token);
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Geçersiz veya süresi dolmuş oturum.' });
    }
    if (!isAuthorizedAccount(data.user)) {
      return res.status(403).json({ error: 'Google ile giriş yalnızca yönetici içindir.' });
    }
    req.user = data.user;
    req.supabase = sb;
    return next();
  } catch {
    return res.status(401).json({ error: 'Oturum doğrulanamadı.' });
  }
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'bunker' });
});

function computeBuildId() {
  try {
    const html = fs.readFileSync(path.join(__dirname, 'dist', 'index.html'), 'utf8');
    return crypto.createHash('sha1').update(html).digest('hex').slice(0, 8);
  } catch {
    return 'dev-local';
  }
}

const APP_VERSION_INFO = {
  appVersion: '1.1',
  buildId: computeBuildId(),
  desktopVersion: '1.1',
  desktopBuild: 8,
  desktopDownloadUrl: 'https://drive.google.com/file/d/1R8f1PknKq5FDxfgozC0STw-MUARefNVz/view',
  desktopDirectDownloadUrl:
    'https://drive.usercontent.google.com/download?id=1R8f1PknKq5FDxfgozC0STw-MUARefNVz&export=download&confirm=t',
  changelog: [
    'Electron 44 (Chromium 152) yükseltmesi ile Discord tarzı Windows WASAPI işlem dışlama (restrictOwnAudio): Yayında biri konuşunca yayın sesi artık ASLA kesilmiyor ve sıfır yankı!',
    'Yayın kalitesi keskinleştirildi: Donanımsal H.264/VP9 önceliği, 2.5 Mbps başlangıç / 6.5-9 Mbps tavan bitrate ve maintain-resolution kilidi.',
    'Oyun içi / arka planda ses kasması kökten çözüldü: Direkt Donanım Mikrofon Bypass + Windows 11 EcoQoS devre dışı.',
    'İsteğe bağlı "Yayını İzle" sistemi ve etkinlik Bitir / Geçersiz Kıl özellikleri.',
    'Otomatik güncelleme tamamen sessiz çalışıyor (CMD penceresi açılmıyor).',
  ],
};

// Live version & update check endpoint (always no-store so desktop/web apps detect new deploys instantly)
app.get('/api/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.json(APP_VERSION_INFO);
});

// Game cover art lookup (curated non-Steam titles + live Steam Store Search API with in-memory cache)
const KNOWN_GAME_COVERS = {
  valorant: 'https://cmsassets.rgpub.io/sanity/images/dsfx7636/news/9eb028de391e65072d06e77f06d0955f66b9fa2c-1920x1080.jpg?auto=format&fit=fill&q=80&w=320',
  'league of legends': 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_0.jpg',
  'teamfight tactics': 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Pengu_0.jpg',
  minecraft: 'https://www.minecraft.net/content/dam/games/minecraft/key-art/Vanilla-PMP_Collection-Carousel-0_Buzzy-Bees_1280x768.jpg',
  fortnite: 'https://cdn2.unrealengine.com/social-image-chapter4-s3-3840x2160-d35912cc25ad.jpg',
  roblox: 'https://images.rbxcdn.com/d66ae37d46e00a1ecacfe9531986690a.jpg',
  'genshin impact': 'https://fastcdn.hoyoverse.com/content-v2/plat/124031/5d2ba4371115d26de4c574b28311aed8_3769000501297719684.jpeg',
  'counter-strike 2': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/header.jpg',
  cs2: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/header.jpg',
  'grand theft auto v': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/271590/header.jpg',
  'gta v': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/271590/header.jpg',
  fivem: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/271590/header.jpg',
  'rocket league': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/252950/header.jpg',
  'apex legends': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1172470/header.jpg',
  'dota 2': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/570/header.jpg',
  rust: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/252490/header.jpg',
  pubg: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/578080/header.jpg',
  'overwatch 2': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2357570/header.jpg',
  'rainbow six siege': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/359550/header.jpg',
  'elden ring': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg',
  'cyberpunk 2077': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg',
  'lethal company': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1966720/header.jpg',
  'r.e.p.o.': 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/3241660/header.jpg',
};
const gameCoverCache = new Map(); // lowerName -> { imageUrl: string|null, ts: number }

app.get('/api/game-cover', async (req, res) => {
  const rawName = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 80) : '';
  if (!rawName) {
    return res.json({ imageUrl: null });
  }
  const key = rawName.toLowerCase();
  res.setHeader('Cache-Control', 'public, max-age=86400');

  if (KNOWN_GAME_COVERS[key]) {
    return res.json({ imageUrl: KNOWN_GAME_COVERS[key] });
  }
  for (const [knownKey, knownUrl] of Object.entries(KNOWN_GAME_COVERS)) {
    if (key.includes(knownKey) || knownKey.includes(key)) {
      return res.json({ imageUrl: knownUrl });
    }
  }

  const cached = gameCoverCache.get(key);
  if (cached && Date.now() - cached.ts < 24 * 60 * 60 * 1000) {
    return res.json({ imageUrl: cached.imageUrl });
  }

  let imageUrl = null;
  try {
    const steamRes = await fetch(
      `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(rawName)}&l=english&cc=US`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (steamRes.ok) {
      const data = await steamRes.json();
      const first = Array.isArray(data?.items) ? data.items[0] : null;
      if (first?.id) {
        imageUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${first.id}/header.jpg`;
      } else if (first?.tiny_image) {
        imageUrl = first.tiny_image;
      }
    }
  } catch {
    // Ignore lookup timeout/error
  }

  if (gameCoverCache.size >= 500) {
    const oldestKey = gameCoverCache.keys().next().value;
    if (oldestKey) gameCoverCache.delete(oldestKey);
  }
  gameCoverCache.set(key, { imageUrl, ts: Date.now() });
  return res.json({ imageUrl });
});

// GIF search & trending proxy (Tenor public v1 + tenor.com HTML fallback, cached in memory)
const gifSearchCache = new Map(); // query -> { items, ts }
const FALLBACK_GIFS = [
  { id: 'fb1', title: 'Alkış', preview: 'https://media.tenor.com/4gPD1ccXRVgAAAAM/clap-applause.gif', url: 'https://media.tenor.com/4gPD1ccXRVgAAAAC/clap-applause.gif' },
  { id: 'fb2', title: 'Haha', preview: 'https://media.tenor.com/1s2K6y2N8w8AAAAM/laughing-cat.gif', url: 'https://media.tenor.com/1s2K6y2N8w8AAAAC/laughing-cat.gif' },
  { id: 'fb3', title: 'GG', preview: 'https://media.tenor.com/9X4P5q7R8SAAAAAM/gg-good-game.gif', url: 'https://media.tenor.com/9X4P5q7R8SAAAAAC/gg-good-game.gif' },
  { id: 'fb4', title: 'Dans', preview: 'https://media.tenor.com/2roX3uxz_68AAAAM/cat-space.gif', url: 'https://media.tenor.com/2roX3uxz_68AAAAC/cat-space.gif' },
];

app.get('/api/gifs', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
  const cacheKey = q.toLowerCase() || '__trending__';
  res.setHeader('Cache-Control', 'public, max-age=300');

  const cached = gifSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) {
    return res.json({ items: cached.items });
  }

  let items = [];

  // 1. Try Tenor public v1 API
  try {
    const tenorUrl = q
      ? `https://g.tenor.com/v1/search?q=${encodeURIComponent(q)}&key=LIVDSRZULELA&limit=24&media_filter=minimal&locale=tr_TR`
      : `https://g.tenor.com/v1/trending?key=LIVDSRZULELA&limit=24&media_filter=minimal&locale=tr_TR`;
    const r = await fetch(tenorUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (r.ok) {
      const json = await r.json();
      if (Array.isArray(json?.results)) {
        items = json.results
          .map((it) => {
            const media = Array.isArray(it.media) ? it.media[0] : null;
            const fullUrl = media?.gif?.url || media?.tinygif?.url || '';
            const previewUrl = media?.tinygif?.url || media?.gif?.url || '';
            if (!fullUrl) return null;
            return {
              id: String(it.id || fullUrl),
              title: String(it.content_description || it.title || 'GIF').slice(0, 60),
              preview: previewUrl,
              url: fullUrl,
            };
          })
          .filter(Boolean);
      }
    }
  } catch {}

  // 2. Fallback: parse public tenor.com search/trending HTML for media.tenor.com GIF URLs
  if (items.length === 0) {
    try {
      const pageUrl = q
        ? `https://tenor.com/search/${encodeURIComponent(q.replace(/\s+/g, '-'))}-gifs`
        : 'https://tenor.com/tr';
      const htmlRes = await fetch(pageUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(4500),
      });
      if (htmlRes.ok) {
        const html = await htmlRes.text();
        const matches = html.match(/https:\/\/media1?\.tenor\.com\/m\/[a-zA-Z0-9_-]+\/[^"'\s<>]+\.gif/g) || [];
        const seen = new Set();
        for (const url of matches) {
          if (seen.has(url)) continue;
          seen.add(url);
          items.push({
            id: `t_${seen.size}`,
            title: q || 'GIF',
            preview: url,
            url,
          });
          if (items.length >= 24) break;
        }
      }
    } catch {}
  }

  if (items.length === 0) {
    items = FALLBACK_GIFS;
  }

  if (gifSearchCache.size >= 200) {
    const oldest = gifSearchCache.keys().next().value;
    if (oldest) gifSearchCache.delete(oldest);
  }
  gifSearchCache.set(cacheKey, { items, ts: Date.now() });
  return res.json({ items });
});

const DEFAULT_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun4.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

// Dynamic ICE/TURN server config (supports Cloudflare Realtime TURN, Metered Open Relay, or static TURN env vars)
app.get('/api/ice-servers', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const iceServers = [...DEFAULT_STUN_SERVERS];

  try {
    // 1. Cloudflare Realtime TURN (1,000 GB/mo free tier)
    if (process.env.CLOUDFLARE_TURN_KEY_ID && process.env.CLOUDFLARE_TURN_API_TOKEN) {
      const cfRes = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(process.env.CLOUDFLARE_TURN_KEY_ID)}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.CLOUDFLARE_TURN_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl: 86400 }),
          signal: AbortSignal.timeout(4000),
        }
      );
      if (cfRes.ok) {
        const cfJson = await cfRes.json();
        if (Array.isArray(cfJson?.iceServers)) {
          iceServers.push(...cfJson.iceServers);
        } else if (cfJson?.iceServers) {
          iceServers.push(cfJson.iceServers);
        }
      }
    }

    // 2. Metered Open Relay TURN (20 GB/mo free tier)
    if (process.env.METERED_APP_NAME && process.env.METERED_API_KEY) {
      const mRes = await fetch(
        `https://${encodeURIComponent(process.env.METERED_APP_NAME)}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(process.env.METERED_API_KEY)}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (mRes.ok) {
        const mList = await mRes.json();
        if (Array.isArray(mList)) {
          iceServers.push(...mList);
        }
      }
    }

    // 3. Static custom TURN env vars
    if (process.env.TURN_URLS) {
      const urls = process.env.TURN_URLS.split(',').map((u) => u.trim()).filter(Boolean);
      if (urls.length > 0) {
        const entry = { urls };
        if (process.env.TURN_USERNAME) entry.username = process.env.TURN_USERNAME;
        if (process.env.TURN_CREDENTIAL) entry.credential = process.env.TURN_CREDENTIAL;
        iceServers.push(entry);
      }
    }
  } catch (err) {
    console.warn('ICE server fetch warning:', err?.message || err);
  }

  res.json({ iceServers });
});

// Serve live voice overlay HUD HTML so overlay visual tweaks never require a new .exe
app.get('/desktop-overlay.html', (_req, res) => {
  const overlayPath = path.join(__dirname, 'desktop', 'overlay.html');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (fs.existsSync(overlayPath)) {
    res.sendFile(overlayPath);
  } else {
    res.status(404).send('Not found');
  }
});

// Direct YouTube search helper (no API key needed; parses public ytInitialData)
async function searchYouTubeVideos(q, limit = 10) {
  const clean = typeof q === 'string' ? q.trim().slice(0, 100) : '';
  if (!clean) return [];
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(clean)}&hl=tr&gl=TR`;
    const ytRes = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });
    if (!ytRes.ok) return [];
    const html = await ytRes.text();

    const marker = 'var ytInitialData = ';
    const startIdx = html.indexOf(marker);
    if (startIdx < 0) return [];
    const jsonStart = startIdx + marker.length;
    const endIdx = html.indexOf(';</script>', jsonStart);
    if (endIdx < 0) return [];

    const data = JSON.parse(html.slice(jsonStart, endIdx));
    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

    const items = [];
    const seen = new Set();
    for (const sec of sections) {
      const list = sec?.itemSectionRenderer?.contents || [];
      for (const entry of list) {
        const v = entry?.videoRenderer;
        if (!v?.videoId || seen.has(v.videoId)) continue;
        seen.add(v.videoId);
        const title =
          v.title?.runs?.map((r) => r.text).join('') || v.title?.simpleText || 'YouTube Videosu';
        const channel =
          v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || '';
        const duration =
          v.lengthText?.simpleText || (v.badges?.some((b) => /LIVE|CANLI/i.test(JSON.stringify(b))) ? 'CANLI' : '');
        const thumb =
          v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url ||
          `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`;
        items.push({
          id: v.videoId,
          title: title.slice(0, 100),
          channel: channel.slice(0, 50),
          duration,
          thumbnail: thumb,
        });
        if (items.length >= limit) break;
      }
      if (items.length >= limit) break;
    }
    return items;
  } catch {
    return [];
  }
}

app.get('/api/youtube/search', async (req, res) => {
  const q = typeof req.query?.q === 'string' ? req.query.q : '';
  const items = await searchYouTubeVideos(q, 10);
  return res.json({ items });
});

// Join a room by invite code (via Supabase SECURITY DEFINER RPC)
app.post('/api/rooms/join', verifyBearer, async (req, res) => {
  try {
    const rawCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
    if (!/^[A-Z0-9]{6,10}$/.test(rawCode)) {
      return res.status(400).json({ error: 'Geçerli bir davet kodu girin (6-10 karakter).' });
    }
    const { data, error } = await req.supabase.rpc('join_room_by_code', {
      p_invite_code: rawCode,
    });
    if (error) {
      const status = error.message?.includes('bulunamadı') ? 404 : 400;
      return res.status(status).json({ error: error.message || "Bunker'a katılınamadı." });
    }
    return res.json(data);
  } catch (err) {
    console.error('Join room error:', err);
    return res.status(500).json({ error: "Bunker'a katılırken bir hata oluştu." });
  }
});

// Leave a room (non-owner)
app.post('/api/rooms/leave', verifyBearer, async (req, res) => {
  try {
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';
    if (!roomId || roomId.length > 128) {
      return res.status(400).json({ error: 'Geçersiz Bunker.' });
    }
    const { error } = await req.supabase
      .from('room_members')
      .delete()
      .eq('room_id', roomId)
      .eq('user_id', req.user.id);
    if (error) {
      return res.status(400).json({ error: error.message || "Bunker'dan ayrılınamadı." });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('Leave room error:', err);
    return res.status(500).json({ error: "Bunker'dan ayrılırken hata oluştu." });
  }
});

// Serve built Vite frontend
const distPath = path.join(__dirname, 'dist');
app.use(
  express.static(distPath, {
    dotfiles: 'ignore',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html') || filePath.endsWith('.webmanifest')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
    },
  })
);
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
    return next();
  }
  const indexFile = path.join(distPath, 'index.html');
  if (fs.existsSync(indexFile)) {
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(indexFile);
  }
  return res.status(404).send('Not found.');
});

const server = http.createServer(app);

// ============================================================
// Real-Time WebSocket Hub:
// - Voice channel presence & WebRTC Mesh signaling
// - Soundboard broadcast
// - Mini-Game 1: Çiz & Bil (Canvas Drawing + Word Guessing)
// - Mini-Game 2: Ortak İzle (Synced YouTube Watch Party)
// ============================================================

const wss = new WebSocketServer({ server, path: '/ws' });

const roomStates = new Map();

function getOrCreateRoomState(roomId) {
  let st = roomStates.get(roomId);
  if (!st) {
    st = {
      roomId,
      clients: new Map(), // clients currently viewing this room
      voiceClients: new Map(), // clients currently connected to a voice channel in this room
      drawGame: {
        active: false,
        roundSeq: 0,
        drawerId: null,
        drawerUid: null,
        drawerName: '',
        word: '',
        hint: '',
        roundEndsAt: 0,
        roundTimer: null,
        transitionTimer: null,
        drawerDisconnectTimer: null,
        strokes: [],
        guessedBy: new Set(),
        roundScores: new Map(), // uid -> { id, playerName, points } (resets every round)
        recentWords: [],
      },
      watchParty: {
        videoId: 'jfKfPfyJRdk',
        title: 'Lofi Beats — Ortak İzleme',
        channel: 'Lofi Girl',
        playing: false,
        currentTime: 0,
        updatedAt: Date.now(),
        updatedBy: '',
        queue: [],
      },
      voiceMusic: new Map(), // voiceChannelId -> { track, playing, currentTime, updatedAt, updatedBy, loop, queue }
    };
    roomStates.set(roomId, st);
  }
  return st;
}

function getOrCreateVoiceMusic(st, channelId) {
  if (!st.voiceMusic) st.voiceMusic = new Map();
  let m = st.voiceMusic.get(channelId);
  if (!m) {
    m = {
      channelId,
      track: null,
      playing: false,
      currentTime: 0,
      updatedAt: Date.now(),
      updatedBy: '',
      loop: false,
      queue: [],
    };
    st.voiceMusic.set(channelId, m);
  }
  return m;
}

function getVoiceMusicCurrentTime(m) {
  if (!m || !m.track) return 0;
  const base = Number(m.currentTime) || 0;
  if (!m.playing || !m.updatedAt) return base;
  const elapsed = Math.max(0, (Date.now() - m.updatedAt) / 1000);
  return base + Math.min(elapsed, 60 * 60 * 6);
}

function broadcastVoiceMusic(roomId, channelId) {
  const st = roomStates.get(roomId);
  if (!st || !channelId) return;
  const m = getOrCreateVoiceMusic(st, channelId);
  broadcastVoiceChannel(roomId, channelId, {
    type: 'music:state',
    music: m,
  });
}

function cleanupEmptyVoiceMusic(st, channelId) {
  if (!st || !channelId || !st.voiceMusic?.has(channelId)) return;
  const stillHasUsers = Array.from(st.voiceClients.values()).some((c) => c.voiceChannelId === channelId);
  if (!stillHasUsers) {
    st.voiceMusic.delete(channelId);
  }
}

function maybeDeleteEmptyRoomState(roomId) {
  if (!roomId) return;
  const st = roomStates.get(roomId);
  if (!st) return;
  if (st.clients.size === 0 && st.voiceClients.size === 0) {
    clearDrawTimers(st.drawGame);
    roomStates.delete(roomId);
  }
}

function clearDrawTimers(g) {
  if (!g) return;
  if (g.roundTimer) {
    clearTimeout(g.roundTimer);
    g.roundTimer = null;
  }
  if (g.transitionTimer) {
    clearTimeout(g.transitionTimer);
    g.transitionTimer = null;
  }
  if (g.drawerDisconnectTimer) {
    clearTimeout(g.drawerDisconnectTimer);
    g.drawerDisconnectTimer = null;
  }
}

function getUniquePlayers(st) {
  const byUid = new Map();
  for (const c of st.clients.values()) {
    if (!byUid.has(c.uid)) {
      byUid.set(c.uid, c);
    }
  }
  return Array.from(byUid.values());
}

function getDrawPlayers(st) {
  const byUid = new Map();
  for (const c of st.clients.values()) {
    if (c.inDrawGame && !byUid.has(c.uid)) {
      byUid.set(c.uid, c);
    }
  }
  return Array.from(byUid.values());
}

function serializeDrawPlayers(st) {
  return getDrawPlayers(st).map((p) => ({
    uid: p.uid,
    displayName: p.displayName,
    avatarColor: p.avatarColor,
  }));
}

function broadcastDrawPlayers(roomId) {
  const st = roomStates.get(roomId);
  if (!st) return;
  broadcastRoom(roomId, {
    type: 'draw:players',
    players: serializeDrawPlayers(st),
  });
}

function serializeRoundScores(g) {
  if (!g?.roundScores || typeof g.roundScores.values !== 'function') return [];
  return Array.from(g.roundScores.values()).sort((a, b) => (b.points - a.points) || a.playerName.localeCompare(b.playerName, 'tr'));
}

function addRoundPoints(g, uid, playerName, delta) {
  if (!g || !uid || !delta) return;
  if (!g.roundScores) g.roundScores = new Map();
  const prev = g.roundScores.get(uid);
  g.roundScores.set(uid, {
    id: uid,
    playerName: String(playerName || prev?.playerName || 'Oyuncu').slice(0, 40),
    points: (prev?.points || 0) + delta,
  });
}

function stopDrawGameClean(roomId, noticeText = '') {
  const st = roomStates.get(roomId);
  if (!st) return;
  const g = st.drawGame;
  clearDrawTimers(g);
  g.roundSeq = (g.roundSeq || 0) + 1;
  g.active = false;
  g.drawerId = null;
  g.drawerUid = null;
  g.drawerName = '';
  g.word = '';
  g.hint = '';
  g.strokes = [];
  g.guessedBy = new Set();
  g.roundScores = new Map();
  broadcastRoom(roomId, {
    type: 'draw:state',
    active: false,
    drawerId: null,
    drawerUid: null,
    drawerName: '',
    word: null,
    hint: '',
    wordLength: 0,
    roundEndsAt: 0,
    strokes: [],
    players: serializeDrawPlayers(st),
    roundScores: [],
  });
  if (noticeText) {
    broadcastRoom(roomId, { type: 'draw:notice', text: noticeText });
  }
}

function checkAllDrawPlayersGuessed(roomId) {
  const st = roomStates.get(roomId);
  if (!st) return false;
  const g = st.drawGame;
  if (!g.active || g.transitionTimer) return false;
  const activeNonDrawers = getDrawPlayers(st).filter((c) => c.uid !== g.drawerUid);
  if (activeNonDrawers.length === 0) return false;
  const allGuessed = activeNonDrawers.every((c) => g.guessedBy.has(c.uid));
  if (!allGuessed) return false;

  const currentSeq = g.roundSeq;
  if (g.roundTimer) {
    clearTimeout(g.roundTimer);
    g.roundTimer = null;
  }
  broadcastRoom(roomId, {
    type: 'draw:notice',
    text: `🎉 Herkes bildi! Kelime: ${g.word} — Sıradaki çizene geçiliyor...`,
  });
  g.transitionTimer = setTimeout(() => {
    const roomNow = roomStates.get(roomId);
    if (roomNow && roomNow.drawGame.active && roomNow.drawGame.roundSeq === currentSeq) {
      startNextDrawRound(roomId);
    }
  }, 2200);
  return true;
}

function sendJson(ws, payload) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(roomId, payload, excludeClientId = null) {
  const st = roomStates.get(roomId);
  if (!st) return;
  const raw = JSON.stringify(payload);
  for (const [cid, client] of st.clients.entries()) {
    if (cid !== excludeClientId && client.ws.readyState === 1) {
      client.ws.send(raw);
    }
  }
}

function broadcastVoiceChannel(roomId, voiceChannelId, payload, excludeClientId = null) {
  const st = roomStates.get(roomId);
  if (!st || !voiceChannelId) return;
  const raw = JSON.stringify(payload);
  for (const [cid, client] of st.voiceClients.entries()) {
    if (cid !== excludeClientId && client.voiceChannelId === voiceChannelId && client.ws.readyState === 1) {
      client.ws.send(raw);
    }
  }
}

function sanitizeAvatarUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

function serializePresenceClient(c, forRoomId) {
  const inThisRoomsVoice = c.voiceRoomId === forRoomId && Boolean(c.voiceChannelId);
  return {
    clientId: c.clientId,
    uid: c.uid,
    displayName: c.displayName,
    avatarColor: c.avatarColor,
    avatarUrl: c.avatarUrl || null,
    statusMode: c.statusMode,
    statusText: c.statusText,
    playingGame: c.playingGame || '',
    voiceChannelId: inThisRoomsVoice ? c.voiceChannelId : null,
    muted: c.muted,
    serverMuted: Boolean(inThisRoomsVoice ? c.voiceServerMuted : c.serverMuted),
    deafened: c.deafened,
    screenSharing: inThisRoomsVoice ? c.screenSharing : false,
    cameraOn: inThisRoomsVoice ? Boolean(c.cameraOn) : false,
    screenStreamId: inThisRoomsVoice ? c.screenStreamId || null : null,
    cameraStreamId: inThisRoomsVoice ? c.cameraStreamId || null : null,
    isAdmin: Boolean(c.isAdmin),
    inDrawGame: c.roomId === forRoomId ? Boolean(c.inDrawGame) : false,
  };
}

function getPresenceSnapshot(st) {
  const seen = new Set();
  const list = [];
  for (const c of st.clients.values()) {
    seen.add(c.clientId);
    list.push(serializePresenceClient(c, st.roomId));
  }
  for (const c of st.voiceClients.values()) {
    if (seen.has(c.clientId)) continue;
    seen.add(c.clientId);
    list.push(serializePresenceClient(c, st.roomId));
  }
  return list;
}

function getVoiceChannelSnapshot(st, channelId) {
  if (!st || !channelId) return [];
  const list = [];
  for (const c of st.voiceClients.values()) {
    if (c.voiceChannelId === channelId) {
      list.push(serializePresenceClient(c, st.roomId));
    }
  }
  return list;
}

function broadcastVoicePresence(voiceRoomId, voiceChannelId) {
  const st = roomStates.get(voiceRoomId);
  if (!st || !voiceChannelId) return;
  broadcastVoiceChannel(voiceRoomId, voiceChannelId, {
    type: 'voice:presence',
    roomId: voiceRoomId,
    channelId: voiceChannelId,
    participants: getVoiceChannelSnapshot(st, voiceChannelId),
  });
}

function normalizeTr(str) {
  return String(str || '')
    .trim()
    .toLocaleUpperCase('tr-TR')
    .replace(/\s+/g, ' ');
}

function makeWordHint(word) {
  return String(word || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part, wIdx) =>
      part
        .split('')
        .map((ch, cIdx) => (wIdx === 0 && cIdx === 0 ? ch : '_'))
        .join(' ')
    )
    .join('   ');
}

function startNextDrawRound(roomId, preferredDrawerUid = null) {
  const st = roomStates.get(roomId);
  if (!st) return;
  const g = st.drawGame;
  const isNewGameSession = !g.active;
  clearDrawTimers(g);
  g.roundSeq = (g.roundSeq || 0) + 1;
  const currentSeq = g.roundSeq;

  const players = getDrawPlayers(st);
  if (players.length === 0) {
    stopDrawGameClean(roomId);
    return;
  }

  let drawer = preferredDrawerUid ? players.find((p) => p.uid === preferredDrawerUid) : null;
  if (!drawer) {
    const prevIdx = players.findIndex((p) => p.uid === g.drawerUid);
    drawer = players[(prevIdx + 1) % players.length];
  }

  if (!Array.isArray(g.wordDeck) || g.wordDeck.length === 0) {
    const recentTail = new Set((Array.isArray(g.recentWords) ? g.recentWords : []).slice(-120));
    const fresh = TURKISH_WORDS.filter((w) => !recentTail.has(w));
    const cooldown = TURKISH_WORDS.filter((w) => recentTail.has(w));
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    };
    // pop() draws from the end, so put cooldown words at the start (drawn last)
    g.wordDeck = [...shuffle(cooldown), ...shuffle(fresh)];
  }
  const word = g.wordDeck.pop();
  const recent = Array.isArray(g.recentWords) ? g.recentWords : [];
  g.recentWords = [...recent.slice(-599), word];
  g.active = true;
  g.drawerId = drawer.clientId;
  g.drawerUid = drawer.uid;
  g.drawerName = drawer.displayName;
  g.word = word;
  g.hint = makeWordHint(word);
  g.strokes = [];
  g.guessedBy = new Set();
  if (isNewGameSession || !g.roundScores) {
    g.roundScores = new Map();
  }
  const ROUND_DURATION_MS = 85000;
  g.roundEndsAt = Date.now() + ROUND_DURATION_MS;
  const serializedPlayers = serializeDrawPlayers(st);
  const serializedRoundScores = serializeRoundScores(g);

  for (const client of st.clients.values()) {
    const isDrawer = client.uid === drawer.uid;
    sendJson(client.ws, {
      type: 'draw:state',
      active: true,
      drawerId: g.drawerId,
      drawerUid: g.drawerUid,
      drawerName: g.drawerName,
      word: isDrawer ? g.word : null,
      hint: g.hint,
      wordLength: g.word.length,
      roundEndsAt: g.roundEndsAt,
      strokes: [],
      players: serializedPlayers,
      roundScores: serializedRoundScores,
    });
  }

  broadcastRoom(roomId, {
    type: 'draw:notice',
    text: `🎨 Yeni tur başladı! Çizen kişi: ${g.drawerName}`,
  });

  g.roundTimer = setTimeout(() => {
    if (!g.active || g.roundSeq !== currentSeq) return;
    g.roundTimer = null;
    broadcastRoom(roomId, {
      type: 'draw:notice',
      text: `⏱️ Süre doldu! Doğru kelime: ${g.word}`,
    });
    if (getDrawPlayers(st).length > 0 && g.active) {
      g.transitionTimer = setTimeout(() => {
        if (getDrawPlayers(st).length > 0 && g.active && g.roundSeq === currentSeq) {
          startNextDrawRound(roomId);
        }
      }, 2600);
    } else {
      stopDrawGameClean(roomId);
    }
  }, ROUND_DURATION_MS);
}

async function awardGamePoints(sbClient, roomId, uid, playerName, pointsToAdd, winsToAdd = 1) {
  if (!sbClient) return;
  try {
    await sbClient.rpc('award_game_points', {
      p_room_id: roomId,
      p_player_id: uid,
      p_player_name: String(playerName || 'Oyuncu').slice(0, 40),
      p_points: pointsToAdd,
      p_wins: winsToAdd,
    });
  } catch (err) {
    console.error('Failed to persist game score:', err);
  }
}

let nextClientSeq = 1;

wss.on('connection', (ws) => {
  const clientId = `c_${Date.now().toString(36)}_${nextClientSeq++}`;
  let currentClient = null;
  ws.isAlive = true;
  ws.missedPongs = 0;

  ws.on('pong', () => {
    ws.isAlive = true;
    ws.missedPongs = 0;
  });

  ws.on('message', async (rawData) => {
    ws.isAlive = true;
    ws.missedPongs = 0;
    let msg;
    try {
      msg = JSON.parse(rawData.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'ping') {
      sendJson(ws, { type: 'pong', t: msg.t || Date.now() });
      return;
    }

    // 1. Authenticate & join room via Supabase JWT
    if (msg.type === 'auth') {
      try {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
        if (!token || !roomId) {
          sendJson(ws, { type: 'error', message: 'Eksik doğrulama bilgisi.' });
          ws.close(4001, 'missing_auth');
          return;
        }
        const sb = createScopedSupabase(token);
        const { data: userData, error: userErr } = await sb.auth.getUser(token);
        if (userErr || !userData?.user) {
          console.error('WS auth getUser failed:', userErr?.message || 'no user');
          sendJson(ws, { type: 'error', message: 'Oturum yenileniyor...' });
          ws.close(4001, 'invalid_token');
          return;
        }
        const user = userData.user;
        if (!isAuthorizedAccount(user)) {
          sendJson(ws, { type: 'error', message: 'Google ile giriş yalnızca yönetici içindir.' });
          ws.close(4003, 'forbidden_provider');
          return;
        }

        const { data: membership, error: memErr } = await sb
          .from('room_members')
          .select('*')
          .eq('room_id', roomId)
          .eq('user_id', user.id)
          .maybeSingle();

        if (memErr) {
          console.error('WS membership check error:', memErr);
          sendJson(ws, { type: 'error', message: `Oda üyeliği kontrol edilemedi: ${memErr.message}` });
          ws.close(4001, 'membership_error');
          return;
        }
        const siteAdmin = isSiteAdmin(user);
        if (!membership) {
          if (siteAdmin) {
            const { data: roomExists } = await sb.from('rooms').select('id').eq('id', roomId).maybeSingle();
            if (!roomExists) {
              sendJson(ws, { type: 'error', message: 'Bu Bunker odası bulunamadı.' });
              ws.close(4003, 'room_not_found');
              return;
            }
          } else {
            sendJson(ws, { type: 'error', message: 'Bu Bunker odasının üyesi değilsiniz.' });
            ws.close(4003, 'not_member');
            return;
          }
        }

        if (currentClient) {
          cleanupClient(currentClient);
        }

        const st = getOrCreateRoomState(roomId);
        const serverMuted = siteAdmin ? false : Boolean(membership?.is_muted);
        currentClient = {
          clientId,
          ws,
          sb,
          roomId,
          voiceRoomId: null,
          uid: user.id,
          isAdmin: isSiteAdmin(user),
          displayName: String(msg.displayName || user.user_metadata?.display_name || 'Oyuncu').slice(0, 32),
          avatarColor: /^#[0-9a-fA-F]{6}$/.test(msg.avatarColor || '') ? msg.avatarColor : '#5865f2',
          avatarUrl: sanitizeAvatarUrl(msg.avatarUrl),
          statusMode: ['online', 'idle', 'dnd'].includes(msg.statusMode) ? msg.statusMode : 'online',
          statusText: String(msg.statusText || '').slice(0, 60),
          playingGame: String(msg.playingGame || '').trim().slice(0, 60),
          voiceChannelId: null,
          muted: serverMuted,
          serverMuted,
          voiceServerMuted: false,
          deafened: false,
          screenSharing: false,
          inDrawGame: false,
        };
        st.clients.set(clientId, currentClient);

        if (st.drawGame.active && st.drawGame.drawerUid === user.id) {
          st.drawGame.drawerId = clientId;
          if (st.drawGame.drawerDisconnectTimer) {
            clearTimeout(st.drawGame.drawerDisconnectTimer);
            st.drawGame.drawerDisconnectTimer = null;
          }
        }

        sendJson(ws, {
          type: 'welcome',
          clientId,
          roomId,
          serverMuted,
          presence: getPresenceSnapshot(st),
          watchParty: st.watchParty,
          drawGame: {
            active: st.drawGame.active,
            drawerId: st.drawGame.drawerId,
            drawerUid: st.drawGame.drawerUid,
            drawerName: st.drawGame.drawerName,
            word: st.drawGame.drawerUid === user.id ? st.drawGame.word : null,
            hint: st.drawGame.hint,
            wordLength: st.drawGame.word.length,
            roundEndsAt: st.drawGame.roundEndsAt,
            strokes: st.drawGame.strokes,
            players: serializeDrawPlayers(st),
            roundScores: serializeRoundScores(st.drawGame),
          },
        });

        broadcastRoom(roomId, {
          type: 'presence',
          presence: getPresenceSnapshot(st),
        }, clientId);
      } catch (err) {
        console.error('WS auth exception:', err);
        sendJson(ws, { type: 'error', message: 'Oturum doğrulanamadı, yeniden bağlanılıyor...' });
        ws.close(4001, 'auth_exception');
      }
      return;
    }

    if (!currentClient) {
      sendJson(ws, { type: 'auth:required' });
      return;
    }

    // 1b. Switch viewed Bunker room WITHOUT dropping active voice connection
    if (msg.type === 'room:switch') {
      const nextRoomId = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
      if (!nextRoomId) return;
      if (typeof msg.token === 'string' && msg.token.trim()) {
        currentClient.sb = createScopedSupabase(msg.token.trim());
      }
      if (nextRoomId === currentClient.roomId) {
        const curSt = getOrCreateRoomState(nextRoomId);
        sendJson(ws, {
          type: 'room:switched',
          roomId: nextRoomId,
          serverMuted: currentClient.serverMuted,
          presence: getPresenceSnapshot(curSt),
          watchParty: curSt.watchParty,
          drawGame: {
            active: curSt.drawGame.active,
            drawerId: curSt.drawGame.drawerId,
            drawerUid: curSt.drawGame.drawerUid,
            drawerName: curSt.drawGame.drawerName,
            word: curSt.drawGame.drawerUid === currentClient.uid ? curSt.drawGame.word : null,
            hint: curSt.drawGame.hint,
            wordLength: curSt.drawGame.word.length,
            roundEndsAt: curSt.drawGame.roundEndsAt,
            strokes: curSt.drawGame.strokes,
            players: serializeDrawPlayers(curSt),
            roundScores: serializeRoundScores(curSt.drawGame),
          },
        });
        return;
      }

      try {
        const { data: membership, error: memErr } = await currentClient.sb
          .from('room_members')
          .select('*')
          .eq('room_id', nextRoomId)
          .eq('user_id', currentClient.uid)
          .maybeSingle();

        if (memErr) {
          sendJson(ws, { type: 'error', message: `Oda üyeliği kontrol edilemedi: ${memErr.message}` });
          return;
        }
        if (!membership) {
          if (currentClient.isAdmin) {
            const { data: roomExists } = await currentClient.sb
              .from('rooms')
              .select('id')
              .eq('id', nextRoomId)
              .maybeSingle();
            if (!roomExists) {
              sendJson(ws, { type: 'error', message: 'Bu Bunker odası bulunamadı.' });
              return;
            }
          } else {
            sendJson(ws, { type: 'error', message: 'Bu Bunker odasının üyesi değilsiniz.' });
            return;
          }
        }

        detachFromViewedRoom(currentClient);

        const nextSt = getOrCreateRoomState(nextRoomId);
        const nextServerMuted = currentClient.isAdmin ? false : Boolean(membership?.is_muted);
        currentClient.roomId = nextRoomId;
        currentClient.serverMuted = nextServerMuted;
        currentClient.inDrawGame = false;
        nextSt.clients.set(clientId, currentClient);

        if (nextSt.drawGame.active && nextSt.drawGame.drawerUid === currentClient.uid) {
          nextSt.drawGame.drawerId = clientId;
          if (nextSt.drawGame.drawerDisconnectTimer) {
            clearTimeout(nextSt.drawGame.drawerDisconnectTimer);
            nextSt.drawGame.drawerDisconnectTimer = null;
          }
        }

        sendJson(ws, {
          type: 'room:switched',
          roomId: nextRoomId,
          serverMuted: nextServerMuted,
          presence: getPresenceSnapshot(nextSt),
          watchParty: nextSt.watchParty,
          drawGame: {
            active: nextSt.drawGame.active,
            drawerId: nextSt.drawGame.drawerId,
            drawerUid: nextSt.drawGame.drawerUid,
            drawerName: nextSt.drawGame.drawerName,
            word: nextSt.drawGame.drawerUid === currentClient.uid ? nextSt.drawGame.word : null,
            hint: nextSt.drawGame.hint,
            wordLength: nextSt.drawGame.word.length,
            roundEndsAt: nextSt.drawGame.roundEndsAt,
            strokes: nextSt.drawGame.strokes,
            players: serializeDrawPlayers(nextSt),
            roundScores: serializeRoundScores(nextSt.drawGame),
          },
        });

        broadcastRoom(nextRoomId, {
          type: 'presence',
          presence: getPresenceSnapshot(nextSt),
        }, clientId);
      } catch (err) {
        console.error('WS room:switch exception:', err);
        sendJson(ws, { type: 'error', message: 'Odaya geçiş sırasında hata oluştu.' });
      }
      return;
    }

    const { roomId } = currentClient;
    const st = roomStates.get(roomId);
    if (!st) return;

    // 2. Profile / status live update
    if (msg.type === 'profile:update') {
      if (typeof msg.displayName === 'string' && msg.displayName.trim()) {
        currentClient.displayName = msg.displayName.trim().slice(0, 32);
      }
      if (/^#[0-9a-fA-F]{6}$/.test(msg.avatarColor || '')) {
        currentClient.avatarColor = msg.avatarColor;
      }
      if (msg.avatarUrl === null || typeof msg.avatarUrl === 'string') {
        currentClient.avatarUrl = sanitizeAvatarUrl(msg.avatarUrl);
      }
      if (['online', 'idle', 'dnd'].includes(msg.statusMode)) {
        currentClient.statusMode = msg.statusMode;
      }
      if (typeof msg.statusText === 'string') {
        currentClient.statusText = msg.statusText.trim().slice(0, 60);
      }
      if (typeof msg.playingGame === 'string') {
        currentClient.playingGame = msg.playingGame.trim().slice(0, 60);
      }
      broadcastRoom(roomId, { type: 'presence', presence: getPresenceSnapshot(st) });
      if (currentClient.voiceRoomId && currentClient.voiceChannelId) {
        if (currentClient.voiceRoomId !== roomId) {
          const vst = roomStates.get(currentClient.voiceRoomId);
          if (vst) broadcastRoom(currentClient.voiceRoomId, { type: 'presence', presence: getPresenceSnapshot(vst) });
        }
        broadcastVoicePresence(currentClient.voiceRoomId, currentClient.voiceChannelId);
      }
      return;
    }

    // 2b. Room Moderation (Site Admin, Room Owner, or Role with mute_members / kick_members)
    if (msg.type === 'admin:mute') {
      let allowed = Boolean(currentClient.isAdmin);
      if (!allowed) {
        const { data: permOk } = await currentClient.sb.rpc('has_room_permission', {
          p_room_id: roomId,
          p_perm: 'mute_members',
        });
        allowed = Boolean(permOk);
      }
      if (!allowed) {
        sendJson(ws, { type: 'error', message: 'Üyeleri susturma yetkin yok.' });
        return;
      }
      const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.trim() : '';
      const nextMuted = Boolean(msg.muted);
      if (!targetUid || targetUid === currentClient.uid) return;

      if (!msg.dbSynced) {
        const { error } = await currentClient.sb.rpc('admin_set_member_muted', {
          p_room_id: roomId,
          p_target_user_id: targetUid,
          p_muted: nextMuted,
        });
        if (error) {
          sendJson(ws, { type: 'error', message: error.message || 'Susturma işlemi başarısız.' });
          return;
        }
      }

      let targetName = typeof msg.targetName === 'string' && msg.targetName ? msg.targetName : 'Kullanıcı';
      const roomTargets = new Set([...st.clients.values(), ...st.voiceClients.values()]);
      const affectedVoiceChannels = new Set();
      for (const c of roomTargets) {
        if (c.uid === targetUid) {
          if (c.isAdmin) continue;
          targetName = c.displayName;
          if (c.roomId === roomId) c.serverMuted = nextMuted;
          if (c.voiceRoomId === roomId) {
            c.voiceServerMuted = nextMuted;
            if (nextMuted) c.muted = true;
            if (c.voiceChannelId) affectedVoiceChannels.add(c.voiceChannelId);
          } else if (nextMuted) {
            c.muted = true;
          }
          sendJson(c.ws, {
            type: 'admin:muted',
            roomId,
            muted: nextMuted,
            by: currentClient.displayName,
          });
        }
      }
      for (const vch of affectedVoiceChannels) {
        broadcastVoicePresence(roomId, vch);
      }
      broadcastRoom(roomId, { type: 'presence', presence: getPresenceSnapshot(st) });
      broadcastRoom(roomId, {
        type: 'room:notice',
        text: nextMuted
          ? `🔇 ${targetName}, ${currentClient.displayName} tarafından susturuldu.`
          : `🔊 ${targetName} kullanıcısının susturması kaldırıldı.`,
      });
      return;
    }

    if (msg.type === 'admin:kick') {
      let allowed = Boolean(currentClient.isAdmin);
      if (!allowed) {
        const { data: permOk } = await currentClient.sb.rpc('has_room_permission', {
          p_room_id: roomId,
          p_perm: 'kick_members',
        });
        allowed = Boolean(permOk);
      }
      if (!allowed) {
        sendJson(ws, { type: 'error', message: 'Üyeleri odadan atma yetkin yok.' });
        return;
      }
      const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.trim() : '';
      if (!targetUid || targetUid === currentClient.uid) return;

      if (!msg.dbSynced) {
        const { error } = await currentClient.sb.rpc('admin_kick_member', {
          p_room_id: roomId,
          p_target_user_id: targetUid,
        });
        if (error) {
          sendJson(ws, { type: 'error', message: error.message || 'Odadan atma işlemi başarısız.' });
          return;
        }
      }

      let targetName = typeof msg.targetName === 'string' && msg.targetName ? msg.targetName : 'Kullanıcı';
      const roomTargets = new Set([...st.clients.values(), ...st.voiceClients.values()]);
      const toDisconnect = [];
      for (const c of roomTargets) {
        if (c.uid === targetUid && !c.isAdmin) {
          targetName = c.displayName;
          toDisconnect.push(c);
        }
      }
      for (const c of toDisconnect) {
        if (c.voiceRoomId === roomId) {
          detachFromVoiceRoom(c);
        }
        sendJson(c.ws, {
          type: 'admin:kicked',
          roomId,
          by: currentClient.displayName,
        });
        if (c.roomId === roomId) {
          detachFromViewedRoom(c);
        }
      }
      broadcastRoom(roomId, { type: 'presence', presence: getPresenceSnapshot(st) });
      broadcastRoom(roomId, {
        type: 'room:notice',
        text: `🚪 ${targetName}, ${currentClient.displayName} tarafından odadan atıldı.`,
      });
      return;
    }

    if (msg.type === 'admin:ban') {
      if (!currentClient.isAdmin) {
        sendJson(ws, { type: 'error', message: 'Bu işlem yalnızca yöneticiye aittir.' });
        return;
      }
      const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.trim() : '';
      const reason = typeof msg.reason === 'string' ? msg.reason.trim().slice(0, 120) : '';
      if (!targetUid || targetUid === currentClient.uid) return;

      if (!msg.dbSynced) {
        const { error } = await currentClient.sb.rpc('admin_ban_member', {
          p_room_id: roomId,
          p_target_user_id: targetUid,
          p_reason: reason,
        });
        if (error) {
          sendJson(ws, { type: 'error', message: error.message || 'Yasaklama (ban) işlemi başarısız.' });
          return;
        }
      }

      let targetName = typeof msg.targetName === 'string' && msg.targetName ? msg.targetName : 'Kullanıcı';
      const roomTargets = new Set([...st.clients.values(), ...st.voiceClients.values()]);
      const toDisconnect = [];
      for (const c of roomTargets) {
        if (c.uid === targetUid) {
          targetName = c.displayName;
          toDisconnect.push(c);
        }
      }
      for (const c of toDisconnect) {
        if (c.voiceRoomId === roomId) {
          detachFromVoiceRoom(c);
        }
        sendJson(c.ws, {
          type: 'admin:banned',
          roomId,
          by: currentClient.displayName,
        });
        if (c.roomId === roomId) {
          detachFromViewedRoom(c);
        }
      }
      broadcastRoom(roomId, { type: 'presence', presence: getPresenceSnapshot(st) });
      broadcastRoom(roomId, {
        type: 'room:notice',
        text: `🚫 ${targetName}, yönetici tarafından yasaklandı (ban).`,
      });
      return;
    }

    // 3. Voice channel join / leave / state
    if (msg.type === 'voice:join') {
      const targetChannelId = typeof msg.channelId === 'string' ? msg.channelId.trim() : '';
      if (!targetChannelId) return;
      const targetRoomId = typeof msg.roomId === 'string' && msg.roomId.trim() ? msg.roomId.trim() : roomId;
      const isRejoin = Boolean(msg.rejoin);
      const oldVoiceRoomId = currentClient.voiceRoomId;
      const oldChannelId = currentClient.voiceChannelId;
      if (oldVoiceRoomId === targetRoomId && oldChannelId === targetChannelId && !isRejoin) return;

      // Verify membership if joining/rejoining a voice channel in a room other than currently viewed room
      let targetVoiceServerMuted = currentClient.serverMuted;
      if (targetRoomId !== roomId) {
        try {
          const { data: vMem, error: vMemErr } = await currentClient.sb
            .from('room_members')
            .select('is_muted')
            .eq('room_id', targetRoomId)
            .eq('user_id', currentClient.uid)
            .maybeSingle();
          if (vMemErr) return;
          if (!vMem && !currentClient.isAdmin) {
            sendJson(ws, { type: 'room:notice', text: 'Bu Bunker odasının üyesi değilsiniz.' });
            return;
          }
          targetVoiceServerMuted = currentClient.isAdmin ? false : Boolean(vMem?.is_muted);
        } catch {
          return;
        }
      }

      // Enforce Discord-style role-based voice channel permissions
      if (!currentClient.isAdmin && currentClient.sb) {
        try {
          const { data: canJoin, error: permErr } = await currentClient.sb.rpc('can_send_channel', {
            p_channel_id: targetChannelId,
          });
          if (!permErr && canJoin === false) {
            sendJson(ws, {
              type: 'room:notice',
              text: '🔒 Bu ses kanalına bağlanmak için gerekli role sahip değilsin.',
            });
            return;
          }
        } catch {}
      }

      if (oldVoiceRoomId && oldChannelId && (oldVoiceRoomId !== targetRoomId || oldChannelId !== targetChannelId)) {
        detachFromVoiceRoom(currentClient);
      }

      const targetVoiceSt = getOrCreateRoomState(targetRoomId);
      currentClient.voiceRoomId = targetRoomId;
      currentClient.voiceChannelId = targetChannelId;
      currentClient.voiceServerMuted = targetVoiceServerMuted;
      targetVoiceSt.voiceClients.set(clientId, currentClient);

      if (!isRejoin) {
        currentClient.screenSharing = false;
        currentClient.cameraOn = false;
        currentClient.screenStreamId = null;
        currentClient.cameraStreamId = null;
      } else {
        if (typeof msg.muted === 'boolean') currentClient.muted = msg.muted;
        if (typeof msg.deafened === 'boolean') currentClient.deafened = msg.deafened;
      }
      if (currentClient.voiceServerMuted) {
        currentClient.muted = true;
      }

      const peers = [];
      for (const c of targetVoiceSt.voiceClients.values()) {
        if (c.clientId !== clientId && c.voiceChannelId === targetChannelId) {
          peers.push({
            clientId: c.clientId,
            uid: c.uid,
            displayName: c.displayName,
            avatarColor: c.avatarColor,
            avatarUrl: c.avatarUrl || null,
            muted: c.muted,
            serverMuted: Boolean(c.voiceServerMuted),
            deafened: c.deafened,
            screenSharing: c.screenSharing,
            cameraOn: Boolean(c.cameraOn),
            screenStreamId: c.screenStreamId || null,
            cameraStreamId: c.cameraStreamId || null,
          });
        }
      }
      const participants = getVoiceChannelSnapshot(targetVoiceSt, targetChannelId);
      sendJson(ws, {
        type: 'voice:joined',
        roomId: targetRoomId,
        channelId: targetChannelId,
        peers,
        participants,
        rejoin: isRejoin,
        music: getOrCreateVoiceMusic(targetVoiceSt, targetChannelId),
      });

      broadcastVoiceChannel(targetRoomId, targetChannelId, {
        type: 'voice:peer-joined',
        rejoin: isRejoin,
        peer: {
          clientId: currentClient.clientId,
          uid: currentClient.uid,
          displayName: currentClient.displayName,
          avatarColor: currentClient.avatarColor,
          avatarUrl: currentClient.avatarUrl || null,
          muted: currentClient.muted,
          serverMuted: Boolean(currentClient.voiceServerMuted),
          deafened: currentClient.deafened,
          screenSharing: currentClient.screenSharing,
          cameraOn: Boolean(currentClient.cameraOn),
          screenStreamId: currentClient.screenStreamId || null,
          cameraStreamId: currentClient.cameraStreamId || null,
        },
      }, clientId);

      broadcastVoicePresence(targetRoomId, targetChannelId);
      broadcastRoom(targetRoomId, { type: 'presence', presence: getPresenceSnapshot(targetVoiceSt) });
      return;
    }

    if (msg.type === 'voice:leave') {
      detachFromVoiceRoom(currentClient);
      return;
    }

    if (msg.type === 'voice:move-member') {
      const targetClientId = typeof msg.targetClientId === 'string' ? msg.targetClientId.trim() : '';
      const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid.trim() : '';
      const targetChannelId = typeof msg.targetChannelId === 'string' ? msg.targetChannelId.trim() : '';

      let allowed = Boolean(currentClient.isAdmin);
      if (!allowed && currentClient.sb) {
        try {
          const [mRes, kRes] = await Promise.all([
            currentClient.sb.rpc('has_room_permission', { p_room_id: roomId, p_perm: 'mute_members' }),
            currentClient.sb.rpc('has_room_permission', { p_room_id: roomId, p_perm: 'kick_members' }),
          ]);
          allowed = Boolean(mRes.data || kRes.data);
        } catch {}
      }
      if (!allowed) {
        sendJson(ws, { type: 'room:notice', text: 'Ses kanallarında üye taşıma veya atma yetkin yok.' });
        return;
      }

      let target = targetClientId ? st.voiceClients.get(targetClientId) : null;
      if (!target && targetUid) {
        for (const c of st.voiceClients.values()) {
          if (c.uid === targetUid && c.voiceChannelId) {
            target = c;
            break;
          }
        }
      }
      if (!target || !target.voiceChannelId) return;

      // Protect site admin from being moved/disconnected by non-admins
      if (target.isAdmin && !currentClient.isAdmin && target.clientId !== currentClient.clientId) {
        sendJson(ws, { type: 'room:notice', text: 'Site yöneticisi ses kanalından taşınamaz veya atılamaz.' });
        return;
      }

      const oldCh = target.voiceChannelId;

      // Case A: Disconnect from voice (targetChannelId is empty)
      if (!targetChannelId) {
        detachFromVoiceRoom(target);
        sendJson(target.ws, {
          type: 'voice:force-disconnect',
          roomId,
          by: currentClient.displayName,
        });
        return;
      }

      // Case B: Move to another voice channel inside this room
      if (oldCh === targetChannelId) return;

      broadcastVoiceChannel(roomId, oldCh, {
        type: 'voice:peer-left',
        peerId: target.clientId,
      }, target.clientId);

      target.voiceChannelId = targetChannelId;
      target.screenSharing = false;
      target.cameraOn = false;
      target.screenStreamId = null;
      target.cameraStreamId = null;

      const peers = [];
      for (const c of st.voiceClients.values()) {
        if (c.clientId !== target.clientId && c.voiceChannelId === targetChannelId) {
          peers.push({
            clientId: c.clientId,
            uid: c.uid,
            displayName: c.displayName,
            avatarColor: c.avatarColor,
            avatarUrl: c.avatarUrl || null,
            muted: c.muted,
            serverMuted: Boolean(c.voiceServerMuted),
            deafened: c.deafened,
            screenSharing: c.screenSharing,
            cameraOn: Boolean(c.cameraOn),
            screenStreamId: c.screenStreamId || null,
            cameraStreamId: c.cameraStreamId || null,
          });
        }
      }

      const participants = getVoiceChannelSnapshot(st, targetChannelId);
      sendJson(target.ws, {
        type: 'voice:force-move',
        roomId,
        channelId: targetChannelId,
        peers,
        participants,
        by: currentClient.displayName,
        music: getOrCreateVoiceMusic(st, targetChannelId),
      });
      cleanupEmptyVoiceMusic(st, oldCh);
      broadcastVoicePresence(roomId, oldCh);

      broadcastVoiceChannel(roomId, targetChannelId, {
        type: 'voice:peer-joined',
        peer: {
          clientId: target.clientId,
          uid: target.uid,
          displayName: target.displayName,
          avatarColor: target.avatarColor,
          avatarUrl: target.avatarUrl || null,
          muted: target.muted,
          serverMuted: Boolean(target.voiceServerMuted),
          deafened: target.deafened,
          screenSharing: false,
          cameraOn: false,
          screenStreamId: null,
          cameraStreamId: null,
        },
      }, target.clientId);

      broadcastVoicePresence(roomId, targetChannelId);
      broadcastRoom(roomId, { type: 'presence', presence: getPresenceSnapshot(st) });
      return;
    }

    if (msg.type === 'voice:state') {
      const effectiveServerMuted = currentClient.voiceRoomId ? currentClient.voiceServerMuted : currentClient.serverMuted;
      if (typeof msg.muted === 'boolean') {
        currentClient.muted = effectiveServerMuted ? true : msg.muted;
      }
      if (typeof msg.deafened === 'boolean') currentClient.deafened = msg.deafened;
      if (typeof msg.screenSharing === 'boolean') currentClient.screenSharing = msg.screenSharing;
      if (typeof msg.cameraOn === 'boolean') currentClient.cameraOn = msg.cameraOn;
      if (msg.screenStreamId === null || typeof msg.screenStreamId === 'string') {
        currentClient.screenStreamId = msg.screenStreamId ? msg.screenStreamId.slice(0, 128) : null;
      }
      if (msg.cameraStreamId === null || typeof msg.cameraStreamId === 'string') {
        currentClient.cameraStreamId = msg.cameraStreamId ? msg.cameraStreamId.slice(0, 128) : null;
      }
      broadcastRoom(roomId, { type: 'presence', presence: getPresenceSnapshot(st) });
      if (currentClient.voiceRoomId && currentClient.voiceChannelId) {
        if (currentClient.voiceRoomId !== roomId) {
          const vst = roomStates.get(currentClient.voiceRoomId);
          if (vst) broadcastRoom(currentClient.voiceRoomId, { type: 'presence', presence: getPresenceSnapshot(vst) });
        }
        broadcastVoicePresence(currentClient.voiceRoomId, currentClient.voiceChannelId);
      }
      return;
    }

    // 3b. Real-time Typing Indicator
    if (msg.type === 'chat:typing') {
      const chId = typeof msg.channelId === 'string' ? msg.channelId.trim().slice(0, 64) : '';
      if (!chId || currentClient.serverMuted) return;
      broadcastRoom(
        roomId,
        {
          type: 'chat:typing',
          channelId: chId,
          uid: currentClient.uid,
          displayName: currentClient.displayName,
        },
        clientId
      );
      return;
    }

    // 4. WebRTC Signaling relay (always routed through active voiceRoomId!)
    if (msg.type === 'rtc:signal') {
      const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
      const voiceSt = currentClient.voiceRoomId ? roomStates.get(currentClient.voiceRoomId) : null;
      const target = voiceSt ? voiceSt.voiceClients.get(targetId) : null;
      if (
        target &&
        target.voiceChannelId &&
        target.voiceRoomId === currentClient.voiceRoomId &&
        target.voiceChannelId === currentClient.voiceChannelId
      ) {
        sendJson(target.ws, {
          type: 'rtc:signal',
          fromId: clientId,
          signal: msg.signal,
        });
      }
      return;
    }

    // 4b. Automatic WebSocket Voice Relay fallback (only used between peers blocked by Symmetric NAT / CGNAT)
    if (msg.type === 'voice:relay-state') {
      const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
      const voiceSt = currentClient.voiceRoomId ? roomStates.get(currentClient.voiceRoomId) : null;
      const target = voiceSt ? voiceSt.voiceClients.get(targetId) : null;
      if (
        target &&
        target.voiceChannelId &&
        target.voiceRoomId === currentClient.voiceRoomId &&
        target.voiceChannelId === currentClient.voiceChannelId
      ) {
        sendJson(target.ws, {
          type: 'voice:relay-state',
          fromId: clientId,
          active: Boolean(msg.active),
        });
      }
      return;
    }

    if (msg.type === 'voice:relay-audio') {
      const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
      const data = typeof msg.data === 'string' ? msg.data : '';
      if (!targetId || !data || data.length > 8192) return;
      const voiceSt = currentClient.voiceRoomId ? roomStates.get(currentClient.voiceRoomId) : null;
      const target = voiceSt ? voiceSt.voiceClients.get(targetId) : null;
      if (
        target &&
        target.voiceChannelId &&
        target.voiceRoomId === currentClient.voiceRoomId &&
        target.voiceChannelId === currentClient.voiceChannelId
      ) {
        sendJson(target.ws, {
          type: 'voice:relay-audio',
          fromId: clientId,
          data,
          sr: Number(msg.sr) || 16000,
        });
      }
      return;
    }

    // 5. Soundboard broadcast (temporarily disabled)
    if (msg.type === 'soundboard:play') {
      const SOUNDBOARD_ENABLED = false;
      if (!SOUNDBOARD_ENABLED) return;
      const soundId = typeof msg.soundId === 'string' ? msg.soundId.slice(0, 32) : '';
      if (!soundId) return;
      if (currentClient.voiceRoomId && currentClient.voiceChannelId) {
        broadcastVoiceChannel(currentClient.voiceRoomId, currentClient.voiceChannelId, {
          type: 'soundboard:played',
          soundId,
          senderId: clientId,
          senderName: currentClient.displayName,
        });
      } else {
        broadcastRoom(roomId, {
          type: 'soundboard:played',
          soundId,
          senderId: clientId,
          senderName: currentClient.displayName,
        });
      }
      return;
    }

    // 6. Mini-Game: Çiz & Bil
    if (msg.type === 'draw:presence') {
      const nextActive = Boolean(msg.active);
      if (Boolean(currentClient.inDrawGame) !== nextActive) {
        currentClient.inDrawGame = nextActive;
        broadcastDrawPlayers(roomId);

        const g = st.drawGame;
        if (g.active && !nextActive) {
          const stillInDraw = Array.from(st.clients.values()).some(
            (c) => c.uid === currentClient.uid && c.inDrawGame
          );
          if (!stillInDraw) {
            if (g.drawerUid === currentClient.uid) {
              const remaining = getDrawPlayers(st);
              if (remaining.length > 0) {
                broadcastRoom(roomId, {
                  type: 'draw:notice',
                  text: `🎨 ${currentClient.displayName} Çiz & Bil'den ayrıldı — sıradaki çizene geçiliyor...`,
                });
                startNextDrawRound(roomId);
              } else {
                stopDrawGameClean(roomId);
              }
            } else {
              // If the leaving non-drawer was the last person who hadn't guessed yet, advance right away
              checkAllDrawPlayersGuessed(roomId);
            }
          }
        }
      }
      return;
    }

    if (msg.type === 'draw:start') {
      if (st.drawGame.active && !currentClient.isAdmin) {
        sendJson(ws, {
          type: 'error',
          message: 'Çizim devam ederken yalnızca yönetici yeni tura geçebilir.',
        });
        return;
      }
      if (!currentClient.inDrawGame) {
        currentClient.inDrawGame = true;
        broadcastDrawPlayers(roomId);
      }
      startNextDrawRound(roomId, st.drawGame.active ? null : currentClient.uid);
      return;
    }

    if (msg.type === 'draw:stop') {
      if (!currentClient.isAdmin) {
        sendJson(ws, {
          type: 'error',
          message: 'Devam eden oyunu yalnızca yönetici bitirebilir.',
        });
        return;
      }
      stopDrawGameClean(roomId);
      return;
    }

    if (msg.type === 'draw:stroke') {
      const g = st.drawGame;
      if (!g.active || g.drawerUid !== currentClient.uid) return;
      const stroke = msg.stroke;
      if (!stroke || typeof stroke !== 'object') return;
      const kind = ['seg', 'line', 'rect', 'circle', 'fill'].includes(stroke.kind) ? stroke.kind : 'seg';
      const gid = typeof stroke.gid === 'string' ? stroke.gid.slice(0, 24) : '';
      const color = /^#[0-9a-fA-F]{6}$/.test(stroke.color || '') ? stroke.color : '#111827';

      let cleanStroke;
      if (kind === 'fill') {
        if (typeof stroke.x !== 'number' || typeof stroke.y !== 'number') return;
        cleanStroke = {
          kind: 'fill',
          gid,
          x: Math.max(0, Math.min(1, stroke.x)),
          y: Math.max(0, Math.min(1, stroke.y)),
          color,
        };
      } else {
        if (
          typeof stroke.x0 !== 'number' ||
          typeof stroke.y0 !== 'number' ||
          typeof stroke.x1 !== 'number' ||
          typeof stroke.y1 !== 'number'
        ) {
          return;
        }
        cleanStroke = {
          kind,
          gid,
          x0: Math.max(0, Math.min(1, stroke.x0)),
          y0: Math.max(0, Math.min(1, stroke.y0)),
          x1: Math.max(0, Math.min(1, stroke.x1)),
          y1: Math.max(0, Math.min(1, stroke.y1)),
          color,
          size: Math.max(1, Math.min(48, Number(stroke.size) || 5)),
        };
      }

      if (g.strokes.length < 8000) {
        g.strokes.push(cleanStroke);
      }
      broadcastRoom(roomId, { type: 'draw:stroke', stroke: cleanStroke }, clientId);
      return;
    }

    if (msg.type === 'draw:undo') {
      const g = st.drawGame;
      if (!g.active || g.drawerUid !== currentClient.uid || g.strokes.length === 0) return;
      const last = g.strokes[g.strokes.length - 1];
      if (last?.gid) {
        const targetGid = last.gid;
        while (g.strokes.length > 0 && g.strokes[g.strokes.length - 1]?.gid === targetGid) {
          g.strokes.pop();
        }
      } else {
        g.strokes.pop();
      }
      broadcastRoom(roomId, { type: 'draw:strokes', strokes: g.strokes });
      return;
    }

    if (msg.type === 'draw:clear') {
      const g = st.drawGame;
      if (!g.active || g.drawerUid !== currentClient.uid) return;
      g.strokes = [];
      broadcastRoom(roomId, { type: 'draw:clear' });
      return;
    }

    if (msg.type === 'draw:guess') {
      const g = st.drawGame;
      const guessText = typeof msg.text === 'string' ? msg.text.trim().slice(0, 80) : '';
      if (!guessText) return;

      if (!currentClient.inDrawGame) {
        currentClient.inDrawGame = true;
        broadcastDrawPlayers(roomId);
      }

      if (g.active && g.drawerUid !== currentClient.uid && !g.guessedBy.has(currentClient.uid)) {
        if (normalizeTr(guessText) === normalizeTr(g.word)) {
          g.guessedBy.add(currentClient.uid);
          const remainingSec = Math.max(5, Math.floor((g.roundEndsAt - Date.now()) / 1000));
          const points = 50 + remainingSec;

          // Track per-round leaderboard (resets every round) + persist all-time score in background
          addRoundPoints(g, currentClient.uid, currentClient.displayName, points);
          awardGamePoints(currentClient.sb, roomId, currentClient.uid, currentClient.displayName, points, 1);

          const drawerClient =
            st.clients.get(g.drawerId) || Array.from(st.clients.values()).find((c) => c.uid === g.drawerUid);
          if (drawerClient) {
            addRoundPoints(g, drawerClient.uid, drawerClient.displayName, 25);
            awardGamePoints(currentClient.sb, roomId, drawerClient.uid, drawerClient.displayName, 25, 0);
          }

          broadcastRoom(roomId, {
            type: 'draw:correct',
            guesserName: currentClient.displayName,
            points,
            roundScores: serializeRoundScores(g),
          });

          // Advance immediately when all active Çiz & Bil players have guessed!
          checkAllDrawPlayersGuessed(roomId);
          return;
        }
      }

      broadcastRoom(roomId, {
        type: 'draw:guess',
        senderName: currentClient.displayName,
        senderColor: currentClient.avatarColor,
        text: guessText,
      });
      return;
    }

    // 7. Watch Party (Discord Watch Together style YouTube Sync + Shared Queue)
    if (msg.type === 'watch:sync') {
      const wp = st.watchParty;
      if (!Array.isArray(wp.queue)) wp.queue = [];
      if (typeof msg.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(msg.videoId)) {
        wp.videoId = msg.videoId;
      }
      if (typeof msg.title === 'string' && msg.title.trim()) {
        wp.title = msg.title.trim().slice(0, 120);
      }
      if (typeof msg.channel === 'string') {
        wp.channel = msg.channel.trim().slice(0, 80);
      }
      if (typeof msg.playing === 'boolean') {
        wp.playing = msg.playing;
      }
      if (typeof msg.currentTime === 'number' && Number.isFinite(msg.currentTime)) {
        wp.currentTime = Math.max(0, msg.currentTime);
      }
      wp.action = typeof msg.action === 'string' ? msg.action.slice(0, 16) : wp.playing ? 'play' : 'pause';
      wp.updatedAt = Date.now();
      wp.updatedBy = currentClient.displayName;
      wp.updatedByClientId = clientId;
      broadcastRoom(roomId, { type: 'watch:state', watchParty: wp });
      return;
    }

    if (msg.type === 'watch:queue-add') {
      const wp = st.watchParty;
      if (!Array.isArray(wp.queue)) wp.queue = [];
      const videoId = typeof msg.videoId === 'string' ? msg.videoId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return;
      if (wp.queue.length >= 50) return;
      const item = {
        queueId: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        videoId,
        title: (typeof msg.title === 'string' && msg.title.trim() ? msg.title.trim() : 'YouTube Videosu').slice(0, 120),
        channel: typeof msg.channel === 'string' ? msg.channel.trim().slice(0, 80) : '',
        duration: typeof msg.duration === 'string' ? msg.duration.trim().slice(0, 20) : '',
        thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        addedBy: currentClient.displayName,
      };
      wp.queue.push(item);
      broadcastRoom(roomId, { type: 'watch:state', watchParty: wp });
      return;
    }

    if (msg.type === 'watch:queue-remove') {
      const wp = st.watchParty;
      if (!Array.isArray(wp.queue)) wp.queue = [];
      const qid = typeof msg.queueId === 'string' ? msg.queueId : '';
      wp.queue = wp.queue.filter((x) => x.queueId !== qid);
      broadcastRoom(roomId, { type: 'watch:state', watchParty: wp });
      return;
    }

    if (msg.type === 'watch:queue-play') {
      const wp = st.watchParty;
      if (!Array.isArray(wp.queue)) wp.queue = [];
      const qid = typeof msg.queueId === 'string' ? msg.queueId : '';
      const idx = wp.queue.findIndex((x) => x.queueId === qid);
      if (idx < 0) return;
      const [item] = wp.queue.splice(idx, 1);
      wp.videoId = item.videoId;
      wp.title = item.title;
      wp.channel = item.channel || '';
      wp.playing = true;
      wp.currentTime = 0;
      wp.action = 'load';
      wp.updatedAt = Date.now();
      wp.updatedBy = currentClient.displayName;
      wp.updatedByClientId = clientId;
      broadcastRoom(roomId, { type: 'watch:state', watchParty: wp });
      return;
    }

    if (msg.type === 'watch:queue-next') {
      const wp = st.watchParty;
      if (!Array.isArray(wp.queue) || wp.queue.length === 0) return;
      // Guard against multiple viewers firing ENDED for the same video simultaneously
      if (msg.endedVideoId && wp.videoId !== msg.endedVideoId) return;
      if (msg.endedVideoId && Date.now() - (wp.updatedAt || 0) < 2000) return;
      const nextItem = wp.queue.shift();
      wp.videoId = nextItem.videoId;
      wp.title = nextItem.title;
      wp.channel = nextItem.channel || '';
      wp.playing = true;
      wp.currentTime = 0;
      wp.action = 'load';
      wp.updatedAt = Date.now();
      wp.updatedBy = msg.endedVideoId ? `${nextItem.addedBy} (Sıradan)` : currentClient.displayName;
      wp.updatedByClientId = clientId;
      broadcastRoom(roomId, { type: 'watch:state', watchParty: wp });
      return;
    }

    if (msg.type === 'watch:queue-clear') {
      const wp = st.watchParty;
      wp.queue = [];
      broadcastRoom(roomId, { type: 'watch:state', watchParty: wp });
      return;
    }

    // 8. Bunker DJ — Per-Voice-Channel Synced Music Bot (follows active voiceRoomId!)
    if (msg.type.startsWith('music:')) {
      const vRoomId = currentClient.voiceRoomId;
      const chId = currentClient.voiceChannelId;
      const vSt = vRoomId ? roomStates.get(vRoomId) : null;
      if (!chId || !vRoomId || !vSt) {
        sendJson(ws, { type: 'room:notice', text: '🎵 Müzik açmak için önce bir ses kanalına bağlanmalısın.' });
        return;
      }
      const m = getOrCreateVoiceMusic(vSt, chId);

      const enqueueOrPlay = (item, playNow = false) => {
        const cleanItem = {
          queueId: `mq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          videoId: item.videoId,
          title: String(item.title || 'YouTube Şarkısı').trim().slice(0, 110),
          channel: String(item.channel || '').trim().slice(0, 60),
          duration: String(item.duration || '').trim().slice(0, 20),
          thumbnail: `https://i.ytimg.com/vi/${item.videoId}/mqdefault.jpg`,
          addedBy: currentClient.displayName,
        };
        if (!m.track || playNow) {
          m.track = cleanItem;
          m.playing = true;
          m.currentTime = 0;
          m.updatedAt = Date.now();
          m.updatedBy = currentClient.displayName;
        } else if (m.queue.length < 50) {
          m.queue.push(cleanItem);
        }
        broadcastVoiceMusic(vRoomId, chId);
      };

      const sendBotReply = (replyText) => {
        const tcId = typeof msg.textChannelId === 'string' ? msg.textChannelId.trim() : '';
        if (!tcId || !replyText) return;
        broadcastRoom(roomId, {
          type: 'bot:message',
          message: {
            id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            roomId,
            channelId: tcId,
            authorId: 'bunker-dj-bot',
            authorName: 'Bunker DJ',
            authorColor: '#c084fc',
            isBot: true,
            text: replyText,
            createdAt: new Date().toISOString(),
          },
        });
      };

      if (msg.type === 'music:play') {
        const videoId = typeof msg.videoId === 'string' ? msg.videoId.trim() : '';
        if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return;
        const wasPlaying = Boolean(m.track);
        const titleLabel = String(msg.title || 'YouTube Şarkısı').slice(0, 120);
        enqueueOrPlay(
          {
            videoId,
            title: titleLabel,
            channel: msg.channel,
            duration: msg.duration,
          },
          Boolean(msg.playNow)
        );
        sendBotReply(
          !wasPlaying || msg.playNow
            ? `🎵 **Şimdi çalıyor:** ${titleLabel}`
            : `➕ **Sıraya eklendi:** ${titleLabel}`
        );
        return;
      }

      if (msg.type === 'music:search-play') {
        const query = typeof msg.query === 'string' ? msg.query.trim().slice(0, 100) : '';
        if (!query) return;
        const items = await searchYouTubeVideos(query, 1);
        if (!items || items.length === 0) {
          sendJson(ws, { type: 'room:notice', text: `🎵 "${query}" için şarkı bulunamadı.` });
          sendBotReply(`❌ **"${query}"** için YouTube'da şarkı bulunamadı.`);
          return;
        }
        const first = items[0];
        const wasPlaying = Boolean(m.track);
        enqueueOrPlay(
          {
            videoId: first.id,
            title: first.title,
            channel: first.channel,
            duration: first.duration,
          },
          Boolean(msg.playNow)
        );
        broadcastVoiceChannel(vRoomId, chId, {
          type: 'room:notice',
          text: `🎵 ${currentClient.displayName}: ${first.title}`,
        });
        sendBotReply(
          !wasPlaying || msg.playNow
            ? `🎵 **Şimdi çalıyor:** ${first.title}`
            : `➕ **Sıraya eklendi:** ${first.title}`
        );
        return;
      }

      if (msg.type === 'music:toggle') {
        if (!m.track) {
          sendBotReply('ℹ️ Şu an çalan bir şarkı yok.');
          return;
        }
        const cur = getVoiceMusicCurrentTime(m);
        const nextPlaying = typeof msg.playing === 'boolean' ? msg.playing : !m.playing;
        m.currentTime = cur;
        m.playing = nextPlaying;
        m.updatedAt = Date.now();
        m.updatedBy = currentClient.displayName;
        broadcastVoiceMusic(vRoomId, chId);
        sendBotReply(nextPlaying ? `▶️ **Devam ediyor:** ${m.track.title}` : `⏸️ **Duraklatıldı:** ${m.track.title}`);
        return;
      }

      if (msg.type === 'music:seek') {
        if (!m.track) return;
        const sec = Number(msg.currentTime);
        if (!Number.isFinite(sec)) return;
        m.currentTime = Math.max(0, sec);
        m.updatedAt = Date.now();
        m.updatedBy = currentClient.displayName;
        broadcastVoiceMusic(vRoomId, chId);
        return;
      }

      if (msg.type === 'music:loop') {
        m.loop = !m.loop;
        broadcastVoiceMusic(vRoomId, chId);
        sendBotReply(m.loop ? '🔁 Şarkı döngüsü **açıldı**.' : '🔁 Şarkı döngüsü **kapatıldı**.');
        return;
      }

      if (msg.type === 'music:skip') {
        if (msg.endedVideoId && m.track?.videoId !== msg.endedVideoId) return;
        if (msg.endedVideoId && Date.now() - (m.updatedAt || 0) < 2000) return;

        if (msg.endedVideoId && m.loop && m.track) {
          m.currentTime = 0;
          m.playing = true;
          m.updatedAt = Date.now();
          broadcastVoiceMusic(vRoomId, chId);
          return;
        }
        if (m.queue.length > 0) {
          const next = m.queue.shift();
          m.track = next;
          m.playing = true;
          m.currentTime = 0;
          m.updatedAt = Date.now();
          m.updatedBy = msg.endedVideoId ? `${next.addedBy} (Sıradan)` : currentClient.displayName;
          sendBotReply(`⏭️ **Sıradaki şarkıya geçildi:** ${next.title}`);
        } else {
          m.track = null;
          m.playing = false;
          m.currentTime = 0;
          m.updatedAt = Date.now();
          m.updatedBy = currentClient.displayName;
          sendBotReply('⏭️ Sıra bitti, müzik durduruldu.');
        }
        broadcastVoiceMusic(vRoomId, chId);
        return;
      }

      if (msg.type === 'music:queue-play') {
        const qid = typeof msg.queueId === 'string' ? msg.queueId : '';
        const idx = m.queue.findIndex((x) => x.queueId === qid);
        if (idx < 0) return;
        const [item] = m.queue.splice(idx, 1);
        m.track = item;
        m.playing = true;
        m.currentTime = 0;
        m.updatedAt = Date.now();
        m.updatedBy = currentClient.displayName;
        broadcastVoiceMusic(vRoomId, chId);
        return;
      }

      if (msg.type === 'music:queue-remove') {
        const qid = typeof msg.queueId === 'string' ? msg.queueId : '';
        m.queue = m.queue.filter((x) => x.queueId !== qid);
        broadcastVoiceMusic(vRoomId, chId);
        return;
      }

      if (msg.type === 'music:stop') {
        m.track = null;
        m.playing = false;
        m.currentTime = 0;
        m.queue = [];
        m.updatedAt = Date.now();
        m.updatedBy = currentClient.displayName;
        broadcastVoiceMusic(vRoomId, chId);
        sendBotReply('⏹️ Müzik durduruldu ve sıra temizlendi.');
        return;
      }
      return;
    }
  });

  function detachFromViewedRoom(client) {
    const oldRoomId = client.roomId;
    if (!oldRoomId) return;
    const st = roomStates.get(oldRoomId);
    if (!st) return;
    st.clients.delete(client.clientId);

    const g = st.drawGame;
    const wasInDraw = Boolean(client.inDrawGame);
    client.inDrawGame = false;
    if (wasInDraw) {
      broadcastDrawPlayers(oldRoomId);
    }
    if (g.active && g.drawerUid === client.uid) {
      const sameUserConn = Array.from(st.clients.values()).find((c) => c.uid === client.uid && c.inDrawGame);
      if (sameUserConn) {
        g.drawerId = sameUserConn.clientId;
      } else if (getDrawPlayers(st).length > 0) {
        // Give drawer a 6-second grace period to reconnect before advancing turn
        const disconnectSeq = g.roundSeq;
        if (g.drawerDisconnectTimer) clearTimeout(g.drawerDisconnectTimer);
        g.drawerDisconnectTimer = setTimeout(() => {
          g.drawerDisconnectTimer = null;
          const roomNow = roomStates.get(oldRoomId);
          if (!roomNow || !roomNow.drawGame.active || roomNow.drawGame.roundSeq !== disconnectSeq) return;
          const back = Array.from(roomNow.clients.values()).some((c) => c.uid === client.uid && c.inDrawGame);
          if (!back) {
            if (getDrawPlayers(roomNow).length > 0) {
              startNextDrawRound(oldRoomId);
            } else {
              stopDrawGameClean(oldRoomId);
            }
          }
        }, 6000);
      } else {
        stopDrawGameClean(oldRoomId);
      }
    } else if (g.active && wasInDraw) {
      checkAllDrawPlayersGuessed(oldRoomId);
    }

    broadcastRoom(oldRoomId, {
      type: 'presence',
      presence: getPresenceSnapshot(st),
    });
    maybeDeleteEmptyRoomState(oldRoomId);
  }

  function detachFromVoiceRoom(client) {
    const oldVoiceRoomId = client.voiceRoomId;
    const oldCh = client.voiceChannelId;
    if (!oldVoiceRoomId || !oldCh) return;
    const vst = roomStates.get(oldVoiceRoomId);
    client.voiceRoomId = null;
    client.voiceChannelId = null;
    client.voiceServerMuted = false;
    client.screenSharing = false;
    client.cameraOn = false;
    client.screenStreamId = null;
    client.cameraStreamId = null;
    if (!vst) return;
    vst.voiceClients.delete(client.clientId);
    broadcastVoiceChannel(oldVoiceRoomId, oldCh, {
      type: 'voice:peer-left',
      peerId: client.clientId,
    }, client.clientId);
    cleanupEmptyVoiceMusic(vst, oldCh);
    broadcastVoicePresence(oldVoiceRoomId, oldCh);
    broadcastRoom(oldVoiceRoomId, {
      type: 'presence',
      presence: getPresenceSnapshot(vst),
    });
    maybeDeleteEmptyRoomState(oldVoiceRoomId);
  }

  function cleanupClient(client) {
    detachFromVoiceRoom(client);
    detachFromViewedRoom(client);
  }

  ws.on('close', () => {
    if (currentClient) {
      cleanupClient(currentClient);
      currentClient = null;
    }
  });
});

// Keep-alive ping for Cloud Run WebSockets (tolerant to brief background-tab throttling)
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.missedPongs = (ws.missedPongs || 0) + 1;
      if (ws.missedPongs >= 3) {
        ws.terminate();
        continue;
      }
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch {}
  }
}, 20000);

wss.on('close', () => clearInterval(heartbeat));

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

server.listen(PORT, HOST, () => {
  console.log(`Bunker server (Supabase) listening on http://localhost:${PORT}`);
});
