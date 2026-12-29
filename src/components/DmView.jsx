import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Send, Trash2, MessageCircle, UserPlus, Check, X, Clock, Smile } from 'lucide-react';
import { supabase, uploadChatImage } from '../supabase.js';
import { formatMessageText } from '../utils/formatMessage.jsx';
import Avatar from './Avatar.jsx';
import ComposerMediaPicker, { isDirectMediaUrl } from './ComposerMediaPicker.jsx';

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function DmView({
  user,
  profile,
  activeContact,
  isFriend = true,
  friendStatus = 'accepted',
  incomingRequests = [],
  onSendFriendRequest,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onToast,
}) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [mediaPickerMode, setMediaPickerMode] = useState(null); // 'emoji' | 'gif' | null
  const fileRef = useRef(null);
  const inputRef = useRef(null);
  const endRef = useRef(null);

  const contactId = activeContact?.user_id || null;

  const fetchDms = useCallback(async () => {
    if (!user || !contactId) {
      setMessages([]);
      return;
    }
    const { data, error } = await supabase
      .from('direct_messages')
      .select('*')
      .or(
        `and(sender_id.eq.${user.id},receiver_id.eq.${contactId}),and(sender_id.eq.${contactId},receiver_id.eq.${user.id})`
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (!error) {
      setMessages((data || []).reverse());
    }
  }, [user, contactId]);

  useEffect(() => {
    if (!user || !contactId) {
      setMessages([]);
      return;
    }
    fetchDms();

    const ch = supabase
      .channel(`dm-${user.id}-${contactId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, (payload) => {
        const row = payload.new;
        const belongs =
          (row.sender_id === user.id && row.receiver_id === contactId) ||
          (row.sender_id === contactId && row.receiver_id === user.id);
        if (!belongs) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === row.id)) return prev;
          const optIdx = prev.findIndex(
            (m) => m._pending && m.sender_id === row.sender_id && m.content === row.content
          );
          if (optIdx !== -1) {
            const next = prev.slice();
            next[optIdx] = row;
            return next;
          }
          return [...prev.slice(-99), row];
        });
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'direct_messages' }, (payload) => {
        setMessages((prev) => prev.filter((m) => m.id !== payload.old?.id));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, contactId, fetchDms]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, contactId]);

  async function handleSend(e) {
    e.preventDefault();
    setMediaPickerMode(null);
    const text = input.trim();
    if (!text || !user || !contactId) return;
    if (!isFriend) {
      onToast?.('🔒 Özel mesaj gönderebilmek için önce arkadaş olmalısınız.');
      return;
    }
    if (isDirectMediaUrl(text)) {
      setInput('');
      await handleSendGifUrl(text);
      return;
    }
    setInput('');
    const payload = {
      sender_id: user.id,
      receiver_id: contactId,
      sender_name: profile.displayName || 'Oyuncu',
      sender_color: profile.avatarColor || '#5865f2',
      sender_avatar_url: profile.avatarUrl || null,
      content: text.slice(0, 1000),
    };
    const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setMessages((prev) => [
      ...prev.slice(-99),
      { ...payload, id: tempId, created_at: new Date().toISOString(), _pending: true },
    ]);

    const { data, error } = await supabase.from('direct_messages').insert(payload).select().single();
    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInput((curr) => (curr ? curr : text));
      const msg = /row-level security/i.test(error.message || '')
        ? 'Özel mesaj göndermek için arkadaş olmalısınız.'
        : error.message;
      onToast?.(`DM gönderilemedi: ${msg}`);
      return;
    }
    if (data) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === data.id)) {
          return prev.filter((m) => m.id !== tempId);
        }
        return prev.map((m) => (m.id === tempId ? data : m));
      });
    }
  }

  async function uploadAndSendFile(file) {
    if (!file || !user || !contactId) return;
    if (!isFriend) {
      onToast?.('🔒 Özel mesaj gönderebilmek için önce arkadaş olmalısınız.');
      return;
    }
    setUploading(true);
    try {
      const url = await uploadChatImage(`dm_${user.id}`, file);
      const caption = input.trim().slice(0, 1000);
      setInput('');
      setMediaPickerMode(null);
      const { error } = await supabase.from('direct_messages').insert({
        sender_id: user.id,
        receiver_id: contactId,
        sender_name: profile.displayName || 'Oyuncu',
        sender_color: profile.avatarColor || '#5865f2',
        sender_avatar_url: profile.avatarUrl || null,
        content: caption,
        attachment_url: url,
      });
      if (error) {
        const msg = /row-level security/i.test(error.message || '')
          ? 'Özel mesaj göndermek için arkadaş olmalısınız.'
          : error.message;
        throw new Error(msg);
      }
    } catch (err) {
      onToast?.(err?.message || 'Görsel gönderilemedi.');
    } finally {
      setUploading(false);
    }
  }

  async function handleImage(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadAndSendFile(file);
  }

  async function handleSendGifUrl(gifUrl) {
    const cleanUrl = String(gifUrl || '').trim().slice(0, 2048);
    if (!cleanUrl || !user || !contactId) return;
    if (!isFriend) {
      onToast?.('🔒 Özel mesaj gönderebilmek için önce arkadaş olmalısınız.');
      return;
    }
    setMediaPickerMode(null);
    const { error } = await supabase.from('direct_messages').insert({
      sender_id: user.id,
      receiver_id: contactId,
      sender_name: profile.displayName || 'Oyuncu',
      sender_color: profile.avatarColor || '#5865f2',
      sender_avatar_url: profile.avatarUrl || null,
      content: '',
      attachment_url: cleanUrl,
    });
    if (error) {
      onToast?.(`GIF gönderilemedi: ${error.message}`);
    }
  }

  function insertEmoji(emoji) {
    const el = inputRef.current;
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : input.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : input.length;
    const nextVal = `${input.slice(0, start)}${emoji}${input.slice(end)}`;
    const nextPos = start + emoji.length;
    setInput(nextVal);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        try {
          inputRef.current.setSelectionRange(nextPos, nextPos);
        } catch {}
      }
    });
  }

  function handlePaste(e) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          uploadAndSendFile(file);
          return;
        }
      }
    }
  }

  async function handleDelete(id) {
    const { error } = await supabase.from('direct_messages').delete().eq('id', id);
    if (!error) {
      setMessages((prev) => prev.filter((m) => m.id !== id));
    }
  }

  if (!activeContact) {
    return (
      <div className="visitor-stage scroller" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
        <div className="hero-card" style={{ maxWidth: '500px', alignItems: 'center' }}>
          <MessageCircle size={40} color="var(--accent-brand)" aria-hidden="true" />
          <h2>Arkadaşlar &amp; Özel Mesajlar</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Özel mesaj atabilmek için önce karşılıklı arkadaş olmalısın. Sol panelden kullanıcı adıyla arkadaş ekleyebilir
            veya odadaki üyelerin profiline tıklayıp arkadaşlık isteği gönderebilirsin.
          </p>
          {incomingRequests.length > 0 && (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px', marginBlockStart: '8px', textAlign: 'start' }}>
              <strong style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Gelen Arkadaşlık İstekleri ({incomingRequests.length})
              </strong>
              {incomingRequests.map((req) => (
                <div key={req.user_id} className="friend-req-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                    <Avatar name={req.display_name} color={req.avatar_color || '#5865f2'} url={req.avatar_url || null} size={28} />
                    <div style={{ minWidth: 0 }}>
                      <div className="truncate" style={{ fontWeight: 700, fontSize: '0.86rem' }}>{req.display_name}</div>
                      {req.username && <div className="truncate" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>@{req.username}</div>}
                    </div>
                  </div>
                  <div className="friend-req-actions">
                    <button
                      type="button"
                      className="btn btn-success"
                      style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                      onClick={() => onAcceptFriendRequest?.(req.user_id, req.display_name)}
                    >
                      <Check size={13} aria-hidden="true" /> Kabul Et
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                      onClick={() => onDeclineFriendRequest?.(req.user_id, req.display_name)}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="chat-column" style={{ flex: 1, minHeight: 0 }}>
      <div className="messages-list scroller">
        {messages.length === 0 && (
          <div style={{ marginBlockStart: 'auto', paddingBlockEnd: '12px', color: 'var(--text-secondary)' }}>
            <h2 style={{ fontSize: '1.3rem', color: 'var(--text-primary)', marginBlockEnd: '6px' }}>
              @{activeContact.display_name} ile özel sohbet
            </h2>
            <p style={{ fontSize: '0.9rem' }}>Bu mesajlar yalnızca ikiniz arasında görünür.</p>
          </div>
        )}

        {messages.map((m, idx) => {
          const prev = idx > 0 ? messages[idx - 1] : null;
          const prevT = prev?.created_at ? new Date(prev.created_at).getTime() : 0;
          const currT = m.created_at ? new Date(m.created_at).getTime() : 0;
          const isCompact = Boolean(prev && prev.sender_id === m.sender_id && Math.abs(currT - prevT) <= 5 * 60 * 1000);
          const canDelete = m.sender_id === user.id || profile.isAdmin;
          const resolvedAvatar =
            m.sender_id === user.id
              ? profile.avatarUrl || m.sender_avatar_url || null
              : activeContact.avatar_url || m.sender_avatar_url || null;

          return (
            <article key={m.id} className={`message-item ${isCompact ? 'compact' : ''}`}>
              {isCompact ? (
                <time className="message-compact-time">{formatTime(m.created_at)}</time>
              ) : (
                <Avatar
                  name={m.sender_name}
                  color={m.sender_color || '#5865f2'}
                  url={resolvedAvatar}
                  size={34}
                  style={{ flexShrink: 0 }}
                />
              )}
              <div className="message-content">
                {!isCompact && (
                  <div className="message-header">
                    <span className="message-author" style={{ color: m.sender_color || 'var(--text-primary)' }}>
                      {m.sender_name}
                    </span>
                    <time className="message-time">{formatTime(m.created_at)}</time>
                  </div>
                )}
                {m.content && <p className="message-text">{formatMessageText(m.content)}</p>}
                {m.attachment_url && (
                  <a href={m.attachment_url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginBlockStart: '6px' }}>
                    <img
                      src={m.attachment_url}
                      alt="DM görseli"
                      loading="lazy"
                      style={{
                        maxWidth: 'min(400px, 100%)',
                        maxHeight: '300px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-strong)',
                        display: 'block',
                      }}
                    />
                  </a>
                )}
              </div>
              {canDelete && (
                <button
                  type="button"
                  className="msg-delete-btn"
                  aria-label="Mesajı sil"
                  title="Mesajı sil"
                  onClick={() => handleDelete(m.id)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </article>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="chat-composer">
        {!isFriend ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.84rem',
              color: 'var(--text-secondary)',
            }}
          >
            <span>🔒 Özel mesaj gönderebilmek için arkadaş olmalısınız.</span>
            {friendStatus === 'incoming' ? (
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn btn-success"
                  style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                  onClick={() => onAcceptFriendRequest?.(contactId, activeContact.display_name)}
                >
                  <Check size={13} aria-hidden="true" /> İsteği Kabul Et
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                  onClick={() => onDeclineFriendRequest?.(contactId, activeContact.display_name)}
                >
                  Reddet
                </button>
              </div>
            ) : friendStatus === 'outgoing' ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                <Clock size={13} aria-hidden="true" /> İstek gönderildi (onay bekleniyor)
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                onClick={() => onSendFriendRequest?.(contactId, activeContact.display_name)}
              >
                <UserPlus size={13} aria-hidden="true" /> Arkadaşlık İsteği Gönder
              </button>
            )}
          </div>
        ) : (
          <>
            <ComposerMediaPicker
              mode={mediaPickerMode}
              onModeChange={setMediaPickerMode}
              onSelectEmoji={insertEmoji}
              onSelectGif={handleSendGifUrl}
              onClose={() => setMediaPickerMode(null)}
            />
            <form className="composer-form" onSubmit={handleSend}>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                style={{ display: 'none' }}
                onChange={handleImage}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label="Görsel gönder"
                title="Fotoğraf / GIF yükle (veya Ctrl+V ile yapıştır)"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                <ImagePlus size={18} aria-hidden="true" />
              </button>
              <input
                ref={inputRef}
                className="composer-input"
                type="text"
                maxLength={1000}
                placeholder={uploading ? 'Görsel yükleniyor...' : `@${activeContact.display_name} kişisine mesaj yaz... (Ctrl+V ile görsel/GIF yapıştır)`}
                value={input}
                onPaste={handlePaste}
                onChange={(e) => setInput(e.target.value)}
              />
              <button
                type="button"
                className={`composer-gif-trigger ${mediaPickerMode === 'gif' ? 'active' : ''}`}
                aria-label="GIF seç ve gönder"
                title="GIF Ara & Gönder"
                disabled={uploading}
                onClick={() => setMediaPickerMode((m) => (m === 'gif' ? null : 'gif'))}
              >
                GIF
              </button>
              <button
                type="button"
                className={`icon-btn ${mediaPickerMode === 'emoji' ? 'active' : ''}`}
                aria-label="Emoji ekle"
                title="Emoji Seç"
                onClick={() => setMediaPickerMode((m) => (m === 'emoji' ? null : 'emoji'))}
              >
                <Smile size={18} aria-hidden="true" />
              </button>
              <button type="submit" className="btn btn-primary" disabled={!input.trim() || uploading} aria-label="Gönder">
                <Send size={15} aria-hidden="true" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
