import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  MessageCircle,
  AtSign,
  Tag,
  Mic,
  MicOff,
  UserX,
  Ban,
  Volume2,
  UserCog,
  Award,
  PhoneOff,
  UserPlus,
  UserCheck,
  UserMinus,
  Clock,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import { AdminBadgeIcon, OwnerBadgeIcon } from './BadgeIcons.jsx';

export default function UserContextMenu({
  menu,
  currentUserId,
  isAdmin,
  friendStatus = 'none',
  canManageRoles = false,
  canMute = false,
  canKick = false,
  canMoveVoice = false,
  peerVolume = 1,
  onClose,
  onDm,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onRemoveFriend,
  onMention,
  onVolumeChange,
  onOpenProfile,
  onRole,
  onManageBadges,
  onMute,
  onDisconnectVoice,
  onKick,
  onBan,
}) {
  const menuRef = useRef(null);
  const [pos, setPos] = useState({ left: 0, top: 0, ready: false });

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const pad = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = menu.x;
    let top = menu.y;
    if (left + rect.width + pad > vw) {
      left = Math.max(pad, menu.x - rect.width);
    }
    if (top + rect.height + pad > vh) {
      top = Math.max(pad, vh - rect.height - pad);
    }
    left = Math.max(pad, Math.min(left, vw - rect.width - pad));
    top = Math.max(pad, Math.min(top, vh - rect.height - pad));
    setPos({ left, top, ready: true });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    const handlePointerDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = Array.from(menuRef.current?.querySelectorAll('[role="menuitem"]') || []);
        if (items.length === 0) return;
        e.preventDefault();
        const idx = items.indexOf(document.activeElement);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (idx + 1 + items.length) % items.length
            : (idx - 1 + items.length) % items.length;
        items[nextIdx]?.focus();
      }
    };
    const handleViewportChange = () => onClose();

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    menuRef.current?.focus();

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [menu, onClose]);

  if (!menu?.target) return null;

  const target = menu.target;
  const isSelf = target.uid === currentUserId;
  const isProtected = Boolean(target.isAdmin || (target.isOwner && !isAdmin));
  const showRoleAction = Boolean(canManageRoles && onRole);
  const showBadgeAction = Boolean(isAdmin && onManageBadges);
  const showMuteAction = Boolean(canMute && !isSelf && !isProtected && onMute);
  const showDisconnectVoice = Boolean(canMoveVoice && target.anyVoiceClientId && !(target.isAdmin && !isAdmin && !isSelf) && onDisconnectVoice);
  const showKickAction = Boolean(canKick && !isSelf && !isProtected && onKick);
  const showBanAction = Boolean(isAdmin && !isSelf && !target.isAdmin && onBan);
  const hasAnyModerationAction =
    showRoleAction || showBadgeAction || showMuteAction || showDisconnectVoice || showKickAction || showBanAction;
  const volPct = Math.round((peerVolume ?? 1) * 100);

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={`${target.name} kullanıcı menüsü`}
      className="user-context-menu"
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        opacity: pos.ready ? 1 : 0,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="ctx-header">
        <Avatar name={target.name} color={target.color} url={target.avatarUrl} size={40} />
        <div className="ctx-user-meta">
          <div className="ctx-user-name">
            <span className="truncate">{target.name}</span>
            {target.isAdmin && <AdminBadgeIcon size={15} />}
            {target.isOwner && <OwnerBadgeIcon size={15} />}
          </div>
          {target.username && <div className="ctx-username">@{target.username}</div>}
          <div className="ctx-badges">
            {(target.roomRoles || []).slice(0, 3).map((r) => (
              <span
                key={r.id}
                className="role-pill"
                style={{
                  borderColor: r.color || '#5865f2',
                  color: r.color || '#5865f2',
                }}
              >
                {r.name}
              </span>
            ))}
            {target.isMuted && <span className="muted-badge">SUSTURULDU</span>}
          </div>
        </div>
      </div>

      <div className="ctx-divider" role="separator" />

      {isSelf ? (
        <button
          type="button"
          role="menuitem"
          className="ctx-item"
          onClick={() => {
            onClose();
            onOpenProfile?.();
          }}
        >
          <UserCog size={15} aria-hidden="true" />
          <span>Profil &amp; Biyografi Ayarları</span>
        </button>
      ) : (
        <>
          {friendStatus === 'accepted' ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="ctx-item"
                onClick={() => {
                  onClose();
                  onDm?.(target);
                }}
              >
                <MessageCircle size={15} aria-hidden="true" />
                <span>Özel Mesaj Gönder (DM)</span>
              </button>

              {onRemoveFriend && (
                <button
                  type="button"
                  role="menuitem"
                  className="ctx-item warn"
                  onClick={() => {
                    onClose();
                    onRemoveFriend(target.uid, target.name);
                  }}
                >
                  <UserMinus size={15} aria-hidden="true" />
                  <span>Arkadaşlıktan Çıkar</span>
                </button>
              )}
            </>
          ) : friendStatus === 'incoming' ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="ctx-item"
                style={{ color: 'var(--accent-green)' }}
                onClick={() => {
                  onClose();
                  onAcceptFriendRequest?.(target.uid, target.name);
                }}
              >
                <UserCheck size={15} aria-hidden="true" />
                <span>Arkadaşlık İsteğini Kabul Et</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="ctx-item warn"
                onClick={() => {
                  onClose();
                  onDeclineFriendRequest?.(target.uid, target.name);
                }}
              >
                <UserMinus size={15} aria-hidden="true" />
                <span>Arkadaşlık İsteğini Reddet</span>
              </button>
            </>
          ) : friendStatus === 'outgoing' ? (
            <button
              type="button"
              role="menuitem"
              className="ctx-item warn"
              onClick={() => {
                onClose();
                onRemoveFriend?.(target.uid, target.name);
              }}
            >
              <Clock size={15} aria-hidden="true" />
              <span>Arkadaşlık İsteğini İptal Et</span>
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="ctx-item"
              onClick={() => {
                onClose();
                onSendFriendRequest?.(target.uid, target.name);
              }}
            >
              <UserPlus size={15} aria-hidden="true" />
              <span>Arkadaşlık İsteği Gönder</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            className="ctx-item"
            onClick={() => {
              onClose();
              onMention?.(target);
            }}
          >
            <AtSign size={15} aria-hidden="true" />
            <span>Sohbette Bahset (@etiketle)</span>
          </button>

          {target.voiceClientId && (
            <div className="ctx-volume" onClick={(e) => e.stopPropagation()}>
              <div className="ctx-volume-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Volume2 size={14} aria-hidden="true" /> Ses Seviyesi
                </span>
                <strong>{volPct}%</strong>
              </div>
              <input
                type="range"
                min="0"
                max="200"
                step="5"
                value={volPct}
                aria-label={`${target.name} ses seviyesi`}
                onChange={(e) => onVolumeChange?.(target.voiceClientId, Number(e.target.value) / 100)}
              />
            </div>
          )}
        </>
      )}

      {hasAnyModerationAction && (
        <>
          <div className="ctx-divider" role="separator" />
          <div className="ctx-section-label">Oda &amp; Yetki İşlemleri</div>

          {showRoleAction && (
            <button
              type="button"
              role="menuitem"
              className="ctx-item"
              onClick={() => {
                onClose();
                onRole(target);
              }}
            >
              <Tag size={15} aria-hidden="true" />
              <span>Roller ({(target.roomRoles || []).length})</span>
            </button>
          )}

          {showBadgeAction && (
            <button
              type="button"
              role="menuitem"
              className="ctx-item"
              onClick={() => {
                onClose();
                onManageBadges(target);
              }}
            >
              <Award size={15} aria-hidden="true" />
              <span>Rozetleri Yönet</span>
            </button>
          )}

          {showMuteAction && (
            <button
              type="button"
              role="menuitem"
              className="ctx-item"
              onClick={() => {
                onClose();
                onMute(target.uid, !target.isMuted, target.name);
              }}
            >
              {target.isMuted ? <Mic size={15} aria-hidden="true" /> : <MicOff size={15} aria-hidden="true" />}
              <span>{target.isMuted ? 'Susturmayı Kaldır' : 'Sustur (Mute)'}</span>
            </button>
          )}

          {showDisconnectVoice && (
            <button
              type="button"
              role="menuitem"
              className="ctx-item warn"
              onClick={() => {
                onClose();
                onDisconnectVoice(target);
              }}
            >
              <PhoneOff size={15} aria-hidden="true" />
              <span>Ses Kanalından Çıkar</span>
            </button>
          )}

          {showKickAction && (
            <button
              type="button"
              role="menuitem"
              className="ctx-item warn"
              onClick={() => {
                onClose();
                onKick(target.uid, target.name);
              }}
            >
              <UserX size={15} aria-hidden="true" />
              <span>Odadan At (Kick)</span>
            </button>
          )}

          {showBanAction && (
            <button
              type="button"
              role="menuitem"
              className="ctx-item danger"
              onClick={() => {
                onClose();
                onBan(target.uid, target.name);
              }}
            >
              <Ban size={15} aria-hidden="true" />
              <span>Odadan Yasakla (Ban)</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
