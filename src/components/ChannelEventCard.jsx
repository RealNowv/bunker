import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, BarChart3, Check, ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '../supabase.js';

const INVALIDATED_SENTINEL = '__BUNKER_INVALIDATED__';

export function ChannelEventCard({
  roomId,
  channelId,
  userId,
  isRoomOwner,
  isAdmin = false,
  isPrimaryAdmin = false,
  roomMembers = [],
  currentUserProfile = null,
  onActiveEventChange,
  onToast,
}) {
  const [event, setEvent] = useState(null);
  const [votes, setVotes] = useState([]);
  const [extraProfiles, setExtraProfiles] = useState({});
  const [votingIndex, setVotingIndex] = useState(null);
  const [closing, setClosing] = useState(false);
  const [invalidating, setInvalidating] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const memberLookup = useMemo(() => {
    const map = new Map();
    if (Array.isArray(roomMembers)) {
      for (const rm of roomMembers) {
        if (!rm?.user_id) continue;
        map.set(rm.user_id, {
          name: rm.display_name || rm.username || 'Oyuncu',
          avatarUrl: rm.avatar_url || null,
          color: rm.avatar_color || '#5865f2',
        });
      }
    }
    if (userId && currentUserProfile) {
      const existing = map.get(userId);
      map.set(userId, {
        name: currentUserProfile.displayName || existing?.name || 'Sen',
        avatarUrl: currentUserProfile.avatarUrl || existing?.avatarUrl || null,
        color: currentUserProfile.avatarColor || existing?.color || '#5865f2',
      });
    }
    return map;
  }, [roomMembers, userId, currentUserProfile]);

  const fetchVotes = useCallback(async (eventId) => {
    if (!eventId) {
      setVotes([]);
      return;
    }
    const { data, error } = await supabase
      .from('event_votes')
      .select('event_id, user_id, option_index')
      .eq('event_id', eventId);
    if (!error && Array.isArray(data)) {
      setVotes(data);
    }
  }, []);

  // Fetch fallback profiles for voters not present in current roomMembers
  useEffect(() => {
    const missingIds = [];
    for (const v of votes) {
      if (v.user_id && !memberLookup.has(v.user_id) && !extraProfiles[v.user_id]) {
        missingIds.push(v.user_id);
      }
    }
    if (missingIds.length === 0) return;
    const uniqueMissing = [...new Set(missingIds)];
    let cancelled = false;
    supabase
      .from('profiles')
      .select('id, display_name, username, avatar_url, avatar_color')
      .in('id', uniqueMissing)
      .then(({ data, error }) => {
        if (cancelled || error || !Array.isArray(data)) return;
        setExtraProfiles((prev) => {
          const next = { ...prev };
          for (const p of data) {
            next[p.id] = {
              name: p.display_name || p.username || 'Oyuncu',
              avatarUrl: p.avatar_url || null,
              color: p.avatar_color || '#5865f2',
            };
          }
          return next;
        });
      });
    return () => {
      cancelled = true;
    };
  }, [votes, memberLookup, extraProfiles]);

  const fetchActiveEvent = useCallback(async () => {
    if (!channelId) {
      setEvent(null);
      setVotes([]);
      onActiveEventChange?.(false);
      return;
    }
    const { data, error } = await supabase
      .from('events')
      .select('id, room_id, channel_id, created_by, title, options, is_active, created_at')
      .eq('channel_id', channelId)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return;
    }

    if (data) {
      setEvent(data);
      onActiveEventChange?.(true);
      await fetchVotes(data.id);
    } else {
      setEvent(null);
      setVotes([]);
      onActiveEventChange?.(false);
    }
  }, [channelId, fetchVotes, onActiveEventChange]);

  useEffect(() => {
    setCollapsed(false);
    setErrorMsg('');
    fetchActiveEvent();
  }, [fetchActiveEvent]);

  // Realtime subscription for events in this channel
  useEffect(() => {
    if (!channelId) return undefined;
    const ch = supabase
      .channel(`channel-events-${channelId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'events', filter: `channel_id=eq.${channelId}` },
        () => {
          fetchActiveEvent();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [channelId, fetchActiveEvent]);

  // Realtime subscription for votes on the active event
  useEffect(() => {
    if (!event?.id) return undefined;
    const eventId = event.id;
    const ch = supabase
      .channel(`event-votes-${eventId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_votes', filter: `event_id=eq.${eventId}` },
        () => {
          fetchVotes(eventId);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [event?.id, fetchVotes]);

  const isInvalidated = useMemo(
    () => Array.isArray(event?.options) && event.options.includes(INVALIDATED_SENTINEL),
    [event?.options]
  );

  const options = useMemo(
    () => (Array.isArray(event?.options) ? event.options.filter((o) => o !== INVALIDATED_SENTINEL) : []),
    [event?.options]
  );

  const voteStats = useMemo(() => {
    const counts = new Array(options.length).fill(0);
    const votersByOption = Array.from({ length: options.length }, () => []);
    let myVote = null;
    for (const v of votes) {
      const idx = Number(v.option_index);
      if (Number.isInteger(idx) && idx >= 0 && idx < counts.length) {
        counts[idx] += 1;
        const info = memberLookup.get(v.user_id) || extraProfiles[v.user_id] || {
          name: 'Oyuncu',
          avatarUrl: null,
          color: '#5865f2',
        };
        votersByOption[idx].push({
          userId: v.user_id,
          name: info.name,
          avatarUrl: info.avatarUrl,
          color: info.color,
          isMe: Boolean(userId && v.user_id === userId),
        });
      }
      if (userId && v.user_id === userId) {
        myVote = idx;
      }
    }
    const total = counts.reduce((sum, n) => sum + n, 0);
    return { counts, votersByOption, total, myVote };
  }, [options.length, votes, userId, memberLookup, extraProfiles]);

  const canClose = Boolean(userId && event && (event.created_by === userId || isRoomOwner || isAdmin || isPrimaryAdmin));
  const canInvalidate = Boolean(userId && event && isPrimaryAdmin && !isInvalidated);

  async function handleVote(optionIndex) {
    if (!event?.id || !userId || votingIndex !== null || isInvalidated) return;
    setErrorMsg('');
    setVotingIndex(optionIndex);

    // Optimistic update
    const prevVotes = votes;
    setVotes((curr) => {
      const filtered = curr.filter((v) => v.user_id !== userId);
      return [...filtered, { event_id: event.id, user_id: userId, option_index: optionIndex }];
    });

    try {
      const { error } = await supabase
        .from('event_votes')
        .upsert(
          { event_id: event.id, user_id: userId, option_index: optionIndex },
          { onConflict: 'event_id,user_id' }
        );
      if (error) {
        setVotes(prevVotes);
        setErrorMsg(error.message || 'Oy verilirken hata oluştu.');
      }
    } catch {
      setVotes(prevVotes);
      setErrorMsg('Oy verilirken bağlantı hatası oluştu.');
    } finally {
      setVotingIndex(null);
    }
  }

  async function handleCloseEvent() {
    if (!event?.id || !canClose || closing) return;
    setClosing(true);
    setErrorMsg('');
    try {
      const { error } = await supabase
        .from('events')
        .update({ is_active: false })
        .eq('id', event.id);
      if (error) {
        setErrorMsg(error.message || 'Etkinlik bitirilemedi.');
      } else {
        setEvent(null);
        setVotes([]);
        onActiveEventChange?.(false);
        onToast?.('Etkinlik bitirildi.');
      }
    } catch {
      setErrorMsg('Etkinlik bitirilirken hata oluştu.');
    } finally {
      setClosing(false);
    }
  }

  async function handleInvalidateEvent() {
    if (!event?.id || !canInvalidate || invalidating) return;
    setInvalidating(true);
    setErrorMsg('');
    const nextOptions = [...options, INVALIDATED_SENTINEL];
    try {
      const { error } = await supabase
        .from('events')
        .update({ options: nextOptions })
        .eq('id', event.id);
      if (error) {
        setErrorMsg(error.message || 'Oylama geçersiz kılınamadı.');
      } else {
        setEvent((prev) => (prev ? { ...prev, options: nextOptions } : prev));
        onToast?.('Oylama geçersiz kılındı.');
      }
    } catch {
      setErrorMsg('Oylama geçersiz kılınırken hata oluştu.');
    } finally {
      setInvalidating(false);
    }
  }

  if (!event || !roomId || !channelId) return null;

  return (
    <section className="event-poll-banner" aria-label="Aktif etkinlik oylaması">
      <div className={`event-poll-card ${isInvalidated ? 'invalidated' : ''}`}>
        <div className="event-poll-header">
          <div className="event-poll-title-wrap">
            <span className={`event-poll-badge ${isInvalidated ? 'invalidated' : ''}`}>
              {isInvalidated ? <Ban size={14} aria-hidden="true" /> : <BarChart3 size={14} aria-hidden="true" />}
              {isInvalidated ? 'Geçersiz Oylama' : 'Etkinlik Oylaması'}
            </span>
            <h3 className="event-poll-title">{event.title}</h3>
          </div>
          <div className="event-poll-actions">
            <span className="event-poll-total">{voteStats.total} oy</span>
            {canInvalidate && (
              <button
                type="button"
                className="event-poll-invalid-btn"
                disabled={invalidating || closing}
                onClick={handleInvalidateEvent}
                title="Bu oylamayı geçersiz kıl (Sadece Yönetici)"
              >
                <Ban size={12} aria-hidden="true" />
                {invalidating ? 'İşleniyor...' : 'Geçersiz Kıl'}
              </button>
            )}
            {canClose && (
              <button
                type="button"
                className="event-poll-close-btn"
                disabled={closing || invalidating}
                onClick={handleCloseEvent}
                title="Etkinliği bitir ve kaldır"
              >
                {closing ? 'Bitiriliyor...' : 'Bitir'}
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              aria-label={collapsed ? 'Etkinliği genişlet' : 'Etkinliği daralt'}
              title={collapsed ? 'Genişlet' : 'Daralt'}
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronUp size={15} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="event-poll-error" role="alert">
            {errorMsg}
          </div>
        )}

        {!collapsed && (
          <div className="event-poll-options" role="group" aria-label={event.title}>
            {options.map((optLabel, idx) => {
              const count = voteStats.counts[idx] || 0;
              const pct = voteStats.total > 0 ? Math.round((count / voteStats.total) * 100) : 0;
              const isSelected = voteStats.myVote === idx;
              const voters = voteStats.votersByOption[idx] || [];
              const voterTitle = voters.length > 0 ? `Oy verenler: ${voters.map((v) => v.name).join(', ')}` : undefined;
              return (
                <button
                  key={`${event.id}-opt-${idx}`}
                  type="button"
                  className={`event-poll-option ${isSelected ? 'selected' : ''} ${isInvalidated ? 'invalidated' : ''}`}
                  disabled={votingIndex !== null || isInvalidated}
                  aria-pressed={isSelected}
                  title={isInvalidated ? 'Bu oylama yönetici tarafından geçersiz kılınmıştır.' : voterTitle}
                  onClick={() => handleVote(idx)}
                >
                  <div className="event-poll-option-top">
                    <span className="event-poll-option-left">
                      <span className={`event-poll-check ${isSelected ? 'checked' : ''}`} aria-hidden="true">
                        {isSelected && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className="event-poll-option-label">{optLabel}</span>
                    </span>
                    <span className="event-poll-option-meta">
                      <strong>{count}</strong>
                      <span className="event-poll-option-pct">%{pct}</span>
                    </span>
                  </div>
                  <div className="event-poll-bar-track" aria-hidden="true">
                    <div className="event-poll-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  {voters.length > 0 && (
                    <div className="event-poll-voters" aria-label={`Oy verenler: ${voters.map((v) => v.name).join(', ')}`}>
                      {voters.map((voter) => (
                        <span
                          key={voter.userId}
                          className={`event-poll-voter-chip ${voter.isMe ? 'me' : ''}`}
                        >
                          {voter.avatarUrl ? (
                            <img
                              src={voter.avatarUrl}
                              alt=""
                              className="event-poll-voter-avatar"
                            />
                          ) : (
                            <span
                              className="event-poll-voter-avatar event-poll-voter-avatar-fallback"
                              style={{ background: voter.color }}
                              aria-hidden="true"
                            >
                              {(voter.name || '?').charAt(0).toUpperCase()}
                            </span>
                          )}
                          <span className="event-poll-voter-name">{voter.name}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {isInvalidated && (
          <div className="event-poll-invalid-banner" role="status">
            <Ban size={15} aria-hidden="true" />
            <span>Bu oylama yönetici tarafından geçersiz kılınmıştır.</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function CreateEventModal({ open, roomId, channelId, userId, onClose, onCreated }) {
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle('');
      setOptions(['', '']);
      setError('');
      setBusy(false);
    }
  }, [open]);

  if (!open) return null;

  function updateOption(idx, value) {
    setOptions((prev) => prev.map((item, i) => (i === idx ? value : item)));
  }

  function addOption() {
    if (options.length >= 6) return;
    setOptions((prev) => [...prev, '']);
  }

  function removeOption(idx) {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);

    if (!cleanTitle) {
      setError('Lütfen bir etkinlik başlığı girin.');
      return;
    }
    if (cleanTitle.length > 100) {
      setError('Etkinlik başlığı en fazla 100 karakter olabilir.');
      return;
    }
    if (cleanOptions.length < 2) {
      setError('En az 2 seçenek girmelisiniz.');
      return;
    }
    if (cleanOptions.length > 6) {
      setError('En fazla 6 seçenek ekleyebilirsiniz.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const { error: insertErr } = await supabase.from('events').insert({
        room_id: roomId,
        channel_id: channelId,
        created_by: userId,
        title: cleanTitle,
        options: cleanOptions,
        is_active: true,
      });
      if (insertErr) {
        if (insertErr.code === '23505') {
          setError('Bu kanalda zaten aktif bir etkinlik var. Önce mevcut etkinliği kapatın.');
        } else {
          setError(insertErr.message || 'Etkinlik oluşturulamadı.');
        }
        setBusy(false);
        return;
      }
      onCreated?.();
      onClose();
    } catch {
      setError('Etkinlik oluşturulurken bir hata oluştu.');
      setBusy(false);
    }
  }

  return (
    <div
      className="event-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form className="event-modal-card" onSubmit={handleSubmit}>
        <div className="event-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart3 size={18} style={{ color: 'var(--accent-brand-text)' }} aria-hidden="true" />
            <h2 id="create-event-title">Yeni Etkinlik Oylaması</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Kapat" disabled={busy} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="event-modal-body">
          <label className="event-modal-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Etkinlik Başlığı</span>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{title.length}/100</span>
            </div>
            <input
              type="text"
              className="text-input"
              maxLength={100}
              placeholder="Örn: Bu akşam saat kaçta toplanıyoruz?"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </label>

          <div className="event-modal-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Seçenekler ({options.length}/6)</span>
              {options.length < 6 && (
                <button type="button" className="event-add-opt-btn" onClick={addOption}>
                  <Plus size={13} aria-hidden="true" />
                  Seçenek Ekle
                </button>
              )}
            </div>
            <div className="event-modal-options-list">
              {options.map((opt, idx) => (
                <div key={idx} className="event-modal-opt-row">
                  <input
                    type="text"
                    className="text-input"
                    maxLength={80}
                    placeholder={`Seçenek ${idx + 1}`}
                    value={opt}
                    onChange={(e) => updateOption(idx, e.target.value)}
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Seçenek ${idx + 1} sil`}
                      onClick={() => removeOption(idx)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div className="event-poll-error" role="alert">
              {error}
            </div>
          )}
        </div>

        <div className="event-modal-footer">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            İptal
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Oluşturuluyor...' : 'Etkinliği Başlat'}
          </button>
        </div>
      </form>
    </div>
  );
}
