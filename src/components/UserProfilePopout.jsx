import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  X,
  MessageCircle,
  AtSign,
  MoreHorizontal,
  Pencil,
  Calendar,
  Gamepad2,
  Link2,
  Send,
  Sparkles,
  Copy,
  Check,
  Award,
  UserPlus,
  UserCheck,
  Clock,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import { AdminBadgeIcon, OwnerBadgeIcon, CustomBadgeIcon, mergeUserBadges } from './BadgeIcons.jsx';
import { formatMessageText } from '../utils/formatMessage.jsx';

const STATUS_LABELS = {
  online: 'Çevrimiçi',
  idle: 'Boşta',
  dnd: 'Rahatsız Etmeyin',
  offline: 'Çevrimdışı',
};

function formatJoinDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function parseGames(raw) {
  return String(raw || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function isSafeHttpUrl(val) {
  return /^https?:\/\/[^\s]+$/i.test(String(val || '').trim());
}

const gameCoverMemCache = new Map();

export default function UserProfilePopout({
  popout,
  currentUserId,
  friendStatus = 'none',
  onClose,
  onOpenDm,
  onSendQuickDm,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onRemoveFriend,
  onMention,
  onEditOwnProfile,
  onOpenContextMenu,
  onOpenMusicPanel,
}) {
  const cardRef = useRef(null);
  const [pos, setPos] = useState({ left: 0, top: 0, ready: false });
  const [quickDmText, setQuickDmText] = useState('');
  const [sendingDm, setSendingDm] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [gameCoverUrl, setGameCoverUrl] = useState(null);
  const [gameCoverBroken, setGameCoverBroken] = useState(false);

  const activePlayingGame = popout?.target?.playingGame || '';

  useEffect(() => {
    setQuickDmText('');
    setCopiedLink(false);
  }, [popout?.target?.uid]);

  useEffect(() => {
    setGameCoverBroken(false);
    const name = String(activePlayingGame || '').trim();
    if (!name) {
      setGameCoverUrl(null);
      return;
    }
    const key = name.toLowerCase();
    if (gameCoverMemCache.has(key)) {
      setGameCoverUrl(gameCoverMemCache.get(key));
      return;
    }
    let cancelled = false;
    setGameCoverUrl(null);
    fetch(`/api/game-cover?name=${encodeURIComponent(name)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const url = data?.imageUrl || null;
        gameCoverMemCache.set(key, url);
        setGameCoverUrl(url);
      })
      .catch(() => {
        if (!cancelled) setGameCoverUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activePlayingGame]);

  useLayoutEffect(() => {
    if (!popout || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const pad = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = popout.x;
    let top = popout.y;

    // Prefer opening to the right of left-panel items and to the left of right-panel items
    if (popout.preferSide === 'left') {
      left = popout.x - rect.width - 10;
      if (left < pad) left = popout.anchorRight ? popout.anchorRight + 10 : pad;
    } else if (popout.preferSide === 'right') {
      left = popout.x + 10;
      if (left + rect.width + pad > vw) {
        left = Math.max(pad, (popout.anchorLeft ?? popout.x) - rect.width - 10);
      }
    } else if (left + rect.width + pad > vw) {
      left = Math.max(pad, popout.x - rect.width - 10);
    }

    if (top + rect.height + pad > vh) {
      top = Math.max(pad, vh - rect.height - pad);
    }
    left = Math.max(pad, Math.min(left, vw - rect.width - pad));
    top = Math.max(pad, Math.min(top, vh - rect.height - pad));

    setPos({ left, top, ready: true });
  }, [
    popout,
    popout?.target?.bio,
    popout?.target?.bannerUrl,
    popout?.target?.favoriteGames,
    popout?.target?.badges,
    popout?.target?.awardedBadges,
  ]);

  useEffect(() => {
    if (!popout) return;
    const handlePointerDown = (e) => {
      if (cardRef.current && !cardRef.current.contains(e.target)) {
        onClose();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handleResize = () => onClose();

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [popout, onClose]);

  if (!popout?.target) return null;

  const t = popout.target;
  const isSelf = t.uid === currentUserId;
  const accent = t.accentColor || t.bannerColor || '#f59e0b';
  const bannerColor = t.bannerColor || t.color || '#f59e0b';
  const games = parseGames(t.favoriteGames);
  const joinDate = formatJoinDate(t.createdAt);
  const statusMode = t.isOnline ? t.statusMode || 'online' : 'offline';
  const bioLines = String(t.bio || '').split('\n');
  const cleanSocial = String(t.socialLink || '').trim();
  const userBadges = mergeUserBadges(t.awardedBadges, t.badges);
  const hasAnyTrayBadge = Boolean(t.isAdmin || t.isOwner || userBadges.length > 0);

  async function handleQuickDmSubmit(e) {
    e.preventDefault();
    const clean = quickDmText.trim();
    if (!clean || !onSendQuickDm) return;
    setSendingDm(true);
    try {
      await onSendQuickDm(t.uid, clean);
      setQuickDmText('');
      onClose();
    } finally {
      setSendingDm(false);
    }
  }

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={`${t.name} profil kartı`}
      className="profile-popout"
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        opacity: pos.ready ? 1 : 0,
        '--popout-accent': accent,
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (onOpenContextMenu) {
          onClose();
          onOpenContextMenu(e, t);
        }
      }}
    >
      {/* Top Banner */}
      <div
        className="profile-popout-banner"
        style={
          t.bannerUrl
            ? undefined
            : {
                background: `linear-gradient(135deg, ${bannerColor} 0%, ${accent}cc 55%, #12121a 100%)`,
              }
        }
      >
        {t.bannerUrl && <img src={t.bannerUrl} alt="" className="profile-popout-banner-img" />}
        <div className="profile-popout-banner-actions">
          {isSelf ? (
            <button
              type="button"
              className="popout-banner-btn"
              title="Profili ve biyografiyi düzenle"
              aria-label="Profili düzenle"
              onClick={() => {
                onClose();
                onEditOwnProfile?.();
              }}
            >
              <Pencil size={14} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="popout-banner-btn"
              title="Diğer işlemler (ses seviyesi / moderasyon)"
              aria-label="Diğer işlemler"
              onClick={(e) => {
                onClose();
                onOpenContextMenu?.(e, t);
              }}
            >
              <MoreHorizontal size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="popout-banner-btn"
            title="Kapat"
            aria-label="Profil kartını kapat"
            onClick={onClose}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Avatar + Discord Badge Tray Row */}
      <div className="profile-popout-avatar-row">
        <div className="profile-popout-avatar-ring">
          <Avatar name={t.name} color={t.color || '#5865f2'} url={t.avatarUrl || null} size={72} />
          <span
            className={`status-dot profile-popout-status-dot ${statusMode}`}
            title={STATUS_LABELS[statusMode] || 'Çevrimiçi'}
          />
        </div>

        <div className="profile-popout-right-slot">
          {hasAnyTrayBadge && (
            <div className="profile-badge-tray" aria-label="Kullanıcı rozetleri">
              {t.isAdmin && <AdminBadgeIcon size={18} />}
              {t.isOwner && <OwnerBadgeIcon size={18} />}
              {userBadges.map((b) => (
                <CustomBadgeIcon key={b.id} id={b.id} size={17} />
              ))}
            </div>
          )}
          {t.statusText && (
            <div className="profile-status-bubble" title={t.statusText}>
              <span>{t.statusText}</span>
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="profile-popout-body scroller">
        <div className="profile-identity-card">
          <div className="profile-identity-top">
            <h2 className="profile-popout-name">{t.name}</h2>
            {t.isBot && (
              <span className="discord-bot-badge" style={{ marginInlineStart: 4 }}>
                ✓ BOT
              </span>
            )}
            {t.profileBadge && (
              <span className="profile-flair-pill">
                <Sparkles size={11} aria-hidden="true" />
                {t.profileBadge}
              </span>
            )}
          </div>

          <div className="profile-identity-sub">
            {t.username && <span className="profile-popout-handle">@{t.username}</span>}
            <span className="profile-presence-tag">
              {STATUS_LABELS[statusMode] || 'Çevrimiçi'}
            </span>
          </div>

          {t.playingGame && (
            <div className="profile-playing-card">
              {gameCoverUrl && !gameCoverBroken ? (
                <img
                  src={gameCoverUrl}
                  alt={t.playingGame}
                  className="profile-playing-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setGameCoverBroken(true)}
                />
              ) : (
                <div className="profile-playing-fallback" aria-hidden="true">
                  {String(t.playingGame).trim().charAt(0).toUpperCase() || 'G'}
                </div>
              )}
              <div className="profile-playing-meta">
                <span className="profile-playing-label">OYNUYOR</span>
                <strong className="profile-playing-name">{t.playingGame}</strong>
              </div>
            </div>
          )}

          {(t.isOwner || t.isAdmin || (t.roomRoles?.length > 0) || t.customRole || t.isMuted) && (
            <div className="profile-badges-row">
              {t.isAdmin && (
                <span className="profile-role-badge admin">
                  <AdminBadgeIcon size={14} /> Site Yöneticisi
                </span>
              )}
              {t.isOwner && (
                <span className="profile-role-badge owner">
                  <OwnerBadgeIcon size={14} /> Oda Kurucusu
                </span>
              )}
              {(t.roomRoles || []).map((r) => (
                <span
                  key={r.id}
                  className="profile-role-badge custom"
                  style={{
                    borderColor: `${r.color || '#5865f2'}88`,
                    backgroundColor: `${r.color || '#5865f2'}22`,
                    color: '#ffffff',
                  }}
                >
                  <span className="role-dot" style={{ backgroundColor: r.color || '#5865f2' }} />
                  {r.name}
                </span>
              ))}
              {(!t.roomRoles || t.roomRoles.length === 0) && t.customRole && (
                <span
                  className="profile-role-badge custom"
                  style={{
                    borderColor: `${t.roleColor || '#5865f2'}88`,
                    backgroundColor: `${t.roleColor || '#5865f2'}22`,
                    color: '#ffffff',
                  }}
                >
                  <span className="role-dot" style={{ backgroundColor: t.roleColor || '#5865f2' }} />
                  {t.customRole}
                </span>
              )}
              {t.isMuted && <span className="muted-badge">🔇 SUSTURULDU</span>}
            </div>
          )}
        </div>

        {/* Custom Badges Pill List */}
        {userBadges.length > 0 && (
          <div className="profile-section-box">
            <div className="profile-section-label">
              <Award size={12} aria-hidden="true" /> ROZETLER
            </div>
            <div className="profile-badges-row" style={{ marginBlockStart: 0 }}>
              {userBadges.map((b) => (
                <span
                  key={b.id}
                  className="profile-custom-badge-pill"
                  title={b.desc}
                  style={{
                    borderColor: `${b.color}55`,
                    backgroundColor: `${b.color}1a`,
                  }}
                >
                  {b.renderSvg(14)}
                  <span>{b.name}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Hakkımda / Bio */}
        <div className="profile-section-box">
          <div className="profile-section-label">HAKKIMDA</div>
          {t.bio ? (
            <div className="profile-bio-text">
              {bioLines.map((line, i) => (
                <React.Fragment key={i}>
                  {formatMessageText(line)}
                  {i < bioLines.length - 1 && <br />}
                </React.Fragment>
              ))}
            </div>
          ) : isSelf ? (
            <button
              type="button"
              className="profile-bio-empty-cta"
              onClick={() => {
                onClose();
                onEditOwnProfile?.();
              }}
            >
              Henüz biyografi eklemedin. Özelleştirmek için tıkla ✏️
            </button>
          ) : (
            <p className="profile-bio-empty">Bu üye henüz kendine bir biyografi yazmamış.</p>
          )}
        </div>

        {/* Favorite Games / Interests */}
        {games.length > 0 && (
          <div className="profile-section-box">
            <div className="profile-section-label">
              <Gamepad2 size={12} aria-hidden="true" /> FAVORİ OYUNLAR &amp; ETİKETLER
            </div>
            <div className="profile-games-wrap">
              {games.map((g, i) => (
                <span key={`${g}-${i}`} className="profile-game-chip">
                  {g}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Social Link / Handle */}
        {cleanSocial && (
          <div className="profile-section-box">
            <div className="profile-section-label">
              <Link2 size={12} aria-hidden="true" /> BAĞLANTI / HESAP
            </div>
            {isSafeHttpUrl(cleanSocial) ? (
              <a
                href={cleanSocial}
                target="_blank"
                rel="noopener noreferrer"
                className="profile-social-link"
              >
                {cleanSocial.replace(/^https?:\/\//i, '')}
              </a>
            ) : (
              <button
                type="button"
                className="profile-social-copy"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(cleanSocial);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 1600);
                  } catch {}
                }}
                title="Kopyalamak için tıkla"
              >
                <span className="truncate">{cleanSocial}</span>
                {copiedLink ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              </button>
            )}
          </div>
        )}

        {/* Member Since */}
        {joinDate && (
          <div className="profile-member-since">
            <Calendar size={12} aria-hidden="true" />
            <span>Bunker Üyesi: {joinDate}</span>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="profile-popout-footer">
        {t.isBot ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => {
              onClose();
              onOpenMusicPanel?.();
            }}
          >
            🎵 Müzik Panelini Aç
          </button>
        ) : isSelf ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => {
              onClose();
              onEditOwnProfile?.();
            }}
          >
            <Pencil size={14} aria-hidden="true" />
            Profili &amp; Biyografiyi Düzenle
          </button>
        ) : (
          <>
            {friendStatus === 'accepted' ? (
              <>
                {onSendQuickDm && (
                  <form className="profile-quick-dm" onSubmit={handleQuickDmSubmit}>
                    <input
                      type="text"
                      maxLength={500}
                      placeholder={`@${t.username || t.name} kişisine mesaj gönder...`}
                      aria-label="Hızlı özel mesaj gönder"
                      value={quickDmText}
                      disabled={sendingDm}
                      onChange={(e) => setQuickDmText(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      disabled={!quickDmText.trim() || sendingDm}
                      aria-label="Mesajı gönder"
                    >
                      <Send size={13} aria-hidden="true" />
                    </button>
                  </form>
                )}
                <div className="profile-footer-btns">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1, padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onClose();
                      onOpenDm?.(t.uid);
                    }}
                  >
                    <MessageCircle size={14} aria-hidden="true" />
                    Özel Mesaj
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1, padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onClose();
                      onMention?.(t);
                    }}
                  >
                    <AtSign size={14} aria-hidden="true" />
                    Bahset
                  </button>
                </div>
              </>
            ) : friendStatus === 'incoming' ? (
              <>
                <div className="profile-dm-lock-hint">
                  👋 Sana arkadaşlık isteği gönderdi — kabul edince DM açılır.
                </div>
                <div className="profile-footer-btns">
                  <button
                    type="button"
                    className="btn btn-success"
                    style={{ flex: 1, padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onAcceptFriendRequest?.(t.uid, t.name);
                      onClose();
                    }}
                  >
                    <UserCheck size={14} aria-hidden="true" />
                    Kabul Et
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onDeclineFriendRequest?.(t.uid, t.name);
                      onClose();
                    }}
                  >
                    Reddet
                  </button>
                </div>
              </>
            ) : friendStatus === 'outgoing' ? (
              <>
                <div className="profile-dm-lock-hint">
                  ⏳ Arkadaşlık isteği bekleniyor — kabul edilince DM atabilirsin.
                </div>
                <div className="profile-footer-btns">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1, padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onRemoveFriend?.(t.uid, t.name);
                      onClose();
                    }}
                  >
                    <Clock size={14} aria-hidden="true" />
                    İsteği İptal Et
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onClose();
                      onMention?.(t);
                    }}
                  >
                    <AtSign size={14} aria-hidden="true" />
                    Bahset
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="profile-dm-lock-hint">
                  🔒 DM göndermek için önce arkadaşlık isteği atmalısın.
                </div>
                <div className="profile-footer-btns">
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1, padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onSendFriendRequest?.(t.uid, t.name);
                      onClose();
                    }}
                  >
                    <UserPlus size={14} aria-hidden="true" />
                    Arkadaş Ekle
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '7px 10px', fontSize: '0.8rem' }}
                    onClick={() => {
                      onClose();
                      onMention?.(t);
                    }}
                  >
                    <AtSign size={14} aria-hidden="true" />
                    Bahset
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
