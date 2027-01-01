import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Hash,
  Volume2,
  Plus,
  UserPlus,
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  Settings,
  LogIn,
  LogOut,
  Send,
  Trash2,
  Gamepad2,
  Radio,
  MessageSquare,
  Link2,
  PhoneOff,
  Menu,
  ImagePlus,
  Reply,
  Pencil,
  Pin,
  Search,
  X,
  MessageCircle,
  SlidersHorizontal,
  MoreVertical,
  Tag,
  Download,
  Lock,
  Check,
  Music2,
  Bell,
  BellOff,
  BarChart3,
  Users,
  Smartphone,
  Smile,
} from 'lucide-react';
import {
  supabase,
  registerWithUsername,
  loginWithUsername,
  signInAdminWithGoogle,
  signOutUser,
  isAdminUser,
  isAllowedUser,
  emailToUsername,
  uploadChatImage,
} from './supabase.js';
import { VoiceMeshManager, DEFAULT_VOICE_SETTINGS, matchesShortcut, formatShortcutLabel } from './webrtc.js';
import { SOUNDS, SOUNDBOARD_ENABLED, playSoundEffect, DEFAULT_VOICE_SFX, playVoiceSfx } from './soundboard.js';
import { formatMessageText, messageMentionsUser } from './utils/formatMessage.jsx';
import VoiceStage from './components/VoiceStage.jsx';
import VoiceMusicPlayer from './components/VoiceMusicPlayer.jsx';
import MiniGames from './components/MiniGames.jsx';
import DmView from './components/DmView.jsx';
import Avatar from './components/Avatar.jsx';
import UserContextMenu from './components/UserContextMenu.jsx';
import UserProfilePopout from './components/UserProfilePopout.jsx';
import ComposerMediaPicker, { isDirectMediaUrl } from './components/ComposerMediaPicker.jsx';
import GlobalContextMenu from './components/GlobalContextMenu.jsx';
import { ChannelEventCard, CreateEventModal } from './components/ChannelEventCard.jsx';
import { AdminBadgeIcon, OwnerBadgeIcon, CustomBadgeIcon } from './components/BadgeIcons.jsx';
import { loadSavedTheme, applyTheme } from './themes.js';
import {
  CreateRoomModal,
  JoinRoomModal,
  CreateChannelModal,
  ChannelSettingsModal,
  InviteModal,
  ProfileModal,
  RoomSettingsModal,
  RoleModal,
  AdminBadgesModal,
  AuthModal,
} from './components/Modals.jsx';

const QUICK_REACTIONS = ['👍', '😂', '🔥', '❤️'];
const PTT_KEY_LABELS = {
  KeyV: 'V',
  KeyT: 'T',
  Space: 'Space',
  AltLeft: 'Sol Alt',
};

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function loadSavedVoiceSettings() {
  try {
    const raw = localStorage.getItem('bunker_voice_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_VOICE_SETTINGS,
        ...parsed,
        voiceSfx: parsed.voiceSfx || DEFAULT_VOICE_SFX,
      };
    }
  } catch {}
  return { ...DEFAULT_VOICE_SETTINGS, voiceSfx: DEFAULT_VOICE_SFX };
}

function mapRoom(row) {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    iconUrl: row.icon_url || null,
    inviteCode: row.invite_code,
    ownerId: row.owner_id,
    createdAt: row.created_at,
  };
}

function mapChannel(row) {
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    type: row.type,
    ownerId: row.owner_id,
    isPrivate: Boolean(row.is_private),
    allowedViewRoleIds: Array.isArray(row.allowed_view_role_ids) ? row.allowed_view_role_ids : [],
    allowedSendRoleIds: Array.isArray(row.allowed_send_role_ids) ? row.allowed_send_role_ids : [],
    createdAt: row.created_at,
  };
}

function mapMessage(row) {
  return {
    id: row.id,
    channelId: row.channel_id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorColor: row.author_color,
    authorAvatarUrl: row.author_avatar_url || null,
    text: row.content,
    attachmentUrl: row.attachment_url || null,
    editedAt: row.edited_at || null,
    isPinned: Boolean(row.is_pinned),
    replyToId: row.reply_to_id || null,
    replyAuthor: row.reply_author || null,
    replySnippet: row.reply_snippet || null,
    createdAt: row.created_at,
  };
}

function mapScore(row) {
  return {
    id: row.player_id,
    playerName: row.player_name,
    points: row.points,
    wins: row.wins,
  };
}

function AdminPanel({ onClose }) {
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);

  async function load() {
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_kullanicilar');
    setError(error ? error.message : '');
    setUsers(data || []);
    setBusy(false);
  }

  useEffect(() => { load(); }, []);

  async function toggleBan(u, name) {
    if (!window.confirm(`${name} ${u.banli ? 'banı kaldırılsın' : 'sistemden banlansın'} mı?`)) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_ban', { hedef: u.id, banla: !u.banli });
    if (error) {
      setError(error.message);
      setBusy(false);
    } else {
      await load();
    }
  }

  const list = users.filter((u) => (u.email || '').toLowerCase().includes(query.toLowerCase()));

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: 'min(520px, 100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', gap: 10, padding: 16, borderRadius: 12, background: '#2b2d31', color: '#f2f3f5' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Kullanıcılar ({users.length})</strong>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}><X size={16} /></button>
        </div>
        <input className="text-input" placeholder="Kullanıcı ara..." value={query} onChange={(e) => setQuery(e.target.value)} />
        {error && <div role="alert" style={{ color: '#f87171' }}>{error}</div>}
        {busy && <div>Yükleniyor...</div>}
        <div className="scroller" style={{ overflowY: 'auto' }}>
          {list.map((u) => {
            const name = (u.email || 'isimsiz').split('@')[0];
            return (
              <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0' }}>
                <span>{name} {u.banli && '🚫'}</span>
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => toggleBan(u, name)}>
                  {u.banli ? 'Banı kaldır' : 'Banla'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authHint, setAuthHint] = useState('');

  const user = session?.user || null;

  const [profile, setProfile] = useState({
    username: '',
    displayName: 'Oyuncu',
    statusText: "Bunker'da hazır",
    statusMode: 'online',
    avatarColor: '#5865f2',
    avatarUrl: null,
    bio: '',
    bannerColor: '#f59e0b',
    bannerUrl: null,
    accentColor: '#f59e0b',
    favoriteGames: '',
    profileBadge: '',
    socialLink: '',
    createdAt: null,
    badges: [],
    awardedBadges: [],
    isAdmin: false,
  });
  const [playingGame, setPlayingGame] = useState('');
  const [desktopUpdate, setDesktopUpdate] = useState(null);
  const playingGameRef = useRef('');
  playingGameRef.current = playingGame;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.bunkerDesktop) return undefined;
    let active = true;
    if (typeof window.bunkerDesktop.getPlayingGame === 'function') {
      window.bunkerDesktop
        .getPlayingGame()
        .then((name) => {
          if (active && typeof name === 'string') setPlayingGame(name);
        })
        .catch(() => {});
    }
    if (typeof window.bunkerDesktop.getDesktopUpdateStatus === 'function') {
      window.bunkerDesktop
        .getDesktopUpdateStatus()
        .then((st) => {
          if (active && st && typeof st === 'object') setDesktopUpdate(st);
        })
        .catch(() => {});
    }
    const unsubGame =
      typeof window.bunkerDesktop.onPlayingGame === 'function'
        ? window.bunkerDesktop.onPlayingGame((name) => {
            if (active) setPlayingGame(typeof name === 'string' ? name : '');
          })
        : null;
    const unsubUpd =
      typeof window.bunkerDesktop.onDesktopUpdateStatus === 'function'
        ? window.bunkerDesktop.onDesktopUpdateStatus((st) => {
            if (active && st && typeof st === 'object') setDesktopUpdate(st);
          })
        : null;
    return () => {
      active = false;
      if (typeof unsubGame === 'function') unsubGame();
      if (typeof unsubUpd === 'function') unsubUpd();
    };
  }, []);

  // Persistent Supabase state
  const [rooms, setRooms] = useState([]);
  const [activeRoomId, setActiveRoomId] = useState(null);
  const [channels, setChannels] = useState([]);
  const [activeTextChannelId, setActiveTextChannelId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reactions, setReactions] = useState([]); // { message_id, user_id, emoji }
  const [scores, setScores] = useState([]);
  const [roomMembers, setRoomMembers] = useState([]);
  const [roomRoles, setRoomRoles] = useState([]);
  const [roomBans, setRoomBans] = useState([]);
  const [unreadChannelRooms, setUnreadChannelRooms] = useState(() => new Map()); // channelId -> roomId
  const [unreadMentions, setUnreadMentions] = useState(() => new Map()); // channelId -> { count, roomId }

  // Right-click / ⋮ User Context Menu & Left-click Discord-style Profile Popout
  const [contextMenu, setContextMenu] = useState(null); // { x, y, target }
  const [profilePopout, setProfilePopout] = useState(null); // { x, y, preferSide, anchorLeft, anchorRight, target }

  // Direct Messages (DM) & Friends state
  const [dmMode, setDmMode] = useState(false);
  const [dmContacts, setDmContacts] = useState([]);
  const [friendships, setFriendships] = useState([]);
  const [addFriendInput, setAddFriendInput] = useState('');
  const [addFriendBusy, setAddFriendBusy] = useState(false);
  const [activeDmUserId, setActiveDmUserId] = useState(null);
  const [unreadDmSenders, setUnreadDmSenders] = useState(() => new Map()); // senderId -> unread count

  // Navigation & Modals
  const [mainView, setMainView] = useState('chat'); // 'chat' | 'voice' | 'games'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileMembersOpen, setMobileMembersOpen] = useState(false);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [joinRoomOpen, setJoinRoomOpen] = useState(false);
  const [pendingInviteCode, setPendingInviteCode] = useState('');
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [createChannelDefaultType, setCreateChannelDefaultType] = useState('text');
  const [editingChannel, setEditingChannel] = useState(null);
  const [draggingVoiceMember, setDraggingVoiceMember] = useState(null);
  const [voiceDropTargetId, setVoiceDropTargetId] = useState(null);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileModalTab, setProfileModalTab] = useState('profile');
  const [roomSettingsOpen, setRoomSettingsOpen] = useState(false);
  const [roomSettingsTab, setRoomSettingsTab] = useState('general');
  const [roleModalMember, setRoleModalMember] = useState(null);
  const [badgeModalMember, setBadgeModalMember] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [createEventOpen, setCreateEventOpen] = useState(false);
  const [channelHasActiveEvent, setChannelHasActiveEvent] = useState(false);
  const [pwaInstallPrompt, setPwaInstallPrompt] = useState(null);
  const [isStandaloneApp, setIsStandaloneApp] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true ||
      navigator.userAgent.includes('BunkerDesktop') ||
      navigator.userAgent.includes('BunkerAndroid')
    );
  });
  const isIosBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return isIos && !isStandaloneApp;
  }, [isStandaloneApp]);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setPwaInstallPrompt(e);
    };
    const onInstalled = () => {
      setPwaInstallPrompt(null);
      setIsStandaloneApp(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Live Version & Auto Update Checker (/api/version)
  const [versionInfo, setVersionInfo] = useState(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const initialBuildIdRef = useRef(null);

  const checkForUpdates = useCallback(async () => {
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return { ok: false, hasUpdate: false };
      const data = await res.json();
      setVersionInfo(data);
      // If desktop .exe has a newer build on server, trigger desktop self-updater immediately instead of waiting 30 min
      const curDeskBuild = Number(window.bunkerDesktop?.desktopBuild || 0);
      if (data?.desktopBuild && curDeskBuild > 0 && Number(data.desktopBuild) > curDeskBuild) {
        window.bunkerDesktop?.checkDesktopUpdate?.().catch(() => {});
      }
      if (!initialBuildIdRef.current) {
        initialBuildIdRef.current = data.buildId;
        return { ok: true, hasUpdate: false, data };
      }
      const hasUpdate = Boolean(data.buildId && data.buildId !== initialBuildIdRef.current);
      if (hasUpdate) setUpdateAvailable(true);
      return { ok: true, hasUpdate, data };
    } catch {
      return { ok: false, hasUpdate: false };
    }
  }, []);

  useEffect(() => {
    checkForUpdates();
    const timer = setInterval(checkForUpdates, 60 * 1000);
    const onFocus = () => checkForUpdates();
    const onVis = () => {
      if (document.visibilityState === 'visible') checkForUpdates();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [checkForUpdates]);

  // Chat UX: Reply, Edit, Pin drawer, Search, Typing
  const [chatInput, setChatInput] = useState('');
  const [mentionQuery, setMentionQuery] = useState(null); // { query, start, end } | null
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mediaPickerMode, setMediaPickerMode] = useState(null); // 'emoji' | 'gif' | null
  const [chatDragOver, setChatDragOver] = useState(false);
  const [activeEventChannelIds, setActiveEventChannelIds] = useState(() => new Set());
  const [replyingTo, setReplyingTo] = useState(null);
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [showPinned, setShowPinned] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typingUsers, setTypingUsers] = useState({}); // uid -> { displayName, expiresAt }
  const lastTypingSentRef = useRef(0);
  const chatInputRef = useRef(null);

  // Image Upload & Toasts
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef(null);
  const [toasts, setToasts] = useState([]);

  // Voice Settings, Theme & Push-to-Talk
  const [themeId, setThemeId] = useState(loadSavedTheme);
  const [voiceSettings, setVoiceSettings] = useState(loadSavedVoiceSettings);
  const [pttActive, setPttActive] = useState(false);

  useEffect(() => {
    applyTheme(themeId);
  }, [themeId]);

  // Real-time WebSocket & WebRTC state
  const wsRef = useRef(null);

  useEffect(() => {
    if (!user || !activeRoomId) return;
    if (wsRef.current && wsRef.current.readyState === 1) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'profile:update', playingGame: playingGame || '' }));
      } catch {}
    }
  }, [playingGame, user, activeRoomId]);
  const meshRef = useRef(null);
  const messagesEndRef = useRef(null);
  const messagesListRef = useRef(null);
  const shouldAutoScrollRef = useRef(true);

  const [myClientId, setMyClientId] = useState(null);
  const [presence, setPresence] = useState([]);
  const [activeVoiceChannelId, setActiveVoiceChannelId] = useState(null);
  const [activeVoiceRoomId, setActiveVoiceRoomId] = useState(null);
  const [activeVoiceMeta, setActiveVoiceMeta] = useState(null);
  const [voiceParticipants, setVoiceParticipants] = useState([]);
  const [muted, setMuted] = useState(false);
  const [serverMuted, setServerMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [speakingMap, setSpeakingMap] = useState(() => new Map());
  const [localScreenStream, setLocalScreenStream] = useState(null);
  const [localCameraStream, setLocalCameraStream] = useState(null);
  const [remoteScreens, setRemoteScreens] = useState(() => new Map());
  const [remoteCameras, setRemoteCameras] = useState(() => new Map());
  const [watchingStreams, setWatchingStreams] = useState(() => new Set());
  const [mutedScreenAudioPeers, setMutedScreenAudioPeers] = useState(() => new Set());
  const [screenVolumes, setScreenVolumes] = useState(() => new Map());
  const [peerVolumes, setPeerVolumes] = useState(() => new Map());

  // Mini-game live state
  const [drawGame, setDrawGame] = useState({
    active: false,
    drawerId: null,
    drawerName: '',
    word: null,
    hint: '',
    roundEndsAt: 0,
    strokes: [],
  });
  const [drawFeed, setDrawFeed] = useState([]);
  const [watchParty, setWatchParty] = useState({
    videoId: 'jfKfPfyJRdk',
    title: 'Lofi Beats — Ortak İzleme',
    playing: false,
    currentTime: 0,
    updatedAt: 0,
    updatedBy: '',
  });
  const [voiceMusic, setVoiceMusic] = useState(null);
  const [musicDrawerOpenSignal, setMusicDrawerOpenSignal] = useState(0);

  const lastToastRef = useRef({ text: '', at: 0, timer: null });

  const pushToast = useCallback((text) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    const now = Date.now();
    if (lastToastRef.current.text === clean && now - lastToastRef.current.at < 5000) {
      return;
    }
    if (lastToastRef.current.timer) {
      clearTimeout(lastToastRef.current.timer);
    }
    const id = `${now}_${Math.random()}`;
    lastToastRef.current.text = clean;
    lastToastRef.current.at = now;
    setToasts([{ id, text: clean }]);
    lastToastRef.current.timer = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2200);
  }, []);

  // OS / Desktop Notifications (Windows .exe + Web Browsers)
  const [desktopNotifsEnabled, setDesktopNotifsEnabled] = useState(() => {
    try {
      return localStorage.getItem('bunker_desktop_notifs') !== '0';
    } catch {
      return true;
    }
  });
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported'
  );
  const desktopNotifsEnabledRef = useRef(desktopNotifsEnabled);
  desktopNotifsEnabledRef.current = desktopNotifsEnabled;
  const lastDesktopNotifAtRef = useRef(0);
  const channelsRef = useRef(channels);
  channelsRef.current = channels;

  // Request browser notification permission politely on first user interaction after login
  useEffect(() => {
    if (!user || !desktopNotifsEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    setNotifPermission(window.Notification.permission);
    if (window.Notification.permission !== 'default') return;

    const askOnce = () => {
      window.removeEventListener('pointerdown', askOnce, true);
      window.removeEventListener('keydown', askOnce, true);
      try {
        window.Notification.requestPermission()
          .then((perm) => setNotifPermission(perm))
          .catch(() => {});
      } catch {}
    };
    window.addEventListener('pointerdown', askOnce, true);
    window.addEventListener('keydown', askOnce, true);
    return () => {
      window.removeEventListener('pointerdown', askOnce, true);
      window.removeEventListener('keydown', askOnce, true);
    };
  }, [user, desktopNotifsEnabled]);

  const showDesktopNotification = useCallback(({ title, body, tag = 'bunker-msg', onClick }) => {
    if (!desktopNotifsEnabledRef.current) return;
    if (profileRef.current?.statusMode === 'dnd') return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;

    const now = Date.now();
    if (now - lastDesktopNotifAtRef.current < 1200) return;
    lastDesktopNotifAtRef.current = now;

    try {
      const cleanBody = String(body || '').trim().slice(0, 140) || 'Yeni mesaj';
      const n = new window.Notification(String(title || 'Bunker'), {
        body: cleanBody,
        icon: '/icon-512.png?v=2',
        badge: '/favicon-64x64.png?v=2',
        tag,
        silent: Boolean(deafenedRef.current),
      });
      n.onclick = () => {
        try {
          window.focus();
          onClick?.();
          n.close();
        } catch {}
      };
    } catch {}
  }, []);

  const handleToggleDesktopNotifs = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      pushToast('Bu tarayıcı masaüstü bildirimlerini desteklemiyor.');
      return;
    }
    if (window.Notification.permission === 'denied') {
      setNotifPermission('denied');
      pushToast('🔕 Tarayıcı ayarlarından Bunker için bildirimlere izin vermelisin.');
      return;
    }
    if (!desktopNotifsEnabled || window.Notification.permission === 'default') {
      let perm = window.Notification.permission;
      if (perm === 'default') {
        try {
          perm = await window.Notification.requestPermission();
        } catch {}
      }
      setNotifPermission(perm);
      if (perm === 'granted') {
        setDesktopNotifsEnabled(true);
        try {
          localStorage.setItem('bunker_desktop_notifs', '1');
        } catch {}
        pushToast('🔔 Bilgisayar bildirimleri açıldı!');
        try {
          new window.Notification('🔔 Bunker Bildirimleri Açık', {
            body: 'Yeni mesaj ve DM geldiğinde bilgisayarından bildirim alacaksın.',
            icon: '/icon-512.png?v=2',
            tag: 'bunker-notif-test',
          });
        } catch {}
      } else {
        pushToast('Bildirim izni verilmedi.');
      }
      return;
    }
    setDesktopNotifsEnabled(false);
    try {
      localStorage.setItem('bunker_desktop_notifs', '0');
    } catch {}
    pushToast('🔕 Bilgisayar bildirimleri kapatıldı.');
  }, [desktopNotifsEnabled, pushToast]);

  // Expire stale typing indicators
  useEffect(() => {
    const iv = setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => {
        let changed = false;
        const next = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.expiresAt > now) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, []);

  // Read ?join=CODE query parameter on first mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('join');
    if (code && /^[A-Za-z0-9]{6,10}$/.test(code.trim())) {
      setPendingInviteCode(code.trim().toUpperCase());
      setJoinRoomOpen(true);
    }
  }, []);

  // Load user profile
  const loadProfile = useCallback(async (u) => {
    if (!u) return;
    const derivedUsername = emailToUsername(u.email);
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', u.id)
      .maybeSingle();

    if (error) return;

    if (data) {
      setProfile({
        username: data.username || derivedUsername || '',
        displayName: data.display_name || derivedUsername || 'Oyuncu',
        statusText: data.status_text || "Bunker'da hazır",
        statusMode: data.status_mode || 'online',
        avatarColor: data.avatar_color || '#5865f2',
        avatarUrl: data.avatar_url || null,
        bio: data.bio || '',
        bannerColor: data.banner_color || '#f59e0b',
        bannerUrl: data.banner_url || null,
        accentColor: data.accent_color || '#f59e0b',
        favoriteGames: data.favorite_games || '',
        profileBadge: data.profile_badge || '',
        socialLink: data.social_link || '',
        createdAt: data.created_at || u.created_at || null,
        badges: Array.isArray(data.badges) ? data.badges : [],
        awardedBadges: Array.isArray(data.awarded_badges) ? data.awarded_badges : [],
        isAdmin: Boolean(data.is_admin || isAdminUser(u)),
      });
    } else {
      const displayName = (u.user_metadata?.display_name || derivedUsername || 'Oyuncu').slice(0, 32);
      const fallback = {
        id: u.id,
        username: derivedUsername || null,
        display_name: displayName,
        status_text: "Bunker'da hazır",
        status_mode: 'online',
        avatar_color: '#5865f2',
      };
      await supabase.from('profiles').insert(fallback);
      setProfile({
        username: derivedUsername || '',
        displayName,
        statusText: "Bunker'da hazır",
        statusMode: 'online',
        avatarColor: '#5865f2',
        avatarUrl: null,
        bio: '',
        bannerColor: '#f59e0b',
        bannerUrl: null,
        accentColor: '#f59e0b',
        favoriteGames: '',
        profileBadge: '',
        socialLink: '',
        createdAt: u.created_at || null,
        badges: [],
        awardedBadges: [],
        isAdmin: isAdminUser(u),
      });
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const handleSession = async (nextSession) => {
      const nextUser = nextSession?.user || null;
      if (nextUser && !isAllowedUser(nextUser)) {
        await signOutUser();
        setSession(null);
        setAuthReady(true);
        setAuthHint('Google ile giriş yalnızca yönetici içindir. Lütfen kullanıcı adı ve şifre ile normal hesap oluştur.');
        return;
      }

      setSession(nextSession || null);
      setAuthReady(true);
      if (!nextUser) {
        setRooms([]);
        setActiveRoomId(null);
        setChannels([]);
        setMessages([]);
        setReactions([]);
        setScores([]);
        setRoomMembers([]);
        setDmContacts([]);
        setPresence([]);
        setActiveVoiceChannelId(null);
        meshRef.current?.leave();
        wsRef.current?.close();
        return;
      }
      setAuthHint('');
      loadProfile(nextUser);
    };

    supabase.auth.getSession().then(({ data }) => handleSession(data.session));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      handleSession(nextSession);
    });

    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  // Fetch rooms & DM contacts
  const fetchRooms = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('rooms')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) return;
    const list = (data || []).map(mapRoom);
    setRooms(list);
    setActiveRoomId((prev) => {
      if (prev && list.some((r) => r.id === prev)) return prev;
      return list[0]?.id || null;
    });
  }, [user]);

  const fetchDmContacts = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase.rpc('get_friendships');
    if (!error && Array.isArray(data)) {
      setFriendships(data);
      setDmContacts(data.filter((f) => f.status === 'accepted'));
      return;
    }
    const fallback = await supabase.rpc('get_dm_contacts');
    if (!fallback.error && Array.isArray(fallback.data)) {
      setDmContacts(fallback.data);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    fetchRooms();
    fetchDmContacts();

    const ch = supabase
      .channel(`user-rooms-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_members', filter: `user_id=eq.${user.id}` },
        () => {
          fetchRooms();
          fetchDmContacts();
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, () => fetchRooms())
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        (payload) => {
          const row = payload.new || payload.old;
          if (!row) return;
          if (row.requester_id !== user.id && row.addressee_id !== user.id) return;
          fetchDmContacts();
          if (payload.eventType === 'INSERT' && row.addressee_id === user.id && row.status === 'pending') {
            if (!deafenedRef.current) playSoundEffect('ping', 0.35);
            pushToast('👋 Yeni bir arkadaşlık isteğin var! (Sol üstteki DM sekmesinden görebilirsin)');
            showDesktopNotification({
              title: '👋 Yeni Arkadaşlık İsteği',
              body: 'Bunker üzerinde yeni bir arkadaşlık isteğin var!',
              tag: `bunker-friend-${row.id || Date.now()}`,
              onClick: () => {
                setDmMode(true);
                fetchDmContacts();
              },
            });
          } else if (
            payload.eventType === 'UPDATE' &&
            row.status === 'accepted' &&
            row.requester_id === user.id
          ) {
            if (!deafenedRef.current) playSoundEffect('ping', 0.3);
            pushToast('🤝 Arkadaşlık isteğin kabul edildi! Artık özel mesaj atabilirsin.');
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `receiver_id=eq.${user.id}` },
        (payload) => {
          const row = payload.new;
          fetchDmContacts();
          if (!deafenedRef.current) playSoundEffect('ping', 0.35);
          const viewingThisDm = dmModeRef.current && activeDmUserIdRef.current === row?.sender_id;
          if (!viewingThisDm) {
            if (row?.sender_id) {
              setUnreadDmSenders((prev) => {
                const next = new Map(prev);
                next.set(row.sender_id, (next.get(row.sender_id) || 0) + 1);
                return next;
              });
            }
            pushToast(`💬 ${row?.sender_name || 'Yeni'} özel mesaj gönderdi`);
          }
          const isBg = typeof document !== 'undefined' && (document.hidden || !document.hasFocus());
          if (isBg || !viewingThisDm) {
            showDesktopNotification({
              title: `💬 ${row?.sender_name || 'Özel Mesaj'} (DM)`,
              body: row?.content || (row?.attachment_url ? '📷 Görsel gönderdi' : 'Yeni özel mesaj'),
              tag: `bunker-dm-${row?.sender_id || 'dm'}`,
              onClick: () => {
                if (row?.sender_id) {
                  setDmMode(true);
                  setActiveDmUserId(row.sender_id);
                  fetchDmContacts();
                }
              },
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, fetchRooms, fetchDmContacts, pushToast, showDesktopNotification]);

  const dmModeRef = useRef(dmMode);
  dmModeRef.current = dmMode;

  useEffect(() => {
    if (dmMode && activeDmUserId) {
      setUnreadDmSenders((prev) => {
        if (!prev.has(activeDmUserId)) return prev;
        const next = new Map(prev);
        next.delete(activeDmUserId);
        return next;
      });
    }
  }, [dmMode, activeDmUserId]);
  const activeDmUserIdRef = useRef(activeDmUserId);
  activeDmUserIdRef.current = activeDmUserId;
  const activeTextChannelIdRef = useRef(activeTextChannelId);
  activeTextChannelIdRef.current = activeTextChannelId;
  const mainViewRef = useRef(mainView);
  mainViewRef.current = mainView;
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const readChannelLastReadMap = useCallback(() => {
    try {
      const raw = localStorage.getItem('bunker_channel_read_v1');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }, []);

  const saveChannelLastRead = useCallback(
    (channelId, iso) => {
      if (!channelId) return;
      try {
        const map = readChannelLastReadMap();
        map[channelId] = iso || new Date().toISOString();
        localStorage.setItem('bunker_channel_read_v1', JSON.stringify(map));
      } catch {}
    },
    [readChannelLastReadMap]
  );

  // Fetch & subscribe to channels + game_scores + room_members + room_roles + reactions for activeRoomId
  const fetchRoomDetails = useCallback(async () => {
    if (!user || !activeRoomId) {
      setChannels([]);
      setScores([]);
      setRoomMembers([]);
      setRoomRoles([]);
      setReactions([]);
      setServerMuted(false);
      return;
    }
    const [chRes, scRes, memRes, rolesRes, rxRes, recentMsgRes] = await Promise.all([
      supabase.from('channels').select('*').eq('room_id', activeRoomId).order('created_at', { ascending: true }),
      supabase.from('game_scores').select('*').eq('room_id', activeRoomId).order('points', { ascending: false }).limit(20),
      supabase.rpc('get_room_members', { p_room_id: activeRoomId }),
      supabase
        .from('room_roles')
        .select('*')
        .eq('room_id', activeRoomId)
        .order('position', { ascending: false })
        .order('created_at', { ascending: true }),
      supabase.from('message_reactions').select('message_id, user_id, emoji').eq('room_id', activeRoomId),
      supabase
        .from('messages')
        .select('id, channel_id, author_id, content, created_at')
        .eq('room_id', activeRoomId)
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

    if (!chRes.error) {
      const list = (chRes.data || []).map(mapChannel);
      setChannels(list);
      const textChs = list.filter((c) => c.type === 'text');
      const nextActiveTextId =
        activeTextChannelIdRef.current && textChs.some((c) => c.id === activeTextChannelIdRef.current)
          ? activeTextChannelIdRef.current
          : textChs[0]?.id || null;
      setActiveTextChannelId((prev) => {
        if (prev && textChs.some((c) => c.id === prev)) return prev;
        return textChs[0]?.id || null;
      });

      // Hydrate unread white dots & red mention badges for non-active text channels in this room
      if (!recentMsgRes.error && Array.isArray(recentMsgRes.data)) {
        const readMap = readChannelLastReadMap();
        const nowIso = new Date().toISOString();
        let readMapChanged = false;
        const unreadFound = new Set();
        const mentionFound = new Map();

        for (const ch of textChs) {
          if (!readMap[ch.id]) {
            readMap[ch.id] = nowIso;
            readMapChanged = true;
          }
        }
        if (readMapChanged) {
          try {
            localStorage.setItem('bunker_channel_read_v1', JSON.stringify(readMap));
          } catch {}
        }

        for (const msg of recentMsgRes.data) {
          if (!msg?.channel_id || msg.author_id === user.id) continue;
          const viewingThis =
            !dmModeRef.current &&
            mainViewRef.current === 'chat' &&
            msg.channel_id === nextActiveTextId;
          if (viewingThis) continue;
          const lastRead = readMap[msg.channel_id];
          if (lastRead && msg.created_at && msg.created_at > lastRead) {
            unreadFound.add(msg.channel_id);
            if (messageMentionsUser(msg.content, profileRef.current)) {
              mentionFound.set(msg.channel_id, (mentionFound.get(msg.channel_id) || 0) + 1);
            }
          }
        }

        if (unreadFound.size > 0) {
          setUnreadChannelRooms((prev) => {
            const next = new Map(prev);
            for (const chId of unreadFound) next.set(chId, activeRoomId);
            return next;
          });
        }
        if (mentionFound.size > 0) {
          setUnreadMentions((prev) => {
            const next = new Map(prev);
            for (const [chId, cnt] of mentionFound.entries()) {
              const existing = next.get(chId)?.count || 0;
              next.set(chId, { count: Math.max(existing, cnt), roomId: activeRoomId });
            }
            return next;
          });
        }
      }
    }
    if (!scRes.error) {
      setScores((scRes.data || []).map(mapScore));
    }
    if (!memRes.error && Array.isArray(memRes.data)) {
      setRoomMembers(memRes.data);
      const me = memRes.data.find((m) => m.user_id === user.id);
      if (me) {
        const isM = Boolean(me.is_muted);
        setServerMuted(isM);
        if (isM) {
          setMuted(true);
          meshRef.current?.setMuted(true);
        }
      }
    }
    if (!rolesRes.error && Array.isArray(rolesRes.data)) {
      setRoomRoles(rolesRes.data);
    }
    if (!rxRes.error && Array.isArray(rxRes.data)) {
      setReactions(rxRes.data);
    }
  }, [user, activeRoomId, readChannelLastReadMap]);

  const fetchActiveRoomEvents = useCallback(async (roomIdToFetch) => {
    if (!roomIdToFetch) {
      setActiveEventChannelIds(new Set());
      return;
    }
    const { data, error } = await supabase
      .from('events')
      .select('channel_id')
      .eq('room_id', roomIdToFetch)
      .eq('is_active', true);
    if (!error && Array.isArray(data)) {
      setActiveEventChannelIds(new Set(data.map((r) => r.channel_id).filter(Boolean)));
    }
  }, []);

  // Global realtime listener for messages across ALL joined Bunker rooms (white unread dots + red @everyone/@here/@user badges)
  useEffect(() => {
    if (!user) {
      setUnreadChannelRooms(new Map());
      setUnreadMentions(new Map());
      return;
    }
    const globalMsgCh = supabase
      .channel(`global-room-messages-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const row = payload.new;
        if (!row || !row.room_id || !row.channel_id) return;
        const isJoinedRoom = (roomsRef.current || []).some((r) => r.id === row.room_id);
        if (!isJoinedRoom) return;

        const isOther = row.author_id !== user.id;
        if (!isOther) return;

        const viewingThisChannel =
          !dmModeRef.current &&
          mainViewRef.current === 'chat' &&
          row.room_id === activeRoomIdRef.current &&
          row.channel_id === activeTextChannelIdRef.current;

        const isMention = messageMentionsUser(row.content, profileRef.current);

        if (viewingThisChannel) {
          saveChannelLastRead(row.channel_id, row.created_at || new Date().toISOString());
        } else {
          setUnreadChannelRooms((prev) => {
            if (prev.get(row.channel_id) === row.room_id) return prev;
            const next = new Map(prev);
            next.set(row.channel_id, row.room_id);
            return next;
          });
          if (isMention) {
            setUnreadMentions((prev) => {
              const next = new Map(prev);
              const cur = next.get(row.channel_id);
              next.set(row.channel_id, { count: (cur?.count || 0) + 1, roomId: row.room_id });
              return next;
            });
          }
        }

        const isBg = typeof document !== 'undefined' && (document.hidden || !document.hasFocus());
        if (isMention) {
          if (!deafenedRef.current) playSoundEffect('ping', 0.45);
          const lowerText = (row.content || '').toLocaleLowerCase('tr-TR');
          const isMassMention =
            lowerText.includes('@everyone') || lowerText.includes('@here') || lowerText.includes('@herkes');
          pushToast(
            isMassMention
              ? `🔔 ${row.author_name} herkesten bahsetti!`
              : `🔔 ${row.author_name} senden bahsetti!`
          );
        }
        if (isBg || !viewingThisChannel || isMention) {
          const chObj =
            row.room_id === activeRoomIdRef.current
              ? (channelsRef.current || []).find((c) => c.id === row.channel_id)
              : null;
          const roomObj = (roomsRef.current || []).find((r) => r.id === row.room_id);
          const chLabel = chObj?.name ? `#${chObj.name}` : roomObj?.name || 'Sohbet';
          showDesktopNotification({
            title: isMention ? `🔔 ${row.author_name} (${chLabel})` : `${row.author_name} (${chLabel})`,
            body: row.content || (row.attachment_url ? '📷 Görsel gönderdi' : 'Yeni mesaj'),
            tag: `bunker-ch-${row.channel_id}`,
            onClick: () => {
              setDmMode(false);
              setActiveRoomId(row.room_id);
              setMainView('chat');
              setActiveTextChannelId(row.channel_id);
            },
          });
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(globalMsgCh);
    };
  }, [user, pushToast, showDesktopNotification, saveChannelLastRead]);

  useEffect(() => {
    if (!user || !activeRoomId) {
      setChannels([]);
      setScores([]);
      setRoomMembers([]);
      setRoomRoles([]);
      setReactions([]);
      setActiveEventChannelIds(new Set());
      setServerMuted(false);
      return;
    }
    fetchRoomDetails();
    fetchActiveRoomEvents(activeRoomId);

    const ch = supabase
      .channel(`room-meta-${activeRoomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channels', filter: `room_id=eq.${activeRoomId}` }, () => fetchRoomDetails())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `room_id=eq.${activeRoomId}` }, (payload) => {
        fetchActiveRoomEvents(activeRoomId);
        if (payload?.eventType === 'INSERT' && payload.new?.is_active && payload.new.created_by !== user.id) {
          const chObj = (channelsRef.current || []).find((c) => c.id === payload.new.channel_id);
          const chLabel = chObj?.name ? `#${chObj.name}` : 'Kanal';
          if (!deafenedRef.current) playSoundEffect('ping', 0.45);
          pushToast(`📊 ${chLabel} kanalında yeni etkinlik oylaması başladı!`);
          showDesktopNotification({
            title: `📊 Yeni Etkinlik (${chLabel})`,
            body: payload.new.title || 'Oylamaya katıl!',
            tag: `bunker-event-${payload.new.id}`,
          });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_scores', filter: `room_id=eq.${activeRoomId}` }, () => fetchRoomDetails())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${activeRoomId}` }, () => {
        fetchRoomDetails();
        fetchDmContacts();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_roles', filter: `room_id=eq.${activeRoomId}` }, () => fetchRoomDetails())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_member_roles', filter: `room_id=eq.${activeRoomId}` }, () => fetchRoomDetails())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions', filter: `room_id=eq.${activeRoomId}` }, async () => {
        const { data } = await supabase
          .from('message_reactions')
          .select('message_id, user_id, emoji')
          .eq('room_id', activeRoomId);
        if (Array.isArray(data)) setReactions(data);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, activeRoomId, fetchRoomDetails, fetchDmContacts, fetchActiveRoomEvents, pushToast, showDesktopNotification]);

  // Clear unread white dot & red mention badge when opening channel
  useEffect(() => {
    if (activeTextChannelId && !dmMode && mainView === 'chat') {
      saveChannelLastRead(activeTextChannelId);
      setUnreadChannelRooms((prev) => {
        if (!prev.has(activeTextChannelId)) return prev;
        const next = new Map(prev);
        next.delete(activeTextChannelId);
        return next;
      });
      setUnreadMentions((prev) => {
        if (!prev.has(activeTextChannelId)) return prev;
        const next = new Map(prev);
        next.delete(activeTextChannelId);
        return next;
      });
    }
  }, [activeTextChannelId, dmMode, mainView, saveChannelLastRead]);

  // Fetch & subscribe to messages for activeTextChannelId
  const fetchMessages = useCallback(async () => {
    if (!user || !activeRoomId || !activeTextChannelId) {
      setMessages([]);
      return;
    }
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('channel_id', activeTextChannelId)
      .order('created_at', { ascending: false })
      .limit(120);

    if (!error) {
      setMessages((data || []).map(mapMessage).reverse());
    }
  }, [user, activeRoomId, activeTextChannelId]);

  useEffect(() => {
    if (!user || !activeRoomId || !activeTextChannelId) {
      setMessages([]);
      return;
    }
    setReplyingTo(null);
    setEditingMsgId(null);
    setSearchQuery('');
    setShowPinned(false);
    fetchMessages();

    const ch = supabase
      .channel(`channel-msgs-${activeTextChannelId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeTextChannelId}` },
        (payload) => {
          const mapped = mapMessage(payload.new);
          setMessages((prev) => {
            if (prev.some((m) => m.id === mapped.id)) return prev;
            const optIdx = prev.findIndex(
              (m) => m.isPending && m.authorId === mapped.authorId && m.text === mapped.text
            );
            if (optIdx !== -1) {
              const next = prev.slice();
              next[optIdx] = mapped;
              return next;
            }
            return [...prev.slice(-119), mapped];
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeTextChannelId}` },
        (payload) => {
          const mapped = mapMessage(payload.new);
          setMessages((prev) => prev.map((m) => (m.id === mapped.id ? mapped : m)));
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeTextChannelId}` },
        (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== payload.old?.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, activeRoomId, activeTextChannelId, fetchMessages]);

  const scrollChatToBottom = useCallback((force = false) => {
    if (force) shouldAutoScrollRef.current = true;
    if (!force && !shouldAutoScrollRef.current) return;
    const snap = () => {
      const el = messagesListRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    };
    snap();
    requestAnimationFrame(snap);
    setTimeout(snap, 120);
  }, []);

  // Always snap to bottom when opening chat, switching channels/rooms, or returning from Voice/Games/DM
  useEffect(() => {
    if (!dmMode && mainView === 'chat' && !searchQuery) {
      scrollChatToBottom(true);
    }
  }, [activeRoomId, activeTextChannelId, mainView, dmMode, searchQuery, scrollChatToBottom]);

  // Keep pinned to bottom when new messages arrive or load
  const lastMsgId = messages.length > 0 ? messages[messages.length - 1]?.id : null;
  useEffect(() => {
    if (!dmMode && mainView === 'chat' && !searchQuery) {
      scrollChatToBottom(false);
    }
  }, [messages.length, lastMsgId, dmMode, mainView, searchQuery, scrollChatToBottom]);

  // Initialize WebRTC Mesh manager once
  useEffect(() => {
    const mesh = new VoiceMeshManager({
      sendSignal: (targetId, signal) => {
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(JSON.stringify({ type: 'rtc:signal', targetId, signal }));
        }
      },
      sendRelayState: (targetId, active) => {
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(JSON.stringify({ type: 'voice:relay-state', targetId, active }));
        }
      },
      sendRelayAudio: (targetId, data, sr) => {
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(JSON.stringify({ type: 'voice:relay-audio', targetId, data, sr }));
        }
      },
      onSpeakingChange: (map) => setSpeakingMap(map),
      onRemoteScreensChange: (map) => setRemoteScreens(map),
      onRemoteCamerasChange: (map) => setRemoteCameras(map),
      onLocalScreenChange: (stream) => {
        setLocalScreenStream(stream);
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(
            JSON.stringify({
              type: 'voice:state',
              screenSharing: Boolean(stream),
              screenStreamId: stream ? stream.id : null,
            })
          );
        }
      },
      onLocalCameraChange: (stream) => {
        setLocalCameraStream(stream);
        if (wsRef.current?.readyState === 1) {
          wsRef.current.send(
            JSON.stringify({
              type: 'voice:state',
              cameraOn: Boolean(stream),
              cameraStreamId: stream ? stream.id : null,
            })
          );
        }
      },
      onWatchingStreamsChange: (set) => setWatchingStreams(set),
      onStatusMessage: (msg) => pushToast(msg),
    });
    mesh.applyVoiceSettings(voiceSettings);
    mesh.loadIceServers();
    meshRef.current = mesh;
    return () => mesh.leave();
  }, [pushToast]);

  // Push-to-Talk keyboard listener when enabled and in voice channel
  useEffect(() => {
    if (!activeVoiceChannelId || !voiceSettings.pttEnabled || serverMuted) {
      setPttActive(false);
      return;
    }

    // Start muted in PTT mode until key held
    setMuted(true);
    meshRef.current?.setMuted(true);
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'voice:state', muted: true }));
    }

    const isTypingField = (el) => {
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };

    const onKeyDown = (e) => {
      if (e.code !== voiceSettings.pttKey || e.repeat || isTypingField(document.activeElement)) return;
      if (voiceSettings.pttKey === 'Space') e.preventDefault();
      setPttActive(true);
      setMuted(false);
      meshRef.current?.setMuted(false);
      if (wsRef.current?.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'voice:state', muted: false }));
      }
    };

    const onKeyUp = (e) => {
      if (e.code !== voiceSettings.pttKey) return;
      setPttActive(false);
      setMuted(true);
      meshRef.current?.setMuted(true);
      if (wsRef.current?.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'voice:state', muted: true }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeVoiceChannelId, voiceSettings.pttEnabled, voiceSettings.pttKey, serverMuted]);

  const toggleMuteRef = useRef(null);
  const toggleDeafenRef = useRef(null);

  // Global Mute, Deafen & Overlay Keyboard Shortcuts (in-app + Bunker Desktop globalShortcut)
  useEffect(() => {
    const muteKey = voiceSettings.muteShortcut ?? DEFAULT_VOICE_SETTINGS.muteShortcut;
    const deafenKey = voiceSettings.deafenShortcut ?? DEFAULT_VOICE_SETTINGS.deafenShortcut;
    const overlayKey = voiceSettings.overlayShortcut ?? DEFAULT_VOICE_SETTINGS.overlayShortcut;

    const isTypingField = (el) => {
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };

    const hasModifierOrFn = (sc) =>
      typeof sc === 'string' && (sc.includes('Ctrl+') || sc.includes('Alt+') || /^F\d{1,2}$/i.test(sc));

    const onKeyDown = (e) => {
      if (e.repeat || document.body.dataset.recordingShortcut === 'true') return;
      const typing = isTypingField(document.activeElement);

      if (muteKey && matchesShortcut(e, muteKey)) {
        if (typing && !hasModifierOrFn(muteKey)) return;
        e.preventDefault();
        toggleMuteRef.current?.();
        return;
      }
      if (deafenKey && matchesShortcut(e, deafenKey)) {
        if (typing && !hasModifierOrFn(deafenKey)) return;
        e.preventDefault();
        toggleDeafenRef.current?.();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    // Sync with Electron globalShortcut if running inside Bunker Desktop (works even inside fullscreen games!)
    let unsubDesktop = null;
    if (typeof window !== 'undefined' && window.bunkerDesktop?.setVoiceShortcuts) {
      window.bunkerDesktop.setVoiceShortcuts({
        mute: muteKey || '',
        deafen: deafenKey || '',
        overlay: overlayKey || '',
      });
      if (typeof window.bunkerDesktop.onVoiceShortcut === 'function') {
        unsubDesktop = window.bunkerDesktop.onVoiceShortcut((action) => {
          if (document.body.dataset.recordingShortcut === 'true') return;
          if (action === 'mute') toggleMuteRef.current?.();
          else if (action === 'deafen') toggleDeafenRef.current?.();
        });
      }
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (typeof unsubDesktop === 'function') unsubDesktop();
    };
  }, [voiceSettings.muteShortcut, voiceSettings.deafenShortcut, voiceSettings.overlayShortcut]);

  const myClientIdRef = useRef(myClientId);
  myClientIdRef.current = myClientId;
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const activeRoomIdRef = useRef(activeRoomId);
  activeRoomIdRef.current = activeRoomId;
  const activeVoiceChannelIdRef = useRef(activeVoiceChannelId);
  activeVoiceChannelIdRef.current = activeVoiceChannelId;
  const activeVoiceRoomIdRef = useRef(activeVoiceRoomId);
  activeVoiceRoomIdRef.current = activeVoiceRoomId;
  const wsRoomIdRef = useRef(null);
  const voiceSfxRef = useRef(voiceSettings.voiceSfx || DEFAULT_VOICE_SFX);
  voiceSfxRef.current = voiceSettings.voiceSfx || DEFAULT_VOICE_SFX;
  const voiceSfxVolumeRef = useRef(Number(voiceSettings.voiceSfxVolume ?? 40));
  voiceSfxVolumeRef.current = Number(voiceSettings.voiceSfxVolume ?? 40);
  const getVoiceSfxGain = () => Math.max(0, Math.min(1, Number(voiceSfxVolumeRef.current ?? 40) / 100)) * 0.4;
  const accessTokenRef = useRef(session?.access_token || null);
  accessTokenRef.current = session?.access_token || null;

  const hasActiveRoom = Boolean(activeRoomId);

  // Persistent authenticated WebSocket per user (NEVER tears down on activeRoomId switch so voice stays connected!)
  useEffect(() => {
    if (!user?.id || !hasActiveRoom) return;

    let closedByCleanup = false;
    let reconnectTimer = null;
    let pingTimer = null;

    wsRoomIdRef.current = null;
    meshRef.current?.leave();
    activeVoiceChannelIdRef.current = null;
    activeVoiceRoomIdRef.current = null;
    setActiveVoiceChannelId(null);
    setActiveVoiceRoomId(null);
    setActiveVoiceMeta(null);
    setVoiceParticipants([]);
    setVoiceMusic(null);
    setPresence([]);
    setDrawFeed([]);
    setTypingUsers({});

    let welcomeTimer = null;
    let lastPongAt = Date.now();

    const stopPing = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (welcomeTimer) {
        clearTimeout(welcomeTimer);
        welcomeTimer = null;
      }
    };

    const getFreshToken = async (forceRefresh = false) => {
      if (forceRefresh) {
        try {
          const { data: refreshed } = await supabase.auth.refreshSession();
          if (refreshed?.session?.access_token) {
            accessTokenRef.current = refreshed.session.access_token;
            return refreshed.session.access_token;
          }
        } catch {}
      }
      const { data: latestSession } = await supabase.auth.getSession();
      const s = latestSession?.session;
      // If token is expiring within 45s, refresh proactively
      if (s?.expires_at && s.expires_at * 1000 - Date.now() < 45000) {
        try {
          const { data: refreshed } = await supabase.auth.refreshSession();
          if (refreshed?.session?.access_token) {
            accessTokenRef.current = refreshed.session.access_token;
            return refreshed.session.access_token;
          }
        } catch {}
      }
      return s?.access_token || accessTokenRef.current;
    };

    const connect = async (forceRefresh = false) => {
      if (closedByCleanup) return;
      stopPing();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      try {
        const token = await getFreshToken(forceRefresh);
        const targetRoom = activeRoomIdRef.current;
        if (!token || !targetRoom) {
          if (!closedByCleanup) reconnectTimer = setTimeout(() => connect(true), 2000);
          return;
        }
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
        wsRef.current = ws;

        ws.onopen = () => {
          lastPongAt = Date.now();
          checkForUpdates();
          ws.send(
            JSON.stringify({
              type: 'auth',
              token,
              roomId: activeRoomIdRef.current || targetRoom,
              displayName: profileRef.current.displayName,
              avatarColor: profileRef.current.avatarColor,
              avatarUrl: profileRef.current.avatarUrl || null,
              statusMode: profileRef.current.statusMode,
              statusText: profileRef.current.statusText,
              playingGame: playingGameRef.current || '',
            })
          );
          stopPing();
          // If server does not reply with 'welcome' within 8s, close & reconnect with refreshed token
          welcomeTimer = setTimeout(() => {
            welcomeTimer = null;
            if (ws.readyState === 1) {
              try {
                ws.close(4001, 'welcome_timeout');
              } catch {}
            }
          }, 8000);
          pingTimer = setInterval(() => {
            if (ws.readyState !== 1) return;
            if (Date.now() - lastPongAt > 35000) {
              try {
                ws.close(4001, 'pong_timeout');
              } catch {}
              return;
            }
            try {
              ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
            } catch {}
          }, 15000);
        };

        ws.onmessage = async (event) => {
          lastPongAt = Date.now();
          let data;
          try {
            data = JSON.parse(event.data);
          } catch {
            return;
          }

          switch (data.type) {
            case 'pong':
              break;
            case 'auth:required': {
              const fresh = await getFreshToken(true);
              if (fresh && activeRoomIdRef.current && ws.readyState === 1) {
                ws.send(
                  JSON.stringify({
                    type: 'auth',
                    token: fresh,
                    roomId: activeRoomIdRef.current,
                    displayName: profileRef.current.displayName,
                    avatarColor: profileRef.current.avatarColor,
                    avatarUrl: profileRef.current.avatarUrl || null,
                    statusMode: profileRef.current.statusMode,
                    statusText: profileRef.current.statusText,
                    playingGame: playingGameRef.current || '',
                  })
                );
              }
              break;
            }
            case 'welcome':
              if (welcomeTimer) {
                clearTimeout(welcomeTimer);
                welcomeTimer = null;
              }
              wsRoomIdRef.current = data.roomId || activeRoomIdRef.current;
              myClientIdRef.current = data.clientId;
              setMyClientId(data.clientId);
              setPresence(data.presence || []);
              if (!activeVoiceChannelIdRef.current) {
                meshRef.current?.updatePeerStreamRoles(data.presence || []);
              }
              if (typeof data.serverMuted === 'boolean') {
                setServerMuted(data.serverMuted);
                if (data.serverMuted && (!activeVoiceRoomIdRef.current || activeVoiceRoomIdRef.current === wsRoomIdRef.current)) {
                  setMuted(true);
                  meshRef.current?.setMuted(true);
                }
              }
              if (data.watchParty) setWatchParty(data.watchParty);
              if (data.drawGame) setDrawGame(data.drawGame);
              // If user already switched to a different room while connecting, sync now
              if (activeRoomIdRef.current && wsRoomIdRef.current !== activeRoomIdRef.current && ws.readyState === 1) {
                ws.send(
                  JSON.stringify({
                    type: 'room:switch',
                    roomId: activeRoomIdRef.current,
                    token: accessTokenRef.current || undefined,
                  })
                );
              }
              // Auto-rejoin active voice channel (even if it belongs to another Bunker room!) after brief WS reconnect
              if (activeVoiceChannelIdRef.current && ws.readyState === 1) {
                ws.send(
                  JSON.stringify({
                    type: 'voice:join',
                    roomId: activeVoiceRoomIdRef.current || activeRoomIdRef.current,
                    channelId: activeVoiceChannelIdRef.current,
                    rejoin: true,
                    muted: mutedRef.current,
                    deafened: deafenedRef.current,
                  })
                );
              }
              break;
            case 'room:switched':
              wsRoomIdRef.current = data.roomId || activeRoomIdRef.current;
              setPresence(data.presence || []);
              if (!activeVoiceChannelIdRef.current) {
                meshRef.current?.updatePeerStreamRoles(data.presence || []);
              }
              if (typeof data.serverMuted === 'boolean') {
                setServerMuted(data.serverMuted);
                if (data.serverMuted && (!activeVoiceRoomIdRef.current || activeVoiceRoomIdRef.current === wsRoomIdRef.current)) {
                  setMuted(true);
                  meshRef.current?.setMuted(true);
                }
              }
              if (data.watchParty) setWatchParty(data.watchParty);
              if (data.drawGame) setDrawGame(data.drawGame);
              break;
            case 'admin:muted': {
              const isM = Boolean(data.muted);
              const affectsCurrentView = !data.roomId || data.roomId === activeRoomIdRef.current;
              const affectsVoice = !data.roomId || data.roomId === activeVoiceRoomIdRef.current;
              if (affectsCurrentView) setServerMuted(isM);
              if (affectsVoice && isM) {
                setMuted(true);
                meshRef.current?.setMuted(true);
              }
              if (isM) {
                pushToast('🔇 Yönetici tarafından susturuldun.');
              } else {
                pushToast('🔊 Susturman yönetici tarafından kaldırıldı.');
              }
              if (affectsCurrentView) fetchRoomDetails();
              break;
            }
            case 'admin:kicked':
              if (!data.roomId || data.roomId === activeVoiceRoomIdRef.current) {
                meshRef.current?.leave();
                activeVoiceChannelIdRef.current = null;
                activeVoiceRoomIdRef.current = null;
                setActiveVoiceChannelId(null);
                setActiveVoiceRoomId(null);
                setActiveVoiceMeta(null);
                setVoiceParticipants([]);
                setVoiceMusic(null);
              }
              if (!data.roomId || data.roomId === activeRoomIdRef.current) {
                setActiveRoomId(null);
              }
              fetchRooms();
              pushToast('🚪 Yönetici tarafından bu odadan atıldın.');
              break;
            case 'admin:banned':
              if (!data.roomId || data.roomId === activeVoiceRoomIdRef.current) {
                meshRef.current?.leave();
                activeVoiceChannelIdRef.current = null;
                activeVoiceRoomIdRef.current = null;
                setActiveVoiceChannelId(null);
                setActiveVoiceRoomId(null);
                setActiveVoiceMeta(null);
                setVoiceParticipants([]);
                setVoiceMusic(null);
              }
              if (!data.roomId || data.roomId === activeRoomIdRef.current) {
                setActiveRoomId(null);
              }
              fetchRooms();
              pushToast('🚫 Yönetici tarafından bu odadan yasaklandın (ban).');
              break;
            case 'room:notice':
              if (data.text) pushToast(data.text);
              fetchRoomDetails();
              break;
            case 'bot:message':
              if (data.message && data.message.channelId === activeTextChannelIdRef.current) {
                setMessages((prev) =>
                  prev.some((m) => m.id === data.message.id) ? prev : [...prev.slice(-119), data.message]
                );
              }
              break;
            case 'presence':
              setPresence(data.presence || []);
              if (!activeVoiceRoomIdRef.current || activeVoiceRoomIdRef.current === wsRoomIdRef.current) {
                meshRef.current?.updatePeerStreamRoles(data.presence || []);
              }
              break;
            case 'voice:presence':
              if (data.channelId && data.channelId === activeVoiceChannelIdRef.current) {
                const list = Array.isArray(data.participants) ? data.participants : [];
                setVoiceParticipants(list);
                meshRef.current?.updatePeerStreamRoles(list);
              }
              break;
            case 'chat:typing':
              if (data.channelId === activeTextChannelIdRef.current && data.uid) {
                setTypingUsers((prev) => ({
                  ...prev,
                  [data.uid]: {
                    displayName: data.displayName || 'Biri',
                    expiresAt: Date.now() + 3500,
                  },
                }));
              }
              break;
            case 'voice:joined': {
              const joinedRoomId = data.roomId || activeRoomIdRef.current;
              activeVoiceRoomIdRef.current = joinedRoomId;
              setActiveVoiceRoomId(joinedRoomId);
              activeVoiceChannelIdRef.current = data.channelId;
              setActiveVoiceChannelId(data.channelId);
              if (Array.isArray(data.participants)) {
                setVoiceParticipants(data.participants);
                meshRef.current?.updatePeerStreamRoles(data.participants);
              }
              setVoiceMusic(data.music || null);
              if (data.rejoin) {
                await meshRef.current?.rejoin(myClientIdRef.current, data.peers || []);
              } else {
                setDmMode(false);
                setMainView('voice');
                if (!deafenedRef.current) playVoiceSfx('join', voiceSfxRef.current, getVoiceSfxGain());
                await meshRef.current?.join(myClientIdRef.current, data.peers || []);
              }
              break;
            }
            case 'voice:peer-joined':
              if (data.peer?.clientId) {
                meshRef.current?.ensureAudioContext();
                meshRef.current?.updatePeerStreamRoles([data.peer]);
                meshRef.current?.createPeer(data.peer.clientId, data.peer.uid || null);
                if (!data.rejoin) {
                  if (!deafenedRef.current) playVoiceSfx('join', voiceSfxRef.current, getVoiceSfxGain());
                  pushToast(`🔊 ${data.peer.displayName} sesli odaya katıldı`);
                }
              }
              break;
            case 'voice:peer-left':
              if (data.peerId) {
                meshRef.current?.removePeer(data.peerId);
                if (!deafenedRef.current) playVoiceSfx('leave', voiceSfxRef.current, getVoiceSfxGain());
              }
              break;
            case 'voice:force-move': {
              meshRef.current?.leave();
              const movedRoomId = data.roomId || activeVoiceRoomIdRef.current;
              activeVoiceRoomIdRef.current = movedRoomId;
              setActiveVoiceRoomId(movedRoomId);
              activeVoiceChannelIdRef.current = data.channelId || null;
              setActiveVoiceChannelId(data.channelId || null);
              if (Array.isArray(data.participants)) {
                setVoiceParticipants(data.participants);
                meshRef.current?.updatePeerStreamRoles(data.participants);
              }
              setVoiceMusic(data.music || null);
              if (!deafenedRef.current) playVoiceSfx('join', voiceSfxRef.current, getVoiceSfxGain());
              await meshRef.current?.join(myClientIdRef.current, data.peers || []);
              pushToast(`🔀 ${data.by || 'Yönetici'} seni başka bir ses kanalına taşıdı`);
              break;
            }
            case 'voice:force-disconnect':
              if (!deafenedRef.current) playVoiceSfx('leave', voiceSfxRef.current, getVoiceSfxGain());
              meshRef.current?.leave();
              activeVoiceChannelIdRef.current = null;
              activeVoiceRoomIdRef.current = null;
              setActiveVoiceChannelId(null);
              setActiveVoiceRoomId(null);
              setActiveVoiceMeta(null);
              setVoiceParticipants([]);
              setVoiceMusic(null);
              setMainView((prev) => (prev === 'voice' ? 'chat' : prev));
              pushToast(`🔇 ${data.by || 'Yönetici'} ses kanalından bağlantını kesti`);
              break;
            case 'music:state':
              setVoiceMusic(data.music || null);
              break;
            case 'rtc:signal':
              await meshRef.current?.handleSignal(data.fromId, data.signal);
              break;
            case 'voice:relay-state':
              meshRef.current?.handleRelayState(data.fromId, data.active);
              break;
            case 'voice:relay-audio':
              meshRef.current?.handleRelayAudio(data.fromId, data.data, data.sr);
              break;
            case 'soundboard:played': {
              if (!SOUNDBOARD_ENABLED) break;
              const s = SOUNDS.find((x) => x.id === data.soundId);
              if (!deafenedRef.current) {
                playSoundEffect(data.soundId, 0.7);
              }
              if (s) {
                pushToast(`${data.senderName} ${s.emoji} ${s.label} çaldı!`);
              }
              break;
            }
            case 'draw:players':
              setDrawGame((prev) => ({
                ...prev,
                players: Array.isArray(data.players) ? data.players : [],
              }));
              break;
            case 'draw:state':
              setDrawGame((prev) => ({
                active: data.active,
                drawerId: data.drawerId,
                drawerUid: data.drawerUid || null,
                drawerName: data.drawerName,
                word: data.word,
                hint: data.hint,
                roundEndsAt: data.roundEndsAt,
                strokes: data.strokes || [],
                players: Array.isArray(data.players) ? data.players : prev.players || [],
                roundScores: Array.isArray(data.roundScores) ? data.roundScores : [],
              }));
              break;
            case 'draw:stroke':
              setDrawGame((prev) => ({ ...prev, strokes: [...prev.strokes, data.stroke] }));
              break;
            case 'draw:strokes':
              setDrawGame((prev) => ({ ...prev, strokes: Array.isArray(data.strokes) ? data.strokes : [] }));
              break;
            case 'draw:clear':
              setDrawGame((prev) => ({ ...prev, strokes: [] }));
              break;
            case 'draw:guess':
              setDrawFeed((prev) => [...prev.slice(-60), { senderName: data.senderName, text: data.text }]);
              break;
            case 'draw:correct':
              if (!deafenedRef.current) playSoundEffect('victory', 0.55);
              if (Array.isArray(data.roundScores)) {
                setDrawGame((prev) => ({ ...prev, roundScores: data.roundScores }));
              }
              setDrawFeed((prev) => [
                ...prev.slice(-60),
                { kind: 'correct', text: `🎉 ${data.guesserName} doğru bildi! (+${data.points} puan)` },
              ]);
              break;
            case 'draw:notice':
              setDrawFeed((prev) => [...prev.slice(-60), { kind: 'notice', text: data.text }]);
              break;
            case 'watch:state':
              if (data.watchParty) setWatchParty(data.watchParty);
              break;
            case 'error':
              pushToast(data.message || 'Bağlantı hatası');
              break;
            default:
              break;
          }
        };

        ws.onclose = (ev) => {
          stopPing();
          wsRoomIdRef.current = null;
          if (!closedByCleanup && ev.code !== 4003) {
            const needRefresh = ev.code === 4001;
            reconnectTimer = setTimeout(() => connect(needRefresh), 1000);
          }
        };
      } catch {
        stopPing();
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(() => connect(true), 2000);
        }
      }
    };

    const handleOnline = () => {
      if (closedByCleanup) return;
      if (!wsRef.current || wsRef.current.readyState !== 1) {
        connect(true);
      }
    };
    window.addEventListener('online', handleOnline);

    connect(false);

    return () => {
      closedByCleanup = true;
      window.removeEventListener('online', handleOnline);
      stopPing();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      meshRef.current?.leave();
      wsRef.current?.close();
    };
  }, [user?.id, hasActiveRoom, pushToast]);

  // Switch viewed Bunker room over the existing WS WITHOUT dropping voice!
  useEffect(() => {
    if (!activeRoomId) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === 1 && wsRoomIdRef.current !== activeRoomId) {
      setPresence([]);
      setDrawFeed([]);
      setTypingUsers({});
      if (activeVoiceRoomIdRef.current && activeVoiceRoomIdRef.current !== activeRoomId) {
        setMainView((prev) => (prev === 'voice' ? 'chat' : prev));
      }
      ws.send(
        JSON.stringify({
          type: 'room:switch',
          roomId: activeRoomId,
          token: accessTokenRef.current || undefined,
        })
      );
    }
  }, [activeRoomId]);

  const activeRoom = useMemo(() => rooms.find((r) => r.id === activeRoomId) || null, [rooms, activeRoomId]);
  const roleById = useMemo(() => new Map(roomRoles.map((r) => [r.id, r])), [roomRoles]);
  const resolveMemberRoles = useCallback(
    (roleIds) => {
      if (!Array.isArray(roleIds) || roleIds.length === 0) return [];
      return roleIds
        .map((id) => roleById.get(id))
        .filter(Boolean)
        .sort((a, b) => (Number(b.position || 0) - Number(a.position || 0)));
    },
    [roleById]
  );
  const myRoomPerms = useMemo(() => {
    const isSiteAdmin = Boolean(profile.isAdmin);
    const isRoomOwner = Boolean(activeRoom && activeRoom.ownerId === user?.id);
    const baseAll = isSiteAdmin || isRoomOwner;
    const myRow = roomMembers.find((m) => m.user_id === user?.id);
    const myRoles = resolveMemberRoles(myRow?.role_ids);
    return {
      isSiteAdmin,
      isRoomOwner,
      myRoleIds: Array.isArray(myRow?.role_ids) ? myRow.role_ids : [],
      canEditGeneral: baseAll,
      manageChannels: baseAll || myRoles.some((r) => r.can_manage_channels),
      manageMessages: baseAll || myRoles.some((r) => r.can_manage_messages),
      manageRoles: baseAll || myRoles.some((r) => r.can_manage_roles),
      muteMembers: baseAll || myRoles.some((r) => r.can_mute_members),
      kickMembers: baseAll || myRoles.some((r) => r.can_kick_members),
    };
  }, [profile.isAdmin, activeRoom, user?.id, roomMembers, resolveMemberRoles]);
  const canManageRoom = myRoomPerms.canEditGeneral;
  const canMoveVoice = Boolean(myRoomPerms.muteMembers || myRoomPerms.kickMembers);
  const canViewChannel = useCallback(
    (ch) => {
      if (!ch) return false;
      if (ch.type === 'voice' && activeVoiceChannelId && ch.id === activeVoiceChannelId) return true;
      if (myRoomPerms.manageChannels) return true;
      if (!ch.isPrivate) return true;
      return (ch.allowedViewRoleIds || []).some((id) => myRoomPerms.myRoleIds.includes(id));
    },
    [myRoomPerms.manageChannels, myRoomPerms.myRoleIds, activeVoiceChannelId]
  );
  const canSendInChannel = useCallback(
    (ch) => {
      if (!ch) return false;
      if (myRoomPerms.manageChannels) return true;
      if (!canViewChannel(ch)) return false;
      if (!ch.allowedSendRoleIds || ch.allowedSendRoleIds.length === 0) return true;
      return ch.allowedSendRoleIds.some((id) => myRoomPerms.myRoleIds.includes(id));
    },
    [myRoomPerms.manageChannels, myRoomPerms.myRoleIds, canViewChannel]
  );
  const textChannels = useMemo(() => channels.filter((c) => c.type === 'text' && canViewChannel(c)), [channels, canViewChannel]);
  const voiceChannels = useMemo(() => channels.filter((c) => c.type === 'voice' && canViewChannel(c)), [channels, canViewChannel]);
  const activeTextChannel = useMemo(
    () => textChannels.find((c) => c.id === activeTextChannelId) || null,
    [textChannels, activeTextChannelId]
  );
  const canSendActiveText = useMemo(() => canSendInChannel(activeTextChannel), [canSendInChannel, activeTextChannel]);
  const activeVoiceChannel = useMemo(() => {
    if (!activeVoiceChannelId) return null;
    const inCurrent = voiceChannels.find((c) => c.id === activeVoiceChannelId);
    if (inCurrent) return inCurrent;
    return {
      id: activeVoiceChannelId,
      name: activeVoiceMeta?.channelName || 'Ses Kanalı',
      room_id: activeVoiceRoomId || activeVoiceMeta?.roomId || null,
      type: 'voice',
    };
  }, [voiceChannels, activeVoiceChannelId, activeVoiceMeta, activeVoiceRoomId]);

  const activeVoiceRoomName = useMemo(() => {
    if (!activeVoiceRoomId) return activeRoom?.name || '';
    const found = rooms.find((r) => r.id === activeVoiceRoomId);
    return found?.name || activeVoiceMeta?.roomName || activeRoom?.name || 'Bunker';
  }, [rooms, activeVoiceRoomId, activeVoiceMeta, activeRoom]);

  useEffect(() => {
    if (!activeVoiceChannelId) return;
    const ch = voiceChannels.find((c) => c.id === activeVoiceChannelId);
    const rm = rooms.find((r) => r.id === activeVoiceRoomId);
    if (!ch && !rm) return;
    setActiveVoiceMeta((prev) => {
      const nextChName = ch?.name || prev?.channelName || 'Ses Kanalı';
      const nextRoomName = rm?.name || prev?.roomName || 'Bunker';
      if (
        prev &&
        prev.channelId === activeVoiceChannelId &&
        prev.channelName === nextChName &&
        prev.roomId === activeVoiceRoomId &&
        prev.roomName === nextRoomName
      ) {
        return prev;
      }
      return {
        channelId: activeVoiceChannelId,
        channelName: nextChName,
        roomId: activeVoiceRoomId || prev?.roomId || null,
        roomName: nextRoomName,
      };
    });
  }, [activeVoiceChannelId, activeVoiceRoomId, voiceChannels, rooms]);

  const activeVoiceParticipants = useMemo(() => {
    if (!activeVoiceChannelId) return [];
    if (voiceParticipants.length > 0) return voiceParticipants;
    return presence.filter((p) => p.voiceChannelId && p.voiceChannelId === activeVoiceChannelId);
  }, [voiceParticipants, presence, activeVoiceChannelId]);

  // Sync live voice participants & speaking indicator to Bunker Desktop top-left HUD overlay
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.bunkerDesktop?.updateVoiceOverlay !== 'function') {
      return undefined;
    }
    const enabled = voiceSettings.overlayEnabled !== false;
    if (!activeVoiceChannelId || !enabled) {
      window.bunkerDesktop.updateVoiceOverlay({ visible: false, participants: [] });
      return undefined;
    }
    const items = activeVoiceParticipants.map((p) => ({
      id: p.clientId,
      name: p.displayName || p.name || 'Oyuncu',
      color: p.avatarColor || p.color || '#5865f2',
      avatarUrl: p.avatarUrl || null,
      speaking: Boolean(speakingMap.get(p.clientId)),
      muted: Boolean(p.muted || p.serverMuted || (p.clientId === myClientId && muted)),
      deafened: Boolean(p.deafened || (p.clientId === myClientId && deafened)),
    }));
    window.bunkerDesktop.updateVoiceOverlay({
      visible: true,
      onlySpeaking: Boolean(voiceSettings.overlayOnlySpeaking),
      channelName: activeVoiceChannel?.name || 'Ses Kanalı',
      participants: items,
    });
    return undefined;
  }, [
    activeVoiceChannelId,
    activeVoiceChannel?.name,
    activeVoiceParticipants,
    speakingMap,
    muted,
    deafened,
    myClientId,
    voiceSettings.overlayEnabled,
    voiceSettings.overlayOnlySpeaking,
  ]);
  const incomingFriendRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.direction === 'incoming'),
    [friendships]
  );
  const outgoingFriendRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.direction === 'outgoing'),
    [friendships]
  );
  const friendshipByUserId = useMemo(() => {
    const map = new Map();
    for (const f of friendships) {
      map.set(f.user_id, f.status === 'accepted' ? 'accepted' : f.direction);
    }
    return map;
  }, [friendships]);
  const getFriendshipStatus = useCallback(
    (uid) => (uid ? friendshipByUserId.get(uid) || 'none' : 'none'),
    [friendshipByUserId]
  );
  const activeDmContact = useMemo(
    () =>
      dmContacts.find((c) => c.user_id === activeDmUserId) ||
      friendships.find((f) => f.user_id === activeDmUserId) ||
      null,
    [dmContacts, friendships, activeDmUserId]
  );

  // Group reactions by message_id -> [{ emoji, count, mine }]
  const reactionsByMessage = useMemo(() => {
    const map = new Map();
    for (const r of reactions) {
      let arr = map.get(r.message_id);
      if (!arr) {
        arr = [];
        map.set(r.message_id, arr);
      }
      let bucket = arr.find((x) => x.emoji === r.emoji);
      if (!bucket) {
        bucket = { emoji: r.emoji, count: 0, mine: false };
        arr.push(bucket);
      }
      bucket.count += 1;
      if (user && r.user_id === user.id) bucket.mine = true;
    }
    return map;
  }, [reactions, user]);

  const pinnedMessages = useMemo(() => messages.filter((m) => m.isPinned), [messages]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return messages;
    return messages.filter(
      (m) =>
        (m.text || '').toLocaleLowerCase('tr-TR').includes(q) ||
        (m.authorName || '').toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [messages, searchQuery]);

  const typingNames = useMemo(
    () => Object.values(typingUsers).map((v) => v.displayName),
    [typingUsers]
  );

  function openAuthModal(mode = 'login') {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }

  function ensureSignedIn(mode = 'register') {
    if (user) return user;
    openAuthModal(mode);
    return null;
  }

  // Room CRUD
  async function handleCreateRoom({ name, icon, iconUrl }) {
    const u = ensureSignedIn();
    if (!u) return;
    const inviteCode = generateInviteCode();
    const { data, error } = await supabase
      .from('rooms')
      .insert({
        name,
        icon,
        icon_url: iconUrl || null,
        invite_code: inviteCode,
        owner_id: u.id,
      })
      .select('*')
      .single();

    if (error) {
      pushToast(`Oda oluşturulamadı: ${error.message}`);
      return;
    }
    await fetchRooms();
    setDmMode(false);
    setActiveRoomId(data.id);
    pushToast(`${icon} ${name} Bunker odası oluşturuldu! Bu odanın sahibi sensin 👑`);
  }

  async function handleUpdateRoom({ name, icon, iconUrl }) {
    if (!activeRoom) return;
    const { error } = await supabase
      .from('rooms')
      .update({ name, icon, icon_url: iconUrl ?? null })
      .eq('id', activeRoom.id);
    if (error) {
      pushToast(`Oda güncellenemedi: ${error.message}`);
      return;
    }
    await fetchRooms();
    pushToast('Oda ayarları kaydedildi');
  }

  async function handleRegenerateInvite() {
    if (!activeRoom) return;
    const nextCode = generateInviteCode();
    const { error } = await supabase.from('rooms').update({ invite_code: nextCode }).eq('id', activeRoom.id);
    if (error) {
      pushToast(`Davet kodu yenilenemedi: ${error.message}`);
      return;
    }
    await fetchRooms();
    pushToast(`🔄 Yeni davet kodu: ${nextCode}`);
  }

  async function handleDeleteRoom() {
    if (!activeRoom) return;
    const deletedRoomId = activeRoom.id;
    const { error } = await supabase.from('rooms').delete().eq('id', deletedRoomId);
    if (error) {
      pushToast(`Oda silinemedi: ${error.message}`);
      return;
    }
    if (activeVoiceRoomId === deletedRoomId) {
      handleLeaveVoice();
    }
    setActiveRoomId(null);
    await fetchRooms();
    pushToast('🗑️ Bunker odası silindi');
  }

  async function handleJoinRoom(inviteCode) {
    const u = ensureSignedIn('login');
    if (!u) throw new Error('Önce kullanıcı adı ve şifrenle giriş yapmalısın.');
    const { data, error } = await supabase.rpc('join_room_by_code', { p_invite_code: inviteCode });
    if (error) throw new Error(error.message || "Bunker'a katılınamadı.");
    await fetchRooms();
    setDmMode(false);
    setActiveRoomId(data.roomId);
    if (window.location.search.includes('join=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    pushToast(`🎉 ${data.name} Bunker odasına katıldın!`);
  }

  // Channel CRUD (Room Owner, Site Admin, or Role with manage_channels)
  async function handleCreateChannel({
    name,
    type,
    isPrivate = false,
    allowedViewRoleIds = [],
    allowedSendRoleIds = [],
  }) {
    const u = ensureSignedIn();
    if (!u || !activeRoomId) return;
    if (!myRoomPerms.manageChannels) {
      pushToast('Yeni kanal açmak için "Kanalları Yönet" yetkisine sahip olmalısın.');
      return;
    }
    const { error } = await supabase.from('channels').insert({
      room_id: activeRoomId,
      name,
      type,
      owner_id: u.id,
      is_private: Boolean(isPrivate),
      allowed_view_role_ids: isPrivate ? allowedViewRoleIds : [],
      allowed_send_role_ids: allowedSendRoleIds,
    });
    if (error) {
      pushToast(`Kanal oluşturulamadı: ${error.message}`);
      return;
    }
    await fetchRoomDetails();
    pushToast(`${isPrivate ? '🔒 ' : ''}${type === 'voice' ? '🔊' : '#'}${name} kanalı eklendi`);
  }

  async function handleUpdateChannel(channelId, { name, isPrivate, allowedViewRoleIds, allowedSendRoleIds }) {
    if (!user || !activeRoomId || !channelId) return;
    if (!myRoomPerms.manageChannels) {
      pushToast('Kanal izinlerini düzenlemek için "Kanalları Yönet" yetkisine sahip olmalısın.');
      return;
    }
    const { error } = await supabase
      .from('channels')
      .update({
        name: name.trim().slice(0, 40),
        is_private: Boolean(isPrivate),
        allowed_view_role_ids: isPrivate ? allowedViewRoleIds : [],
        allowed_send_role_ids: allowedSendRoleIds || [],
      })
      .eq('id', channelId);
    if (error) {
      pushToast(`Kanal güncellenemedi: ${error.message}`);
      return;
    }
    await fetchRoomDetails();
    pushToast(`🔒 ${name} kanal izinleri güncellendi`);
  }

  async function handleDeleteChannel(ch) {
    if (!user || !activeRoomId) return;
    if (!myRoomPerms.manageChannels) {
      pushToast('Kanal silmek için "Kanalları Yönet" yetkisine sahip olmalısın.');
      return;
    }
    const { error } = await supabase.from('channels').delete().eq('id', ch.id);
    if (error) {
      pushToast(`Kanal silinemedi: ${error.message}`);
      return;
    }
    await fetchRoomDetails();
    pushToast(`${ch.name} kanalı silindi`);
  }

  // Discord-style @mention autocomplete candidates & helpers
  const mentionCandidates = useMemo(() => {
    if (!mentionQuery) return [];
    const q = (mentionQuery.query || '').toLocaleLowerCase('tr-TR');
    const items = [];

    const everyoneMatches = !q || 'everyone'.includes(q) || 'herkes'.includes(q);
    if (everyoneMatches) {
      items.push({
        key: '__everyone__',
        isEveryone: true,
        displayName: 'everyone',
        handle: 'everyone',
        sub: 'Odadaki herkese kırmızı bildirim gönder',
        isOnline: true,
      });
    }

    const hereMatches = !q || 'here'.includes(q) || 'burada'.includes(q);
    if (hereMatches) {
      items.push({
        key: '__here__',
        isEveryone: true,
        displayName: 'here',
        handle: 'here',
        sub: 'Aktif kullanıcılara kırmızı bildirim gönder',
        isOnline: true,
      });
    }

    const onlineUids = new Set((presence || []).map((p) => p.uid).filter(Boolean));
    const memberList = (roomMembers || []).map((rm) => {
      const live = (presence || []).find((p) => p.uid === rm.user_id);
      const displayName = live?.displayName || rm.display_name || rm.username || 'Oyuncu';
      const rawUsername = rm.username || '';
      const handle = rawUsername || displayName.replace(/\s+/g, '');
      return {
        key: rm.user_id,
        uid: rm.user_id,
        displayName,
        username: rawUsername,
        handle,
        avatarUrl: live?.avatarUrl || rm.avatar_url || null,
        color: live?.avatarColor || rm.avatar_color || '#5865f2',
        isOnline: onlineUids.has(rm.user_id),
      };
    });

    memberList.sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, 'tr');
    });

    for (const m of memberList) {
      if (
        !q ||
        m.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
        m.username.toLocaleLowerCase('tr-TR').includes(q) ||
        m.handle.toLocaleLowerCase('tr-TR').includes(q)
      ) {
        items.push(m);
      }
      if (items.length >= 9) break;
    }
    return items;
  }, [mentionQuery, roomMembers, presence]);

  useEffect(() => {
    setMentionIndex(0);
  }, [mentionQuery?.query]);

  function updateMentionFromInput(value, cursorPos) {
    const pos = typeof cursorPos === 'number' ? cursorPos : value.length;
    const before = value.slice(0, pos);
    const m = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (m) {
      const query = m[1] || '';
      const start = pos - query.length - 1; // index of '@'
      setMentionQuery({ query, start, end: pos });
    } else {
      setMentionQuery(null);
    }
  }

  function insertMention(candidate) {
    if (!candidate || !mentionQuery) return;
    const before = chatInput.slice(0, mentionQuery.start);
    const after = chatInput.slice(mentionQuery.end);
    const inserted = `@${candidate.handle} `;
    const nextVal = `${before}${inserted}${after}`;
    const nextCursor = before.length + inserted.length;
    setChatInput(nextVal);
    setMentionQuery(null);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      const el = chatInputRef.current;
      if (el) {
        el.focus();
        try {
          el.setSelectionRange(nextCursor, nextCursor);
        } catch {}
      }
    });
  }

  // Chat Messaging: Send, Reply, Edit, Pin, React, Delete, Typing
  function handleComposerChange(val, cursorPos) {
    setChatInput(val);
    updateMentionFromInput(val, cursorPos);
    const now = Date.now();
    if (val.trim() && activeTextChannelId && wsRef.current?.readyState === 1 && now - lastTypingSentRef.current > 2000) {
      lastTypingSentRef.current = now;
      wsRef.current.send(JSON.stringify({ type: 'chat:typing', channelId: activeTextChannelId }));
    }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    setMentionQuery(null);
    setMediaPickerMode(null);
    const text = chatInput.trim();
    if (!text) return;
    const u = ensureSignedIn();
    if (!u || !activeRoomId || !activeTextChannelId) return;

    if (isDirectMediaUrl(text)) {
      setChatInput('');
      await handleSendGifUrl(text);
      return;
    }

    // Discord-style Bunker DJ music bot commands (!play, !çal, !skip, !pause, !devam, !stop, !loop)
    // Commands are ALSO posted visibly in the text channel, and Bunker DJ replies right below!
    let localBotNotice = null;
    if (text.startsWith('!')) {
      const lower = text.toLocaleLowerCase('tr-TR');
      const playMatch = text.match(/^!(?:play|p|çal|cal)\s+(.+)$/i);
      if (playMatch) {
        const arg = playMatch[1].trim();
        if (!activeVoiceChannelIdRef.current) {
          pushToast('🎵 Şarkı çalmak için önce bir ses kanalına katılmalısın.');
          localBotNotice = '🎵 Şarkı çalmak için önce bir ses kanalına katılmalısın!';
        } else {
          const ytIdMatch =
            arg.match(/^[a-zA-Z0-9_-]{11}$/)?.[0] ||
            arg.match(/[?&]v=([a-zA-Z0-9_-]{11})/)?.[1] ||
            arg.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/)?.[1] ||
            arg.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/)?.[1];
          if (ytIdMatch) {
            sendWs({
              type: 'music:play',
              videoId: ytIdMatch,
              title: 'YouTube Şarkısı',
              playNow: false,
              textChannelId: activeTextChannelId,
            });
          } else {
            sendWs({
              type: 'music:search-play',
              query: arg,
              playNow: false,
              textChannelId: activeTextChannelId,
            });
          }
        }
      } else if (/^!(?:skip|s|geç|gec|sonraki)$/.test(lower)) {
        sendWs({ type: 'music:skip', textChannelId: activeTextChannelId });
      } else if (/^!(?:pause|dur|durdur)$/.test(lower)) {
        sendWs({ type: 'music:toggle', playing: false, textChannelId: activeTextChannelId });
      } else if (/^!(?:resume|devam)$/.test(lower)) {
        sendWs({ type: 'music:toggle', playing: true, textChannelId: activeTextChannelId });
      } else if (/^!(?:stop|kapat|bitir)$/.test(lower)) {
        sendWs({ type: 'music:stop', textChannelId: activeTextChannelId });
      } else if (/^!(?:loop|tekrar)$/.test(lower)) {
        sendWs({ type: 'music:loop', textChannelId: activeTextChannelId });
      }
    }

    const replyRef = replyingTo;
    setChatInput('');
    setReplyingTo(null);

    const payload = {
      room_id: activeRoomId,
      channel_id: activeTextChannelId,
      author_id: u.uid || u.id,
      author_name: profile.displayName || 'Oyuncu',
      author_color: profile.avatarColor || '#5865f2',
      author_avatar_url: profile.avatarUrl || null,
      content: text.slice(0, 1000),
      ...(replyRef
        ? {
            reply_to_id: replyRef.id,
            reply_author: (replyRef.authorName || 'Oyuncu').slice(0, 40),
            reply_snippet: (replyRef.text || '📷 Görsel').slice(0, 140),
          }
        : {}),
    };

    const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticMsg = {
      ...mapMessage({
        ...payload,
        id: tempId,
        created_at: new Date().toISOString(),
      }),
      isPending: true,
    };
    setMessages((prev) => {
      const next = [...prev.slice(-119), optimisticMsg];
      if (localBotNotice) {
        next.push({
          id: `bot-local-${Date.now()}`,
          roomId: activeRoomId,
          channelId: activeTextChannelId,
          authorId: 'bunker-dj-bot',
          authorName: 'Bunker DJ',
          authorColor: '#c084fc',
          isBot: true,
          text: localBotNotice,
          createdAt: new Date().toISOString(),
        });
      }
      return next;
    });
    scrollChatToBottom(true);

    const { data, error } = await supabase.from('messages').insert(payload).select().single();
    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setChatInput((curr) => (curr ? curr : text));
      pushToast(`Mesaj gönderilemedi: ${error.message}`);
      return;
    }
    if (data) {
      const confirmed = mapMessage(data);
      setMessages((prev) => {
        if (prev.some((m) => m.id === confirmed.id)) {
          return prev.filter((m) => m.id !== tempId);
        }
        return prev.map((m) => (m.id === tempId ? confirmed : m));
      });
    }
  }

  async function handleSaveEdit(msgId) {
    const clean = editingText.trim().slice(0, 1000);
    if (!clean) return;
    const { error } = await supabase
      .from('messages')
      .update({ content: clean, edited_at: new Date().toISOString() })
      .eq('id', msgId);
    if (error) {
      pushToast(`Mesaj düzenlenemedi: ${error.message}`);
      return;
    }
    setEditingMsgId(null);
    setEditingText('');
  }

  async function handleTogglePin(msg) {
    const nextPinned = !msg.isPinned;
    const { error } = await supabase
      .from('messages')
      .update({ is_pinned: nextPinned })
      .eq('id', msg.id);
    if (error) {
      pushToast(`Sabitleme hatası: ${error.message}`);
      return;
    }
    pushToast(nextPinned ? '📌 Mesaj sabitlendi' : 'Sabitleme kaldırıldı');
  }

  async function handleToggleReaction(msgId, emoji) {
    if (!user || !activeRoomId) return;
    const existing = reactions.some(
      (r) => r.message_id === msgId && r.user_id === user.id && r.emoji === emoji
    );
    if (existing) {
      setReactions((prev) =>
        prev.filter((r) => !(r.message_id === msgId && r.user_id === user.id && r.emoji === emoji))
      );
      await supabase
        .from('message_reactions')
        .delete()
        .eq('message_id', msgId)
        .eq('user_id', user.id)
        .eq('emoji', emoji);
    } else {
      setReactions((prev) => [...prev, { message_id: msgId, user_id: user.id, emoji }]);
      await supabase.from('message_reactions').insert({
        message_id: msgId,
        room_id: activeRoomId,
        user_id: user.id,
        emoji,
      });
    }
  }

  async function uploadAndSendImageFile(file) {
    if (!file || !user || !activeRoomId || !activeTextChannelId) return;
    if (serverMuted || !canSendActiveText) {
      pushToast('🔒 Bu kanalda görsel paylaşma yetkin yok.');
      return;
    }
    setUploadingImage(true);
    try {
      const publicUrl = await uploadChatImage(activeRoomId, file);
      const caption = chatInput.trim().slice(0, 1000);
      setChatInput('');
      setMediaPickerMode(null);
      const { error } = await supabase.from('messages').insert({
        room_id: activeRoomId,
        channel_id: activeTextChannelId,
        author_id: user.id,
        author_name: profile.displayName || 'Oyuncu',
        author_color: profile.avatarColor || '#5865f2',
        author_avatar_url: profile.avatarUrl || null,
        content: caption,
        attachment_url: publicUrl,
      });
      if (error) throw new Error(error.message);
      pushToast(file.type === 'image/gif' ? '🎞️ GIF paylaşıldı!' : '📷 Görsel paylaşıldı!');
    } catch (err) {
      pushToast(err?.message || 'Görsel yüklenemedi.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadAndSendImageFile(file);
  }

  async function handleSendGifUrl(gifUrl) {
    const cleanUrl = String(gifUrl || '').trim().slice(0, 2048);
    if (!cleanUrl || !user || !activeRoomId || !activeTextChannelId) return;
    if (serverMuted || !canSendActiveText) {
      pushToast('🔒 Bu kanalda GIF gönderme yetkin yok.');
      return;
    }
    setMediaPickerMode(null);
    const { error } = await supabase.from('messages').insert({
      room_id: activeRoomId,
      channel_id: activeTextChannelId,
      author_id: user.id,
      author_name: profile.displayName || 'Oyuncu',
      author_color: profile.avatarColor || '#5865f2',
      author_avatar_url: profile.avatarUrl || null,
      content: '',
      attachment_url: cleanUrl,
    });
    if (error) {
      pushToast(`GIF gönderilemedi: ${error.message}`);
    }
  }

  function insertEmojiIntoChat(emoji) {
    const el = chatInputRef.current;
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : chatInput.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : chatInput.length;
    const nextVal = `${chatInput.slice(0, start)}${emoji}${chatInput.slice(end)}`;
    const nextPos = start + emoji.length;
    setChatInput(nextVal);
    requestAnimationFrame(() => {
      if (chatInputRef.current) {
        chatInputRef.current.focus();
        try {
          chatInputRef.current.setSelectionRange(nextPos, nextPos);
        } catch {}
      }
    });
  }

  function handleComposerPaste(e) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          uploadAndSendImageFile(file);
          return;
        }
      }
    }
  }

  async function handleSaveProfile(nextProfile) {
    const u = ensureSignedIn();
    if (!u) return;
    const { error } = await supabase
      .from('profiles')
      .update({
        display_name: nextProfile.displayName,
        status_text: nextProfile.statusText,
        status_mode: nextProfile.statusMode,
        avatar_color: nextProfile.avatarColor,
        avatar_url: nextProfile.avatarUrl ?? null,
        bio: nextProfile.bio ?? '',
        banner_color: nextProfile.bannerColor || '#f59e0b',
        banner_url: nextProfile.bannerUrl ?? null,
        accent_color: nextProfile.accentColor || '#f59e0b',
        favorite_games: nextProfile.favoriteGames ?? '',
        profile_badge: nextProfile.profileBadge ?? '',
        social_link: nextProfile.socialLink ?? '',
        badges: Array.isArray(nextProfile.badges) ? nextProfile.badges : [],
        updated_at: new Date().toISOString(),
      })
      .eq('id', u.id);

    if (error) {
      pushToast(`Profil güncellenemedi: ${error.message}`);
      return;
    }
    setProfile((prev) => ({ ...prev, ...nextProfile }));
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'profile:update', ...nextProfile }));
    }
    fetchRoomDetails();
    fetchDmContacts();
    pushToast('Profil, biyografi ve rozetlerin güncellendi ✨');
  }

  function handleSaveVoiceSettings(nextSettings) {
    setVoiceSettings((prev) => {
      const merged = { ...DEFAULT_VOICE_SETTINGS, ...prev, ...(nextSettings || {}) };
      try {
        localStorage.setItem('bunker_voice_settings', JSON.stringify(merged));
      } catch {}
      meshRef.current?.applyVoiceSettings(merged);
      return merged;
    });
  }

  const fetchRoomBans = useCallback(async () => {
    if (!profile.isAdmin || !activeRoomId) {
      setRoomBans([]);
      return;
    }
    const { data, error } = await supabase.rpc('get_room_bans', { p_room_id: activeRoomId });
    if (!error && Array.isArray(data)) {
      setRoomBans(data);
    }
  }, [profile.isAdmin, activeRoomId]);

  useEffect(() => {
    if (roomSettingsOpen && profile.isAdmin && activeRoomId) {
      fetchRoomBans();
    }
  }, [roomSettingsOpen, profile.isAdmin, activeRoomId, fetchRoomBans]);

  // Admin & Moderation Actions
  async function handleDeleteMessage(msg) {
    if (!user || !msg?.id) return;
    const { error } = await supabase.from('messages').delete().eq('id', msg.id);
    if (error) {
      pushToast(`Mesaj silinemedi: ${error.message}`);
      return;
    }
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    pushToast('🗑️ Mesaj silindi');
  }

  async function handleAdminMute(targetUid, nextMuted, targetName = 'Kullanıcı') {
    if (!myRoomPerms.muteMembers || !activeRoomId || !targetUid) return;
    const { error } = await supabase.rpc('admin_set_member_muted', {
      p_room_id: activeRoomId,
      p_target_user_id: targetUid,
      p_muted: nextMuted,
    });
    if (error) {
      pushToast(`Susturma hatası: ${error.message}`);
      return;
    }
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(
        JSON.stringify({ type: 'admin:mute', targetUid, muted: nextMuted, targetName, dbSynced: true })
      );
    }
    await fetchRoomDetails();
    pushToast(nextMuted ? `🔇 ${targetName} susturuldu` : `🔊 ${targetName} susturması kaldırıldı`);
  }

  async function handleAdminKick(targetUid, targetName = 'Kullanıcı') {
    if (!myRoomPerms.kickMembers || !activeRoomId || !targetUid) return;
    const { error } = await supabase.rpc('admin_kick_member', {
      p_room_id: activeRoomId,
      p_target_user_id: targetUid,
    });
    if (error) {
      pushToast(`Odadan atma hatası: ${error.message}`);
      return;
    }
    setRoomMembers((prev) => prev.filter((m) => m.user_id !== targetUid));
    setPresence((prev) => prev.filter((p) => p.uid !== targetUid));
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(
        JSON.stringify({ type: 'admin:kick', targetUid, targetName, dbSynced: true })
      );
    }
    await fetchRoomDetails();
    pushToast(`🚪 ${targetName} odadan atıldı`);
  }

  async function handleAdminBan(targetUid, targetName = 'Kullanıcı') {
    if (!profile.isAdmin || !activeRoomId || !targetUid) return;
    const { error } = await supabase.rpc('admin_ban_member', {
      p_room_id: activeRoomId,
      p_target_user_id: targetUid,
      p_reason: '',
    });
    if (error) {
      pushToast(`Yasaklama (ban) hatası: ${error.message}`);
      return;
    }
    setRoomMembers((prev) => prev.filter((m) => m.user_id !== targetUid));
    setPresence((prev) => prev.filter((p) => p.uid !== targetUid));
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(
        JSON.stringify({ type: 'admin:ban', targetUid, targetName, dbSynced: true })
      );
    }
    await Promise.all([fetchRoomDetails(), fetchRoomBans()]);
    pushToast(`🚫 ${targetName} odadan yasaklandı (ban)`);
  }

  async function handleAdminUnban(targetUid, targetName = 'Kullanıcı') {
    if (!profile.isAdmin || !activeRoomId || !targetUid) return;
    const { error } = await supabase.rpc('admin_unban_member', {
      p_room_id: activeRoomId,
      p_target_user_id: targetUid,
    });
    if (error) {
      pushToast(`Yasak kaldırma hatası: ${error.message}`);
      return;
    }
    await fetchRoomBans();
    pushToast(`✅ ${targetName} yasağı kaldırıldı`);
  }

  async function handleCreateRoomRole(payload) {
    if (!myRoomPerms.manageRoles || !activeRoomId || !user) return null;
    const { data, error } = await supabase
      .from('room_roles')
      .insert({
        room_id: activeRoomId,
        created_by: user.id,
        ...payload,
      })
      .select('*')
      .single();
    if (error) {
      pushToast(`Rol oluşturulamadı: ${error.message}`);
      return null;
    }
    await fetchRoomDetails();
    pushToast(`🏷️ "${data.name}" rolü oluşturuldu`);
    return data;
  }

  async function handleUpdateRoomRole(roleId, patch) {
    if (!myRoomPerms.manageRoles || !activeRoomId || !roleId) return;
    const { error } = await supabase
      .from('room_roles')
      .update(patch)
      .eq('id', roleId)
      .eq('room_id', activeRoomId);
    if (error) {
      pushToast(`Rol güncellenemedi: ${error.message}`);
      return;
    }
    await fetchRoomDetails();
    pushToast('🏷️ Rol ayarları güncellendi');
  }

  async function handleDeleteRoomRole(roleId) {
    if (!myRoomPerms.manageRoles || !activeRoomId || !roleId) return;
    const { error } = await supabase
      .from('room_roles')
      .delete()
      .eq('id', roleId)
      .eq('room_id', activeRoomId);
    if (error) {
      pushToast(`Rol silinemedi: ${error.message}`);
      return;
    }
    await fetchRoomDetails();
    pushToast('🗑️ Rol silindi');
  }

  async function handleToggleMemberRole(targetUid, roleId, assign) {
    if (!myRoomPerms.manageRoles || !activeRoomId || !targetUid || !roleId) return;
    if (assign) {
      const { error } = await supabase.from('room_member_roles').insert({
        room_id: activeRoomId,
        user_id: targetUid,
        role_id: roleId,
      });
      if (error) {
        pushToast(`Rol atanamadı: ${error.message}`);
        return;
      }
    } else {
      const { error } = await supabase
        .from('room_member_roles')
        .delete()
        .eq('room_id', activeRoomId)
        .eq('user_id', targetUid)
        .eq('role_id', roleId);
      if (error) {
        pushToast(`Rol kaldırılamadı: ${error.message}`);
        return;
      }
    }
    await fetchRoomDetails();
  }

  async function handleSaveMemberRoomRoles(targetUid, roleIds) {
    if (!myRoomPerms.manageRoles || !activeRoomId || !targetUid) return;
    const clean = Array.isArray(roleIds) ? roleIds : [];
    const { error } = await supabase.rpc('set_member_room_roles', {
      p_room_id: activeRoomId,
      p_target_user_id: targetUid,
      p_role_ids: clean,
    });
    if (error) {
      pushToast(`Roller kaydedilemedi: ${error.message}`);
      return;
    }
    await fetchRoomDetails();
    pushToast('🏷️ Üye rolleri güncellendi');
  }

  async function handleSaveMemberBadges(targetUid, nextBadges) {
    if (!profile.isAdmin || !targetUid) return;
    const clean = Array.isArray(nextBadges) ? nextBadges : [];
    const { error } = await supabase.rpc('admin_set_user_badges', {
      p_target_user_id: targetUid,
      p_badges: clean,
    });
    if (error) {
      pushToast(`Rozetler güncellenemedi: ${error.message}`);
      return;
    }
    if (targetUid === user?.id) {
      setProfile((prev) => ({ ...prev, awardedBadges: clean }));
    }
    await Promise.all([fetchRoomDetails(), fetchDmContacts()]);
    pushToast('🏅 Kullanıcı rozetleri güncellendi');
  }

  // Voice Actions
  function handleJoinVoice(ch) {
    // Already connected to this voice channel (including when moved into a private channel) -> just switch view
    if (activeVoiceChannelId && activeVoiceChannelId === ch.id) {
      setDmMode(false);
      setMainView('voice');
      setMobileMenuOpen(false);
      return;
    }
    if (!canSendInChannel(ch)) {
      pushToast('🔒 Bu ses kanalına bağlanmak için gerekli role sahip değilsin.');
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== 1) {
      pushToast('Sunucu bağlantısı hazırlanıyor, birkaç saniye sonra tekrar dene.');
      return;
    }
    meshRef.current?.ensureAudioContext();
    if (activeVoiceChannelId && activeVoiceChannelId !== ch.id) {
      meshRef.current?.leave();
    }
    setActiveVoiceMeta({
      channelId: ch.id,
      channelName: ch.name || 'Ses Kanalı',
      roomId: activeRoomId,
      roomName: activeRoom?.name || 'Bunker',
    });
    wsRef.current.send(JSON.stringify({ type: 'voice:join', roomId: activeRoomId, channelId: ch.id }));
    setMobileMenuOpen(false);
  }

  function handleLeaveVoice() {
    if (!deafenedRef.current && activeVoiceChannelId) {
      playVoiceSfx('leave', voiceSfxRef.current, getVoiceSfxGain());
    }
    meshRef.current?.leave();
    activeVoiceChannelIdRef.current = null;
    activeVoiceRoomIdRef.current = null;
    setActiveVoiceChannelId(null);
    setActiveVoiceRoomId(null);
    setActiveVoiceMeta(null);
    setVoiceParticipants([]);
    setVoiceMusic(null);
    setMainView((prev) => (prev === 'voice' ? 'chat' : prev));
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'voice:leave' }));
    }
  }

  function handleMoveVoiceMember(target, targetChannelId = '') {
    if (!canMoveVoice || !target) return;
    if (!wsRef.current || wsRef.current.readyState !== 1) return;
    const targetClientId = target.clientId || target.anyVoiceClientId || target.voiceClientId || '';
    const targetUid = target.uid || '';
    if (!targetClientId && !targetUid) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'voice:move-member',
        targetClientId,
        targetUid,
        targetChannelId: targetChannelId || '',
      })
    );
    const label = target.displayName || target.name || 'Kullanıcı';
    if (!targetChannelId) {
      pushToast(`🔇 ${label} ses kanalından çıkarıldı`);
    } else {
      const destCh = voiceChannels.find((c) => c.id === targetChannelId);
      pushToast(`🔀 ${label} → ${destCh?.name || 'ses kanalı'} taşındı`);
    }
  }

  function handleToggleMute() {
    if (serverMuted) {
      pushToast('🔇 Yönetici tarafından susturuldun, mikrofonu açamazsın.');
      return;
    }
    const next = !muted;
    setMuted(next);
    meshRef.current?.setMuted(next);
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'voice:state', muted: next }));
    }
  }

  function handleToggleDeafen() {
    const next = !deafened;
    setDeafened(next);
    meshRef.current?.setDeafened(next);
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'voice:state', deafened: next }));
    }
  }
  toggleMuteRef.current = handleToggleMute;
  toggleDeafenRef.current = handleToggleDeafen;

  async function handleToggleScreenShare(options = null) {
    if (localScreenStream) {
      meshRef.current?.stopScreenShare();
      return;
    }
    const nextRes = options?.resolution || voiceSettings.screenResolution || '1080p';
    const nextFps = Number(options?.fps || voiceSettings.screenFps || 60);
    const nextAudio = options?.audio !== undefined ? Boolean(options.audio) : voiceSettings.screenAudio !== false;

    if (options) {
      handleSaveVoiceSettings({
        ...voiceSettings,
        screenResolution: nextRes,
        screenFps: nextFps,
        screenAudio: nextAudio,
      });
    }

    const ok = await meshRef.current?.startScreenShare({
      resolution: nextRes,
      fps: nextFps,
      audio: nextAudio,
    });
    if (ok) {
      setDmMode(false);
      setMainView('voice');
    }
  }

  async function handleToggleCamera() {
    if (localCameraStream) {
      meshRef.current?.stopCamera();
    } else {
      const ok = await meshRef.current?.startCamera();
      if (ok) {
        setDmMode(false);
        setMainView('voice');
      }
    }
  }

  function handlePeerVolumeChange(peerId, ratio) {
    setPeerVolumes((prev) => {
      const next = new Map(prev);
      next.set(peerId, ratio);
      return next;
    });
    meshRef.current?.setPeerVolume(peerId, ratio);
  }

  function handlePlaySound(soundId) {
    if (!SOUNDBOARD_ENABLED) return;
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'soundboard:play', soundId }));
    } else {
      playSoundEffect(soundId, 0.7);
    }
  }

  function sendWs(payload) {
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }

  const handleSendFriendRequest = useCallback(
    async (targetUid, targetName = 'Kullanıcı') => {
      if (!user || !targetUid || targetUid === user.id) return;
      const { data, error } = await supabase.rpc('send_friend_request', { p_target_user_id: targetUid });
      if (error) {
        pushToast(error.message || 'Arkadaşlık isteği gönderilemedi.');
        return;
      }
      await fetchDmContacts();
      if (data === 'accepted') {
        pushToast(`🤝 ${targetName} ile artık arkadaşsınız! Özel mesaj atabilirsin.`);
      } else if (data === 'already_friends') {
        pushToast(`${targetName} zaten arkadaş listenizde.`);
      } else if (data === 'already_pending') {
        pushToast(`${targetName} kişisine zaten arkadaşlık isteği gönderdin.`);
      } else {
        pushToast(`📨 ${targetName} kişisine arkadaşlık isteği gönderildi!`);
      }
    },
    [user, fetchDmContacts, pushToast]
  );

  const handleSendFriendRequestByUsername = useCallback(
    async (e) => {
      e?.preventDefault?.();
      const raw = addFriendInput.trim();
      if (!user || !raw || addFriendBusy) return;
      setAddFriendBusy(true);
      try {
        const { data, error } = await supabase.rpc('send_friend_request_by_username', { p_username: raw });
        if (error) {
          pushToast(error.message || 'Arkadaşlık isteği gönderilemedi.');
          return;
        }
        setAddFriendInput('');
        await fetchDmContacts();
        const label = data?.displayName || raw;
        if (data?.status === 'accepted') {
          pushToast(`🤝 ${label} ile artık arkadaşsınız!`);
        } else if (data?.status === 'already_friends') {
          pushToast(`${label} zaten arkadaşın.`);
        } else if (data?.status === 'already_pending') {
          pushToast(`${label} kişisine zaten istek gönderdin.`);
        } else {
          pushToast(`📨 ${label} kişisine arkadaşlık isteği gönderildi!`);
        }
      } finally {
        setAddFriendBusy(false);
      }
    },
    [user, addFriendInput, addFriendBusy, fetchDmContacts, pushToast]
  );

  const handleRespondFriendRequest = useCallback(
    async (targetUid, accept, targetName = 'Kullanıcı') => {
      if (!user || !targetUid) return;
      const { error } = await supabase.rpc('respond_friend_request', {
        p_target_user_id: targetUid,
        p_accept: Boolean(accept),
      });
      if (error) {
        pushToast(error.message || 'İstek yanıtlanamadı.');
        return;
      }
      await fetchDmContacts();
      pushToast(accept ? `🤝 ${targetName} arkadaş olarak eklendi!` : `${targetName} isteği reddedildi.`);
    },
    [user, fetchDmContacts, pushToast]
  );

  const handleRemoveFriend = useCallback(
    async (targetUid, targetName = 'Kullanıcı') => {
      if (!user || !targetUid) return;
      const prevStatus = getFriendshipStatus(targetUid);
      const { error } = await supabase.rpc('remove_friend', { p_target_user_id: targetUid });
      if (error) {
        pushToast(error.message || 'İşlem başarısız.');
        return;
      }
      if (activeDmUserId === targetUid) {
        setActiveDmUserId(null);
      }
      await fetchDmContacts();
      pushToast(
        prevStatus === 'outgoing'
          ? `${targetName} arkadaşlık isteği iptal edildi.`
          : `${targetName} arkadaşlıktan çıkarıldı.`
      );
    },
    [user, activeDmUserId, getFriendshipStatus, fetchDmContacts, pushToast]
  );

  function openDmWith(targetUid) {
    if (getFriendshipStatus(targetUid) !== 'accepted') {
      pushToast('🔒 Özel mesaj atmak için önce arkadaşlık isteği gönderip kabul edilmesini beklemelisin.');
      return;
    }
    setDmMode(true);
    setActiveDmUserId(targetUid);
    fetchDmContacts();
    setMobileMenuOpen(false);
  }

  function handleMentionUser(target) {
    if (!target) return;
    const tag = `@${target.username || target.name} `;
    setDmMode(false);
    setMainView('chat');
    setChatInput((prev) => (prev ? `${prev.trimEnd()} ${tag}` : tag));
    setTimeout(() => chatInputRef.current?.focus(), 40);
  }

  const openUserContextMenu = useCallback(
    (e, rawTarget) => {
      if (!user || !rawTarget) return;
      e.preventDefault();
      e.stopPropagation();

      const uid = rawTarget.uid || rawTarget.user_id || rawTarget.authorId;
      if (!uid) return;

      const rm = roomMembers.find((m) => m.user_id === uid);
      const live = presence.find((p) => p.uid === uid);
      const assignedRoleIds = Array.isArray(rm?.role_ids) ? rm.role_ids : rawTarget.roleIds || [];
      const assignedRoles = resolveMemberRoles(assignedRoleIds);

      const inSameVoice =
        Boolean(activeVoiceChannelId) &&
        Boolean(live?.voiceChannelId) &&
        live.voiceChannelId === activeVoiceChannelId &&
        live.clientId &&
        live.clientId !== myClientId;

      const target = {
        uid,
        name: live?.displayName || rm?.display_name || rawTarget.name || rawTarget.displayName || rawTarget.authorName || 'Oyuncu',
        username: rm?.username || rawTarget.username || '',
        color: live?.avatarColor || rm?.avatar_color || rawTarget.color || rawTarget.avatarColor || rawTarget.authorColor || '#5865f2',
        avatarUrl:
          uid === user.id
            ? profile.avatarUrl || live?.avatarUrl || rm?.avatar_url || null
            : live?.avatarUrl || rm?.avatar_url || rawTarget.avatarUrl || rawTarget.authorAvatarUrl || null,
        isAdmin: Boolean(rm?.is_admin || live?.isAdmin || rawTarget.isAdmin || (uid === user.id && profile.isAdmin)),
        isOwner: Boolean(rm?.role === 'owner' || activeRoom?.ownerId === uid || rawTarget.isOwner),
        isMuted: Boolean(rm?.is_muted || live?.serverMuted || rawTarget.isMuted),
        customRole: rm?.custom_role || rawTarget.customRole || '',
        roleColor: rm?.role_color || rawTarget.roleColor || '#5865f2',
        roleIds: assignedRoleIds,
        roomRoles: assignedRoles,
        badges: uid === user.id ? profile.badges : Array.isArray(rm?.badges) ? rm.badges : rawTarget.badges || [],
        awardedBadges:
          uid === user.id
            ? profile.awardedBadges
            : Array.isArray(rm?.awarded_badges)
              ? rm.awarded_badges
              : rawTarget.awardedBadges || [],
        voiceClientId: inSameVoice ? live.clientId : null,
        anyVoiceClientId: live?.voiceChannelId ? live.clientId : null,
      };

      let x = e.clientX;
      let y = e.clientY;
      if ((!x && !y) || e.type === 'click') {
        const rect = e.currentTarget?.getBoundingClientRect?.();
        if (rect) {
          x = rect.right;
          y = rect.bottom + 4;
        }
      }
      setProfilePopout(null);
      setContextMenu({ x, y, target });
    },
    [user, roomMembers, presence, activeRoom, activeVoiceChannelId, myClientId, profile, resolveMemberRoles]
  );

  const handleSendQuickDm = useCallback(
    async (targetUid, text) => {
      if (!user || !targetUid || !text?.trim()) return;
      if (getFriendshipStatus(targetUid) !== 'accepted') {
        pushToast('🔒 Özel mesaj atmak için önce arkadaş olmalısınız.');
        return;
      }
      const { error } = await supabase.from('direct_messages').insert({
        sender_id: user.id,
        receiver_id: targetUid,
        sender_name: profile.displayName || 'Oyuncu',
        sender_color: profile.avatarColor || '#5865f2',
        sender_avatar_url: profile.avatarUrl || null,
        content: text.trim().slice(0, 1000),
      });
      if (error) {
        const msg = /row-level security/i.test(error.message || '')
          ? 'Özel mesaj göndermek için arkadaş olmalısınız.'
          : error.message;
        pushToast(`Özel mesaj gönderilemedi: ${msg}`);
        return;
      }
      fetchDmContacts();
      pushToast('💬 Özel mesaj gönderildi!');
    },
    [user, profile.displayName, profile.avatarColor, profile.avatarUrl, getFriendshipStatus, fetchDmContacts, pushToast]
  );

  const openUserProfilePopout = useCallback(
    (e, rawTarget, preferSide = 'right') => {
      if (!user || !rawTarget) return;
      e?.stopPropagation?.();

      const uid = rawTarget.uid || rawTarget.user_id || rawTarget.authorId;
      if (!uid) return;

      const isSelf = uid === user.id;
      const rm = roomMembers.find((m) => m.user_id === uid);
      const dm = dmContacts.find((c) => c.user_id === uid);
      const live = presence.find((p) => p.uid === uid);
      const assignedRoleIds = Array.isArray(rm?.role_ids) ? rm.role_ids : rawTarget.roleIds || [];
      const assignedRoles = resolveMemberRoles(assignedRoleIds);

      const inSameVoice =
        Boolean(activeVoiceChannelId) &&
        Boolean(live?.voiceChannelId) &&
        live.voiceChannelId === activeVoiceChannelId &&
        live.clientId &&
        live.clientId !== myClientId;

      const initialTarget = {
        uid,
        name: isSelf
          ? profile.displayName
          : live?.displayName || rm?.display_name || dm?.display_name || rawTarget.name || rawTarget.displayName || rawTarget.authorName || 'Oyuncu',
        username: isSelf ? profile.username : rm?.username || dm?.username || rawTarget.username || '',
        color: isSelf
          ? profile.avatarColor
          : live?.avatarColor || rm?.avatar_color || dm?.avatar_color || rawTarget.color || rawTarget.avatarColor || rawTarget.authorColor || '#5865f2',
        avatarUrl: isSelf
          ? profile.avatarUrl || null
          : live?.avatarUrl || rm?.avatar_url || dm?.avatar_url || rawTarget.avatarUrl || rawTarget.authorAvatarUrl || null,
        statusMode: isSelf ? profile.statusMode : live?.statusMode || rm?.status_mode || dm?.status_mode || 'online',
        statusText: isSelf ? profile.statusText : live?.statusText ?? rm?.status_text ?? dm?.status_text ?? '',
        playingGame: isSelf ? playingGame : live?.playingGame || rawTarget.playingGame || '',
        isOnline: isSelf ? true : Boolean(live),
        isAdmin: isSelf ? profile.isAdmin : Boolean(rm?.is_admin || dm?.is_admin || live?.isAdmin || rawTarget.isAdmin),
        isOwner: Boolean(rm?.role === 'owner' || activeRoom?.ownerId === uid),
        isMuted: Boolean(rm?.is_muted || live?.serverMuted || rawTarget.isMuted),
        customRole: rm?.custom_role || rawTarget.customRole || '',
        roleColor: rm?.role_color || rawTarget.roleColor || '#5865f2',
        roleIds: assignedRoleIds,
        roomRoles: assignedRoles,
        voiceChannelId: live?.voiceChannelId || null,
        voiceClientId: inSameVoice ? live.clientId : null,
        bio: isSelf ? profile.bio : rm?.bio ?? dm?.bio ?? rawTarget.bio ?? '',
        bannerColor: isSelf ? profile.bannerColor : rm?.banner_color || dm?.banner_color || rawTarget.bannerColor || '#f59e0b',
        bannerUrl: isSelf ? profile.bannerUrl : rm?.banner_url || dm?.banner_url || null,
        accentColor: isSelf ? profile.accentColor : rm?.accent_color || dm?.accent_color || rawTarget.accentColor || '#f59e0b',
        favoriteGames: isSelf ? profile.favoriteGames : rm?.favorite_games ?? dm?.favorite_games ?? '',
        profileBadge: isSelf ? profile.profileBadge : rm?.profile_badge ?? dm?.profile_badge ?? rawTarget.profileBadge ?? '',
        socialLink: isSelf ? profile.socialLink : rm?.social_link ?? dm?.social_link ?? '',
        isBot: Boolean(rawTarget.isBot),
        createdAt: isSelf ? profile.createdAt : rm?.created_at || dm?.created_at || null,
        badges: isSelf
          ? profile.badges
          : Array.isArray(rm?.badges)
            ? rm.badges
            : Array.isArray(dm?.badges)
              ? dm.badges
              : [],
        awardedBadges: isSelf
          ? profile.awardedBadges
          : Array.isArray(rm?.awarded_badges)
            ? rm.awarded_badges
            : Array.isArray(dm?.awarded_badges)
              ? dm.awarded_badges
              : [],
      };

      const rect = e?.currentTarget?.getBoundingClientRect?.();
      const anchorLeft = rect ? rect.left : e?.clientX || 260;
      const anchorRight = rect ? rect.right : e?.clientX || 260;
      const x = preferSide === 'left' ? anchorLeft : anchorRight;
      const y = rect ? rect.top : e?.clientY || 120;

      setContextMenu(null);
      setProfilePopout({ x, y, preferSide, anchorLeft, anchorRight, target: initialTarget });

      if (!isSelf && !rawTarget.isBot) {
        supabase
          .rpc('get_user_profile', { p_user_id: uid })
          .then(({ data, error }) => {
            if (error || !Array.isArray(data) || !data[0]) return;
            const row = data[0];
            setProfilePopout((prev) => {
              if (!prev || prev.target?.uid !== uid) return prev;
              return {
                ...prev,
                target: {
                  ...prev.target,
                  name: row.display_name || prev.target.name,
                  username: row.username || prev.target.username,
                  color: row.avatar_color || prev.target.color,
                  avatarUrl: row.avatar_url ?? prev.target.avatarUrl,
                  statusMode: row.status_mode || prev.target.statusMode,
                  statusText: row.status_text ?? prev.target.statusText,
                  isAdmin: Boolean(row.is_admin),
                  bio: row.bio ?? '',
                  bannerColor: row.banner_color || '#f59e0b',
                  bannerUrl: row.banner_url || null,
                  accentColor: row.accent_color || '#f59e0b',
                  favoriteGames: row.favorite_games ?? '',
                  profileBadge: row.profile_badge ?? '',
                  socialLink: row.social_link ?? '',
                  createdAt: row.created_at || prev.target.createdAt,
                  badges: Array.isArray(row.badges) ? row.badges : [],
                  awardedBadges: Array.isArray(row.awarded_badges) ? row.awarded_badges : [],
                },
              };
            });
          })
          .catch(() => {});
      }
    },
    [user, roomMembers, dmContacts, presence, activeRoom, activeVoiceChannelId, myClientId, profile, resolveMemberRoles]
  );

  const isDesktopApp =
    typeof window !== 'undefined' &&
    (Boolean(window.bunkerDesktop?.isDesktop) || navigator.userAgent.includes('BunkerDesktop'));

  return (
    <div className={`app-shell ${isDesktopApp ? 'desktop-mode' : ''}`}>
      {isDesktopApp && (
        <div className="desktop-titlebar" aria-label="Bunker pencere başlığı">
          <div className="desktop-titlebar-brand">
            <img src="/favicon-32x32.png?v=2" alt="" className="desktop-titlebar-icon" />
            <span className="desktop-titlebar-name">BUNKER</span>
            <span className="desktop-version-pill">v{versionInfo?.appVersion || '1.1'}</span>
            {activeRoom && !dmMode && (
              <span className="desktop-titlebar-sep">· {activeRoom.name}</span>
            )}
            {dmMode && <span className="desktop-titlebar-sep">· Özel Mesajlar</span>}
          </div>
          {(() => {
            const curDeskBuild = Number(desktopUpdate?.currentBuild || window.bunkerDesktop?.desktopBuild || 0);
            const remoteDeskBuild = Number(desktopUpdate?.remoteBuild || versionInfo?.desktopBuild || 0);
            const deskBehind = remoteDeskBuild > 0 && curDeskBuild > 0 && remoteDeskBuild > curDeskBuild;

            if (desktopUpdate?.state === 'ready') {
              return (
                <button
                  type="button"
                  className="desktop-update-pill"
                  onClick={() => window.bunkerDesktop?.installDesktopUpdate?.()}
                  title="Yeni masaüstü sürümü hazır! Güncellemek ve yeniden başlatmak için tıkla."
                >
                  ⚡ Güncelleme Hazır — Yeniden Başlat
                </button>
              );
            }
            if (desktopUpdate?.state === 'downloading') {
              return (
                <button
                  type="button"
                  className="desktop-update-pill"
                  onClick={() => {
                    setProfileModalTab('updates');
                    setProfileModalOpen(true);
                  }}
                  title="Yeni masaüstü sürümü indiriliyor"
                >
                  ⬇️ Güncelleniyor... %{desktopUpdate.percent || 0}
                </button>
              );
            }
            if (updateAvailable) {
              return (
                <button
                  type="button"
                  className="desktop-update-pill"
                  onClick={() => window.location.reload()}
                  title="Yeni güncelleme hazır! Uygulamak için tıkla."
                >
                  ✨ Güncelleme Hazır — Yenile
                </button>
              );
            }
            if (deskBehind) {
              return (
                <button
                  type="button"
                  className="desktop-update-pill"
                  onClick={() => {
                    setProfileModalTab('updates');
                    setProfileModalOpen(true);
                    window.bunkerDesktop?.checkDesktopUpdate?.().catch(() => {});
                  }}
                  title="Yeni masaüstü güncellemesi mevcut! İndirmek için tıkla."
                >
                  ✨ Güncelleme Mevcut — İndir
                </button>
              );
            }
            return null;
          })()}
        </div>
      )}
      {/* 1. Server Rail */}
      <nav className="server-rail" aria-label="Bunker Odaları">
        {(() => {
          const unreadDmPeople = unreadDmSenders.size;
          const totalDmBadge = unreadDmPeople + incomingFriendRequests.length;
          const dmTitleParts = [];
          if (unreadDmPeople > 0) dmTitleParts.push(`${unreadDmPeople} kişiden yeni mesaj`);
          if (incomingFriendRequests.length > 0) dmTitleParts.push(`${incomingFriendRequests.length} yeni istek`);
          return (
            <button
              type="button"
              className={`rail-btn rail-logo ${dmMode ? 'active' : ''}`}
              aria-label="Arkadaşlar ve Özel Mesajlar (DM)"
              title={
                dmTitleParts.length > 0
                  ? `Arkadaşlar & DM (${dmTitleParts.join(', ')})`
                  : 'Arkadaşlar & Özel Mesajlar (DM)'
              }
              onClick={() => {
                if (!user) {
                  setMainView('chat');
                  return;
                }
                setDmMode(true);
                fetchDmContacts();
                setMobileMenuOpen(false);
              }}
            >
              {user ? <MessageCircle size={22} aria-hidden="true" /> : 'B'}
              {user && totalDmBadge > 0 && (
                <span className="rail-notif-badge" aria-hidden="true">
                  {totalDmBadge > 9 ? '9+' : totalDmBadge}
                </span>
              )}
            </button>
          );
        })()}
        <div className="rail-divider" aria-hidden="true" />

        {rooms.map((r) => {
          const isVoiceHere = Boolean(activeVoiceChannelId && activeVoiceRoomId === r.id);
          let roomMentionTotal = 0;
          for (const entry of unreadMentions.values()) {
            if (entry.roomId === r.id) roomMentionTotal += entry.count;
          }
          let roomHasUnread = false;
          for (const rId of unreadChannelRooms.values()) {
            if (rId === r.id) {
              roomHasUnread = true;
              break;
            }
          }
          return (
            <button
              key={r.id}
              type="button"
              className={`rail-btn ${r.iconUrl ? 'has-photo' : ''} ${!dmMode && r.id === activeRoomId ? 'active' : ''}`}
              aria-label={r.name}
              title={`${r.name}${r.ownerId === user?.id ? ' (Oda Sahibi Sensin)' : ''}${isVoiceHere ? ' · 🔊 Sestesin' : ''}${roomMentionTotal > 0 ? ` · ${roomMentionTotal} etiketlenme` : roomHasUnread ? ' · Okunmamış mesaj var' : ''}`}
              onClick={() => {
                setDmMode(false);
                setActiveRoomId(r.id);
                setMobileMenuOpen(false);
              }}
            >
              {r.iconUrl ? (
                <img src={r.iconUrl} alt={r.name} className="rail-icon-img" />
              ) : (
                r.icon || '🎮'
              )}
              {roomMentionTotal > 0 ? (
                <span className="rail-notif-badge" aria-hidden="true">
                  {roomMentionTotal > 9 ? '9+' : roomMentionTotal}
                </span>
              ) : (
                roomHasUnread && <span className="rail-unread-pill" aria-hidden="true" />
              )}
              {isVoiceHere && (
                <span className="rail-voice-badge" aria-hidden="true">
                  <Volume2 size={10} />
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          className="rail-btn action"
          aria-label="Yeni Bunker oluştur"
          title="Yeni Bunker Oluştur"
          onClick={() => {
            if (ensureSignedIn()) setCreateRoomOpen(true);
          }}
        >
          <Plus size={22} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="rail-btn action"
          aria-label="Davet koduyla katıl"
          title="Davet Koduyla Katıl"
          onClick={() => {
            if (ensureSignedIn('login')) setJoinRoomOpen(true);
          }}
        >
          <Link2 size={20} aria-hidden="true" />
        </button>

        {user && profile.isAdmin && (
          <button type="button" className="rail-btn action" title="Admin Paneli" aria-label="Admin Paneli" onClick={() => setAdminPanelOpen(true)}>
            🛡️
          </button>
        )}
        {adminPanelOpen && profile.isAdmin && <AdminPanel onClose={() => setAdminPanelOpen(false)} />}

        {!isStandaloneApp && (
          <button
            type="button"
            className="rail-btn action"
            style={{ marginBlockStart: 'auto' }}
            aria-label="PC Uygulaması Olarak Yükle"
            title="PC Uygulaması Olarak Yükle (Masaüstüne Kur)"
            onClick={async () => {
              if (pwaInstallPrompt) {
                try {
                  await pwaInstallPrompt.prompt();
                  const choice = await pwaInstallPrompt.userChoice;
                  if (choice?.outcome === 'accepted') {
                    setPwaInstallPrompt(null);
                    pushToast('🎉 Bunker masaüstü uygulaması kuruluyor!');
                  }
                } catch {}
              } else {
                pushToast('💻 Chrome veya Edge adres çubuğundaki "Uygulamayı Yükle" simgesine tıkla!');
              }
            }}
          >
            <Download size={20} aria-hidden="true" />
          </button>
        )}
      </nav>

      {/* 2. Channel / DM Sidebar */}
      <aside className={`channel-sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`} aria-label="Kanallar">
        <div className="room-header">
          <span className="room-title">
            {dmMode ? 'Özel Mesajlar (DM)' : activeRoom ? activeRoom.name : 'Bunker'}
          </span>
          {!dmMode && activeRoom && (
            <div className="room-header-actions">
              <button
                type="button"
                className="icon-btn"
                aria-label="Arkadaş davet et"
                title="Davet Et"
                onClick={() => setInviteModalOpen(true)}
              >
                <UserPlus size={17} aria-hidden="true" />
              </button>
              {myRoomPerms.manageRoles && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Oda rolleri"
                  title="Oda Rolleri Oluştur & Yönet"
                  onClick={() => {
                    setRoomSettingsTab('roles');
                    setRoomSettingsOpen(true);
                  }}
                >
                  <Tag size={15} aria-hidden="true" />
                </button>
              )}
              {canManageRoom && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Oda ayarları"
                  title="Oda Ayarları"
                  onClick={() => {
                    setRoomSettingsTab('general');
                    setRoomSettingsOpen(true);
                  }}
                >
                  <SlidersHorizontal size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="channel-list scroller">
          {!user ? (
            <>
              <div>
                <div className="channel-group-header">
                  <span>Örnek Metin Kanalları</span>
                </div>
                <button type="button" className="channel-btn active" onClick={() => openAuthModal('register')}>
                  <Hash size={17} aria-hidden="true" />
                  <span className="channel-name">genel</span>
                </button>
                <button type="button" className="channel-btn" onClick={() => openAuthModal('register')}>
                  <Hash size={17} aria-hidden="true" />
                  <span className="channel-name">oyun-buluşma</span>
                </button>
              </div>
              <div>
                <div className="channel-group-header">
                  <span>Örnek Ses & Yayın</span>
                </div>
                <button type="button" className="channel-btn" onClick={() => openAuthModal('register')}>
                  <Volume2 size={17} aria-hidden="true" />
                  <span className="channel-name">Lobi (6 Kişi)</span>
                </button>
                <button type="button" className="channel-btn" onClick={() => openAuthModal('register')}>
                  <Volume2 size={17} aria-hidden="true" />
                  <span className="channel-name">Oyun Odası</span>
                </button>
              </div>
            </>
          ) : dmMode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <div className="channel-group-header">
                  <span>Arkadaş Ekle</span>
                </div>
                <form className="dm-add-friend-form" onSubmit={handleSendFriendRequestByUsername}>
                  <input
                    type="text"
                    placeholder="@kullaniciadi"
                    aria-label="Arkadaş eklemek için kullanıcı adı"
                    value={addFriendInput}
                    disabled={addFriendBusy}
                    onChange={(e) => setAddFriendInput(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    style={{ padding: '6px 9px' }}
                    disabled={!addFriendInput.trim() || addFriendBusy}
                    title="Arkadaşlık isteği gönder"
                    aria-label="Arkadaşlık isteği gönder"
                  >
                    <UserPlus size={14} aria-hidden="true" />
                  </button>
                </form>
              </div>

              {incomingFriendRequests.length > 0 && (
                <div>
                  <div className="channel-group-header">
                    <span>Gelen İstekler ({incomingFriendRequests.length})</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {incomingFriendRequests.map((req) => (
                      <div key={req.user_id} className="friend-req-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0, flex: 1 }}>
                          <Avatar
                            name={req.display_name}
                            color={req.avatar_color || '#5865f2'}
                            url={req.avatar_url || null}
                            size={24}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div className="truncate" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                              {req.display_name}
                            </div>
                            {req.username && (
                              <div className="truncate" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                @{req.username}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="friend-req-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 26, height: 26, color: 'var(--accent-green)' }}
                            title="Kabul Et"
                            aria-label={`${req.display_name} isteğini kabul et`}
                            onClick={() => handleRespondFriendRequest(req.user_id, true, req.display_name)}
                          >
                            <Check size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 26, height: 26, color: 'var(--accent-red)' }}
                            title="Reddet"
                            aria-label={`${req.display_name} isteğini reddet`}
                            onClick={() => handleRespondFriendRequest(req.user_id, false, req.display_name)}
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="channel-group-header">
                  <span>Arkadaşlar ({dmContacts.length})</span>
                </div>
                {dmContacts.length === 0 ? (
                  <p style={{ padding: '6px 8px', fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                    Henüz arkadaşın yok. Yukarıdan @kullaniciadi yazarak veya odadaki birine tıklayıp arkadaşlık isteği atabilirsin.
                  </p>
                ) : (
                  <div className="channel-item-wrap">
                    {dmContacts.map((c) => {
                      const unreadCount = unreadDmSenders.get(c.user_id) || 0;
                      return (
                      <button
                        key={c.user_id}
                        type="button"
                        className={`channel-btn ${activeDmUserId === c.user_id ? 'active' : ''} ${unreadCount > 0 ? 'has-unread' : ''}`}
                        onClick={() => {
                          setActiveDmUserId(c.user_id);
                          setMobileMenuOpen(false);
                        }}
                        onContextMenu={(e) =>
                          openUserContextMenu(e, {
                            uid: c.user_id,
                            name: c.display_name,
                            username: c.username,
                            color: c.avatar_color,
                            avatarUrl: c.avatar_url,
                            isAdmin: c.is_admin,
                          })
                        }
                      >
                        <span
                          className="dm-avatar-trigger"
                          title="Profil ve biyografiyi gör"
                          onClick={(e) => {
                            e.stopPropagation();
                            openUserProfilePopout(
                              e,
                              {
                                uid: c.user_id,
                                name: c.display_name,
                                username: c.username,
                                color: c.avatar_color,
                                avatarUrl: c.avatar_url,
                                isAdmin: c.is_admin,
                              },
                              'right'
                            );
                          }}
                        >
                          <Avatar
                            name={c.display_name}
                            color={c.avatar_color || '#5865f2'}
                            url={c.avatar_url || null}
                            size={22}
                          />
                        </span>
                        <span className="channel-name" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <span className="truncate">{c.display_name}</span>
                          {c.is_admin && <AdminBadgeIcon size={14} />}
                        </span>
                        {unreadCount > 0 && (
                          <span className="channel-event-badge" aria-label={`${unreadCount} okunmamış mesaj`}>
                            {unreadCount > 9 ? '9+' : unreadCount}
                          </span>
                        )}
                      </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {outgoingFriendRequests.length > 0 && (
                <div>
                  <div className="channel-group-header">
                    <span>Gönderilen İstekler ({outgoingFriendRequests.length})</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {outgoingFriendRequests.map((req) => (
                      <div key={req.user_id} className="friend-req-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0, flex: 1 }}>
                          <Avatar
                            name={req.display_name}
                            color={req.avatar_color || '#5865f2'}
                            url={req.avatar_url || null}
                            size={22}
                          />
                          <span className="truncate" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            {req.display_name}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          title="İsteği iptal et"
                          aria-label={`${req.display_name} isteğini iptal et`}
                          onClick={() => handleRemoveFriend(req.user_id, req.display_name)}
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : !activeRoom ? (
            <div style={{ padding: '10px', color: 'var(--text-secondary)', fontSize: '0.86rem', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <p>Henüz bir Bunker odasında değilsin.</p>
              <button type="button" className="btn btn-primary" onClick={() => setCreateRoomOpen(true)}>
                <Plus size={15} aria-hidden="true" /> Yeni Bunker Kur
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setJoinRoomOpen(true)}>
                <Link2 size={15} aria-hidden="true" /> Kodla Katıl
              </button>
            </div>
          ) : (
            <>
              <div>
                <div className="channel-group-header">
                  <span>Metin Kanalları</span>
                  {myRoomPerms.manageChannels && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 22, height: 22 }}
                      aria-label="Metin kanalı ekle"
                      onClick={() => {
                        setCreateChannelDefaultType('text');
                        setCreateChannelOpen(true);
                      }}
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="channel-item-wrap">
                  {textChannels.map((ch) => {
                    const isUnread = unreadChannelRooms.has(ch.id);
                    const mentionCount = unreadMentions.get(ch.id)?.count || 0;
                    const hasActiveEvent = activeEventChannelIds.has(ch.id);
                    const redBadgeCount = mentionCount + (hasActiveEvent ? 1 : 0);
                    const redTitleParts = [];
                    if (mentionCount > 0) redTitleParts.push(`${mentionCount} etiketlenme`);
                    if (hasActiveEvent) redTitleParts.push('1 aktif etkinlik');
                    return (
                      <div key={ch.id} className="channel-row">
                        <button
                          type="button"
                          className={`channel-btn ${mainView === 'chat' && activeTextChannelId === ch.id ? 'active' : ''} ${
                            isUnread || redBadgeCount > 0 ? 'has-unread' : ''
                          }`}
                          onClick={() => {
                            setActiveTextChannelId(ch.id);
                            setMainView('chat');
                            setMobileMenuOpen(false);
                          }}
                        >
                          <Hash size={17} aria-hidden="true" />
                          <span className="channel-name">{ch.name}</span>
                          {ch.isPrivate && (
                            <Lock size={12} color="var(--text-muted)" aria-label="Özel kanal" title="Özel kanal (rol kısıtlı)" />
                          )}
                          {redBadgeCount > 0 ? (
                            <span
                              className="channel-event-badge"
                              title={redTitleParts.join(' · ')}
                              aria-label={redTitleParts.join(', ')}
                            >
                              {redBadgeCount > 9 ? '9+' : redBadgeCount}
                            </span>
                          ) : (
                            isUnread && (
                              <span
                                className="unread-dot"
                                title="Okunmamış mesaj var"
                                aria-label="Okunmamış mesaj var"
                              />
                            )
                          )}
                        </button>
                        {myRoomPerms.manageChannels && (
                          <button
                            type="button"
                            className="channel-delete-btn"
                            aria-label={`${ch.name} kanal izinleri`}
                            title="Kanal İzinleri & Düzenle"
                            onClick={() => setEditingChannel(ch)}
                          >
                            <Settings size={13} aria-hidden="true" />
                          </button>
                        )}
                        {myRoomPerms.manageChannels && textChannels.length > 1 && (
                          <button
                            type="button"
                            className="channel-delete-btn"
                            aria-label={`${ch.name} kanalını sil`}
                            title="Kanalı Sil"
                            onClick={() => handleDeleteChannel(ch)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="channel-group-header">
                  <span>Ses &amp; Yayın Kanalları</span>
                  {myRoomPerms.manageChannels && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 22, height: 22 }}
                      aria-label="Ses kanalı ekle"
                      onClick={() => {
                        setCreateChannelDefaultType('voice');
                        setCreateChannelOpen(true);
                      }}
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="channel-item-wrap">
                  {voiceChannels.map((ch) => {
                    const membersInVoice = presence.filter((p) => p.voiceChannelId === ch.id);
                    const isConnectedHere = activeVoiceChannelId === ch.id;
                    const isDropHovered = Boolean(
                      canMoveVoice &&
                        draggingVoiceMember &&
                        draggingVoiceMember.fromChannelId !== ch.id &&
                        voiceDropTargetId === ch.id
                    );
                    return (
                      <div
                        key={ch.id}
                        onDragOver={(e) => {
                          if (!canMoveVoice || !draggingVoiceMember || draggingVoiceMember.fromChannelId === ch.id) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (voiceDropTargetId !== ch.id) setVoiceDropTargetId(ch.id);
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget) && voiceDropTargetId === ch.id) {
                            setVoiceDropTargetId(null);
                          }
                        }}
                        onDrop={(e) => {
                          if (!canMoveVoice || !draggingVoiceMember || draggingVoiceMember.fromChannelId === ch.id) return;
                          e.preventDefault();
                          const member = draggingVoiceMember;
                          setDraggingVoiceMember(null);
                          setVoiceDropTargetId(null);
                          handleMoveVoiceMember(member, ch.id);
                        }}
                      >
                        <div className="channel-row">
                          <button
                            type="button"
                            className={`channel-btn ${isConnectedHere ? 'connected-voice' : ''} ${
                              mainView === 'voice' && isConnectedHere ? 'active' : ''
                            } ${isDropHovered ? 'voice-drop-target' : ''}`}
                            onClick={() => handleJoinVoice(ch)}
                          >
                            <Volume2 size={17} aria-hidden="true" />
                            <span className="channel-name">{ch.name}</span>
                            {(ch.isPrivate || (ch.allowedSendRoleIds && ch.allowedSendRoleIds.length > 0)) && (
                              <Lock size={12} color="var(--text-muted)" aria-label="Rol kısıtlı ses kanalı" title="Rol kısıtlı ses kanalı" />
                            )}
                            {membersInVoice.length > 0 && (
                              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                {membersInVoice.length}/6
                              </span>
                            )}
                          </button>
                          {myRoomPerms.manageChannels && (
                            <button
                              type="button"
                              className="channel-delete-btn"
                              aria-label={`${ch.name} ses kanalı izinleri`}
                              title="Ses Kanalı İzinleri & Düzenle"
                              onClick={() => setEditingChannel(ch)}
                            >
                              <Settings size={13} aria-hidden="true" />
                            </button>
                          )}
                          {myRoomPerms.manageChannels && voiceChannels.length > 1 && (
                            <button
                              type="button"
                              className="channel-delete-btn"
                              aria-label={`${ch.name} kanalını sil`}
                              title="Kanalı Sil"
                              onClick={() => handleDeleteChannel(ch)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {membersInVoice.length > 0 && (
                          <div className="voice-roster">
                            {membersInVoice.map((m) => {
                              const canDragThis =
                                canMoveVoice && !(m.isAdmin && !profile.isAdmin && m.uid !== user?.id);
                              const isBeingDragged = draggingVoiceMember?.clientId === m.clientId;
                              return (
                                <div
                                  key={m.clientId}
                                  draggable={canDragThis}
                                  className={`voice-roster-member ${canDragThis ? 'draggable' : ''} ${
                                    isBeingDragged ? 'dragging' : ''
                                  }`}
                                  onDragStart={(e) => {
                                    if (!canDragThis) return;
                                    e.dataTransfer.effectAllowed = 'move';
                                    e.dataTransfer.setData('text/plain', m.clientId);
                                    setDraggingVoiceMember({
                                      clientId: m.clientId,
                                      uid: m.uid,
                                      displayName: m.displayName,
                                      fromChannelId: ch.id,
                                    });
                                  }}
                                  onDragEnd={() => {
                                    setDraggingVoiceMember(null);
                                    setVoiceDropTargetId(null);
                                  }}
                                  onClick={(e) => openUserProfilePopout(e, m, 'right')}
                                  onContextMenu={(e) => openUserContextMenu(e, m)}
                                  title={
                                    canDragThis
                                      ? 'Taşımak için basılı tutup başka ses kanalına sürükle · Biyografi: sol tık · Menü: sağ tık'
                                      : 'Biyografi için sol tıkla · Seçenekler için sağ tıkla'
                                  }
                                >
                                  <Avatar
                                    name={m.displayName}
                                    color={m.avatarColor || '#5865f2'}
                                    url={m.avatarUrl || null}
                                    size={22}
                                    className={speakingMap.get(m.clientId) ? 'speaking' : ''}
                                    animateGif={Boolean(speakingMap.get(m.clientId))}
                                  />
                                  {m.muted && <MicOff size={12} color="var(--accent-red)" style={{ flexShrink: 0 }} aria-hidden="true" />}
                                  {m.deafened && <HeadphoneOff size={12} color="var(--accent-red)" style={{ flexShrink: 0 }} aria-hidden="true" />}
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {m.displayName}
                                  </span>
                                  {m.screenSharing &&
                                    (activeVoiceChannelId === ch.id && m.clientId !== myClientId ? (
                                      <button
                                        type="button"
                                        className={`sidebar-watch-btn ${watchingStreams.has(m.clientId) ? 'watching' : ''}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (watchingStreams.has(m.clientId)) {
                                            meshRef.current?.stopWatchingPeerScreen(m.clientId);
                                          } else {
                                            meshRef.current?.watchPeerScreen(m.clientId);
                                            setMainView('voice');
                                            setMobileMenuOpen(false);
                                          }
                                        }}
                                        title={watchingStreams.has(m.clientId) ? 'İzlemeyi bırak' : `${m.displayName} yayınını izle`}
                                      >
                                        {watchingStreams.has(m.clientId) ? 'İZLENİYOR' : 'CANLI · İZLE'}
                                      </button>
                                    ) : (
                                      <span className="live-pill">CANLI</span>
                                    ))}
                                </div>
                              );
                            })}
                            {activeVoiceChannelId === ch.id && voiceMusic?.track && (
                              <div
                                className="voice-roster-member"
                                style={{ cursor: 'pointer' }}
                                title="Bunker DJ Müzik Panelini Aç"
                                onClick={() => setMusicDrawerOpenSignal((n) => n + 1)}
                              >
                                <span className={`bot-avatar bot-avatar-sm ${voiceMusic.playing ? 'speaking' : ''}`} aria-hidden="true">
                                  <Music2 size={12} />
                                </span>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700 }}>
                                  Bunker DJ
                                </span>
                                <span className="discord-bot-badge">BOT</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {canMoveVoice && draggingVoiceMember && (
                    <div
                      className={`voice-disconnect-dropzone ${voiceDropTargetId === 'disconnect' ? 'active' : ''}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (voiceDropTargetId !== 'disconnect') setVoiceDropTargetId('disconnect');
                      }}
                      onDragLeave={() => {
                        if (voiceDropTargetId === 'disconnect') setVoiceDropTargetId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const member = draggingVoiceMember;
                        setDraggingVoiceMember(null);
                        setVoiceDropTargetId(null);
                        handleMoveVoiceMember(member, '');
                      }}
                    >
                      <PhoneOff size={14} aria-hidden="true" />
                      <span>Sesten Çıkar (Buraya Bırak)</span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <div className="channel-group-header">
                  <span>Aktiviteler</span>
                </div>
                <button
                  type="button"
                  className={`channel-btn ${mainView === 'games' ? 'active' : ''}`}
                  onClick={() => {
                    setMainView('games');
                    setMobileMenuOpen(false);
                  }}
                >
                  <Gamepad2 size={17} aria-hidden="true" />
                  <span className="channel-name">Çiz &amp; Bil + Ortak İzle</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Per-Voice-Channel Bunker DJ Music Bot (stays alive across Chat/Voice/Games) */}
        {activeVoiceChannel && (
          <VoiceMusicPlayer
            music={voiceMusic}
            deafened={deafened}
            openSignal={musicDrawerOpenSignal}
            onMusicAction={(payload) => sendWs(payload)}
          />
        )}

        {/* Active Voice Connection Strip */}
        {activeVoiceChannel && (
          <div className="voice-status-strip">
            <button
              type="button"
              className="voice-status-info"
              title="Aktif ses kanalına dön"
              onClick={() => {
                setDmMode(false);
                if (activeVoiceRoomId && activeVoiceRoomId !== activeRoomId) {
                  setActiveRoomId(activeVoiceRoomId);
                }
                setMainView('voice');
                setMobileMenuOpen(false);
              }}
            >
              <span className="voice-status-label">
                <Radio size={13} aria-hidden="true" /> Ses Bağlandı
              </span>
              <span className="voice-status-channel">
                {activeVoiceChannel.name} · {activeVoiceRoomName}
              </span>
            </button>
            <button
              type="button"
              className="icon-btn danger-active"
              aria-label="Ses bağlantısını kes"
              title="Bağlantıyı kes"
              onClick={handleLeaveVoice}
            >
              <PhoneOff size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Bottom User Bar */}
        <div className="user-bar">
          <button
            type="button"
            className="user-profile-trigger"
            onClick={(e) => {
              if (ensureSignedIn()) openUserProfilePopout(e, { uid: user.id }, 'right');
            }}
            aria-label="Profil kartını ve biyografiyi aç"
            title="Profil kartın & biyografin (Düzenlemek için sağdaki ayarlara veya karta tıkla)"
          >
            <div className="avatar-wrap">
              <Avatar
                name={user ? profile.displayName : 'M'}
                color={profile.avatarColor}
                url={user ? profile.avatarUrl : null}
                size={34}
              />
              <span className={`status-dot ${profile.statusMode}`} />
            </div>
            <div className="user-meta">
              <span className="user-name">
                <span className="truncate">{user ? profile.displayName : 'Misafir'}</span>
                {profile.isAdmin && <AdminBadgeIcon size={14} />}
              </span>
              <span className="user-sub" style={user && playingGame ? { color: 'var(--accent-green)', fontWeight: 600 } : undefined}>
                {user
                  ? playingGame
                    ? `${playingGame} oynuyor`
                    : profile.username
                      ? `@${profile.username}`
                      : profile.statusText
                  : 'Giriş yapılmadı'}
              </span>
            </div>
          </button>

          <div className="user-controls">
            <button
              type="button"
              className={`icon-btn ${muted || serverMuted ? 'danger-active' : ''}`}
              aria-label={muted ? 'Mikrofonu aç' : 'Mikrofonu kapat'}
              title={`Mikrofonu aç/kapat (${formatShortcutLabel(voiceSettings.muteShortcut ?? DEFAULT_VOICE_SETTINGS.muteShortcut)}) · Sağ tık: Ses Ayarları`}
              onClick={handleToggleMute}
              onContextMenu={(e) => {
                e.preventDefault();
                if (ensureSignedIn()) {
                  setProfileModalTab('voice');
                  setProfileModalOpen(true);
                }
              }}
            >
              {muted || serverMuted ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={`icon-btn ${deafened ? 'danger-active' : ''}`}
              aria-label={deafened ? 'Kulaklığı aç' : 'Kulaklığı kapat'}
              title={`Kulaklığı aç/kapat (${formatShortcutLabel(voiceSettings.deafenShortcut ?? DEFAULT_VOICE_SETTINGS.deafenShortcut)}) · Sağ tık: Ses Ayarları`}
              onClick={handleToggleDeafen}
              onContextMenu={(e) => {
                e.preventDefault();
                if (ensureSignedIn()) {
                  setProfileModalTab('voice');
                  setProfileModalOpen(true);
                }
              }}
            >
              {deafened ? <HeadphoneOff size={16} aria-hidden="true" /> : <Headphones size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Kullanıcı ve ses ayarları"
              title="Kullanıcı Ayarları (Profil · Ses & Görüntü · Tema)"
              onClick={() => {
                if (ensureSignedIn()) {
                  setProfileModalTab('profile');
                  setProfileModalOpen(true);
                }
              }}
            >
              <Settings size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* 3. Main Content Area */}
      <main className="main-area">
        <header className="top-header">
          <div className="top-header-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              aria-label="Menüyü aç/kapat"
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            {dmMode ? (
              <MessageCircle size={19} color="var(--accent-brand)" aria-hidden="true" />
            ) : mainView === 'chat' ? (
              <Hash size={19} color="var(--text-muted)" aria-hidden="true" />
            ) : mainView === 'voice' ? (
              <Radio size={19} color="var(--accent-green)" aria-hidden="true" />
            ) : (
              <Gamepad2 size={19} color="var(--accent-yellow)" aria-hidden="true" />
            )}
            <h1>
              {!user ? (
                'Bunker — Arkadaş Grubu Merkezi'
              ) : dmMode ? (
                activeDmContact ? (
                  <button
                    type="button"
                    className="message-author-btn"
                    style={{ fontSize: 'inherit', fontWeight: 'inherit', color: 'inherit' }}
                    title="Profil ve biyografiyi gör"
                    onClick={(e) =>
                      openUserProfilePopout(
                        e,
                        {
                          uid: activeDmContact.user_id,
                          name: activeDmContact.display_name,
                          username: activeDmContact.username,
                          color: activeDmContact.avatar_color,
                          avatarUrl: activeDmContact.avatar_url,
                          isAdmin: activeDmContact.is_admin,
                        },
                        'right'
                      )
                    }
                  >
                    @{activeDmContact.display_name}
                  </button>
                ) : (
                  'Özel Mesajlar'
                )
              ) : mainView === 'voice' ? (
                activeVoiceChannel?.name || 'Ses & Yayın Sahnesi'
              ) : mainView === 'games' ? (
                'Oyun & Ortak İzle'
              ) : (
                activeTextChannel?.name || activeRoom?.name || 'Hoş Geldin'
              )}
            </h1>
          </div>

          {user && !dmMode && activeRoom && (
            <div className="view-tabs" role="tablist" aria-label="Görünüm seçimi">
              <button
                type="button"
                role="tab"
                aria-selected={mainView === 'chat'}
                className={`view-tab ${mainView === 'chat' ? 'active' : ''}`}
                onClick={() => setMainView('chat')}
              >
                <MessageSquare size={15} aria-hidden="true" />
                Sohbet
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mainView === 'games'}
                className={`view-tab ${mainView === 'games' ? 'active' : ''}`}
                onClick={() => setMainView('games')}
              >
                <Gamepad2 size={15} aria-hidden="true" />
                Oyunlar
              </button>
            </div>
          )}

          <div className="top-header-right">
            {!isStandaloneApp && (pwaInstallPrompt || isIosBrowser) && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Uygulamayı telefona/tablete yükle"
                title="Uygulamayı Ana Ekrana Yükle"
                onClick={async () => {
                  if (pwaInstallPrompt) {
                    try {
                      pwaInstallPrompt.prompt();
                      await pwaInstallPrompt.userChoice;
                      setPwaInstallPrompt(null);
                    } catch {}
                  } else if (isIosBrowser) {
                    pushToast('📱 iPhone/iPad: Safari altındaki Paylaş (⬆️) butonuna bas → "Ana Ekrana Ekle" seç.');
                  }
                }}
              >
                <Smartphone size={16} aria-hidden="true" />
              </button>
            )}
            {user && !dmMode && activeRoom && mainView === 'chat' && (
              <button
                type="button"
                className={`icon-btn mobile-members-btn ${mobileMembersOpen ? 'active' : ''}`}
                aria-label="Üyeleri göster/gizle"
                title="Üyeler"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setMobileMembersOpen((v) => !v);
                }}
              >
                <Users size={17} aria-hidden="true" />
              </button>
            )}
            {user && (
              <button
                type="button"
                className={`icon-btn ${desktopNotifsEnabled && notifPermission === 'granted' ? 'success-active' : ''}`}
                aria-label="Bilgisayar bildirimleri"
                title={
                  notifPermission === 'denied'
                    ? 'Bilgisayar bildirimleri tarayıcı tarafından engellendi'
                    : desktopNotifsEnabled && notifPermission === 'granted'
                      ? 'Bilgisayar bildirimleri açık (kapatmak için tıkla)'
                      : 'Bilgisayar bildirimlerini aç'
                }
                onClick={handleToggleDesktopNotifs}
              >
                {desktopNotifsEnabled && notifPermission !== 'denied' ? (
                  <Bell size={16} aria-hidden="true" />
                ) : (
                  <BellOff size={16} aria-hidden="true" />
                )}
              </button>
            )}
            {user && !dmMode && activeRoom && mainView === 'chat' && (
              <>
                {activeTextChannelId && (
                  <button
                    type="button"
                    className={`event-header-btn ${channelHasActiveEvent ? 'has-active' : ''}`}
                    aria-label="Etkinlik oylaması aç"
                    title={
                      channelHasActiveEvent
                        ? 'Bu kanalda zaten aktif bir etkinlik var'
                        : 'Yeni etkinlik oylaması aç'
                    }
                    onClick={() => {
                      if (channelHasActiveEvent) {
                        pushToast('Bu kanalda zaten aktif bir etkinlik var. Yeni açmak için önce mevcut etkinliği kapatın.');
                        return;
                      }
                      setCreateEventOpen(true);
                    }}
                  >
                    <BarChart3 size={15} aria-hidden="true" />
                    <span>Etkinlik</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`icon-btn ${showPinned ? 'success-active' : ''}`}
                  aria-label="Sabitlenmiş mesajlar"
                  title={`Sabitli Mesajlar (${pinnedMessages.length})`}
                  onClick={() => setShowPinned((v) => !v)}
                >
                  <Pin size={16} aria-hidden="true" />
                </button>
                <div className="header-search">
                  <Search size={14} color="var(--text-muted)" aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Mesaj ara..."
                    aria-label="Kanalda mesaj ara"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </>
            )}
            {!user && (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => openAuthModal('login')} disabled={!authReady}>
                  <LogIn size={15} aria-hidden="true" />
                  Giriş Yap
                </button>
                <button type="button" className="btn btn-primary" onClick={() => openAuthModal('register')} disabled={!authReady}>
                  Hesap Oluştur
                </button>
              </>
            )}
          </div>
        </header>

        {authHint && (
          <div style={{ padding: '10px 16px' }}>
            <div className="alert-banner" role="alert">
              <span>{authHint}</span>
            </div>
          </div>
        )}

        {desktopUpdate && (desktopUpdate.state === 'downloading' || desktopUpdate.state === 'ready') && (
          <div style={{ padding: '8px 16px 0' }}>
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexWrap: 'wrap',
                padding: '9px 14px',
                borderRadius: '10px',
                background: 'rgba(34, 197, 94, 0.14)',
                border: '1px solid rgba(34, 197, 94, 0.42)',
                color: 'var(--text-primary)',
                fontSize: '0.84rem',
              }}
            >
              <span>
                {desktopUpdate.state === 'downloading'
                  ? `⬇️ Yeni Bunker masaüstü sürümü otomatik indiriliyor... %${desktopUpdate.percent || 0}`
                  : '🚀 Yeni Bunker masaüstü sürümü hazır! Tekrar indirmene gerek yok.'}
              </span>
              {desktopUpdate.state === 'ready' && (
                <button
                  type="button"
                  className="btn btn-success"
                  style={{ padding: '5px 12px', fontSize: '0.78rem' }}
                  onClick={() => window.bunkerDesktop?.installDesktopUpdate?.()}
                >
                  Yeniden Başlat &amp; Güncelle
                </button>
              )}
            </div>
          </div>
        )}

        {/* Visitor Interactive Preview */}
        {!user ? (
          <div className="visitor-stage scroller">
            <div className="hero-card">
              <h2>Bunker — 6 Kişilik Ekibin İçin Özel Ses, Yayın ve Oyun Alanı</h2>
              <p style={{ color: 'var(--text-secondary)', maxWidth: '640px' }}>
                Kullanıcı adını ve şifreni seçip saniyeler içinde hesabını oluştur. Düşük gecikmeli sesli odalar,
                kamera, sesli ekran paylaşımı, Bas-Konuş, DM, emoji tepkileri, yanıtlar, Soundboard ve parti oyunları tek çatı altında.
              </p>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBlockStart: '4px' }}>
                <button type="button" className="btn btn-primary" onClick={() => openAuthModal('register')}>
                  <UserPlus size={16} aria-hidden="true" />
                  Hesap Oluştur
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => openAuthModal('login')}>
                  <LogIn size={16} aria-hidden="true" />
                  Giriş Yap
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={async () => {
                    try {
                      await signInAdminWithGoogle();
                    } catch (err) {
                      setAuthHint(err?.message || 'Yönetici Google girişi başlatılamadı.');
                    }
                  }}
                >
                  <AdminBadgeIcon size={15} /> Yönetici Girişi (Google)
                </button>
              </div>
            </div>

            <div className="feature-grid">
              <div className="feature-card">
                <strong>🎙️ Sesli Odalar, Kamera & Bas-Konuş</strong>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                  Yeşil konuşma halkası, kişi bazlı %0–%200 ses ayarı, kamera açma, mikrofon seçimi ve Bas-Konuş (Push-to-Talk).
                </p>
              </div>
              <div className="feature-card">
                <strong>💬 Tam Discord Sohbeti & DM</strong>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                  Mesaj yanıtlama, düzenleme, sabitleme, emoji tepkileri, ||spoiler||, yazıyor göstergesi, @bahsetme ve birebir DM.
                </p>
              </div>
              <div className="feature-card">
                <strong>🎨 Çiz & Bil + Ortak İzle</strong>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                  240+ Türkçe kelimeyle canlı çizim-tahmin oyunu, liderlik tablosu, Soundboard ve ortak YouTube izleme.
                </p>
              </div>
            </div>

            {SOUNDBOARD_ENABLED && (
              <div className="game-box">
                <strong style={{ fontSize: '0.9rem' }}>🎛️ Soundboard Önizleme (Şimdi Dene!)</strong>
                <div className="soundboard-grid">
                  {SOUNDS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="sound-btn"
                      style={{ '--sound-accent': s.color }}
                      onClick={() => playSoundEffect(s.id, 0.65)}
                    >
                      <span aria-hidden="true">{s.emoji}</span>
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : dmMode ? (
          <DmView
            user={user}
            profile={profile}
            activeContact={activeDmContact}
            isFriend={activeDmContact ? getFriendshipStatus(activeDmContact.user_id) === 'accepted' : false}
            friendStatus={activeDmContact ? getFriendshipStatus(activeDmContact.user_id) : 'none'}
            incomingRequests={incomingFriendRequests}
            onSendFriendRequest={handleSendFriendRequest}
            onAcceptFriendRequest={(uid, name) => handleRespondFriendRequest(uid, true, name)}
            onDeclineFriendRequest={(uid, name) => handleRespondFriendRequest(uid, false, name)}
            onToast={pushToast}
          />
        ) : !activeRoom ? (
          <div className="visitor-stage scroller" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
            <div className="hero-card" style={{ maxWidth: '520px', alignItems: 'center' }}>
              <h2>Hoş Geldin, {profile.displayName}! 👋</h2>
              <p style={{ color: 'var(--text-secondary)' }}>
                Kendi arkadaş grubun için yeni bir Bunker kur ya da arkadaşının gönderdiği 6 haneli davet kodunu gir.
              </p>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary" onClick={() => setCreateRoomOpen(true)}>
                  <Plus size={16} aria-hidden="true" />
                  Yeni Bunker Oluştur
                </button>
                <button type="button" className="btn btn-success" onClick={() => setJoinRoomOpen(true)}>
                  <Link2 size={16} aria-hidden="true" />
                  Davet Koduyla Katıl
                </button>
              </div>
            </div>
          </div>
        ) : mainView === 'voice' ? (
          <VoiceStage
            activeVoiceChannel={activeVoiceChannel}
            voiceChannels={voiceChannels}
            participants={activeVoiceParticipants}
            myClientId={myClientId}
            speakingMap={speakingMap}
            muted={muted}
            serverMuted={serverMuted}
            deafened={deafened}
            isAdmin={profile.isAdmin}
            pttEnabled={voiceSettings.pttEnabled}
            pttKeyLabel={PTT_KEY_LABELS[voiceSettings.pttKey] || voiceSettings.pttKey}
            pttActive={pttActive}
            localScreenStream={localScreenStream}
            localCameraStream={localCameraStream}
            remoteScreens={remoteScreens}
            remoteCameras={remoteCameras}
            watchingStreams={watchingStreams}
            mutedScreenAudioPeers={mutedScreenAudioPeers}
            screenVolumes={screenVolumes}
            peerVolumes={peerVolumes}
            onWatchStream={(peerId) => meshRef.current?.watchPeerScreen(peerId)}
            onStopWatchingStream={(peerId) => {
              meshRef.current?.stopWatchingPeerScreen(peerId);
              setMutedScreenAudioPeers((prev) => {
                if (!prev.has(peerId)) return prev;
                const next = new Set(prev);
                next.delete(peerId);
                return next;
              });
            }}
            onScreenVolumeChange={(peerId, ratio) => {
              const applied = meshRef.current?.setPeerScreenVolume(peerId, ratio) ?? ratio;
              setScreenVolumes((prev) => {
                const next = new Map(prev);
                next.set(peerId, applied);
                return next;
              });
              if (applied > 0) {
                setMutedScreenAudioPeers((prev) => {
                  if (!prev.has(peerId)) return prev;
                  const next = new Set(prev);
                  next.delete(peerId);
                  return next;
                });
              }
            }}
            onToggleStreamAudioMute={(peerId) => {
              const isMuted = meshRef.current?.togglePeerScreenAudioMuted(peerId);
              setMutedScreenAudioPeers((prev) => {
                const next = new Set(prev);
                if (isMuted) next.add(peerId);
                else next.delete(peerId);
                return next;
              });
              if (!isMuted) {
                setScreenVolumes((prev) => {
                  if ((prev.get(peerId) ?? 1) > 0) return prev;
                  const next = new Map(prev);
                  next.set(peerId, 1);
                  return next;
                });
              }
            }}
            onJoinVoice={handleJoinVoice}
            onLeaveVoice={handleLeaveVoice}
            onToggleMute={handleToggleMute}
            onToggleDeafen={handleToggleDeafen}
            onToggleScreenShare={handleToggleScreenShare}
            screenSettings={{
              resolution: voiceSettings.screenResolution || '1080p',
              fps: Number(voiceSettings.screenFps || 60),
              audio: voiceSettings.screenAudio !== false,
            }}
            onUpdateScreenSettings={(patch) =>
              handleSaveVoiceSettings({
                ...voiceSettings,
                ...patch,
              })
            }
            onToggleCamera={handleToggleCamera}
            onPeerVolumeChange={handlePeerVolumeChange}
            onPlaySound={handlePlaySound}
            onOpenVoiceSettings={() => {
              setProfileModalTab('voice');
              setProfileModalOpen(true);
            }}
            onAdminMute={handleAdminMute}
            onAdminKick={handleAdminKick}
            onUserContextMenu={openUserContextMenu}
          />
        ) : mainView === 'games' ? (
          <MiniGames
            key={activeRoomId || 'none'}
            myClientId={myClientId}
            myUserId={user?.id}
            isAdmin={profile.isAdmin}
            drawGame={drawGame}
            drawFeed={drawFeed}
            scores={scores}
            watchParty={watchParty}
            onStartDraw={() => sendWs({ type: 'draw:start' })}
            onStopDraw={() => sendWs({ type: 'draw:stop' })}
            onDrawPresence={(active) => sendWs({ type: 'draw:presence', active })}
            onSendStroke={(stroke) => {
              setDrawGame((prev) => ({ ...prev, strokes: [...prev.strokes, stroke] }));
              sendWs({ type: 'draw:stroke', stroke });
            }}
            onUndoCanvas={() => sendWs({ type: 'draw:undo' })}
            onClearCanvas={() => sendWs({ type: 'draw:clear' })}
            onSendGuess={(text) => sendWs({ type: 'draw:guess', text })}
            onSyncWatch={(payload) => sendWs({ type: 'watch:sync', ...payload })}
            onQueueAdd={(item) => sendWs({ type: 'watch:queue-add', ...item })}
            onQueueRemove={(queueId) => sendWs({ type: 'watch:queue-remove', queueId })}
            onQueuePlay={(queueId) => sendWs({ type: 'watch:queue-play', queueId })}
            onQueueNext={(endedVideoId) => sendWs({ type: 'watch:queue-next', endedVideoId })}
            onQueueClear={() => sendWs({ type: 'watch:queue-clear' })}
          />
        ) : (
          <div className="chat-body">
            <div
              className="chat-column"
              style={{ position: 'relative' }}
              onDragOver={(e) => {
                if (serverMuted || !canSendActiveText || !e.dataTransfer?.types?.includes('Files')) return;
                e.preventDefault();
                if (!chatDragOver) setChatDragOver(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setChatDragOver(false);
                }
              }}
              onDrop={(e) => {
                if (serverMuted || !canSendActiveText || !e.dataTransfer?.files?.length) return;
                e.preventDefault();
                setChatDragOver(false);
                const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
                if (file) {
                  uploadAndSendImageFile(file);
                } else {
                  pushToast('Sadece fotoğraf veya GIF dosyası bırakabilirsin.');
                }
              }}
            >
              {chatDragOver && (
                <div className="chat-drop-overlay" aria-hidden="true">
                  <div>📷 Fotoğraf / GIF göndermek için buraya bırak</div>
                  <span>PNG, JPG, WEBP veya GIF</span>
                </div>
              )}
              {showPinned && (
                <div className="pinned-drawer scroller" aria-label="Sabitlenmiş mesajlar">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.84rem' }}>📌 Sabitli Mesajlar ({pinnedMessages.length})</strong>
                    <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => setShowPinned(false)} aria-label="Kapat">
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                  {pinnedMessages.length === 0 ? (
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Bu kanalda henüz sabitlenmiş mesaj yok.</span>
                  ) : (
                    pinnedMessages.map((pm) => (
                      <div key={pm.id} className="pinned-card">
                        <div>
                          <strong style={{ color: pm.authorColor }}>{pm.authorName}</strong>{' '}
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{formatTime(pm.createdAt)}</span>
                          <p style={{ marginBlockStart: '2px' }}>{pm.text || '📷 Görsel'}</p>
                        </div>
                        {myRoomPerms.manageMessages && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 24, height: 24 }}
                            title="Sabitlemeyi kaldır"
                            onClick={() => handleTogglePin(pm)}
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              <ChannelEventCard
                roomId={activeRoomId}
                channelId={activeTextChannelId}
                userId={user?.id}
                isRoomOwner={myRoomPerms.isRoomOwner}
                isAdmin={profile.isAdmin}
                isPrimaryAdmin={isAdminUser(user)}
                roomMembers={roomMembers}
                currentUserProfile={profile}
                onActiveEventChange={setChannelHasActiveEvent}
                onToast={pushToast}
              />

              <div
                ref={messagesListRef}
                className="messages-list scroller"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                  shouldAutoScrollRef.current = distFromBottom <= 140;
                }}
              >
                {filteredMessages.length === 0 && (
                  <div style={{ marginBlockStart: 'auto', paddingBlockEnd: '12px', color: 'var(--text-secondary)' }}>
                    <h2 style={{ fontSize: '1.35rem', color: 'var(--text-primary)', marginBlockEnd: '6px' }}>
                      {searchQuery ? `"${searchQuery}" için sonuç bulunamadı` : `#${activeTextChannel?.name} kanalına hoş geldin!`}
                    </h2>
                    {!searchQuery && (
                      <p style={{ fontSize: '0.92rem' }}>
                        **kalın**, *italik*, `kod`, ||spoiler|| ve @bahsetme kullanabilir; kullanıcıların üstüne sağ tıklayarak rol/moderasyon menüsünü açabilirsin.
                      </p>
                    )}
                  </div>
                )}

                {filteredMessages.map((m, idx) => {
                  const prev = idx > 0 ? filteredMessages[idx - 1] : null;
                  const prevTime = prev?.createdAt ? new Date(prev.createdAt).getTime() : 0;
                  const currTime = m.createdAt ? new Date(m.createdAt).getTime() : 0;
                  const isCompact = Boolean(
                    !m.replyToId &&
                      prev &&
                      prev.authorId === m.authorId &&
                      Math.abs(currTime - prevTime) <= 5 * 60 * 1000
                  );
                  const canEdit = m.authorId === user.id;
                  const canPin = myRoomPerms.manageMessages;
                  const canDelete = myRoomPerms.manageMessages || m.authorId === user.id;
                  const isMentioned = messageMentionsUser(m.text, profile);
                  const msgRx = reactionsByMessage.get(m.id) || [];
                  const liveAuthor = presence.find((p) => p.uid === m.authorId);
                  const memberAuthor = roomMembers.find((rm) => rm.user_id === m.authorId);
                  const authorRoles = resolveMemberRoles(memberAuthor?.role_ids);
                  const authorNameColor = authorRoles[0]?.color || m.authorColor || 'var(--text-primary)';
                  const resolvedAvatarUrl =
                    m.authorId === user.id
                      ? profile.avatarUrl || liveAuthor?.avatarUrl || memberAuthor?.avatar_url || m.authorAvatarUrl
                      : liveAuthor?.avatarUrl || memberAuthor?.avatar_url || m.authorAvatarUrl;
                  const isBotMsg = Boolean(m.isBot || m.authorId === 'bunker-dj-bot');
                  const authorMenuTarget = isBotMsg
                    ? {
                        uid: 'bunker-dj-bot',
                        isBot: true,
                        name: 'Bunker DJ',
                        username: 'bunkerdj',
                        color: '#5865f2',
                        bannerColor: '#5865f2',
                        accentColor: '#a855f7',
                        statusMode: 'online',
                        statusText: voiceMusic?.track
                          ? `${voiceMusic.playing ? '🎵 Çalıyor:' : '⏸ Duraklatıldı:'} ${voiceMusic.track.title}`
                          : '🎵 !play <şarkı> ile müzik aç',
                        playingGame: voiceMusic?.track?.title || '',
                        profileBadge: 'Müzik Botu',
                        bio: 'Bunker resmi müzik botu 🎵\n\nMetin kanallarında kullanabileceğin komutlar:\n• !play <şarkı adı veya YouTube linki>\n• !skip · !pause · !devam · !loop · !stop',
                        isOnline: true,
                      }
                    : {
                        uid: m.authorId,
                        name: m.authorName,
                        color: m.authorColor,
                        avatarUrl: resolvedAvatarUrl,
                      };

                  return (
                    <article
                      key={m.id}
                      className={`message-item ${isCompact ? 'compact' : ''} ${isMentioned ? 'mentioned' : ''} ${
                        m.isPinned && !isMentioned ? 'pinned-msg' : ''
                      }`}
                    >
                      {isCompact ? (
                        <time className="message-compact-time">{formatTime(m.createdAt)}</time>
                      ) : (
                        <div
                          onContextMenu={(e) => {
                            if (!isBotMsg) openUserContextMenu(e, authorMenuTarget);
                          }}
                          onClick={(e) => openUserProfilePopout(e, authorMenuTarget, 'right')}
                          style={{ cursor: 'pointer', flexShrink: 0 }}
                          title={isBotMsg ? 'Bunker DJ profilini aç' : 'Biyografi için sol tıkla · Seçenekler için sağ tıkla'}
                        >
                          {isBotMsg ? (
                            <div className={`bot-avatar ${voiceMusic?.playing ? 'speaking' : ''}`} style={{ width: 34, height: 34 }} aria-hidden="true">
                              <Music2 size={17} />
                            </div>
                          ) : (
                            <Avatar
                              name={m.authorName}
                              color={m.authorColor || '#5865f2'}
                              url={resolvedAvatarUrl}
                              size={34}
                            />
                          )}
                        </div>
                      )}

                      <div className="message-content">
                        {m.replyToId && (
                          <div className="msg-reply-quote">
                            <Reply size={12} aria-hidden="true" />
                            <strong>@{m.replyAuthor || 'Kullanıcı'}</strong>
                            <span>{m.replySnippet || 'Mesaj'}</span>
                          </div>
                        )}

                        {!isCompact && (
                          <div className="message-header">
                            <button
                              type="button"
                              className="message-author-btn"
                              style={{ color: isBotMsg ? '#c084fc' : authorNameColor }}
                              onClick={(e) => openUserProfilePopout(e, authorMenuTarget, 'right')}
                              onContextMenu={(e) => {
                                if (!isBotMsg) openUserContextMenu(e, authorMenuTarget);
                              }}
                              title={isBotMsg ? 'Bunker DJ profilini aç' : 'Biyografi için sol tıkla · Seçenekler için sağ tıkla'}
                            >
                              {m.authorName}
                            </button>
                            {isBotMsg && (
                              <span className="discord-bot-badge">
                                <Check size={9} strokeWidth={3} aria-hidden="true" /> BOT
                              </span>
                            )}
                            {!isBotMsg && (memberAuthor?.is_admin || liveAuthor?.isAdmin || (m.authorId === user.id && profile.isAdmin)) && (
                              <AdminBadgeIcon size={14} />
                            )}
                            {(memberAuthor?.role === 'owner' || activeRoom?.ownerId === m.authorId) && (
                              <OwnerBadgeIcon size={14} />
                            )}
                            <time className="message-time">{formatTime(m.createdAt)}</time>
                            {m.isPinned && <Pin size={12} color="var(--accent-brand)" aria-label="Sabitlendi" />}
                          </div>
                        )}

                        {editingMsgId === m.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleSaveEdit(m.id);
                            }}
                            style={{ display: 'flex', gap: '6px', marginBlock: '4px' }}
                          >
                            <input
                              className="text-input"
                              style={{ padding: '6px 10px', fontSize: '0.9rem' }}
                              value={editingText}
                              autoFocus
                              maxLength={1000}
                              onChange={(e) => setEditingText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingMsgId(null);
                                  setEditingText('');
                                }
                              }}
                            />
                            <button type="submit" className="btn btn-primary" style={{ padding: '6px 10px', fontSize: '0.8rem' }}>
                              Kaydet
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                              onClick={() => {
                                setEditingMsgId(null);
                                setEditingText('');
                              }}
                            >
                              İptal
                            </button>
                          </form>
                        ) : (
                          m.text && (
                            <p className="message-text">
                              {formatMessageText(m.text)}
                              {m.editedAt && <span className="msg-edited-tag">(düzenlendi)</span>}
                            </p>
                          )
                        )}

                        {m.attachmentUrl && (
                          <a href={m.attachmentUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginBlockStart: '6px' }}>
                            <img
                              src={m.attachmentUrl}
                              alt="Paylaşılan görsel"
                              loading="lazy"
                              onLoad={() => scrollChatToBottom(false)}
                              style={{
                                maxWidth: 'min(420px, 100%)',
                                maxHeight: '320px',
                                borderRadius: '10px',
                                border: '1px solid var(--border-strong)',
                                display: 'block',
                              }}
                            />
                          </a>
                        )}

                        {msgRx.length > 0 && (
                          <div className="msg-reactions">
                            {msgRx.map((r) => (
                              <button
                                key={r.emoji}
                                type="button"
                                className={`reaction-pill ${r.mine ? 'mine' : ''}`}
                                onClick={() => handleToggleReaction(m.id, r.emoji)}
                              >
                                <span>{r.emoji}</span>
                                <span>{r.count}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Discord-style floating hover toolbar */}
                      <div className="msg-hover-bar">
                        {QUICK_REACTIONS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            className="msg-action-btn"
                            title={`Tepki ver: ${em}`}
                            aria-label={`Tepki ver ${em}`}
                            onClick={() => handleToggleReaction(m.id, em)}
                          >
                            {em}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="msg-action-btn"
                          title="Yanıtla"
                          aria-label="Mesajı yanıtla"
                          onClick={() => setReplyingTo(m)}
                        >
                          <Reply size={14} aria-hidden="true" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            className="msg-action-btn"
                            title="Düzenle"
                            aria-label="Mesajı düzenle"
                            onClick={() => {
                              setEditingMsgId(m.id);
                              setEditingText(m.text || '');
                            }}
                          >
                            <Pencil size={13} aria-hidden="true" />
                          </button>
                        )}
                        {canPin && (
                          <button
                            type="button"
                            className="msg-action-btn"
                            title={m.isPinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}
                            aria-label={m.isPinned ? 'Sabitlemeyi kaldır' : 'Mesajı sabitle'}
                            onClick={() => handleTogglePin(m)}
                          >
                            <Pin size={13} aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="msg-action-btn danger"
                            title="Sil"
                            aria-label="Mesajı sil"
                            onClick={() => handleDeleteMessage(m)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Typing Indicator */}
              <div className="typing-bar" aria-live="polite">
                {typingNames.length === 1 && <span>✍️ <strong>{typingNames[0]}</strong> yazıyor...</span>}
                {typingNames.length === 2 && (
                  <span>✍️ <strong>{typingNames[0]}</strong> ve <strong>{typingNames[1]}</strong> yazıyor...</span>
                )}
                {typingNames.length > 2 && <span>✍️ Birden fazla kişi yazıyor...</span>}
              </div>

              <div className="chat-composer" style={{ paddingBlockStart: 0 }}>
                <div className="composer-festive-garland" aria-hidden="true">
                  <svg className="festive-garland-svg" viewBox="0 0 900 32" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="bunkerPineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#14532d" />
                        <stop offset="50%" stopColor="#166534" />
                        <stop offset="100%" stopColor="#14532d" />
                      </linearGradient>
                    </defs>
                    {/* Sweeping pine garland wire */}
                    <path
                      d="M 0,6 Q 75,20 150,8 T 300,9 T 450,8 T 600,9 T 750,8 T 900,6"
                      fill="none"
                      stroke="url(#bunkerPineGrad)"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 0,9 Q 75,23 150,11 T 300,12 T 450,11 T 600,12 T 750,11 T 900,9"
                      fill="none"
                      stroke="#22c55e"
                      strokeOpacity="0.45"
                      strokeWidth="2.5"
                      strokeDasharray="6 6"
                    />
                    {/* Glowing holiday bulbs */}
                    <circle className="festive-bulb b1" cx="42" cy="14" r="4.5" fill="#ef4444" />
                    <circle className="festive-bulb b2" cx="105" cy="17" r="4.5" fill="#facc15" />
                    <circle className="festive-bulb b3" cx="172" cy="12" r="4.5" fill="#38bdf8" />
                    <circle className="festive-bulb b4" cx="238" cy="17" r="4.5" fill="#ec4899" />
                    <circle className="festive-bulb b1" cx="305" cy="13" r="4.5" fill="#4ade80" />
                    <circle className="festive-bulb b2" cx="372" cy="17" r="4.5" fill="#ef4444" />
                    <circle className="festive-bulb b3" cx="442" cy="12" r="4.5" fill="#facc15" />
                    <circle className="festive-bulb b4" cx="512" cy="17" r="4.5" fill="#c084fc" />
                    <circle className="festive-bulb b1" cx="582" cy="13" r="4.5" fill="#38bdf8" />
                    <circle className="festive-bulb b2" cx="652" cy="17" r="4.5" fill="#ef4444" />
                    <circle className="festive-bulb b3" cx="722" cy="12" r="4.5" fill="#4ade80" />
                    <circle className="festive-bulb b4" cx="792" cy="17" r="4.5" fill="#facc15" />
                    <circle className="festive-bulb b1" cx="858" cy="13" r="4.5" fill="#ec4899" />
                  </svg>
                  <span className="festive-ornament left">❄️</span>
                  <span className="festive-ornament center">🎄</span>
                  <span className="festive-ornament right">❄️</span>
                </div>
                {replyingTo && (
                  <div className="replying-banner">
                    <span>
                      <strong>@{replyingTo.authorName}</strong> kişisine yanıt veriliyor:{' '}
                      <em>{(replyingTo.text || '📷 Görsel').slice(0, 60)}</em>
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 22, height: 22 }}
                      aria-label="Yanıtı iptal et"
                      onClick={() => setReplyingTo(null)}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                )}

                {mentionCandidates.length > 0 && (
                  <div className="mention-picker" role="listbox" aria-label="Kullanıcı etiketle">
                    <div className="mention-picker-header">Üyeler — @etiketle</div>
                    <div className="mention-picker-list scroller">
                      {mentionCandidates.map((cand, idx) => (
                        <button
                          key={cand.key}
                          type="button"
                          role="option"
                          aria-selected={idx === mentionIndex}
                          className={`mention-picker-item ${idx === mentionIndex ? 'active' : ''}`}
                          onMouseEnter={() => setMentionIndex(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertMention(cand);
                          }}
                        >
                          <span className="mention-picker-left">
                            {cand.isEveryone ? (
                              <span className="mention-picker-everyone-icon" aria-hidden="true">@</span>
                            ) : (
                              <Avatar
                                name={cand.displayName}
                                color={cand.color}
                                avatarUrl={cand.avatarUrl}
                                size={24}
                                status={cand.isOnline ? 'online' : 'offline'}
                              />
                            )}
                            <span className="mention-picker-name">
                              {cand.isEveryone ? '@everyone' : cand.displayName}
                            </span>
                          </span>
                          <span className="mention-picker-handle">
                            {cand.isEveryone ? cand.sub : `@${cand.handle}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <ComposerMediaPicker
                  mode={mediaPickerMode}
                  onModeChange={setMediaPickerMode}
                  onSelectEmoji={insertEmojiIntoChat}
                  onSelectGif={handleSendGifUrl}
                  onClose={() => setMediaPickerMode(null)}
                />

                <form
                  className="composer-form"
                  style={replyingTo ? { borderStartStartRadius: 0, borderStartEndRadius: 0 } : undefined}
                  onSubmit={handleSendMessage}
                >
                  <button
                    type="button"
                    className={`icon-btn ${mediaPickerMode ? 'active' : ''}`}
                    aria-label="Emoji ve GIF"
                    title="Emoji & GIF"
                    disabled={uploadingImage || serverMuted || !canSendActiveText}
                    onClick={() => setMediaPickerMode((m) => (m ? null : 'emoji'))}
                  >
                    <Smile size={19} aria-hidden="true" />
                  </button>
                  <input
                    ref={chatInputRef}
                    className="composer-input"
                    type="text"
                    maxLength={1000}
                    disabled={serverMuted || !canSendActiveText}
                    placeholder={
                      serverMuted
                        ? '🔇 Yönetici tarafından susturuldun — mesaj yazamazsın.'
                        : !canSendActiveText
                          ? '🔒 Bu kanalda sadece yetkili roller mesaj yazabilir (Sadece okuma).'
                          : uploadingImage
                            ? 'Görsel yükleniyor...'
                            : `#${activeTextChannel?.name || 'genel'} kanalına mesaj yaz... (görsel sürükle veya Ctrl+V)`
                    }
                    aria-label="Mesaj yaz"
                    value={chatInput}
                    onPaste={handleComposerPaste}
                    onChange={(e) => handleComposerChange(e.target.value, e.target.selectionStart)}
                    onClick={(e) => updateMentionFromInput(e.currentTarget.value, e.currentTarget.selectionStart)}
                    onKeyUp={(e) => {
                      if (['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
                      updateMentionFromInput(e.currentTarget.value, e.currentTarget.selectionStart);
                    }}
                    onKeyDown={(e) => {
                      if (mentionCandidates.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setMentionIndex((i) => (i + 1) % mentionCandidates.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setMentionIndex((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
                      } else if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        insertMention(mentionCandidates[mentionIndex] || mentionCandidates[0]);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setMentionQuery(null);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!chatInput.trim() || uploadingImage || serverMuted || !canSendActiveText}
                    aria-label="Mesaj gönder"
                  >
                    <Send size={15} aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>

            {(mobileMenuOpen || mobileMembersOpen) && (
              <div
                className="mobile-drawer-backdrop"
                aria-hidden="true"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setMobileMembersOpen(false);
                }}
              />
            )}
            <aside className={`members-panel scroller ${mobileMembersOpen ? 'mobile-open' : ''}`} aria-label="Oda üyeleri">
              {(() => {
                const flatMembers =
                  roomMembers.length > 0
                    ? roomMembers.map((rm) => {
                        const live = presence.find((p) => p.uid === rm.user_id);
                        const isOnline = Boolean(live);
                        const isMutedMember = Boolean(rm.is_muted || live?.serverMuted);
                        const name = live?.displayName || rm.display_name || rm.username || 'Oyuncu';
                        const color = live?.avatarColor || rm.avatar_color || '#5865f2';
                        const avatarUrl =
                          rm.user_id === user.id
                            ? profile.avatarUrl || live?.avatarUrl || rm.avatar_url || null
                            : live?.avatarUrl || rm.avatar_url || null;
                        const memberRoleIds = Array.isArray(rm.role_ids) ? rm.role_ids : [];
                        const memberRoles = resolveMemberRoles(memberRoleIds);
                        return {
                          key: rm.user_id,
                          uid: rm.user_id,
                          username: rm.username || '',
                          clientId: live?.clientId || null,
                          name,
                          color,
                          nameColor: memberRoles[0]?.color || null,
                          avatarUrl,
                          isOnline,
                          isAdmin: Boolean(rm.is_admin || live?.isAdmin),
                          isOwner: Boolean(rm.role === 'owner' || activeRoom?.ownerId === rm.user_id),
                          isMuted: isMutedMember,
                          customRole: rm.custom_role || '',
                          roleColor: rm.role_color || '#5865f2',
                          roleIds: memberRoleIds,
                          roomRoles: memberRoles,
                          badges: Array.isArray(rm.badges) ? rm.badges : [],
                          awardedBadges: Array.isArray(rm.awarded_badges) ? rm.awarded_badges : [],
                          voiceChannelId: live?.voiceChannelId || null,
                          statusMode: isOnline ? live?.statusMode || 'online' : 'offline',
                          playingGame: isOnline ? live?.playingGame || '' : '',
                          sub: isMutedMember
                            ? '🔇 Susturuldu'
                            : isOnline && live?.playingGame
                              ? `${live.playingGame} oynuyor`
                              : isOnline
                                ? live?.statusText || 'Çevrimiçi'
                                : 'Çevrimdışı',
                        };
                      })
                    : presence.map((p) => ({
                        key: p.clientId,
                        uid: p.uid,
                        username: '',
                        clientId: p.clientId,
                        name: p.displayName,
                        color: p.avatarColor || '#5865f2',
                        nameColor: null,
                        avatarUrl: p.avatarUrl || null,
                        isOnline: true,
                        isAdmin: Boolean(p.isAdmin),
                        isOwner: Boolean(activeRoom?.ownerId === p.uid),
                        isMuted: Boolean(p.serverMuted),
                        customRole: '',
                        roleColor: '#5865f2',
                        roleIds: [],
                        roomRoles: [],
                        badges: [],
                        awardedBadges: [],
                        voiceChannelId: p.voiceChannelId,
                        statusMode: p.statusMode || 'online',
                        playingGame: p.playingGame || '',
                        sub: p.serverMuted
                          ? '🔇 Susturuldu'
                          : p.playingGame
                            ? `${p.playingGame} oynuyor`
                            : p.statusText || 'Çevrimiçi',
                      }));

                const onlineMembers = flatMembers.filter((m) => m.isOnline);
                const offlineMembers = flatMembers.filter((m) => !m.isOnline);
                const hoistedRoles = roomRoles.filter((r) => r.hoist);
                const groups = [];
                if (hoistedRoles.length > 0) {
                  const placed = new Set();
                  for (const hr of hoistedRoles) {
                    const groupMembers = onlineMembers.filter(
                      (m) => !placed.has(m.uid) && m.roomRoles.some((mr) => mr.id === hr.id)
                    );
                    if (groupMembers.length > 0) {
                      groupMembers.forEach((m) => placed.add(m.uid));
                      groups.push({ id: hr.id, label: hr.name, color: hr.color, members: groupMembers });
                    }
                  }
                  const restOnline = onlineMembers.filter((m) => !placed.has(m.uid));
                  if (restOnline.length > 0) {
                    groups.push({ id: '_online', label: 'Çevrimiçi', color: null, members: restOnline });
                  }
                } else if (onlineMembers.length > 0) {
                  groups.push({ id: '_online', label: 'Çevrimiçi', color: null, members: onlineMembers });
                }
                if (offlineMembers.length > 0) {
                  groups.push({ id: '_offline', label: 'Çevrimdışı', color: null, members: offlineMembers });
                }

                return groups.map((grp) => (
                  <React.Fragment key={grp.id}>
                    <div className="member-role-group-heading">
                      {grp.color && <span className="role-chip-dot" style={{ backgroundColor: grp.color }} />}
                      <span>
                        {grp.label} — {grp.members.length}
                      </span>
                    </div>
                    {grp.members.map((m) => (
                      <div
                        key={m.key}
                        className="member-row"
                        style={{ opacity: m.isOnline ? 1 : 0.6 }}
                        onClick={(e) => openUserProfilePopout(e, m, 'left')}
                        onContextMenu={(e) => openUserContextMenu(e, m)}
                        title="Biyografi için sol tıkla · İşlemler için sağ tıkla"
                      >
                        <div className="avatar-wrap">
                          <Avatar
                            name={m.name}
                            color={m.color}
                            url={m.avatarUrl}
                            size={32}
                            className={m.clientId && speakingMap.get(m.clientId) ? 'speaking' : ''}
                          />
                          {m.isOnline && <span className={`status-dot ${m.statusMode}`} />}
                        </div>
                        <div className="user-meta">
                          <span className="user-name">
                            <span className="truncate" style={m.nameColor ? { color: m.nameColor } : undefined}>
                              {m.name}
                            </span>
                            {m.isAdmin && <AdminBadgeIcon size={15} />}
                            {m.isOwner && <OwnerBadgeIcon size={15} />}
                            {(m.awardedBadges || []).slice(0, 2).map((bid) => (
                              <CustomBadgeIcon key={bid} id={bid} size={14} />
                            ))}
                            {m.roomRoles?.[0] && (
                              <span
                                className="role-pill"
                                style={{
                                  backgroundColor: `${m.roomRoles[0].color || '#5865f2'}2b`,
                                  color: m.roomRoles[0].color || '#ffffff',
                                  border: `1px solid ${m.roomRoles[0].color || '#5865f2'}66`,
                                }}
                              >
                                {m.roomRoles[0].name}
                              </span>
                            )}
                          </span>
                          <span className="user-sub">{m.sub}</span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26, flexShrink: 0 }}
                          title="Kullanıcı menüsü (sağ tık)"
                          aria-label={`${m.name} seçenekleri`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openUserContextMenu(e, m);
                          }}
                        >
                          <MoreVertical size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </React.Fragment>
                ));
              })()}

              <div className="member-role-group-heading">
                <span className="role-chip-dot" style={{ backgroundColor: '#5865f2' }} />
                <span>BOTLAR — 1</span>
              </div>
              <div
                className="member-row bot-member-row"
                role="button"
                tabIndex={0}
                onClick={(e) =>
                  openUserProfilePopout(
                    e,
                    {
                      uid: 'bunker-dj-bot',
                      isBot: true,
                      name: 'Bunker DJ',
                      username: 'bunkerdj',
                      color: '#5865f2',
                      bannerColor: '#5865f2',
                      accentColor: '#a855f7',
                      statusMode: 'online',
                      statusText: voiceMusic?.track
                        ? `${voiceMusic.playing ? '🎵 Çalıyor:' : '⏸ Duraklatıldı:'} ${voiceMusic.track.title}`
                        : '🎵 !play <şarkı> ile müzik aç',
                      playingGame: voiceMusic?.track?.title || '',
                      profileBadge: 'Müzik Botu',
                      bio: 'Bunker resmi müzik botu 🎵\n\nMetin kanallarında kullanabileceğin komutlar:\n• !play <şarkı adı veya YouTube linki>\n• !skip · !pause · !devam · !loop · !stop',
                      isOnline: true,
                    },
                    'left'
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (activeVoiceChannelId) {
                      setMusicDrawerOpenSignal((n) => n + 1);
                    } else {
                      pushToast("🎵 Bunker DJ'i açmak için önce bir ses kanalına bağlan!");
                    }
                  }
                }}
                title="Bunker DJ profilini aç · Sohbette !play, !skip, !pause, !stop yazabilirsin"
              >
                <div className="avatar-wrap">
                  <div className={`bot-avatar ${voiceMusic?.playing ? 'speaking' : ''}`} aria-hidden="true">
                    <Music2 size={16} />
                  </div>
                  <span className="status-dot online" />
                </div>
                <div className="user-meta">
                  <span className="user-name">
                    <span className="truncate" style={{ color: '#c084fc' }}>Bunker DJ</span>
                    <span className="discord-bot-badge">
                      <Check size={9} strokeWidth={3} aria-hidden="true" /> BOT
                    </span>
                  </span>
                  <span
                    className="user-sub"
                    style={voiceMusic?.track ? { color: voiceMusic.playing ? 'var(--accent-green)' : 'var(--text-secondary)' } : undefined}
                  >
                    {voiceMusic?.track
                      ? `${voiceMusic.playing ? '🎵 Dinliyor:' : '⏸ Duraklatıldı:'} ${voiceMusic.track.title}`
                      : '🎵 !play <şarkı> ile müzik aç'}
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Discord-style Left-Click User Profile & Bio Popout */}
      <UserProfilePopout
        popout={profilePopout}
        currentUserId={user?.id}
        friendStatus={profilePopout?.target?.uid ? getFriendshipStatus(profilePopout.target.uid) : 'none'}
        onClose={() => setProfilePopout(null)}
        onOpenDm={(targetUid) => openDmWith(targetUid)}
        onSendQuickDm={handleSendQuickDm}
        onSendFriendRequest={handleSendFriendRequest}
        onAcceptFriendRequest={(uid, name) => handleRespondFriendRequest(uid, true, name)}
        onDeclineFriendRequest={(uid, name) => handleRespondFriendRequest(uid, false, name)}
        onRemoveFriend={handleRemoveFriend}
        onMention={handleMentionUser}
        onEditOwnProfile={() => {
          setProfileModalTab('profile');
          setProfileModalOpen(true);
        }}
        onOpenContextMenu={(e, target) => openUserContextMenu(e, target)}
        onOpenMusicPanel={() => {
          if (activeVoiceChannelId) {
            setMusicDrawerOpenSignal((n) => n + 1);
          } else {
            pushToast("🎵 Bunker DJ'i açmak için önce bir ses kanalına bağlan!");
          }
        }}
      />

      {/* Discord-style Right-Click User Context Menu */}
      <UserContextMenu
        menu={contextMenu}
        currentUserId={user?.id}
        isAdmin={profile.isAdmin}
        friendStatus={contextMenu?.target?.uid ? getFriendshipStatus(contextMenu.target.uid) : 'none'}
        canManageRoles={myRoomPerms.manageRoles}
        canMute={myRoomPerms.muteMembers}
        canKick={myRoomPerms.kickMembers}
        canMoveVoice={canMoveVoice}
        peerVolume={
          contextMenu?.target?.voiceClientId ? (peerVolumes.get(contextMenu.target.voiceClientId) ?? 1) : 1
        }
        onClose={() => setContextMenu(null)}
        onDm={(target) => openDmWith(target.uid)}
        onSendFriendRequest={handleSendFriendRequest}
        onAcceptFriendRequest={(uid, name) => handleRespondFriendRequest(uid, true, name)}
        onDeclineFriendRequest={(uid, name) => handleRespondFriendRequest(uid, false, name)}
        onRemoveFriend={handleRemoveFriend}
        onMention={handleMentionUser}
        onVolumeChange={handlePeerVolumeChange}
        onOpenProfile={() => {
          setProfileModalTab('profile');
          setProfileModalOpen(true);
        }}
        onRole={(target) => setRoleModalMember(target)}
        onManageBadges={(target) => setBadgeModalMember(target)}
        onMute={handleAdminMute}
        onDisconnectVoice={(target) => handleMoveVoiceMember(target, '')}
        onKick={handleAdminKick}
        onBan={handleAdminBan}
      />

      {/* Global Right-Click Cut / Copy / Paste / Link / Image Context Menu */}
      <GlobalContextMenu onToast={pushToast} />

      {/* Toasts */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            className="toast-item"
            style={{ cursor: 'pointer', textAlign: 'center' }}
            onClick={() => setToasts([])}
            title="Kapatmak için tıkla"
          >
            {t.text}
          </button>
        ))}
      </div>

      {/* Native <dialog> Modals */}
      <CreateRoomModal
        open={createRoomOpen}
        userId={user?.id}
        onClose={() => setCreateRoomOpen(false)}
        onCreate={handleCreateRoom}
      />
      <JoinRoomModal
        open={joinRoomOpen}
        initialCode={pendingInviteCode}
        onClose={() => setJoinRoomOpen(false)}
        onJoin={handleJoinRoom}
      />
      <CreateChannelModal
        open={createChannelOpen}
        defaultType={createChannelDefaultType}
        roomRoles={roomRoles}
        onClose={() => setCreateChannelOpen(false)}
        onCreate={handleCreateChannel}
      />
      <ChannelSettingsModal
        open={Boolean(editingChannel)}
        channel={editingChannel}
        roomRoles={roomRoles}
        onClose={() => setEditingChannel(null)}
        onSave={handleUpdateChannel}
      />
      <InviteModal open={inviteModalOpen} room={activeRoom} onClose={() => setInviteModalOpen(false)} />
      <ProfileModal
        open={profileModalOpen}
        initialTab={profileModalTab}
        userId={user?.id}
        profile={profile}
        voiceSettings={voiceSettings}
        themeId={themeId}
        versionInfo={versionInfo}
        updateAvailable={updateAvailable}
        onCheckForUpdates={checkForUpdates}
        onApplyUpdate={() => window.location.reload()}
        onChangeTheme={(id) => {
          const next = applyTheme(id);
          setThemeId(next);
        }}
        onClose={() => setProfileModalOpen(false)}
        onSave={handleSaveProfile}
        onSaveVoiceSettings={handleSaveVoiceSettings}
        onSignOut={signOutUser}
      />
      <RoomSettingsModal
        open={roomSettingsOpen}
        initialTab={roomSettingsTab}
        userId={user?.id}
        room={activeRoom}
        isAdmin={profile.isAdmin}
        canEditGeneral={myRoomPerms.canEditGeneral}
        canManageRoles={myRoomPerms.manageRoles}
        bans={roomBans}
        roomRoles={roomRoles}
        roomMembers={roomMembers}
        onClose={() => setRoomSettingsOpen(false)}
        onUpdate={handleUpdateRoom}
        onRegenerateCode={handleRegenerateInvite}
        onDelete={handleDeleteRoom}
        onUnban={handleAdminUnban}
        onCreateRoomRole={handleCreateRoomRole}
        onUpdateRoomRole={handleUpdateRoomRole}
        onDeleteRoomRole={handleDeleteRoomRole}
        onToggleMemberRole={handleToggleMemberRole}
      />
      <RoleModal
        open={Boolean(roleModalMember)}
        member={roleModalMember}
        roomRoles={roomRoles}
        onClose={() => setRoleModalMember(null)}
        onSaveMemberRoles={handleSaveMemberRoomRoles}
        onOpenRoleManager={
          myRoomPerms.manageRoles
            ? () => {
                setRoomSettingsTab('roles');
                setRoomSettingsOpen(true);
              }
            : undefined
        }
      />
      <AdminBadgesModal
        open={Boolean(badgeModalMember)}
        member={badgeModalMember}
        onClose={() => setBadgeModalMember(null)}
        onSaveBadges={handleSaveMemberBadges}
      />
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onLoginUsername={async (creds) => {
          await loginWithUsername(creds);
          pushToast('Hoş geldin! Giriş yapıldı.');
        }}
        onRegisterUsername={async (creds) => {
          const res = await registerWithUsername(creds);
          pushToast(`🎉 Hoş geldin @${res.username}! Hesabın oluşturuldu.`);
        }}
        onAdminGoogleLogin={signInAdminWithGoogle}
      />
      <CreateEventModal
        open={createEventOpen}
        roomId={activeRoomId}
        channelId={activeTextChannelId}
        userId={user?.id}
        onClose={() => setCreateEventOpen(false)}
        onCreated={() => pushToast('📊 Etkinlik oylaması başlatıldı!')}
      />
    </div>
  );
}
