import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Copy,
  Check,
  Camera,
  Trash2,
  Ban,
  ImagePlus,
  Sparkles,
  Plus,
  Tag,
  Settings,
  ArrowUp,
  ArrowDown,
  Mic,
  Volume2,
  Palette,
  User,
  RefreshCw,
  Download,
  LogOut,
  Lock,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import {
  PERSONAL_BADGES,
  ADMIN_AWARD_BADGES,
  AdminBadgeIcon,
  CustomBadgeIcon,
  mergeUserBadges,
} from './BadgeIcons.jsx';
import { uploadProfileAvatar, uploadProfileBanner, uploadRoomIcon } from '../supabase.js';
import { BUNKER_THEMES } from '../themes.js';
import { DEFAULT_VOICE_SFX, VOICE_SFX_PACKS, playVoiceSfx } from '../soundboard.js';
import {
  DEFAULT_VOICE_SETTINGS,
  NOISE_SUPPRESSION_PROFILES,
  rmsToDb,
  formatKeyEventToShortcut,
  formatShortcutLabel,
} from '../webrtc.js';

const ROOM_ICONS = ['🎮', '🔥', '⚡', '🎧', '🚀', '🏆', '🍕', '👾'];
const AVATAR_COLORS = ['#5865f2', '#23a559', '#f0b232', '#da373c', '#eb459e', '#00a8fc', '#9b59b6', '#e67e22'];
const BANNER_COLORS = ['#f59e0b', '#5865f2', '#23a559', '#da373c', '#eb459e', '#00a8fc', '#8b5cf6', '#14b8a6'];

function useNativeDialog(open, onClose) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Light-dismiss fallback when closedby="any" is unsupported
    let cleanupFallback = null;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e) => {
        pressedOutside = outside(e);
      };
      const onUp = (e) => {
        if (pressedOutside && outside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback?.();
    };
  }, [onClose]);

  return ref;
}

export function CreateRoomModal({ open, userId, onClose, onCreate }) {
  const dialogRef = useNativeDialog(open, onClose);
  const iconFileRef = useRef(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🎮');
  const [iconUrl, setIconUrl] = useState('');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [iconError, setIconError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setIconError('');
    }
  }, [open]);

  async function handleIconFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userId) return;
    setIconError('');
    setUploadingIcon(true);
    try {
      const url = await uploadRoomIcon(userId, file);
      if (url) setIconUrl(url);
    } catch (err) {
      setIconError(err?.message || 'Oda fotoğrafı yüklenemedi.');
    } finally {
      setUploadingIcon(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await onCreate({ name: clean, icon, iconUrl: iconUrl || null });
      setName('');
      setIconUrl('');
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="create-room-title">
      <div className="modal-inner scroller" style={{ maxHeight: '88dvh' }}>
        <div className="modal-header">
          <h1 id="create-room-title">Yeni Bunker Oluştur</h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="profile-avatar-picker">
            <div className="room-icon-preview">
              {iconUrl ? (
                <img src={iconUrl} alt="Oda simgesi" className="rail-icon-img" />
              ) : (
                <span>{icon}</span>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: 0 }}>
              <input
                ref={iconFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                style={{ display: 'none' }}
                onChange={handleIconFileChange}
              />
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '7px 12px', fontSize: '0.82rem' }}
                  disabled={uploadingIcon || !userId}
                  onClick={() => iconFileRef.current?.click()}
                >
                  <Camera size={14} aria-hidden="true" />
                  {uploadingIcon ? 'Yükleniyor...' : 'Oda Fotoğrafı / GIF'}
                </button>
                {iconUrl && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '7px 10px', fontSize: '0.82rem', color: 'var(--accent-red)' }}
                    disabled={uploadingIcon}
                    onClick={() => setIconUrl('')}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Kaldır
                  </button>
                )}
              </div>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Sol menüdeki oda simgesi için fotoğraf veya hareketli GIF ekle
              </span>
              {iconError && (
                <span style={{ fontSize: '0.76rem', color: 'var(--accent-red)' }} role="alert">
                  {iconError}
                </span>
              )}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="room-name-input">Bunker Adı</label>
            <input
              id="room-name-input"
              className="text-input"
              type="text"
              maxLength={50}
              required
              autoFocus
              placeholder="Örn. Gece Tayfası"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label>Emoji Simge (Fotoğraf yoksa görünür)</label>
            <div className="emoji-picker">
              {ROOM_ICONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  className={`emoji-opt ${icon === em ? 'active' : ''}`}
                  onClick={() => setIcon(em)}
                  aria-label={`Simge ${em}`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Vazgeç
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || uploadingIcon || !name.trim()}>
              {busy ? 'Oluşturuluyor...' : 'Oluştur'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

export function JoinRoomModal({ open, initialCode = '', onClose, onJoin }) {
  const dialogRef = useNativeDialog(open, onClose);
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  async function handleSubmit(e) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setError('');
    setBusy(true);
    try {
      await onJoin(clean);
      setCode('');
      onClose();
    } catch (err) {
      setError(err?.message || "Bunker'a katılınamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="join-room-title">
      <div className="modal-inner">
        <div className="modal-header">
          <h1 id="join-room-title">Davet Koduyla Katıl</h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="form-field">
            <label htmlFor="invite-code-input">Davet Kodu</label>
            <input
              id="invite-code-input"
              className="text-input"
              type="text"
              maxLength={10}
              required
              autoFocus
              placeholder="Örn. BNK84X"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </div>
          {error && (
            <div className="alert-banner" role="alert">
              <span>{error}</span>
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Vazgeç
            </button>
            <button type="submit" className="btn btn-success" disabled={busy || code.trim().length < 6}>
              {busy ? 'Katılınıyor...' : "Bunker'a Katıl"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function ChannelRolePermissionsFields({
  type = 'text',
  roomRoles = [],
  isPrivate,
  setIsPrivate,
  allowedViewRoleIds,
  setAllowedViewRoleIds,
  restrictSend,
  setRestrictSend,
  allowedSendRoleIds,
  setAllowedSendRoleIds,
}) {
  function toggleId(list, setter, id) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  const isVoice = type === 'voice';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', borderBlockStart: '1px solid var(--border-subtle)', paddingBlockStart: '12px' }}>
      <label className="role-perm-row">
        <input
          type="checkbox"
          checked={isPrivate}
          onChange={(e) => {
            const next = e.target.checked;
            setIsPrivate(next);
            if (!next) setAllowedViewRoleIds([]);
          }}
        />
        <span className="role-perm-text">
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Lock size={13} aria-hidden="true" />
            Özel Kanal (Sadece Seçili Roller Görsün)
          </strong>
          <span>
            Açıkken sadece seçtiğin roller, oda kurucusu ve yöneticiler bu {isVoice ? 'ses' : 'metin'} kanalını görebilir.
          </span>
        </span>
      </label>

      {isPrivate && (
        <div className="role-editor-card" style={{ padding: '10px 12px', gap: '8px' }}>
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Kanalı Görebilecek Roller
          </span>
          {roomRoles.length === 0 ? (
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Bu odada henüz rol yok (Oda Ayarları → Roller sekmesinden ekleyebilirsin). Şimdilik sadece kurucu ve yöneticiler görür.
            </span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '140px' }} className="scroller">
              {roomRoles.map((r) => {
                const checked = allowedViewRoleIds.includes(r.id);
                return (
                  <label
                    key={r.id}
                    className={`member-role-option ${checked ? 'active' : ''}`}
                    style={{ '--role-c': r.color || '#5865f2', padding: '6px 9px' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleId(allowedViewRoleIds, setAllowedViewRoleIds, r.id)}
                    />
                    <span className="role-chip-dot" style={{ backgroundColor: r.color || '#5865f2' }} />
                    <span className="truncate" style={{ fontSize: '0.82rem', fontWeight: 700, color: r.color || 'var(--text-primary)' }}>
                      {r.name}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      <label className="role-perm-row">
        <input
          type="checkbox"
          checked={restrictSend}
          onChange={(e) => {
            const next = e.target.checked;
            setRestrictSend(next);
            if (!next) setAllowedSendRoleIds([]);
          }}
        />
        <span className="role-perm-text">
          <strong>
            {isVoice ? '🎙️ Ses Kanalına Katılım / Konuşma Kısıtla' : '💬 Mesaj Göndermeyi Rollere Kısıtla'}
          </strong>
          <span>
            {isVoice
              ? 'Açıkken sadece seçili roller bu ses kanalına bağlanıp konuşabilir (diğerleri sadece kimin olduğunu görür).'
              : 'Açıkken sadece seçili roller mesaj yazabilir (ör. #duyurular — diğerleri sadece okur).'}
          </span>
        </span>
      </label>

      {restrictSend && (
        <div className="role-editor-card" style={{ padding: '10px 12px', gap: '8px' }}>
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {isVoice ? 'Ses Kanalına Bağlanabilecek Roller' : 'Mesaj Yazabilecek Roller'}
          </span>
          {roomRoles.length === 0 ? (
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Bu odada henüz rol yok. Şimdilik sadece kurucu ve yöneticiler {isVoice ? 'bağlanabilir' : 'yazabilir'}.
            </span>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '140px' }} className="scroller">
              {roomRoles.map((r) => {
                const checked = allowedSendRoleIds.includes(r.id);
                return (
                  <label
                    key={r.id}
                    className={`member-role-option ${checked ? 'active' : ''}`}
                    style={{ '--role-c': r.color || '#5865f2', padding: '6px 9px' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleId(allowedSendRoleIds, setAllowedSendRoleIds, r.id)}
                    />
                    <span className="role-chip-dot" style={{ backgroundColor: r.color || '#5865f2' }} />
                    <span className="truncate" style={{ fontSize: '0.82rem', fontWeight: 700, color: r.color || 'var(--text-primary)' }}>
                      {r.name}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function CreateChannelModal({ open, defaultType = 'text', roomRoles = [], onClose, onCreate }) {
  const dialogRef = useNativeDialog(open, onClose);
  const [name, setName] = useState('');
  const [type, setType] = useState(defaultType);
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowedViewRoleIds, setAllowedViewRoleIds] = useState([]);
  const [restrictSend, setRestrictSend] = useState(false);
  const [allowedSendRoleIds, setAllowedSendRoleIds] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setType(defaultType);
      setIsPrivate(false);
      setAllowedViewRoleIds([]);
      setRestrictSend(false);
      setAllowedSendRoleIds([]);
    }
  }, [defaultType, open]);

  async function handleSubmit(e) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await onCreate({
        name: clean,
        type,
        isPrivate,
        allowedViewRoleIds: isPrivate ? allowedViewRoleIds : [],
        allowedSendRoleIds: restrictSend ? allowedSendRoleIds : [],
      });
      setName('');
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="create-channel-title">
      <div className="modal-inner scroller" style={{ maxHeight: '88dvh' }}>
        <div className="modal-header">
          <h1 id="create-channel-title">Yeni Kanal Ekle</h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="form-field">
            <label htmlFor="channel-type-select">Kanal Türü</label>
            <select
              id="channel-type-select"
              className="text-input"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="text"># Metin Kanalı</option>
              <option value="voice">🔊 Ses &amp; Yayın Kanalı</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="channel-name-input">Kanal Adı</label>
            <input
              id="channel-name-input"
              className="text-input"
              type="text"
              maxLength={40}
              required
              autoFocus
              placeholder={type === 'voice' ? 'Örn. Valorant Squad' : 'Örn. duyurular'}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <ChannelRolePermissionsFields
            type={type}
            roomRoles={roomRoles}
            isPrivate={isPrivate}
            setIsPrivate={setIsPrivate}
            allowedViewRoleIds={allowedViewRoleIds}
            setAllowedViewRoleIds={setAllowedViewRoleIds}
            restrictSend={restrictSend}
            setRestrictSend={setRestrictSend}
            allowedSendRoleIds={allowedSendRoleIds}
            setAllowedSendRoleIds={setAllowedSendRoleIds}
          />

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Vazgeç
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
              {busy ? 'Ekleniyor...' : 'Kanal Oluştur'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

export function ChannelSettingsModal({ open, channel, roomRoles = [], onClose, onSave }) {
  const dialogRef = useNativeDialog(open, onClose);
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowedViewRoleIds, setAllowedViewRoleIds] = useState([]);
  const [restrictSend, setRestrictSend] = useState(false);
  const [allowedSendRoleIds, setAllowedSendRoleIds] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && channel) {
      setName(channel.name || '');
      setIsPrivate(Boolean(channel.isPrivate));
      setAllowedViewRoleIds(Array.isArray(channel.allowedViewRoleIds) ? channel.allowedViewRoleIds : []);
      const sendIds = Array.isArray(channel.allowedSendRoleIds) ? channel.allowedSendRoleIds : [];
      setRestrictSend(sendIds.length > 0);
      setAllowedSendRoleIds(sendIds);
    }
  }, [open, channel]);

  async function handleSubmit(e) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean || !channel) return;
    setBusy(true);
    try {
      await onSave(channel.id, {
        name: clean,
        isPrivate,
        allowedViewRoleIds: isPrivate ? allowedViewRoleIds : [],
        allowedSendRoleIds: restrictSend ? allowedSendRoleIds : [],
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="channel-settings-title">
      <div className="modal-inner scroller" style={{ maxHeight: '88dvh' }}>
        <div className="modal-header">
          <h1 id="channel-settings-title">
            Kanal İzinleri — {channel?.type === 'voice' ? '🔊' : '#'} {channel?.name}
          </h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="form-field">
            <label htmlFor="edit-channel-name-input">Kanal Adı</label>
            <input
              id="edit-channel-name-input"
              className="text-input"
              type="text"
              maxLength={40}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <ChannelRolePermissionsFields
            type={channel?.type || 'text'}
            roomRoles={roomRoles}
            isPrivate={isPrivate}
            setIsPrivate={setIsPrivate}
            allowedViewRoleIds={allowedViewRoleIds}
            setAllowedViewRoleIds={setAllowedViewRoleIds}
            restrictSend={restrictSend}
            setRestrictSend={setRestrictSend}
            allowedSendRoleIds={allowedSendRoleIds}
            setAllowedSendRoleIds={setAllowedSendRoleIds}
          />

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Vazgeç
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
              {busy ? 'Kaydediliyor...' : 'İzinleri Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

export function InviteModal({ open, room, onClose }) {
  const dialogRef = useNativeDialog(open, onClose);
  const [copied, setCopied] = useState(false);

  const inviteUrl = room
    ? `${window.location.origin}/?join=${encodeURIComponent(room.inviteCode)}`
    : '';

  async function copyLink() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="invite-modal-title">
      <div className="modal-inner">
        <div className="modal-header">
          <h1 id="invite-modal-title">Arkadaşlarını Davet Et</h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {room && (
          <>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              <strong>{room.name}</strong> Bunker odasına arkadaşlarını çağırmak için aşağıdaki bağlantıyı veya kodu paylaş:
            </p>
            <div className="form-field">
              <label htmlFor="invite-link-read">Davet Bağlantısı</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input id="invite-link-read" className="text-input" readOnly value={inviteUrl} />
                <button type="button" className="btn btn-primary" onClick={copyLink}>
                  {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                  {copied ? 'Kopyalandı' : 'Kopyala'}
                </button>
              </div>
            </div>
            <div
              style={{
                background: 'var(--bg-rail)',
                padding: '12px',
                borderRadius: 'var(--radius-sm)',
                textAlign: 'center',
                fontWeight: 800,
                letterSpacing: '0.2em',
                fontSize: '1.15rem',
                color: 'var(--accent-green)',
              }}
            >
              {room.inviteCode}
            </div>
          </>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Tamam
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function ProfileModal({
  open,
  initialTab = 'profile',
  userId,
  profile,
  voiceSettings,
  themeId = 'tactical',
  versionInfo = null,
  updateAvailable = false,
  onCheckForUpdates,
  onApplyUpdate,
  onChangeTheme,
  onClose,
  onSave,
  onSaveVoiceSettings,
  onSignOut,
}) {
  const dialogRef = useNativeDialog(open, onClose);
  const avatarFileRef = useRef(null);
  const bannerFileRef = useRef(null);

  // Mic test refs
  const micTestRef = useRef({
    stream: null,
    ctx: null,
    audioEl: null,
    rafId: 0,
    inGain: null,
    outGain: null,
    hp: null,
    comp: null,
  });

  const [activeTab, setActiveTab] = useState(initialTab || 'profile'); // 'profile' | 'voice' | 'theme'
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [statusText, setStatusText] = useState(profile.statusText || '');
  const [statusMode, setStatusMode] = useState(profile.statusMode || 'online');
  const [avatarColor, setAvatarColor] = useState(profile.avatarColor || '#5865f2');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [bannerColor, setBannerColor] = useState(profile.bannerColor || '#f59e0b');
  const [bannerUrl, setBannerUrl] = useState(profile.bannerUrl || '');
  const [accentColor, setAccentColor] = useState(profile.accentColor || '#f59e0b');
  const [favoriteGames, setFavoriteGames] = useState(profile.favoriteGames || '');
  const [profileBadge, setProfileBadge] = useState(profile.profileBadge || '');
  const [socialLink, setSocialLink] = useState(profile.socialLink || '');
  const [selectedBadges, setSelectedBadges] = useState(Array.isArray(profile.badges) ? profile.badges : []);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [bannerError, setBannerError] = useState('');

  // Full Discord-style Voice Settings state
  const mergedVoice = { ...DEFAULT_VOICE_SETTINGS, ...(voiceSettings || {}) };
  const [pttEnabled, setPttEnabled] = useState(Boolean(mergedVoice.pttEnabled));
  const [pttKey, setPttKey] = useState(mergedVoice.pttKey || 'KeyV');
  const [muteShortcut, setMuteShortcut] = useState(
    mergedVoice.muteShortcut !== undefined ? mergedVoice.muteShortcut : DEFAULT_VOICE_SETTINGS.muteShortcut
  );
  const [deafenShortcut, setDeafenShortcut] = useState(
    mergedVoice.deafenShortcut !== undefined ? mergedVoice.deafenShortcut : DEFAULT_VOICE_SETTINGS.deafenShortcut
  );
  const [overlayEnabled, setOverlayEnabled] = useState(mergedVoice.overlayEnabled !== false);
  const [overlayOnlySpeaking, setOverlayOnlySpeaking] = useState(Boolean(mergedVoice.overlayOnlySpeaking));
  const [overlayShortcut, setOverlayShortcut] = useState(
    mergedVoice.overlayShortcut !== undefined ? mergedVoice.overlayShortcut : DEFAULT_VOICE_SETTINGS.overlayShortcut
  );
  const [recordingShortcut, setRecordingShortcut] = useState(null); // null | 'mute' | 'deafen' | 'overlay'
  const [audioDeviceId, setAudioDeviceId] = useState(mergedVoice.audioDeviceId || '');
  const [audioOutputDeviceId, setAudioOutputDeviceId] = useState(mergedVoice.audioOutputDeviceId || '');
  const [inputVolume, setInputVolume] = useState(Number(mergedVoice.inputVolume ?? 100));
  const [outputVolume, setOutputVolume] = useState(Number(mergedVoice.outputVolume ?? 100));
  const [noiseSuppression, setNoiseSuppression] = useState(mergedVoice.noiseSuppression !== false);
  const [noiseSuppressionLevel, setNoiseSuppressionLevel] = useState(mergedVoice.noiseSuppressionLevel || 'strong');
  const [echoCancellation, setEchoCancellation] = useState(mergedVoice.echoCancellation !== false);
  const [autoGainControl, setAutoGainControl] = useState(mergedVoice.autoGainControl !== false);
  const [voiceCompressor, setVoiceCompressor] = useState(mergedVoice.voiceCompressor !== false);
  const [autoSensitivity, setAutoSensitivity] = useState(mergedVoice.autoSensitivity !== false);
  const [sensitivityDb, setSensitivityDb] = useState(Number(mergedVoice.sensitivityDb ?? -52));
  const [voiceQuality, setVoiceQuality] = useState(mergedVoice.voiceQuality || 'high');
  const [voiceSfx, setVoiceSfx] = useState(mergedVoice.voiceSfx || DEFAULT_VOICE_SFX);
  const [voiceSfxVolume, setVoiceSfxVolume] = useState(Number(mergedVoice.voiceSfxVolume ?? 40));
  const [screenResolution, setScreenResolution] = useState(mergedVoice.screenResolution || '1080p');
  const [screenFps, setScreenFps] = useState(Number(mergedVoice.screenFps || 60));
  const [screenAudio, setScreenAudio] = useState(mergedVoice.screenAudio !== false);

  const [audioInputs, setAudioInputs] = useState([]);
  const [audioOutputs, setAudioOutputs] = useState([]);
  const [micTesting, setMicTesting] = useState(false);
  const [micLevelDb, setMicLevelDb] = useState(-100);
  const [micTestError, setMicTestError] = useState('');
  const [busy, setBusy] = useState(false);
  const [profileSavedFlash, setProfileSavedFlash] = useState(false);
  const wasOpenRef = useRef(false);
  const micTestCfgRef = useRef({
    noiseSuppression: mergedVoice.noiseSuppression !== false,
    noiseSuppressionLevel: mergedVoice.noiseSuppressionLevel || 'strong',
    autoSensitivity: mergedVoice.autoSensitivity !== false,
    sensitivityDb: Number(mergedVoice.sensitivityDb ?? -52),
  });
  micTestCfgRef.current = {
    noiseSuppression,
    noiseSuppressionLevel,
    autoSensitivity,
    sensitivityDb,
  };

  const supportsOutputSelect =
    typeof AudioContext !== 'undefined' &&
    (typeof AudioContext.prototype.setSinkId === 'function' ||
      (typeof HTMLMediaElement !== 'undefined' && typeof HTMLMediaElement.prototype.setSinkId === 'function'));

  function stopMicTest() {
    const t = micTestRef.current;
    if (t.rafId) cancelAnimationFrame(t.rafId);
    if (t.stream) {
      for (const tr of t.stream.getTracks()) tr.stop();
    }
    if (t.audioEl) {
      try {
        t.audioEl.pause();
        t.audioEl.srcObject = null;
      } catch {}
    }
    if (t.ctx) {
      t.ctx.close().catch(() => {});
    }
    micTestRef.current = {
      stream: null,
      ctx: null,
      audioEl: null,
      rafId: 0,
      inGain: null,
      outGain: null,
      gateGain: null,
      hp: null,
      lp: null,
      comp: null,
    };
    setMicTesting(false);
    setMicLevelDb(-100);
  }

  async function refreshAudioDevices(requestPermission = false) {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      if (requestPermission && navigator.mediaDevices.getUserMedia) {
        const tmp = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        for (const tr of tmp.getTracks()) tr.stop();
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(list.filter((d) => d.kind === 'audioinput'));
      setAudioOutputs(list.filter((d) => d.kind === 'audiooutput'));
    } catch {
      setMicTestError('Mikrofon cihaz listesine erişilemedi. Tarayıcı mikrofon iznini kontrol et.');
    }
  }

  // Only sync initial state when modal transitions from closed -> open
  // (never reset activeTab or form edits when voiceSettings/profile update live!)
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      const mv = { ...DEFAULT_VOICE_SETTINGS, ...(voiceSettings || {}) };
      setActiveTab(initialTab || 'profile');
      setDisplayName(profile.displayName || '');
      setStatusText(profile.statusText || '');
      setStatusMode(profile.statusMode || 'online');
      setAvatarColor(profile.avatarColor || '#5865f2');
      setAvatarUrl(profile.avatarUrl || '');
      setBio(profile.bio || '');
      setBannerColor(profile.bannerColor || '#f59e0b');
      setBannerUrl(profile.bannerUrl || '');
      setAccentColor(profile.accentColor || '#f59e0b');
      setFavoriteGames(profile.favoriteGames || '');
      setProfileBadge(profile.profileBadge || '');
      setSocialLink(profile.socialLink || '');
      setSelectedBadges(Array.isArray(profile.badges) ? profile.badges : []);
      setAvatarError('');
      setBannerError('');
      setMicTestError('');
      setProfileSavedFlash(false);

      setPttEnabled(Boolean(mv.pttEnabled));
      setPttKey(mv.pttKey || 'KeyV');
      setMuteShortcut(mv.muteShortcut !== undefined ? mv.muteShortcut : DEFAULT_VOICE_SETTINGS.muteShortcut);
      setDeafenShortcut(mv.deafenShortcut !== undefined ? mv.deafenShortcut : DEFAULT_VOICE_SETTINGS.deafenShortcut);
      setOverlayEnabled(mv.overlayEnabled !== false);
      setOverlayOnlySpeaking(Boolean(mv.overlayOnlySpeaking));
      setOverlayShortcut(mv.overlayShortcut !== undefined ? mv.overlayShortcut : DEFAULT_VOICE_SETTINGS.overlayShortcut);
      setRecordingShortcut(null);
      setAudioDeviceId(mv.audioDeviceId || '');
      setAudioOutputDeviceId(mv.audioOutputDeviceId || '');
      setInputVolume(Number(mv.inputVolume ?? 100));
      setOutputVolume(Number(mv.outputVolume ?? 100));
      setNoiseSuppression(mv.noiseSuppression !== false);
      setNoiseSuppressionLevel(mv.noiseSuppressionLevel || 'strong');
      setEchoCancellation(mv.echoCancellation !== false);
      setAutoGainControl(mv.autoGainControl !== false);
      setVoiceCompressor(mv.voiceCompressor !== false);
      setAutoSensitivity(mv.autoSensitivity !== false);
      setSensitivityDb(Number(mv.sensitivityDb ?? -52));
      setVoiceQuality(mv.voiceQuality || 'high');
      setVoiceSfx(mv.voiceSfx || DEFAULT_VOICE_SFX);
      setVoiceSfxVolume(Number(mv.voiceSfxVolume ?? 40));
      setScreenResolution(mv.screenResolution || '1080p');
      setScreenFps(Number(mv.screenFps || 60));
      setScreenAudio(mv.screenAudio !== false);

      refreshAudioDevices(false);
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      stopMicTest();
    }
  }, [open, initialTab, profile, voiceSettings]);

  // Cleanup mic test on unmount
  useEffect(() => () => stopMicTest(), []);

  // Live update Mic Test DSP nodes & output device while testing
  useEffect(() => {
    const t = micTestRef.current;
    if (!micTesting || !t.ctx) return;
    const now = t.ctx.currentTime;
    const prof = NOISE_SUPPRESSION_PROFILES[noiseSuppressionLevel] || NOISE_SUPPRESSION_PROFILES.strong;
    if (t.inGain) t.inGain.gain.setTargetAtTime(Math.max(0, Math.min(2, inputVolume / 100)), now, 0.02);
    if (t.outGain) t.outGain.gain.setTargetAtTime(Math.max(0, Math.min(2, outputVolume / 100)), now, 0.02);
    if (t.hp) t.hp.frequency.setTargetAtTime(noiseSuppression ? prof.hpFreq : 10, now, 0.02);
    if (t.lp) t.lp.frequency.setTargetAtTime(noiseSuppression ? prof.lpFreq : 20000, now, 0.02);
    if (t.comp) {
      t.comp.threshold.setTargetAtTime(voiceCompressor ? -20 : 0, now, 0.02);
      t.comp.ratio.setTargetAtTime(voiceCompressor ? 4 : 1, now, 0.02);
    }
    if (audioOutputDeviceId) {
      if (typeof t.ctx.setSinkId === 'function') {
        t.ctx.setSinkId(audioOutputDeviceId).catch(() => {});
      } else if (t.audioEl && typeof t.audioEl.setSinkId === 'function') {
        t.audioEl.setSinkId(audioOutputDeviceId).catch(() => {});
      }
    }
  }, [micTesting, inputVolume, outputVolume, noiseSuppression, noiseSuppressionLevel, voiceCompressor, audioOutputDeviceId]);

  async function startMicTest() {
    stopMicTest();
    setMicTestError('');
    try {
      const ns = Boolean(noiseSuppression);
      const ec = Boolean(echoCancellation);
      const agc = Boolean(autoGainControl);
      const constraints = {
        echoCancellation: ec,
        noiseSuppression: ns,
        autoGainControl: agc,
        googEchoCancellation: ec,
        googNoiseSuppression: ns,
        googNoiseSuppression2: ns,
        googHighpassFilter: ns,
        googTypingNoiseDetection: ns,
        sampleRate: { ideal: 48000 },
        ...(audioDeviceId ? { deviceId: { exact: audioDeviceId } } : {}),
      };
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: constraints, video: false });
      } catch {
        const fb = { ...constraints };
        delete fb.deviceId;
        stream = await navigator.mediaDevices.getUserMedia({ audio: fb, video: false });
      }

      // Refresh device labels now that mic permission is guaranteed
      refreshAudioDevices(false);

      const prof = NOISE_SUPPRESSION_PROFILES[noiseSuppressionLevel] || NOISE_SUPPRESSION_PROFILES.strong;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') await ctx.resume();

      const src = ctx.createMediaStreamSource(stream);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = ns ? prof.hpFreq : 10;
      hp.Q.value = 0.85;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = ns ? prof.lpFreq : 20000;
      lp.Q.value = 0.7;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = voiceCompressor ? -20 : 0;
      comp.ratio.value = voiceCompressor ? 4 : 1;

      const inGain = ctx.createGain();
      inGain.gain.value = Math.max(0, Math.min(2, inputVolume / 100));

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.25;

      const gateGain = ctx.createGain();
      gateGain.gain.value = ns ? 0 : 1;

      const outGain = ctx.createGain();
      outGain.gain.value = Math.max(0, Math.min(2, outputVolume / 100));

      src.connect(hp);
      hp.connect(lp);
      lp.connect(comp);
      comp.connect(inGain);
      inGain.connect(analyser);
      analyser.connect(gateGain);
      gateGain.connect(outGain);

      let audioEl = null;
      if (audioOutputDeviceId && typeof ctx.setSinkId === 'function') {
        outGain.connect(ctx.destination);
        ctx.setSinkId(audioOutputDeviceId).catch(() => {});
      } else if (
        audioOutputDeviceId &&
        typeof HTMLMediaElement !== 'undefined' &&
        typeof HTMLMediaElement.prototype.setSinkId === 'function'
      ) {
        const dest = ctx.createMediaStreamDestination();
        outGain.connect(dest);
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.srcObject = dest.stream;
        audioEl.setSinkId(audioOutputDeviceId).catch(() => {});
        audioEl.play().catch(() => {});
      } else {
        outGain.connect(ctx.destination);
      }

      micTestRef.current = { stream, ctx, audioEl, rafId: 0, inGain, outGain, gateGain, hp, lp, comp };
      setMicTesting(true);

      const buf = new Float32Array(512);
      const freqBuf = new Uint8Array(256);
      let gateOpen = !ns;
      let gateHoldUntil = 0;
      let noiseFloorDb = -62;

      const loop = () => {
        if (!micTestRef.current.ctx) return;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const db = rmsToDb(Math.sqrt(sum / buf.length));
        setMicLevelDb(db);

        // Apply same live noise gate to mic test so user hears real background suppression
        const cfg = micTestCfgRef.current;
        const p = NOISE_SUPPRESSION_PROFILES[cfg.noiseSuppressionLevel] || NOISE_SUPPRESSION_PROFILES.strong;
        const nowMs = Date.now();
        let active = true;
        if (!cfg.autoSensitivity) {
          const thr = Number(cfg.sensitivityDb ?? -52);
          if (db >= thr || (gateOpen && db >= thr - 4)) {
            gateHoldUntil = nowMs + 240;
            active = true;
          } else {
            active = nowMs < gateHoldUntil;
          }
        } else if (cfg.noiseSuppression) {
          if (!gateOpen && db > -95 && db < -28) {
            const clamped = Math.max(-72, Math.min(-38, db));
            const alpha = clamped < noiseFloorDb ? 0.08 : 0.025;
            noiseFloorDb = noiseFloorDb * (1 - alpha) + clamped * alpha;
          }
          const thr = Math.max(p.minGateDb, noiseFloorDb + p.gateMarginDb);
          analyser.getByteFrequencyData(freqBuf);
          const hzPerBin = (ctx.sampleRate || 48000) / 512;
          const lowBin = Math.max(1, Math.floor(260 / hzPerBin));
          const highBin = Math.min(freqBuf.length - 1, Math.ceil(3600 / hzPerBin));
          let vE = 0;
          let tE = 0;
          for (let i = 1; i < freqBuf.length; i++) {
            const v = freqBuf[i] * freqBuf[i];
            tE += v;
            if (i >= lowBin && i <= highBin) vE += v;
          }
          const ratio = tE > 0 ? vE / tE : 0;
          const openOk = db >= thr && (ratio >= p.voiceRatioMin || db >= thr + 8);
          const holdOk = gateOpen && db >= thr - 4.5;
          if (openOk || holdOk) {
            gateHoldUntil = nowMs + p.holdMs;
            active = true;
          } else {
            active = nowMs < gateHoldUntil;
          }
        }

        if (gateOpen !== active) {
          gateOpen = active;
          gateGain.gain.setTargetAtTime(active ? 1 : 0, ctx.currentTime, active ? 0.008 : 0.045);
        }

        micTestRef.current.rafId = requestAnimationFrame(loop);
      };
      micTestRef.current.rafId = requestAnimationFrame(loop);
    } catch {
      setMicTestError('Mikrofon testi başlatılamadı. Tarayıcıdan mikrofon izni verdiğinden emin ol.');
      stopMicTest();
    }
  }

  function buildCurrentVoicePayload(overrides = {}) {
    return {
      pttEnabled,
      pttKey,
      muteShortcut,
      deafenShortcut,
      overlayEnabled,
      overlayOnlySpeaking,
      overlayShortcut,
      audioDeviceId,
      audioOutputDeviceId,
      inputVolume,
      outputVolume,
      noiseSuppression,
      noiseSuppressionLevel,
      echoCancellation,
      autoGainControl,
      voiceCompressor,
      autoSensitivity,
      sensitivityDb,
      voiceQuality,
      voiceSfx,
      voiceSfxVolume,
      screenResolution,
      screenFps,
      screenAudio,
      ...overrides,
    };
  }

  function applyVoiceNow(overrides = {}) {
    onSaveVoiceSettings?.(buildCurrentVoicePayload(overrides));
  }

  const applyVoiceNowRef = useRef(applyVoiceNow);
  applyVoiceNowRef.current = applyVoiceNow;

  // Interactive key-recorder for Mute, Deafen & Overlay shortcuts
  useEffect(() => {
    if (!recordingShortcut) {
      delete document.body.dataset.recordingShortcut;
      return undefined;
    }
    document.body.dataset.recordingShortcut = 'true';
    const onKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRecordingShortcut(null);
        return;
      }
      const formatted = formatKeyEventToShortcut(e);
      if (!formatted) return;
      if (recordingShortcut === 'mute') {
        setMuteShortcut(formatted);
        applyVoiceNowRef.current({ muteShortcut: formatted });
      } else if (recordingShortcut === 'deafen') {
        setDeafenShortcut(formatted);
        applyVoiceNowRef.current({ deafenShortcut: formatted });
      } else if (recordingShortcut === 'overlay') {
        setOverlayShortcut(formatted);
        applyVoiceNowRef.current({ overlayShortcut: formatted });
      }
      setRecordingShortcut(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      delete document.body.dataset.recordingShortcut;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [recordingShortcut]);

  function togglePersonalBadge(badgeId) {
    setSelectedBadges((prev) => {
      if (prev.includes(badgeId)) return prev.filter((id) => id !== badgeId);
      if (prev.length >= 4) return [...prev.slice(1), badgeId];
      return [...prev, badgeId];
    });
  }

  async function handleAvatarFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userId) return;
    setAvatarError('');
    setUploadingAvatar(true);
    try {
      const publicUrl = await uploadProfileAvatar(userId, file);
      if (publicUrl) setAvatarUrl(publicUrl);
    } catch (err) {
      setAvatarError(err?.message || 'Profil fotoğrafı yüklenemedi.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleBannerFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userId) return;
    setBannerError('');
    setUploadingBanner(true);
    try {
      const publicUrl = await uploadProfileBanner(userId, file);
      if (publicUrl) setBannerUrl(publicUrl);
    } catch (err) {
      setBannerError(err?.message || 'Kapak görseli yüklenemedi.');
    } finally {
      setUploadingBanner(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!displayName.trim()) return;
    setBusy(true);
    try {
      await onSave({
        displayName: displayName.trim().slice(0, 32),
        statusText: statusText.trim().slice(0, 60),
        statusMode,
        avatarColor,
        avatarUrl: avatarUrl || null,
        bio: bio.trim().slice(0, 400),
        bannerColor: bannerColor || '#f59e0b',
        bannerUrl: bannerUrl || null,
        accentColor: accentColor || '#f59e0b',
        favoriteGames: favoriteGames.trim().slice(0, 160),
        profileBadge: profileBadge.trim().slice(0, 36),
        socialLink: socialLink.trim().slice(0, 160),
        badges: selectedBadges,
      });
      setProfileSavedFlash(true);
      setTimeout(() => setProfileSavedFlash(false), 2600);
    } finally {
      setBusy(false);
    }
  }

  function handleCloseModal() {
    stopMicTest();
    onClose();
  }

  const previewBadges = mergeUserBadges(profile.awardedBadges, selectedBadges);
  const meterPct = Math.max(0, Math.min(100, ((micLevelDb + 80) / 80) * 100));
  const thresholdPct = Math.max(0, Math.min(100, ((sensitivityDb + 80) / 80) * 100));
  const meterPassingGate = autoSensitivity || micLevelDb >= sensitivityDb;

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckMsg, setUpdateCheckMsg] = useState('');
  const [desktopUpdate, setDesktopUpdate] = useState(null);
  const [autoStartEnabled, setAutoStartEnabled] = useState(false);
  const [autoStartMinimized, setAutoStartMinimized] = useState(false);
  const [autoStartBusy, setAutoStartBusy] = useState(false);
  const [autoStartMsg, setAutoStartMsg] = useState('');
  const supportsAutoStart =
    typeof window !== 'undefined' && typeof window.bunkerDesktop?.setAutoStart === 'function';

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !window.bunkerDesktop) return undefined;
    let active = true;
    window.bunkerDesktop.getDesktopUpdateStatus?.().then((st) => {
      if (active && st && typeof st === 'object') setDesktopUpdate(st);
    }).catch(() => {});
    const unsub = window.bunkerDesktop.onDesktopUpdateStatus?.((st) => {
      if (active && st && typeof st === 'object') setDesktopUpdate(st);
    });
    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !supportsAutoStart) return;
    window.bunkerDesktop
      .getAutoStart()
      .then((res) => {
        if (res && typeof res === 'object') {
          setAutoStartEnabled(Boolean(res.enabled));
          setAutoStartMinimized(Boolean(res.minimized));
        }
      })
      .catch(() => {});
  }, [open, supportsAutoStart]);

  async function applyAutoStart(nextEnabled, nextMinimized) {
    if (!supportsAutoStart || autoStartBusy) return;
    setAutoStartBusy(true);
    setAutoStartMsg('');
    try {
      const res = await window.bunkerDesktop.setAutoStart({
        enabled: nextEnabled,
        minimized: nextMinimized,
      });
      if (res?.ok) {
        setAutoStartEnabled(Boolean(res.enabled));
        setAutoStartMinimized(Boolean(res.minimized));
        setAutoStartMsg(
          res.enabled
            ? res.minimized
              ? '✓ Bilgisayar açıldığında Bunker arka planda (sistem tepsisinde) başlayacak.'
              : '✓ Bilgisayar açıldığında Bunker otomatik olarak başlayacak.'
            : 'Bilgisayar başlangıcında otomatik başlatma kapatıldı.'
        );
      } else {
        setAutoStartMsg(res?.error || 'Başlangıç ayarı kaydedilemedi.');
      }
    } catch {
      setAutoStartMsg('Başlangıç ayarı güncellenirken hata oluştu.');
    } finally {
      setAutoStartBusy(false);
    }
  }

  const TAB_META = {
    profile: {
      title: 'Profil & Biyografi',
      subtitle: 'Takma adın, avatarın, kapak görselin, rozetlerin ve profil kartı görünümün.',
    },
    voice: {
      title: 'Ses & Görüntü',
      subtitle: 'Giriş/çıkış aygıtları, mikrofon testi, gürültü engelleme ve Opus ses kalitesi.',
    },
    theme: {
      title: 'Görünüm',
      subtitle: 'Bunker arayüz temanı ve renk atmosferini anında değiştir.',
    },
    updates: {
      title: 'Güncellemeler & Sürüm',
      subtitle: 'Bunker sürümünü denetle, tek tıkla yenile ve son değişiklikleri gör.',
    },
  };
  const currentMeta = TAB_META[activeTab] || TAB_META.profile;

  return (
    <dialog
      ref={dialogRef}
      className="settings-fullscreen-dialog"
      closedby="any"
      aria-labelledby="profile-modal-title"
    >
      <div className="settings-fullscreen-layout">
        {/* Left Discord-Style Vertical Sidebar */}
        <aside className="settings-sidebar-region scroller" aria-label="Kullanıcı ayar menüsü">
          <div className="settings-sidebar-nav">
            <div className="settings-mobile-topbar">
              <strong style={{ fontSize: '0.94rem' }}>Kullanıcı Ayarları</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label="Ayarları kapat"
                onClick={handleCloseModal}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="settings-nav-user-pill">
              <Avatar
                name={displayName || profile.displayName || 'Oyuncu'}
                color={avatarColor}
                url={avatarUrl || null}
                size={34}
              />
              <div style={{ minWidth: 0 }}>
                <div className="settings-nav-user-name truncate">{displayName || profile.displayName || 'Oyuncu'}</div>
                <div className="settings-nav-user-sub truncate">
                  {profile.username ? `@${profile.username}` : 'Bunker Üyesi'}
                </div>
              </div>
            </div>

            <div className="settings-nav-group" role="tablist" aria-orientation="vertical" aria-label="Ayar sekmeleri">
              <div className="settings-nav-category">Kullanıcı Ayarları</div>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'profile'}
                className={`settings-nav-item ${activeTab === 'profile' ? 'active' : ''}`}
                onClick={() => {
                  stopMicTest();
                  setActiveTab('profile');
                }}
              >
                <User size={16} aria-hidden="true" />
                <span>Profil &amp; Biyo</span>
              </button>

              <div className="settings-nav-divider" />

              <div className="settings-nav-category">Uygulama Ayarları</div>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'voice'}
                className={`settings-nav-item ${activeTab === 'voice' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('voice');
                  refreshAudioDevices(false);
                }}
              >
                <Mic size={16} aria-hidden="true" />
                <span>Ses &amp; Görüntü</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'theme'}
                className={`settings-nav-item ${activeTab === 'theme' ? 'active' : ''}`}
                onClick={() => {
                  stopMicTest();
                  setActiveTab('theme');
                }}
              >
                <Palette size={16} aria-hidden="true" />
                <span>Görünüm</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'updates'}
                className={`settings-nav-item ${activeTab === 'updates' ? 'active' : ''}`}
                onClick={() => {
                  stopMicTest();
                  setUpdateCheckMsg('');
                  setActiveTab('updates');
                }}
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span style={{ flex: 1 }}>Güncellemeler</span>
                {updateAvailable && (
                  <span
                    className="settings-nav-badge"
                    style={{ background: 'rgba(35,165,89,0.22)', borderColor: 'rgba(35,165,89,0.5)', color: '#57f287' }}
                  >
                    YENİ
                  </span>
                )}
              </button>

              {onSignOut && (
                <>
                  <div className="settings-nav-divider" />
                  <button
                    type="button"
                    className="settings-nav-item danger"
                    onClick={() => {
                      handleCloseModal();
                      onSignOut();
                    }}
                  >
                    <LogOut size={16} aria-hidden="true" />
                    <span>Çıkış Yap</span>
                  </button>
                </>
              )}
            </div>

            <div className="settings-nav-divider" />

            <div className="settings-nav-footer">
              <span>Bunker v1.1 · Tactical OS</span>
              <span style={{ opacity: 0.7 }}>ESC ile çık</span>
            </div>
          </div>
        </aside>

        {/* Right Full-Height Content Column + Floating ESC Close */}
        <section className="settings-content-region scroller">
          <div className="settings-content-shell">
            <div className="settings-content-main">
              <div className="settings-section-header">
                <div>
                  <h1 id="profile-modal-title">{currentMeta.title}</h1>
                  <p className="settings-section-sub">{currentMeta.subtitle}</p>
                </div>
                {activeTab !== 'profile' && (
                  <span className="settings-live-pill">
                    <Check size={13} aria-hidden="true" />
                    Anında uygulanır
                  </span>
                )}
                {activeTab === 'profile' && profileSavedFlash && (
                  <span className="settings-live-pill">
                    <Check size={13} aria-hidden="true" />
                    Profil kaydedildi
                  </span>
                )}
              </div>

              {/* TAB 1: PROFILE & BIO */}
              {activeTab === 'profile' && (
                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="profile-live-preview" style={{ '--preview-accent': accentColor }}>
                <div
                  className="profile-live-banner"
                  style={
                    bannerUrl
                      ? undefined
                      : {
                          background: `linear-gradient(135deg, ${bannerColor} 0%, ${accentColor}cc 55%, #12121a 100%)`,
                        }
                  }
                >
                  {bannerUrl && <img src={bannerUrl} alt="Kapak önizleme" />}
                </div>
                <div className="profile-live-body">
                  <div className="profile-live-avatar-row">
                    <div className="profile-live-avatar-ring">
                      <Avatar
                        name={displayName || profile.displayName || 'Oyuncu'}
                        color={avatarColor}
                        url={avatarUrl || null}
                        size={52}
                      />
                    </div>
                    <div className="profile-popout-right-slot" style={{ marginBlockEnd: 0 }}>
                      {(profile.isAdmin || previewBadges.length > 0) && (
                        <div className="profile-badge-tray" style={{ padding: '4px 7px' }}>
                          {profile.isAdmin && <AdminBadgeIcon size={15} />}
                          {previewBadges.map((b) => (
                            <CustomBadgeIcon key={b.id} id={b.id} size={15} />
                          ))}
                        </div>
                      )}
                      {statusText && (
                        <div className="profile-status-bubble" style={{ marginBlockEnd: '2px' }}>
                          {statusText}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.96rem' }}>{displayName || 'Oyuncu'}</strong>
                    {profile.isAdmin && <AdminBadgeIcon size={14} />}
                    {profileBadge && (
                      <span className="profile-flair-pill" style={{ '--popout-accent': accentColor }}>
                        <Sparkles size={10} aria-hidden="true" />
                        {profileBadge}
                      </span>
                    )}
                  </div>
                  {bio ? (
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                      {bio.slice(0, 140)}
                      {bio.length > 140 ? '…' : ''}
                    </p>
                  ) : (
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      Biyografi önizlemen burada görünür…
                    </p>
                  )}
                </div>
              </div>

              <div className="profile-avatar-picker">
                <Avatar
                  name={displayName || profile.displayName || 'Oyuncu'}
                  color={avatarColor}
                  url={avatarUrl || null}
                  size={58}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: 0 }}>
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    style={{ display: 'none' }}
                    onChange={handleAvatarFileChange}
                  />
                  <input
                    ref={bannerFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    style={{ display: 'none' }}
                    onChange={handleBannerFileChange}
                  />
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                      disabled={uploadingAvatar || !userId}
                      onClick={() => avatarFileRef.current?.click()}
                    >
                      <Camera size={14} aria-hidden="true" />
                      {uploadingAvatar ? 'Yükleniyor...' : 'Avatar / GIF'}
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 8px', fontSize: '0.78rem', color: 'var(--accent-red)' }}
                        disabled={uploadingAvatar}
                        onClick={() => setAvatarUrl('')}
                        title="Avatarı kaldır"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                      disabled={uploadingBanner || !userId}
                      onClick={() => bannerFileRef.current?.click()}
                    >
                      <ImagePlus size={14} aria-hidden="true" />
                      {uploadingBanner ? 'Yükleniyor...' : 'Kapak Foto / GIF'}
                    </button>
                    {bannerUrl && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 8px', fontSize: '0.78rem', color: 'var(--accent-red)' }}
                        disabled={uploadingBanner}
                        onClick={() => setBannerUrl('')}
                        title="Kapak fotoğrafını kaldır"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                    Avatar ve kapak için PNG, JPG, WEBP veya hareketli GIF (maks. 10 MB)
                  </span>
                  {avatarError && (
                    <span style={{ fontSize: '0.76rem', color: 'var(--accent-red)' }} role="alert">
                      {avatarError}
                    </span>
                  )}
                  {bannerError && (
                    <span style={{ fontSize: '0.76rem', color: 'var(--accent-red)' }} role="alert">
                      {bannerError}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="profile-name">Takma Ad</label>
                <input
                  id="profile-name"
                  className="text-input"
                  type="text"
                  maxLength={32}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="profile-status">Durum Mesajı</label>
                <input
                  id="profile-status"
                  className="text-input"
                  type="text"
                  maxLength={60}
                  placeholder="Örn. Valorant dereceli giriyor"
                  value={statusText}
                  onChange={(e) => setStatusText(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="profile-mode">Durum</label>
                <select
                  id="profile-mode"
                  className="text-input"
                  value={statusMode}
                  onChange={(e) => setStatusMode(e.target.value)}
                >
                  <option value="online">🟢 Çevrimiçi</option>
                  <option value="idle">🟡 Boşta</option>
                  <option value="dnd">🔴 Rahatsız Etmeyin</option>
                </select>
              </div>

              <div style={{ borderBlockStart: '1px solid var(--border-subtle)', paddingBlockStart: '10px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <strong style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>🪪 Biyografi &amp; Profil Kartı</strong>

                <div className="form-field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label htmlFor="profile-bio">Hakkımda (Biyografi)</label>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{bio.length}/400</span>
                  </div>
                  <textarea
                    id="profile-bio"
                    className="text-input bio-textarea"
                    maxLength={400}
                    rows={3}
                    placeholder="Kendinden bahset... **kalın**, *italik*, `kod` ve ||spoiler|| kullanabilirsin!"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="profile-badge">Özel Unvan / Rozet (isteğe bağlı)</label>
                  <input
                    id="profile-badge"
                    className="text-input"
                    type="text"
                    maxLength={36}
                    placeholder="Örn. 🎯 Keskin Nişancı · 🎧 Gece Kuşu"
                    value={profileBadge}
                    onChange={(e) => setProfileBadge(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="profile-games">Favori Oyunlar / Etiketler (virgülle ayır)</label>
                  <input
                    id="profile-games"
                    className="text-input"
                    type="text"
                    maxLength={160}
                    placeholder="Örn. Valorant, CS2, Minecraft, GTA V"
                    value={favoriteGames}
                    onChange={(e) => setFavoriteGames(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="profile-social">Bağlantı / Steam / Instagram (isteğe bağlı)</label>
                  <input
                    id="profile-social"
                    className="text-input"
                    type="text"
                    maxLength={160}
                    placeholder="Örn. steamcommunity.com/id/... veya @instagram"
                    value={socialLink}
                    onChange={(e) => setSocialLink(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label>Kapak Rengi (Kapak fotoğrafı yoksa görünür)</label>
                  <div className="profile-color-row">
                    {BANNER_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`color-swatch ${bannerColor === c ? 'active' : ''}`}
                        style={{ backgroundColor: c }}
                        aria-label={`Kapak rengi ${c}`}
                        onClick={() => setBannerColor(c)}
                      />
                    ))}
                    <input
                      type="color"
                      className="color-input-pill"
                      value={bannerColor}
                      aria-label="Özel kapak rengi seç"
                      title="Özel kapak rengi seç"
                      onChange={(e) => setBannerColor(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-field">
                  <label>Profil Kartı Çerçeve &amp; Vurgu Rengi</label>
                  <div className="profile-color-row">
                    {BANNER_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`color-swatch ${accentColor === c ? 'active' : ''}`}
                        style={{ backgroundColor: c }}
                        aria-label={`Vurgu rengi ${c}`}
                        onClick={() => setAccentColor(c)}
                      />
                    ))}
                    <input
                      type="color"
                      className="color-input-pill"
                      value={accentColor}
                      aria-label="Özel vurgu rengi seç"
                      title="Özel vurgu rengi seç"
                      onChange={(e) => setAccentColor(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label>Profil Rozetlerin (En fazla 4 tane seç)</label>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{selectedBadges.length}/4</span>
                  </div>
                  <div className="badge-picker-grid">
                    {PERSONAL_BADGES.map((b) => {
                      const active = selectedBadges.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          className={`badge-picker-item ${active ? 'active' : ''}`}
                          style={{ '--badge-accent': b.color }}
                          title={b.desc}
                          onClick={() => togglePersonalBadge(b.id)}
                        >
                          <span
                            className="badge-picker-icon"
                            style={{ backgroundColor: `${b.color}20`, border: `1px solid ${b.color}55` }}
                          >
                            {b.renderSvg(18)}
                          </span>
                          <span className="badge-picker-meta">
                            <span className="badge-picker-name">{b.name}</span>
                            <span className="badge-picker-desc">{b.desc}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {Array.isArray(profile.awardedBadges) && profile.awardedBadges.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginBlockStart: '4px' }}>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Yönetici tarafından verilen özel rozetlerin:
                      </span>
                      <div className="profile-badges-row" style={{ marginBlockStart: 0 }}>
                        {mergeUserBadges(profile.awardedBadges, []).map((b) => (
                          <span
                            key={b.id}
                            className="profile-custom-badge-pill"
                            style={{ borderColor: `${b.color}55`, backgroundColor: `${b.color}1a` }}
                            title={b.desc}
                          >
                            {b.renderSvg(13)}
                            <span>{b.name}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="form-field">
                <label>Avatar Rengi (Fotoğraf yoksa görünür)</label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-swatch ${avatarColor === c ? 'active' : ''}`}
                      style={{ backgroundColor: c }}
                      aria-label={`Renk ${c}`}
                      onClick={() => setAvatarColor(c)}
                    />
                  ))}
                </div>
              </div>

              <div className="settings-save-bar">
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {profileSavedFlash ? '✓ Profil değişikliklerin kaydedildi!' : 'Profil değişikliklerini kaydetmeyi unutma.'}
                </span>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || uploadingAvatar || uploadingBanner || !displayName.trim()}
                >
                  {busy ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
                </button>
              </div>
                </form>
              )}

              {/* TAB 2: DISCORD-STYLE VOICE & AUDIO SETTINGS */}
              {activeTab === 'voice' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Input & Output Device Selectors */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <strong style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>🎧 Giriş &amp; Çıkış Aygıtları</strong>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '4px 9px', fontSize: '0.74rem' }}
                  onClick={() => refreshAudioDevices(true)}
                  title="Cihaz isimleri görünmüyorsa mikrofon izni alarak listeyi yenile"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  Cihazları Yenile
                </button>
              </div>

              <div className="voice-settings-grid">
                <div className="form-field">
                  <label htmlFor="audio-input-select">Giriş Aygıtı (Mikrofon)</label>
                  <select
                    id="audio-input-select"
                    className="text-input"
                    value={audioDeviceId}
                    onChange={(e) => {
                      const next = e.target.value;
                      setAudioDeviceId(next);
                      applyVoiceNow({ audioDeviceId: next });
                    }}
                  >
                    <option value="">Varsayılan Mikrofon</option>
                    {audioInputs.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Mikrofon ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="audio-output-select">Çıkış Aygıtı (Kulaklık / Hoparlör)</label>
                  <select
                    id="audio-output-select"
                    className="text-input"
                    value={audioOutputDeviceId}
                    disabled={!supportsOutputSelect}
                    onChange={(e) => {
                      const next = e.target.value;
                      setAudioOutputDeviceId(next);
                      applyVoiceNow({ audioOutputDeviceId: next });
                    }}
                  >
                    <option value="">Varsayılan Çıkış Aygıtı</option>
                    {audioOutputs.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Hoparlör / Kulaklık ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Input & Output Volume Sliders (0-200%) */}
              <div className="voice-settings-grid">
                <div className="voice-slider-card">
                  <div className="voice-slider-top">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <Mic size={13} aria-hidden="true" /> Giriş Ses Seviyesi
                    </span>
                    <span className="voice-slider-val">%{inputVolume}</span>
                  </div>
                  <input
                    type="range"
                    className="voice-range"
                    min="0"
                    max="200"
                    step="5"
                    aria-label="Mikrofon giriş ses seviyesi"
                    value={inputVolume}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setInputVolume(next);
                      applyVoiceNow({ inputVolume: next });
                    }}
                  />
                </div>

                <div className="voice-slider-card">
                  <div className="voice-slider-top">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <Volume2 size={13} aria-hidden="true" /> Çıkış Ses Seviyesi
                    </span>
                    <span className="voice-slider-val">%{outputVolume}</span>
                  </div>
                  <input
                    type="range"
                    className="voice-range"
                    min="0"
                    max="200"
                    step="5"
                    aria-label="Genel çıkış ses seviyesi"
                    value={outputVolume}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setOutputVolume(next);
                      applyVoiceNow({ outputVolume: next });
                    }}
                  />
                </div>
              </div>

              {/* Discord-style Live Mic Test ("Kontrol Edelim") */}
              <div className="mic-test-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>🎙️ Mikrofon Testi</strong>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {micTesting ? `Canlı seviye: ${Math.round(micLevelDb)} dB` : 'Kendi sesini canlı dinle ve ayarla'}
                  </span>
                </div>
                <div className="mic-test-row">
                  <button
                    type="button"
                    className={`btn ${micTesting ? 'btn-danger' : 'btn-primary'}`}
                    style={{ padding: '7px 12px', fontSize: '0.8rem', flexShrink: 0 }}
                    onClick={() => (micTesting ? stopMicTest() : startMicTest())}
                  >
                    {micTesting ? 'Testi Durdur' : 'Kontrol Edelim'}
                  </button>
                  <div className="mic-meter-track" aria-label="Canlı mikrofon ses seviyesi">
                    <div
                      className="mic-meter-fill"
                      style={{
                        width: `${micTesting ? meterPct : 0}%`,
                        backgroundColor: meterPassingGate ? '#23a559' : '#f59e0b',
                      }}
                    />
                    {!pttEnabled && !autoSensitivity && (
                      <div
                        className="mic-meter-threshold"
                        style={{ left: `${thresholdPct}%` }}
                        title={`Giriş hassasiyeti eşiği: ${sensitivityDb} dB`}
                      />
                    )}
                  </div>
                </div>
                {micTestError && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--accent-red)' }} role="alert">
                    {micTestError}
                  </span>
                )}
              </div>

              {/* Input Mode: Voice Activity vs Push-to-Talk */}
              <div className="form-field">
                <label>Giriş Modu</label>
                <div className="voice-mode-grid">
                  <button
                    type="button"
                    className={`voice-mode-card ${!pttEnabled ? 'active' : ''}`}
                    onClick={() => {
                      setPttEnabled(false);
                      applyVoiceNow({ pttEnabled: false });
                    }}
                  >
                    <strong>Ses Etkinliği</strong>
                    <span>Konuştuğunda mikrofon otomatik açılır.</span>
                  </button>
                  <button
                    type="button"
                    className={`voice-mode-card ${pttEnabled ? 'active' : ''}`}
                    onClick={() => {
                      setPttEnabled(true);
                      applyVoiceNow({ pttEnabled: true });
                    }}
                  >
                    <strong>Bas-Konuş (PTT)</strong>
                    <span>Sadece belirlediğin tuşa basılı tutarken konuş.</span>
                  </button>
                </div>
              </div>

              {pttEnabled ? (
                <div className="form-field">
                  <label htmlFor="ptt-key-select">Bas-Konuş Tuşu</label>
                  <select
                    id="ptt-key-select"
                    className="text-input"
                    value={pttKey}
                    onChange={(e) => {
                      const next = e.target.value;
                      setPttKey(next);
                      applyVoiceNow({ pttKey: next });
                    }}
                  >
                    <option value="KeyV">V Tuşu</option>
                    <option value="KeyT">T Tuşu</option>
                    <option value="Space">Boşluk (Space)</option>
                    <option value="AltLeft">Sol Alt</option>
                  </select>
                </div>
              ) : (
                <div className="mic-test-box">
                  <label className="role-perm-row" style={{ border: 'none', padding: 0, background: 'transparent' }}>
                    <input
                      type="checkbox"
                      checked={autoSensitivity}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setAutoSensitivity(next);
                        applyVoiceNow({ autoSensitivity: next });
                      }}
                    />
                    <span className="role-perm-text">
                      <strong>Giriş hassasiyetini otomatik belirle</strong>
                      <span>Kapatırsan arka plan klavye/fan seslerini kesecek manuel eşik (Noise Gate) ayarlayabilirsin.</span>
                    </span>
                  </label>
                  {!autoSensitivity && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div className="voice-slider-top">
                        <span>Gürültü Kapısı Eşiği (Noise Gate)</span>
                        <span className="voice-slider-val">{sensitivityDb} dB</span>
                      </div>
                      <input
                        type="range"
                        className="voice-range"
                        min="-75"
                        max="-15"
                        step="1"
                        aria-label="Giriş hassasiyeti eşiği"
                        value={sensitivityDb}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setSensitivityDb(next);
                          applyVoiceNow({ sensitivityDb: next });
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Keyboard Shortcuts for Mute & Deafen */}
              <div style={{ borderBlockStart: '1px solid var(--border-subtle)', paddingBlockStart: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <strong style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>⌨️ Kısayol Tuşları (Mikrofon &amp; Kulaklık)</strong>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', margin: 0 }}>
                  İstediğin tek tuşu (ör. F8, F9, Numpad0) veya kombinasyonu (ör. Ctrl+Shift+M, Alt+M) atayabilirsin.
                </p>

                <div className="shortcut-row">
                  <div className="shortcut-info">
                    <strong>Mikrofonu Aç / Kapat</strong>
                    <span>Sesini tek tuşla sustur veya aç</span>
                  </div>
                  <div className="shortcut-actions">
                    <span className="shortcut-kbd">
                      {recordingShortcut === 'mute' ? 'Tuşa bas... (ESC iptal)' : formatShortcutLabel(muteShortcut)}
                    </span>
                    <button
                      type="button"
                      className={`btn ${recordingShortcut === 'mute' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                      onClick={() => setRecordingShortcut((cur) => (cur === 'mute' ? null : 'mute'))}
                    >
                      {recordingShortcut === 'mute' ? 'İptal' : 'Tuş Ata'}
                    </button>
                    {muteShortcut && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 8px', fontSize: '0.74rem' }}
                        title="Kısayolu temizle"
                        onClick={() => {
                          setMuteShortcut('');
                          setRecordingShortcut(null);
                          applyVoiceNow({ muteShortcut: '' });
                        }}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="shortcut-row">
                  <div className="shortcut-info">
                    <strong>Kulaklığı Aç / Kapat (Sağırlaştır)</strong>
                    <span>Tüm sesleri ve mikrofonu tek tuşla kapat</span>
                  </div>
                  <div className="shortcut-actions">
                    <span className="shortcut-kbd">
                      {recordingShortcut === 'deafen' ? 'Tuşa bas... (ESC iptal)' : formatShortcutLabel(deafenShortcut)}
                    </span>
                    <button
                      type="button"
                      className={`btn ${recordingShortcut === 'deafen' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                      onClick={() => setRecordingShortcut((cur) => (cur === 'deafen' ? null : 'deafen'))}
                    >
                      {recordingShortcut === 'deafen' ? 'İptal' : 'Tuş Ata'}
                    </button>
                    {deafenShortcut && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 8px', fontSize: '0.74rem' }}
                        title="Kısayolu temizle"
                        onClick={() => {
                          setDeafenShortcut('');
                          setRecordingShortcut(null);
                          applyVoiceNow({ deafenShortcut: '' });
                        }}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="shortcut-row">
                  <div className="shortcut-info">
                    <strong>Oyun İçi Arayüzü Aç / Kapat (Overlay)</strong>
                    <span>Oyundayken Bunker penceresini tek tuşla öne getir veya gizle</span>
                  </div>
                  <div className="shortcut-actions">
                    <span className="shortcut-kbd">
                      {recordingShortcut === 'overlay' ? 'Tuşa bas... (ESC iptal)' : formatShortcutLabel(overlayShortcut)}
                    </span>
                    <button
                      type="button"
                      className={`btn ${recordingShortcut === 'overlay' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                      onClick={() => setRecordingShortcut((cur) => (cur === 'overlay' ? null : 'overlay'))}
                    >
                      {recordingShortcut === 'overlay' ? 'İptal' : 'Tuş Ata'}
                    </button>
                    {overlayShortcut && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 8px', fontSize: '0.74rem' }}
                        title="Kısayolu temizle"
                        onClick={() => {
                          setOverlayShortcut('');
                          setRecordingShortcut(null);
                          applyVoiceNow({ overlayShortcut: '' });
                        }}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <label className="role-perm-row">
                  <input
                    type="checkbox"
                    checked={overlayEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setOverlayEnabled(next);
                      applyVoiceNow({ overlayEnabled: next });
                    }}
                  />
                  <div>
                    <strong>🎮 Sol Üst Oyun İçi Ses Overlay&apos;i (Masaüstü)</strong>
                    <span>Çerçevesiz (Borderless) oyunlarda sol üstte seste kimin konuştuğunu anlık gösterir</span>
                  </div>
                </label>

                {overlayEnabled && (
                  <label className="role-perm-row">
                    <input
                      type="checkbox"
                      checked={overlayOnlySpeaking}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setOverlayOnlySpeaking(next);
                        applyVoiceNow({ overlayOnlySpeaking: next });
                      }}
                    />
                    <div>
                      <strong>Overlay&apos;de sadece konuşanları göster</strong>
                      <span>Sessizdeki üyeleri gizler, yalnızca o an konuşan kişiyi gösterir</span>
                    </div>
                  </label>
                )}
              </div>

              {/* Voice Quality & Audio Processing */}
              <div style={{ borderBlockStart: '1px solid var(--border-subtle)', paddingBlockStart: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <strong style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>✨ Ses Kalitesi &amp; İşleme (DSP)</strong>

                <div className="form-field">
                  <label htmlFor="voice-quality-select">Ses İletim Kalitesi (Opus 48 kHz Fullband)</label>
                  <select
                    id="voice-quality-select"
                    className="text-input"
                    value={voiceQuality}
                    onChange={(e) => {
                      const next = e.target.value;
                      setVoiceQuality(next);
                      applyVoiceNow({ voiceQuality: next });
                    }}
                  >
                    <option value="standard">Standart (64 kbps — Düşük internet tüketimi)</option>
                    <option value="high">Yüksek — Net Ses (128 kbps · 48 kHz · Önerilen)</option>
                    <option value="studio">Stüdyo (192 kbps · Stereo · En yüksek netlik)</option>
                  </select>
                </div>

                <label className="role-perm-row">
                  <input
                    type="checkbox"
                    checked={noiseSuppression}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setNoiseSuppression(next);
                      applyVoiceNow({ noiseSuppression: next });
                    }}
                  />
                  <span className="role-perm-text">
                    <strong>Akıllı Gürültü Engelleme + Ses Kapısı (Noise Gate)</strong>
                    <span>Konuşmadığında arka planı tamamen susturur; fan, klavye ve oda uğultusunu keser.</span>
                  </span>
                </label>

                {noiseSuppression && (
                  <div className="form-field" style={{ paddingInlineStart: '24px' }}>
                    <label htmlFor="noise-level-select">Gürültü Bastırma Seviyesi</label>
                    <select
                      id="noise-level-select"
                      className="text-input"
                      value={noiseSuppressionLevel}
                      onChange={(e) => {
                        const next = e.target.value;
                        setNoiseSuppressionLevel(next);
                        applyVoiceNow({ noiseSuppressionLevel: next });
                      }}
                    >
                      <option value="standard">Standart — Sessiz odalar için doğal ton</option>
                      <option value="strong">Güçlü (Önerilen) — Fan, klima ve klavyeyi keser</option>
                      <option value="aggressive">Maksimum — Gürültülü ortam / mekanik klavye için sıkı kesim</option>
                    </select>
                  </div>
                )}

                <label className="role-perm-row">
                  <input
                    type="checkbox"
                    checked={echoCancellation}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEchoCancellation(next);
                      applyVoiceNow({ echoCancellation: next });
                    }}
                  />
                  <span className="role-perm-text">
                    <strong>Yankı Engelleme (Echo Cancellation)</strong>
                    <span>Hoparlörden çıkan arkadaş seslerinin mikrofona geri dönmesini önler.</span>
                  </span>
                </label>

                <label className="role-perm-row">
                  <input
                    type="checkbox"
                    checked={autoGainControl}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoGainControl(next);
                      applyVoiceNow({ autoGainControl: next });
                    }}
                  />
                  <span className="role-perm-text">
                    <strong>Otomatik Kazanç Kontrolü (AGC)</strong>
                    <span>Mikrofona uzak veya yakın konuştuğunda ses seviyeni otomatik dengeler.</span>
                  </span>
                </label>

                <label className="role-perm-row">
                  <input
                    type="checkbox"
                    checked={voiceCompressor}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setVoiceCompressor(next);
                      applyVoiceNow({ voiceCompressor: next });
                    }}
                  />
                  <span className="role-perm-text">
                    <strong>Ses Dengeleyici / Kompresör</strong>
                    <span>Ani bağırma ve patlamaları yumuşatır, sesini daha tok ve net iletir.</span>
                  </span>
                </label>
              </div>

              {/* Voice Join/Leave SFX */}
              <div style={{ borderBlockStart: '1px solid var(--border-subtle)', paddingBlockStart: '10px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div className="form-field">
                  <label htmlFor="voice-sfx-select">Ses Odası Giriş / Çıkış Sesi</label>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <select
                      id="voice-sfx-select"
                      className="text-input"
                      style={{ flex: 1 }}
                      value={voiceSfx}
                      onChange={(e) => {
                        const next = e.target.value;
                        setVoiceSfx(next);
                        applyVoiceNow({ voiceSfx: next });
                        if (next !== 'off' && voiceSfxVolume > 0) {
                          playVoiceSfx('join', next, (voiceSfxVolume / 100) * 0.4, { force: true });
                        }
                      }}
                    >
                      {VOICE_SFX_PACKS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    {voiceSfx !== 'off' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '8px 10px', fontSize: '0.76rem' }}
                          title="Giriş sesini dinle"
                          onClick={() => playVoiceSfx('join', voiceSfx, (voiceSfxVolume / 100) * 0.4, { force: true })}
                        >
                          ▶ Giriş
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '8px 10px', fontSize: '0.76rem' }}
                          title="Çıkış sesini dinle"
                          onClick={() => playVoiceSfx('leave', voiceSfx, (voiceSfxVolume / 100) * 0.4, { force: true })}
                        >
                          ▶ Çıkış
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {voiceSfx !== 'off' && (
                  <div className="voice-slider-card">
                    <div className="voice-slider-top">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Volume2 size={13} aria-hidden="true" /> Giriş / Çıkış Sesi Seviyesi
                      </span>
                      <span className="voice-slider-val">
                        {voiceSfxVolume === 0 ? 'Sessiz' : `%${voiceSfxVolume}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      className="voice-range"
                      min="0"
                      max="100"
                      step="5"
                      aria-label="Ses odası giriş çıkış sesi seviyesi"
                      value={voiceSfxVolume}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setVoiceSfxVolume(next);
                        applyVoiceNow({ voiceSfxVolume: next });
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Screen Share Default Quality (1080p 60/120 FPS) */}
              <div style={{ borderBlockStart: '1px solid var(--border-subtle)', paddingBlockStart: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <strong style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>🖥️ Ekran Paylaşımı Varsayılan Kalitesi</strong>

                <div className="screen-picker-grid">
                  <div className="screen-picker-group">
                    <span className="screen-picker-label">Çözünürlük</span>
                    <div className="screen-picker-pills">
                      {[
                        { id: '720p', label: '720p', sub: 'HD' },
                        { id: '1080p', label: '1080p', sub: 'Full HD' },
                        { id: '1440p', label: '1440p', sub: '2K' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`screen-pill-btn ${screenResolution === opt.id ? 'active' : ''}`}
                          onClick={() => {
                            setScreenResolution(opt.id);
                            applyVoiceNow({ screenResolution: opt.id });
                          }}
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
                      {[
                        { value: 30, label: '30 FPS', sub: 'Dengeli' },
                        { value: 60, label: '60 FPS', sub: 'Akıcı' },
                        { value: 120, label: '120 FPS', sub: 'Ultra Akıcı' },
                      ].map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          className={`screen-pill-btn ${Number(screenFps) === opt.value ? 'active' : ''}`}
                          onClick={() => {
                            setScreenFps(opt.value);
                            applyVoiceNow({ screenFps: opt.value });
                          }}
                        >
                          <strong>{opt.label}</strong>
                          <span>{opt.sub}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <label className="role-perm-row">
                  <input
                    type="checkbox"
                    checked={screenAudio}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setScreenAudio(next);
                      applyVoiceNow({ screenAudio: next });
                    }}
                  />
                  <span className="role-perm-text">
                    <strong>Ekran paylaşımında sistem / oyun sesini varsayılan olarak aç</strong>
                    <span>120 FPS için 120Hz+ monitör ve yüksek upload hızı önerilir; 60Hz monitörde tarayıcı otomatik 60 FPS&apos;e sabitler.</span>
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* TAB 3: THEME & APPEARANCE */}
          {activeTab === 'theme' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <strong style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>🎨 Görünüm &amp; Tema Seçimi</strong>
              <div className="theme-picker-grid" role="radiogroup" aria-label="Site teması">
                {BUNKER_THEMES.map((t) => {
                  const active = themeId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`theme-option-card ${active ? 'active' : ''}`}
                      onClick={() => onChangeTheme?.(t.id)}
                    >
                      <div className="theme-option-top">
                        <span className="theme-option-name">{t.name}</span>
                        <div className="theme-swatches">
                          {t.swatches.map((sw) => (
                            <span key={sw} className="theme-swatch-dot" style={{ backgroundColor: sw }} />
                          ))}
                        </div>
                      </div>
                      <span className="theme-option-sub">{t.subtitle}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: UPDATES & VERSION */}
          {activeTab === 'updates' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="role-editor-card" style={{ gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <img
                      src="/icon-192.png?v=2"
                      alt="Bunker"
                      style={{ width: 44, height: 44, borderRadius: 12, border: '1px solid var(--border-strong)' }}
                    />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontSize: '1.02rem' }}>Bunker v{versionInfo?.appVersion || '1.1'}</strong>
                        <span className="desktop-version-pill">
                          Build #{versionInfo?.buildId || 'live'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBlockStart: '2px' }}>
                        {typeof window !== 'undefined' &&
                        (Boolean(window.bunkerDesktop?.isDesktop) || navigator.userAgent.includes('BunkerDesktop'))
                          ? 'Windows Masaüstü Uygulaması (Otomatik Canlı Senkron)'
                          : 'Web / PWA Uygulaması'}
                      </div>
                    </div>
                  </div>

                  {updateAvailable ? (
                    <span className="settings-live-pill">
                      <Sparkles size={13} aria-hidden="true" />
                      Yeni güncelleme hazır!
                    </span>
                  ) : (
                    <span
                      className="settings-live-pill"
                      style={{ background: 'rgba(88, 101, 242, 0.16)', borderColor: 'rgba(88, 101, 242, 0.42)', color: '#a5b4fc' }}
                    >
                      <Check size={13} aria-hidden="true" />
                      Uygulama güncel
                    </span>
                  )}
                </div>

                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  Bunker hem web arayüzünü hem de Windows masaüstü uygulamasını otomatik günceller — yeni <code>.exe</code> çıktığında arka planda indirir ve tek tıkla kendini yeniler.
                </p>

                {desktopUpdate?.state === 'downloading' && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--accent-brand-text)', fontWeight: 600 }}>
                    ⬇️ Yeni masaüstü sürümü otomatik indiriliyor... %{desktopUpdate.percent || 0}
                  </div>
                )}

                {desktopUpdate?.state === 'error' && (
                  <div style={{ fontSize: '0.8rem', color: '#fca5a5', fontWeight: 600 }}>
                    ⚠️ Otomatik indirme hatası: {desktopUpdate.message || 'İndirilemedi.'} Aşağıdan direkt indirebilirsin.
                  </div>
                )}

                {(() => {
                  const isDesk =
                    typeof window !== 'undefined' &&
                    (Boolean(window.bunkerDesktop?.isDesktop) || navigator.userAgent.includes('BunkerDesktop'));
                  const curBuild = Number(desktopUpdate?.currentBuild || window.bunkerDesktop?.desktopBuild || 1);
                  const remBuild = Number(desktopUpdate?.remoteBuild || versionInfo?.desktopBuild || 0);
                  const deskBehind = isDesk && remBuild > curBuild;
                  return (
                    <>
                      {deskBehind && desktopUpdate?.state !== 'ready' && desktopUpdate?.state !== 'downloading' && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--accent-yellow)', fontWeight: 600 }}>
                          🆕 Yeni masaüstü sürümü hazır: Build #{remBuild} (sendeki: Build #{curBuild})
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        {desktopUpdate?.state === 'ready' && (
                          <button
                            type="button"
                            className="btn btn-success"
                            onClick={() => window.bunkerDesktop?.installDesktopUpdate?.()}
                          >
                            <RefreshCw size={15} aria-hidden="true" />
                            Yeniden Başlat &amp; Güncelle (Otomatik)
                          </button>
                        )}

                        {updateAvailable && (
                          <button
                            type="button"
                            className="btn btn-success"
                            onClick={() => onApplyUpdate?.()}
                          >
                            <RefreshCw size={15} aria-hidden="true" />
                            Şimdi Güncelle ve Yenile
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={checkingUpdate || desktopUpdate?.state === 'downloading'}
                          onClick={async () => {
                            setCheckingUpdate(true);
                            setUpdateCheckMsg('');
                            try {
                              const [res, deskRes] = await Promise.all([
                                onCheckForUpdates?.(),
                                window.bunkerDesktop?.checkDesktopUpdate?.().catch(() => null),
                              ]);
                              if (deskRes?.state === 'ready') {
                                setUpdateCheckMsg('🚀 Yeni masaüstü sürümü indi! "Yeniden Başlat & Güncelle" butonuna bas.');
                              } else if (deskRes?.state === 'downloading') {
                                setUpdateCheckMsg('⬇️ Yeni masaüstü sürümü indiriliyor...');
                              } else if (deskRes?.state === 'error') {
                                setUpdateCheckMsg(`⚠️ Otomatik indirme başarısız (${deskRes.message || 'hata'}). Sağdaki indir butonunu kullanabilirsin.`);
                              } else if (deskRes?.state === 'available-manual' || deskBehind) {
                                setUpdateCheckMsg(`🆕 Yeni masaüstü sürümü (Build #${remBuild}) hazır — indirip kurabilirsin.`);
                              } else if (!res?.ok) {
                                setUpdateCheckMsg('Sunucuya ulaşılamadı, biraz sonra tekrar dene.');
                              } else if (res.hasUpdate) {
                                setUpdateCheckMsg('✨ Yeni bir web güncellemesi bulundu! "Şimdi Güncelle ve Yenile" butonuna bas.');
                              } else {
                                setUpdateCheckMsg('✓ Zaten en güncel Bunker sürümünü kullanıyorsun.');
                              }
                            } finally {
                              setCheckingUpdate(false);
                            }
                          }}
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                          {checkingUpdate ? 'Denetleniyor...' : 'Güncellemeleri Denetle'}
                        </button>

                        {versionInfo?.desktopDownloadUrl &&
                          (!window.bunkerDesktop?.supportsAutoUpdate ||
                            deskBehind ||
                            desktopUpdate?.state === 'error' ||
                            desktopUpdate?.state === 'available-manual') && (
                            <a
                              href={versionInfo.desktopDownloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary"
                              style={{ textDecoration: 'none' }}
                            >
                              <Download size={15} aria-hidden="true" />
                              Bunker-v{versionInfo.desktopVersion || '1.1'}.exe İndir (Build #{remBuild || 4})
                            </a>
                          )}
                      </div>
                    </>
                  );
                })()}

                {updateCheckMsg && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--accent-brand)', fontWeight: 600 }}>
                    {updateCheckMsg}
                  </div>
                )}
              </div>

              <div className="role-editor-card" style={{ gap: '10px' }}>
                <strong style={{ fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                  🖥️ Bilgisayar Başlangıç Ayarları (Windows)
                </strong>
                {supportsAutoStart ? (
                  <>
                    <label className="role-perm-row" style={{ cursor: autoStartBusy ? 'wait' : 'pointer' }}>
                      <div>
                        <strong>Bilgisayar açıldığında otomatik başlat</strong>
                        <span>Windows açıldığında Bunker arka planda hazır başlasın</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={autoStartEnabled}
                        disabled={autoStartBusy}
                        onChange={(e) => applyAutoStart(e.target.checked, autoStartMinimized)}
                      />
                    </label>
                    {autoStartEnabled && (
                      <label className="role-perm-row" style={{ cursor: autoStartBusy ? 'wait' : 'pointer' }}>
                        <div>
                          <strong>Sistem tepsisinde (küçültülmüş) başlat</strong>
                          <span>Pencere açılmadan sağ alt saat yanında sessizce başlar</span>
                        </div>
                        <input
                          type="checkbox"
                          checked={autoStartMinimized}
                          disabled={autoStartBusy}
                          onChange={(e) => applyAutoStart(autoStartEnabled, e.target.checked)}
                        />
                      </label>
                    )}
                    {autoStartMsg && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--accent-green)', fontWeight: 600 }}>
                        {autoStartMsg}
                      </div>
                    )}
                  </>
                ) : (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.45 }}>
                    Bu özellik Windows masaüstü uygulaması (<code>Bunker-v{versionInfo?.desktopVersion || '1.1'}.exe</code>) içinde aktif olur.
                    Masaüstü uygulamasını indirip açtığında buradan tek tıkla otomatik başlatmayı açabilirsin.
                  </p>
                )}
              </div>

              <div className="role-editor-card" style={{ gap: '10px' }}>
                <strong style={{ fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                  📋 Bunker v{versionInfo?.appVersion || '1.1'} Sürüm Notları
                </strong>
                <ul className="updates-changelog-list">
                  {(versionInfo?.changelog || [
                    'Bunker v1.1 — Arkadaşlık isteği & sadece arkadaşlara özel mesaj (DM) sistemi.',
                    'Oda değiştirirken sesten düşmeme ve Bunker DJ ses kanalı müzik botu.',
                    'Mikrofon ve kulaklık kısayol tuşları (web + masaüstü global kısayol).',
                  ]).map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

            </div>
            <div className="settings-close-col">
              <button
                type="button"
                className="settings-close-circle"
                aria-label="Ayarları kapat (ESC)"
                title="Ayarları kapat (ESC)"
                onClick={handleCloseModal}
              >
                <X size={18} aria-hidden="true" />
              </button>
              <span className="settings-close-key">ESC</span>
            </div>
          </div>
        </section>
      </div>
    </dialog>
  );
}

const ROLE_PERMISSIONS = [
  {
    key: 'can_manage_channels',
    short: 'Kanallar',
    label: 'Kanalları Yönet',
    desc: 'Yeni metin ve ses kanalı açabilir, mevcut kanalları silebilir.',
  },
  {
    key: 'can_manage_messages',
    short: 'Mesajlar',
    label: 'Mesajları Yönet',
    desc: 'Başkalarının mesajlarını silebilir ve önemli mesajları sabitleyebilir.',
  },
  {
    key: 'can_manage_roles',
    short: 'Roller',
    label: 'Rolleri Yönet',
    desc: 'Oda içi yeni rol oluşturabilir, düzenleyebilir ve üyelere atayabilir.',
  },
  {
    key: 'can_mute_members',
    short: 'Sustur',
    label: 'Üyeleri Sustur',
    desc: 'Odadaki üyeleri susturabilir veya susturmasını kaldırabilir.',
  },
  {
    key: 'can_kick_members',
    short: 'Kick',
    label: 'Üyeleri Odadan At (Kick)',
    desc: 'Odadan üye çıkarabilir (site yöneticisi ve oda kurucusu hariç).',
  },
];

const EMPTY_ROLE_FORM = {
  name: '',
  color: '#5865f2',
  hoist: false,
  can_manage_channels: false,
  can_manage_messages: false,
  can_manage_roles: false,
  can_mute_members: false,
  can_kick_members: false,
};

export function RoomSettingsModal({
  open,
  initialTab = 'general',
  userId,
  room,
  isAdmin = false,
  canEditGeneral = true,
  canManageRoles = true,
  bans = [],
  roomRoles = [],
  roomMembers = [],
  onClose,
  onUpdate,
  onRegenerateCode,
  onDelete,
  onUnban,
  onCreateRoomRole,
  onUpdateRoomRole,
  onDeleteRoomRole,
  onToggleMemberRole,
}) {
  const dialogRef = useNativeDialog(open, onClose);
  const iconFileRef = useRef(null);
  const wasOpenRef = useRef(false);
  const [tab, setTab] = useState(canEditGeneral ? initialTab : 'roles');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🎮');
  const [iconUrl, setIconUrl] = useState('');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [iconError, setIconError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);

  // Role manager state
  const [editingRoleId, setEditingRoleId] = useState(null); // null = creating new role
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM);
  const [roleBusy, setRoleBusy] = useState(false);

  useEffect(() => {
    if (open && room && !wasOpenRef.current) {
      wasOpenRef.current = true;
      setTab(canEditGeneral ? initialTab || 'general' : 'roles');
      setName(room.name || '');
      setIcon(room.icon || '🎮');
      setIconUrl(room.iconUrl || '');
      setIconError('');
      setSavedFlash(false);
      setInviteCopied(false);
      if (roomRoles.length > 0) {
        const first = roomRoles[0];
        setEditingRoleId(first.id);
        setRoleForm({
          name: first.name || '',
          color: first.color || '#5865f2',
          hoist: Boolean(first.hoist),
          can_manage_channels: Boolean(first.can_manage_channels),
          can_manage_messages: Boolean(first.can_manage_messages),
          can_manage_roles: Boolean(first.can_manage_roles),
          can_mute_members: Boolean(first.can_mute_members),
          can_kick_members: Boolean(first.can_kick_members),
        });
      } else {
        setEditingRoleId(null);
        setRoleForm(EMPTY_ROLE_FORM);
      }
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
    }
  }, [open, room, initialTab, canEditGeneral, roomRoles]);

  // Keep selected role form synced if role list changes (e.g. deleted)
  useEffect(() => {
    if (!open || !editingRoleId) return;
    const found = roomRoles.find((r) => r.id === editingRoleId);
    if (!found) {
      setEditingRoleId(null);
      setRoleForm(EMPTY_ROLE_FORM);
    }
  }, [roomRoles, editingRoleId, open]);

  function selectRoleForEdit(r) {
    setEditingRoleId(r.id);
    setRoleForm({
      name: r.name || '',
      color: r.color || '#5865f2',
      hoist: Boolean(r.hoist),
      can_manage_channels: Boolean(r.can_manage_channels),
      can_manage_messages: Boolean(r.can_manage_messages),
      can_manage_roles: Boolean(r.can_manage_roles),
      can_mute_members: Boolean(r.can_mute_members),
      can_kick_members: Boolean(r.can_kick_members),
    });
  }

  function startNewRole() {
    setEditingRoleId(null);
    setRoleForm(EMPTY_ROLE_FORM);
  }

  async function handleIconFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userId) return;
    setIconError('');
    setUploadingIcon(true);
    try {
      const url = await uploadRoomIcon(userId, file);
      if (url) setIconUrl(url);
    } catch (err) {
      setIconError(err?.message || 'Oda fotoğrafı yüklenemedi.');
    } finally {
      setUploadingIcon(false);
    }
  }

  async function handleSubmitGeneral(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onUpdate({ name: name.trim().slice(0, 50), icon, iconUrl: iconUrl || null });
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2600);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRole(e) {
    e.preventDefault();
    const cleanName = roleForm.name.trim().slice(0, 28);
    if (!cleanName) return;
    setRoleBusy(true);
    try {
      const payload = {
        name: cleanName,
        color: roleForm.color || '#5865f2',
        hoist: Boolean(roleForm.hoist),
        can_manage_channels: Boolean(roleForm.can_manage_channels),
        can_manage_messages: Boolean(roleForm.can_manage_messages),
        can_manage_roles: Boolean(roleForm.can_manage_roles),
        can_mute_members: Boolean(roleForm.can_mute_members),
        can_kick_members: Boolean(roleForm.can_kick_members),
      };
      if (editingRoleId) {
        await onUpdateRoomRole?.(editingRoleId, payload);
      } else {
        const maxPos = roomRoles.reduce((m, r) => Math.max(m, Number(r.position || 0)), 0);
        const created = await onCreateRoomRole?.({ ...payload, position: maxPos + 10 });
        if (created?.id) {
          selectRoleForEdit(created);
        } else {
          setRoleForm(EMPTY_ROLE_FORM);
        }
      }
    } finally {
      setRoleBusy(false);
    }
  }

  async function handleMoveRolePriority(roleObj, delta) {
    if (!roleObj || !onUpdateRoomRole) return;
    setRoleBusy(true);
    try {
      await onUpdateRoomRole(roleObj.id, { position: Number(roleObj.position || 0) + delta });
    } finally {
      setRoleBusy(false);
    }
  }

  const activeEditingRole = editingRoleId ? roomRoles.find((r) => r.id === editingRoleId) : null;
  const inviteUrl = room?.inviteCode
    ? `${window.location.origin}/?join=${encodeURIComponent(room.inviteCode)}`
    : '';

  const ROOM_TAB_META = {
    general: {
      title: 'Genel Bakış',
      subtitle: 'Oda adı, sol menü fotoğrafı / GIF simgesi ve yedek emoji ayarları.',
    },
    roles: {
      title: 'Roller & Yetkiler',
      subtitle: 'Oda içi özel roller oluştur, renk ver, üye listesinde grupla ve yetki dağıt.',
    },
    invites: {
      title: 'Davet Bağlantısı',
      subtitle: 'Arkadaşlarını bu Bunker odasına çağırmak için davet kodunu paylaş veya yenile.',
    },
    bans: {
      title: 'Yasaklı Kullanıcılar',
      subtitle: 'Bu odadan yasaklanmış (banlı) kullanıcıları görüntüle ve yasağını kaldır.',
    },
  };
  const currentMeta = ROOM_TAB_META[tab] || ROOM_TAB_META.general;

  return (
    <dialog
      ref={dialogRef}
      className="settings-fullscreen-dialog"
      closedby="any"
      aria-labelledby="room-settings-title"
    >
      <div className="settings-fullscreen-layout">
        {/* Left Discord-Style Vertical Sidebar */}
        <aside className="settings-sidebar-region scroller" aria-label="Oda ayar menüsü">
          <div className="settings-sidebar-nav">
            <div className="settings-mobile-topbar">
              <strong style={{ fontSize: '0.94rem' }}>Oda Ayarları</strong>
              <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="settings-nav-user-pill">
              <div className="room-icon-preview" style={{ width: 34, height: 34, minWidth: 34, borderRadius: 10, fontSize: '1.05rem' }}>
                {iconUrl ? (
                  <img src={iconUrl} alt="" className="rail-icon-img" />
                ) : (
                  <span>{icon || room?.icon || '🎮'}</span>
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="settings-nav-user-name truncate">{name || room?.name || 'Bunker Odası'}</div>
                <div className="settings-nav-user-sub truncate">
                  {room?.inviteCode ? `Kod: ${room.inviteCode}` : 'Oda Ayarları'}
                </div>
              </div>
            </div>

            <div className="settings-nav-group" role="tablist" aria-orientation="vertical" aria-label="Oda ayar sekmeleri">
              <div className="settings-nav-category">Oda Ayarları</div>
              {canEditGeneral && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'general'}
                  className={`settings-nav-item ${tab === 'general' ? 'active' : ''}`}
                  onClick={() => setTab('general')}
                >
                  <Settings size={16} aria-hidden="true" />
                  <span>Genel Bakış</span>
                </button>
              )}
              {canManageRoles && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'roles'}
                  className={`settings-nav-item ${tab === 'roles' ? 'active' : ''}`}
                  onClick={() => setTab('roles')}
                >
                  <Tag size={16} aria-hidden="true" />
                  <span style={{ flex: 1 }}>Roller</span>
                  <span className="settings-nav-badge">{roomRoles.length}</span>
                </button>
              )}

              {canEditGeneral && (
                <>
                  <div className="settings-nav-divider" />
                  <div className="settings-nav-category">Moderasyon &amp; Davet</div>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'invites'}
                    className={`settings-nav-item ${tab === 'invites' ? 'active' : ''}`}
                    onClick={() => setTab('invites')}
                  >
                    <Copy size={16} aria-hidden="true" />
                    <span>Davet Kodu</span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'bans'}
                      className={`settings-nav-item ${tab === 'bans' ? 'active' : ''}`}
                      onClick={() => setTab('bans')}
                    >
                      <Ban size={16} aria-hidden="true" />
                      <span style={{ flex: 1 }}>Yasaklılar</span>
                      {bans.length > 0 && <span className="settings-nav-badge danger">{bans.length}</span>}
                    </button>
                  )}

                  <div className="settings-nav-divider" />
                  <button
                    type="button"
                    className="settings-nav-item danger"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onDelete();
                        onClose();
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    <span>Odayı Sil</span>
                  </button>
                </>
              )}
            </div>

            <div className="settings-nav-divider" />
            <div className="settings-nav-footer">
              <span>Bunker Oda Yönetimi</span>
              <span style={{ opacity: 0.7 }}>ESC ile çık</span>
            </div>
          </div>
        </aside>

        {/* Right Full-Height Content Column + Floating ESC Close */}
        <section className="settings-content-region scroller">
          <div className="settings-content-shell">
            <div className="settings-content-main">
              <div className="settings-section-header">
                <div>
                  <h1 id="room-settings-title">{currentMeta.title}</h1>
                  <p className="settings-section-sub">{currentMeta.subtitle}</p>
                </div>
                {tab === 'general' && savedFlash && (
                  <span className="settings-live-pill">
                    <Check size={13} aria-hidden="true" />
                    Oda güncellendi
                  </span>
                )}
              </div>

              {/* TAB 1: GENERAL OVERVIEW */}
              {tab === 'general' && canEditGeneral && (
                <form onSubmit={handleSubmitGeneral} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div className="profile-avatar-picker">
                    <div className="room-icon-preview">
                      {iconUrl ? (
                        <img src={iconUrl} alt="Oda simgesi" className="rail-icon-img" />
                      ) : (
                        <span>{icon}</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: 0 }}>
                      <input
                        ref={iconFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        style={{ display: 'none' }}
                        onChange={handleIconFileChange}
                      />
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '7px 12px', fontSize: '0.82rem' }}
                          disabled={uploadingIcon || !userId}
                          onClick={() => iconFileRef.current?.click()}
                        >
                          <Camera size={14} aria-hidden="true" />
                          {uploadingIcon ? 'Yükleniyor...' : 'Oda Fotoğrafı / GIF'}
                        </button>
                        {iconUrl && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '7px 10px', fontSize: '0.82rem', color: 'var(--accent-red)' }}
                            disabled={uploadingIcon}
                            onClick={() => setIconUrl('')}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            Kaldır
                          </button>
                        )}
                      </div>
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        Sol menüdeki oda simgesi için fotoğraf veya hareketli GIF ekle
                      </span>
                      {iconError && (
                        <span style={{ fontSize: '0.76rem', color: 'var(--accent-red)' }} role="alert">
                          {iconError}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="form-field">
                    <label htmlFor="edit-room-name">Bunker Adı</label>
                    <input
                      id="edit-room-name"
                      className="text-input"
                      type="text"
                      maxLength={50}
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div className="form-field">
                    <label>Yedek Emoji Simgesi</label>
                    <div className="emoji-picker">
                      {ROOM_ICONS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          className={`emoji-opt ${icon === em ? 'active' : ''}`}
                          onClick={() => setIcon(em)}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="settings-save-bar">
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {savedFlash ? '✓ Oda ayarları kaydedildi!' : 'Oda adı ve simge değişikliklerini kaydet.'}
                    </span>
                    <button type="submit" className="btn btn-primary" disabled={busy || uploadingIcon || !name.trim()}>
                      {busy ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: ROLES & PERMISSIONS */}
              {tab === 'roles' && canManageRoles && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* Roles Selector Strip */}
                  <div className="roles-chip-strip">
                    <button
                      type="button"
                      className={`role-manage-chip create ${editingRoleId === null ? 'active' : ''}`}
                      onClick={startNewRole}
                    >
                      <Plus size={13} aria-hidden="true" />
                      Yeni Rol
                    </button>
                    {roomRoles.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className={`role-manage-chip ${editingRoleId === r.id ? 'active' : ''}`}
                        style={{ '--role-c': r.color || '#5865f2' }}
                        onClick={() => selectRoleForEdit(r)}
                      >
                        <span className="role-chip-dot" style={{ backgroundColor: r.color || '#5865f2' }} />
                        <span className="truncate">{r.name}</span>
                      </button>
                    ))}
                  </div>

                  {/* Role Editor Form */}
                  <form onSubmit={handleSaveRole} className="role-editor-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <strong style={{ fontSize: '0.88rem' }}>
                        {editingRoleId ? `Rolü Düzenle: ${activeEditingRole?.name || ''}` : 'Yeni Oda Rolü Oluştur'}
                      </strong>
                      {activeEditingRole && (
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 26, height: 26 }}
                            title="Önceliği yükselt (Üye listesinde daha üstte görünür)"
                            disabled={roleBusy}
                            onClick={() => handleMoveRolePriority(activeEditingRole, 10)}
                          >
                            <ArrowUp size={13} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 26, height: 26 }}
                            title="Önceliği düşür"
                            disabled={roleBusy}
                            onClick={() => handleMoveRolePriority(activeEditingRole, -10)}
                          >
                            <ArrowDown size={13} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="form-field">
                      <label htmlFor="room-role-name">Rol Adı</label>
                      <input
                        id="room-role-name"
                        className="text-input"
                        type="text"
                        maxLength={28}
                        required
                        placeholder="Örn. Moderatör, Kaptan, VIP, Gece Tayfası"
                        value={roleForm.name}
                        onChange={(e) => setRoleForm((prev) => ({ ...prev, name: e.target.value }))}
                      />
                    </div>

                    <div className="form-field">
                      <label>Rol Rengi (İsim &amp; Etiket Rengi)</label>
                      <div className="profile-color-row">
                        {AVATAR_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={`color-swatch ${roleForm.color === c ? 'active' : ''}`}
                            style={{ backgroundColor: c }}
                            aria-label={`Rol rengi ${c}`}
                            onClick={() => setRoleForm((prev) => ({ ...prev, color: c }))}
                          />
                        ))}
                        <input
                          type="color"
                          className="color-input-pill"
                          value={roleForm.color}
                          aria-label="Özel rol rengi seç"
                          title="Özel rol rengi seç"
                          onChange={(e) => setRoleForm((prev) => ({ ...prev, color: e.target.value }))}
                        />
                      </div>
                    </div>

                    <label className="role-perm-row">
                      <input
                        type="checkbox"
                        checked={roleForm.hoist}
                        onChange={(e) => setRoleForm((prev) => ({ ...prev, hoist: e.target.checked }))}
                      />
                      <span className="role-perm-text">
                        <strong>Üye listesinde ayrı grupta göster</strong>
                        <span>Bu role sahip üyeler sağ panelde kendi rol başlığı altında gruplanır.</span>
                      </span>
                    </label>

                    <div className="form-field" style={{ gap: '6px' }}>
                      <label>Oda İçi Yetkiler</label>
                      {ROLE_PERMISSIONS.map((perm) => (
                        <label key={perm.key} className="role-perm-row">
                          <input
                            type="checkbox"
                            checked={Boolean(roleForm[perm.key])}
                            onChange={(e) =>
                              setRoleForm((prev) => ({ ...prev, [perm.key]: e.target.checked }))
                            }
                          />
                          <span className="role-perm-text">
                            <strong>{perm.label}</strong>
                            <span>{perm.desc}</span>
                          </span>
                        </label>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'space-between', marginBlockStart: '4px' }}>
                      {editingRoleId ? (
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '7px 12px', fontSize: '0.82rem' }}
                          disabled={roleBusy}
                          onClick={async () => {
                            setRoleBusy(true);
                            try {
                              await onDeleteRoomRole?.(editingRoleId);
                              startNewRole();
                            } finally {
                              setRoleBusy(false);
                            }
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          Rolü Sil
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="submit"
                        className="btn btn-primary"
                        style={{ padding: '7px 14px', fontSize: '0.84rem' }}
                        disabled={roleBusy || !roleForm.name.trim()}
                      >
                        {roleBusy ? 'Kaydediliyor...' : editingRoleId ? 'Rolü Güncelle' : 'Rolü Oluştur'}
                      </button>
                    </div>
                  </form>

                  {/* Quick Member Assignment for the Selected Role */}
                  {activeEditingRole && roomMembers.length > 0 && (
                    <div className="role-members-box">
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                        Bu Role Sahip Üyeler ({roomMembers.filter((m) => (m.role_ids || []).includes(activeEditingRole.id)).length})
                      </div>
                      <div className="role-members-list scroller">
                        {roomMembers.map((m) => {
                          const hasRole = (m.role_ids || []).includes(activeEditingRole.id);
                          return (
                            <label key={m.user_id} className="role-member-toggle">
                              <input
                                type="checkbox"
                                checked={hasRole}
                                disabled={roleBusy}
                                onChange={async () => {
                                  setRoleBusy(true);
                                  try {
                                    await onToggleMemberRole?.(m.user_id, activeEditingRole.id, !hasRole);
                                  } finally {
                                    setRoleBusy(false);
                                  }
                                }}
                              />
                              <Avatar
                                name={m.display_name || m.username || '?'}
                                color={m.avatar_color || '#5865f2'}
                                url={m.avatar_url || null}
                                size={24}
                              />
                              <span className="truncate" style={{ flex: 1, fontSize: '0.83rem', fontWeight: 600 }}>
                                {m.display_name || m.username || 'Oyuncu'}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: INVITE CODE */}
              {tab === 'invites' && canEditGeneral && (
                <div className="role-editor-card" style={{ gap: '14px' }}>
                  <div className="form-field">
                    <label htmlFor="room-settings-invite-url">Davet Bağlantısı</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input id="room-settings-invite-url" className="text-input" readOnly value={inviteUrl} />
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={async () => {
                          if (!inviteUrl) return;
                          try {
                            await navigator.clipboard.writeText(inviteUrl);
                            setInviteCopied(true);
                            setTimeout(() => setInviteCopied(false), 2000);
                          } catch {}
                        }}
                      >
                        {inviteCopied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                        {inviteCopied ? 'Kopyalandı' : 'Kopyala'}
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      background: 'var(--bg-sidebar)',
                      border: '1px solid var(--border-subtle)',
                      padding: '16px',
                      borderRadius: '10px',
                      textAlign: 'center',
                      fontWeight: 800,
                      letterSpacing: '0.24em',
                      fontSize: '1.3rem',
                      color: 'var(--accent-green)',
                    }}
                  >
                    {room?.inviteCode || '—'}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      Eski davet kodunu geçersiz kılıp yeni bir kod üretmek için yenileyebilirsin.
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onRegenerateCode();
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      Davet Kodunu Yenile
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 4: BANNED USERS (ADMIN) */}
              {tab === 'bans' && isAdmin && canEditGeneral && (
                <div className="ban-list-section" style={{ border: 'none', padding: 0 }}>
                  {bans.length === 0 ? (
                    <div className="role-editor-card" style={{ alignItems: 'center', padding: '28px 16px', textAlign: 'center' }}>
                      <Ban size={26} color="var(--text-muted)" aria-hidden="true" />
                      <strong style={{ fontSize: '0.9rem' }}>Yasaklı Kullanıcı Yok</strong>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        Bu odada şu anda yasaklı (banlı) kullanıcı bulunmuyor.
                      </span>
                    </div>
                  ) : (
                    <div className="ban-list scroller" style={{ maxHeight: 'none' }}>
                      {bans.map((b) => (
                        <div key={b.user_id} className="ban-row">
                          <Avatar
                            name={b.display_name || b.username || '?'}
                            color={b.avatar_color || '#5865f2'}
                            url={b.avatar_url || null}
                            size={34}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: '0.86rem', fontWeight: 600 }} className="truncate">
                              {b.display_name || b.username || 'Kullanıcı'}
                            </div>
                            {b.username && (
                              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>@{b.username}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await onUnban?.(b.user_id, b.display_name || b.username || 'Kullanıcı');
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Yasağı Kaldır
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="settings-close-col">
              <button
                type="button"
                className="settings-close-circle"
                aria-label="Oda ayarlarını kapat (ESC)"
                title="Oda ayarlarını kapat (ESC)"
                onClick={onClose}
              >
                <X size={18} aria-hidden="true" />
              </button>
              <span className="settings-close-key">ESC</span>
            </div>
          </div>
        </section>
      </div>
    </dialog>
  );
}

export function RoleModal({
  open,
  member,
  roomRoles = [],
  onClose,
  onSaveMemberRoles,
  onOpenRoleManager,
}) {
  const dialogRef = useNativeDialog(open, onClose);
  const [selectedIds, setSelectedIds] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && member) {
      setSelectedIds(Array.isArray(member.roleIds) ? member.roleIds : []);
    }
  }, [open, member]);

  function toggleRoleId(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    try {
      await onSaveMemberRoles?.(member.uid, selectedIds);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="role-modal-title">
      <div className="modal-inner scroller" style={{ maxHeight: '86dvh' }}>
        <div className="modal-header">
          <h1 id="role-modal-title">Roller — {member?.name}</h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {roomRoles.length === 0 ? (
            <div className="role-empty-state">
              <p>Bu odada henüz oluşturulmuş bir rol yok.</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onClose();
                  onOpenRoleManager?.();
                }}
              >
                <Plus size={15} aria-hidden="true" />
                İlk Oda Rolünü Oluştur
              </button>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                {roomRoles.map((r) => {
                  const checked = selectedIds.includes(r.id);
                  const activePerms = ROLE_PERMISSIONS.filter((p) => r[p.key]).map((p) => p.short);
                  return (
                    <label
                      key={r.id}
                      className={`member-role-option ${checked ? 'active' : ''}`}
                      style={{ '--role-c': r.color || '#5865f2' }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRoleId(r.id)}
                      />
                      <span className="role-chip-dot" style={{ backgroundColor: r.color || '#5865f2', width: 10, height: 10 }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: '0.86rem', fontWeight: 700, color: r.color || 'var(--text-primary)' }}>
                          {r.name}
                        </span>
                        {activePerms.length > 0 && (
                          <span style={{ display: 'block', fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                            Yetkiler: {activePerms.join(' · ')}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>

              {onOpenRoleManager && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem', padding: '7px 10px' }}
                  onClick={() => {
                    onClose();
                    onOpenRoleManager();
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  Oda Rollerini Düzenle / Yeni Rol Aç
                </button>
              )}

              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Vazgeç
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Kaydediliyor...' : 'Rolleri Kaydet'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </dialog>
  );
}

export function AdminBadgesModal({ open, member, onClose, onSaveBadges }) {
  const dialogRef = useNativeDialog(open, onClose);
  const [awarded, setAwarded] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && member) {
      setAwarded(Array.isArray(member.awardedBadges) ? member.awardedBadges : []);
    }
  }, [open, member]);

  function toggleBadge(id) {
    setAwarded((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    try {
      await onSaveBadges(member.uid, awarded);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="admin-badges-title">
      <div className="modal-inner scroller" style={{ maxHeight: '88dvh' }}>
        <div className="modal-header">
          <h1 id="admin-badges-title">Rozetleri Yönet — {member?.name}</h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="form-field">
            <label>Yönetici &amp; Özel Yetki Rozetleri</label>
            <div className="badge-picker-grid">
              {ADMIN_AWARD_BADGES.map((b) => {
                const active = awarded.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`badge-picker-item ${active ? 'active' : ''}`}
                    style={{ '--badge-accent': b.color }}
                    title={b.desc}
                    onClick={() => toggleBadge(b.id)}
                  >
                    <span
                      className="badge-picker-icon"
                      style={{ backgroundColor: `${b.color}20`, border: `1px solid ${b.color}55` }}
                    >
                      {b.renderSvg(18)}
                    </span>
                    <span className="badge-picker-meta">
                      <span className="badge-picker-name">{b.name}</span>
                      <span className="badge-picker-desc">{b.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-field">
            <label>Ekstra Ekip Rozetleri (İstersen doğrudan verebilirsin)</label>
            <div className="badge-picker-grid">
              {PERSONAL_BADGES.map((b) => {
                const active = awarded.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`badge-picker-item ${active ? 'active' : ''}`}
                    style={{ '--badge-accent': b.color }}
                    title={b.desc}
                    onClick={() => toggleBadge(b.id)}
                  >
                    <span
                      className="badge-picker-icon"
                      style={{ backgroundColor: `${b.color}20`, border: `1px solid ${b.color}55` }}
                    >
                      {b.renderSvg(18)}
                    </span>
                    <span className="badge-picker-meta">
                      <span className="badge-picker-name">{b.name}</span>
                      <span className="badge-picker-desc">{b.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Vazgeç
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Kaydediliyor...' : 'Rozetleri Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

export function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  onLoginUsername,
  onRegisterUsername,
  onAdminGoogleLogin,
}) {
  const dialogRef = useNativeDialog(open, onClose);
  const [mode, setMode] = useState(initialMode); // 'login' | 'register'
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode === 'register' ? 'register' : 'login');
      setError('');
      setPassword('');
    }
  }, [open, initialMode]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') {
        await onRegisterUsername({ username, password, displayName });
      } else {
        await onLoginUsername({ username, password });
      }
      setPassword('');
      onClose();
    } catch (err) {
      setError(err?.message || 'Giriş yapılamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminGoogle() {
    setError('');
    setBusy(true);
    try {
      await onAdminGoogleLogin();
    } catch (err) {
      setError(err?.message || 'Yönetici Google girişi başlatılamadı.');
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} closedby="any" aria-labelledby="auth-modal-title">
      <div className="modal-inner">
        <div className="modal-header">
          <h1 id="auth-modal-title">{mode === 'register' ? 'Bunker Hesabı Oluştur' : 'Bunker Giriş'}</h1>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="view-tabs" role="tablist" aria-label="Hesap işlemi">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`view-tab ${mode === 'login' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Giriş Yap
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`view-tab ${mode === 'register' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Hesap Oluştur
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="form-field">
            <label htmlFor="auth-username">Kullanıcı Adı</label>
            <input
              id="auth-username"
              className="text-input"
              type="text"
              autoComplete="username"
              maxLength={20}
              required
              autoFocus
              placeholder="örn. mert_06"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
            />
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              3–20 karakter, sadece küçük harf, rakam, _ ve .
            </span>
          </div>

          {mode === 'register' && (
            <div className="form-field">
              <label htmlFor="auth-displayname">Görünen Ad (İsteğe Bağlı)</label>
              <input
                id="auth-displayname"
                className="text-input"
                type="text"
                maxLength={32}
                placeholder="Örn. Mert"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          )}

          <div className="form-field">
            <label htmlFor="auth-password">Şifre</label>
            <input
              id="auth-password"
              className="text-input"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={6}
              maxLength={72}
              required
              placeholder="En az 6 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div className="alert-banner" role="alert">
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={busy || username.length < 3 || password.length < 6}>
            {busy ? 'Bekleyin...' : mode === 'register' ? 'Hesap Oluştur ve Katıl' : 'Giriş Yap'}
          </button>
        </form>

        <div
          style={{
            borderBlockStart: '1px solid var(--border-subtle)',
            paddingBlockStart: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', textAlign: 'center' }}>
            Yalnızca site yöneticisi için:
          </span>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={handleAdminGoogle}>
            <AdminBadgeIcon size={15} /> Yönetici Girişi (Google)
          </button>
        </div>
      </div>
    </dialog>
  );
}

