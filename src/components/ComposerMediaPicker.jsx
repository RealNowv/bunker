import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

const EMOJI_CATEGORIES = [
  {
    id: 'faces',
    label: '😀',
    title: 'Yüzler',
    emojis: [
      '😀','😃','😄','😁','😆','😂','🤣','😊','😇','🙂','😉','😌','😍','🥰','😘','😋',
      '😛','😜','🤪','🤨','🧐','🤓','😎','🤩','🥳','😏','😒','😞','😔','😟','😕','🙁',
      '😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😱',
      '😨','😰','😥','😓','🤗','🤔','🤭','🤫','🤥','😶','😐','😑','😬','🙄','😮','😴',
      '🤤','😵','🤐','🥴','🤢','🤮','🤧','😷','🤒','🤕','😈','👿','💀','☠️','🤡','👻',
    ],
  },
  {
    id: 'hands',
    label: '👍',
    title: 'Tepki & Eller',
    emojis: [
      '👍','👎','👏','🙌','🤝','🙏','✌️','🤞','🤟','🤘','👌','🤌','🤏','👈','👉','👆',
      '👇','☝️','✋','🤚','🖐️','🖖','👋','🤙','💪','🦾','🖕','✍️','🫶','🫡','👀','🧠',
    ],
  },
  {
    id: 'gaming',
    label: '🎮',
    title: 'Oyun & Eğlence',
    emojis: [
      '🎮','🕹️','🎯','🏆','🥇','🥈','🥉','🏅','🔥','💥','⚡','💣','🛡️','⚔️','🔫','👑',
      '💎','🎲','🃏','🎵','🎶','🎧','🎤','🔊','🚀','🛸','🎉','🎊','🎈','🎁','🍿','🎬',
    ],
  },
  {
    id: 'hearts',
    label: '❤️',
    title: 'Kalp & Sembol',
    emojis: [
      '❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❤️‍🔥','💕','💞','💓','💗','💖',
      '💘','💝','⭐','🌟','✨','💫','💯','✅','❌','⚠️','❓','❗','💤','💬','🔔','📌',
    ],
  },
  {
    id: 'food',
    label: '🍕',
    title: 'Hayvan & Yiyecek',
    emojis: [
      '🐶','🐱','🐭','🦊','🐻','🐼','🦁','🐯','🐸','🐵','🐔','🐧','🦅','🐺','🐍','🦈',
      '🍕','🍔','🍟','🌭','🌮','🌯','🍣','🍜','🍩','🍪','🎂','☕','🍵','🥤','🍺','🥂',
    ],
  },
];

const QUICK_GIF_TAGS = [
  { label: '🔥 Trend', q: '' },
  { label: '😂 Haha', q: 'laughing funny' },
  { label: '🤯 Oha', q: 'shocked surprised' },
  { label: '👏 Alkış', q: 'applause clap' },
  { label: '🎮 GG', q: 'gg gaming win' },
  { label: '💃 Dans', q: 'dance party' },
  { label: '😭 Ağla', q: 'crying sad' },
  { label: '🐱 Kedi', q: 'cat meme' },
];

export function isDirectMediaUrl(text) {
  const clean = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(clean)) return false;
  if (/\.(?:gif|webp|png|jpe?g)(?:\?[^\s]*)?$/i.test(clean)) return true;
  if (/^https?:\/\/(?:media\d*\.tenor\.com|c\.tenor\.com|media\d*\.giphy\.com|i\.giphy\.com)\//i.test(clean)) {
    return true;
  }
  return false;
}

export default function ComposerMediaPicker({
  mode, // 'emoji' | 'gif' | null
  onModeChange,
  onSelectEmoji,
  onSelectGif,
  onClose,
}) {
  const [activeCat, setActiveCat] = useState('faces');
  const [gifQuery, setGifQuery] = useState('');
  const [gifs, setGifs] = useState([]);
  const [loadingGifs, setLoadingGifs] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (mode === 'gif') {
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [mode]);

  useEffect(() => {
    if (mode !== 'gif') return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingGifs(true);
      try {
        const res = await fetch(`/api/gifs?q=${encodeURIComponent(gifQuery.trim())}`);
        if (!cancelled && res.ok) {
          const data = await res.json();
          setGifs(Array.isArray(data?.items) ? data.items : []);
        }
      } catch {
        if (!cancelled) setGifs([]);
      } finally {
        if (!cancelled) setLoadingGifs(false);
      }
    }, gifQuery.trim() ? 300 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, gifQuery]);

  const currentEmojis = useMemo(() => {
    const found = EMOJI_CATEGORIES.find((c) => c.id === activeCat) || EMOJI_CATEGORIES[0];
    return found.emojis;
  }, [activeCat]);

  if (!mode) return null;

  return (
    <div className="composer-media-popover" role="dialog" aria-label={mode === 'gif' ? 'GIF seçici' : 'Emoji seçici'}>
      <div className="composer-media-tabs">
        <div className="composer-media-tab-group">
          <button
            type="button"
            className={`composer-media-tab ${mode === 'emoji' ? 'active' : ''}`}
            onClick={() => onModeChange('emoji')}
          >
            😀 Emoji
          </button>
          <button
            type="button"
            className={`composer-media-tab ${mode === 'gif' ? 'active' : ''}`}
            onClick={() => onModeChange('gif')}
          >
            GIF
          </button>
        </div>
        <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Kapat" onClick={onClose}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      {mode === 'emoji' ? (
        <div className="composer-emoji-body">
          <div className="composer-emoji-cats">
            {EMOJI_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`composer-emoji-cat-btn ${activeCat === cat.id ? 'active' : ''}`}
                title={cat.title}
                onClick={() => setActiveCat(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="composer-emoji-grid scroller">
            {currentEmojis.map((em) => (
              <button
                key={em}
                type="button"
                className="composer-emoji-cell"
                onClick={() => onSelectEmoji(em)}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="composer-gif-body">
          <div className="composer-gif-search">
            <Search size={14} aria-hidden="true" style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <input
              ref={inputRef}
              type="text"
              className="composer-gif-search-input"
              placeholder="GIF ara (ör: haha, kedi, valorant, alkış)..."
              value={gifQuery}
              onChange={(e) => setGifQuery(e.target.value)}
            />
            {gifQuery && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 22, height: 22 }}
                aria-label="Aramayı temizle"
                onClick={() => setGifQuery('')}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="composer-gif-tags">
            {QUICK_GIF_TAGS.map((tag) => (
              <button
                key={tag.label}
                type="button"
                className={`composer-gif-tag ${gifQuery === tag.q ? 'active' : ''}`}
                onClick={() => setGifQuery(tag.q)}
              >
                {tag.label}
              </button>
            ))}
          </div>
          <div className="composer-gif-grid scroller">
            {loadingGifs ? (
              <div className="composer-gif-empty">GIF'ler yükleniyor...</div>
            ) : gifs.length === 0 ? (
              <div className="composer-gif-empty">Sonuç bulunamadı. Farklı bir kelime dene veya direkt GIF linki yapıştır!</div>
            ) : (
              gifs.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className="composer-gif-card"
                  title={g.title}
                  onClick={() => onSelectGif(g.url)}
                >
                  <img src={g.preview || g.url} alt={g.title} loading="lazy" referrerPolicy="no-referrer" />
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
