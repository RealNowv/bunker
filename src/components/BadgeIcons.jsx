import React, { useId } from 'react';

/**
 * Discord Minimal — Site Yöneticisi (Admin) custom SVG icon
 */
export function AdminBadgeIcon({ size = 15, className = '', title = 'Site Yöneticisi' }) {
  const uid = useId();
  const gradId = `bunker-dc-adm-${uid}`;
  return (
    <span
      className={`bunker-svg-badge ${className}`}
      title={title}
      aria-label={title}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#e11d48" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.5C12 2.5 16.6 4.4 19.5 5.1C19.5 11.8 18.1 17.7 12 21.5C5.9 17.7 4.5 11.8 4.5 5.1C7.4 4.4 12 2.5 12 2.5Z"
          fill={`url(#${gradId})`}
        />
        <path
          d="M9.4 12.1L11.2 13.9L15.1 9.6"
          stroke="#ffffff"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/**
 * Discord Minimal — Oda Kurucusu (Room Owner) custom SVG icon
 */
export function OwnerBadgeIcon({ size = 15, className = '', title = 'Oda Kurucusu' }) {
  const uid = useId();
  const gradId = `bunker-dc-own-${uid}`;
  return (
    <span
      className={`bunker-svg-badge ${className}`}
      title={title}
      aria-label={title}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="3" y1="5" x2="21" y2="19" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
        </defs>
        <path
          d="M4.2 16.5C4.2 17.8 5.2 18.8 6.5 18.8H17.5C18.8 18.8 19.8 17.8 19.8 16.5L21 8.6C21.1 7.8 20.2 7.3 19.6 7.8L15.7 11L12.8 5.9C12.4 5.2 11.6 5.2 11.2 5.9L8.3 11L4.4 7.8C3.8 7.3 2.9 7.8 3 8.6L4.2 16.5Z"
          fill={`url(#${gradId})`}
        />
        <circle cx="12" cy="14.3" r="1.45" fill="#fffbeb" fillOpacity="0.9" />
      </svg>
    </span>
  );
}

/**
 * 13 Custom Bunker SVG Badges
 * - adminOnly: true -> Yönetici tarafından sağ tık -> Rozetleri Yönet ile verilir
 * - adminOnly: false -> Üyeler kendi profil ayarlarından seçebilir (yönetici de verebilir)
 */
export const BUNKER_BADGES = [
  {
    id: 'og_founder',
    name: 'Kurucu Kadro',
    kind: 'Özel',
    desc: 'Bunker’ın ilk ekibinden (OG üye)',
    color: '#f59e0b',
    adminOnly: true,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2.2L20 6.8V17.2L12 21.8L4 17.2V6.8L12 2.2Z"
          fill="#f59e0b"
          fillOpacity="0.22"
          stroke="#fbbf24"
          strokeWidth="1.8"
        />
        <path d="M12 7L15.8 12L12 17L8.2 12L12 7Z" fill="#fde68a" />
      </svg>
    ),
  },
  {
    id: 'guardian',
    name: 'Bunker Muhafızı',
    kind: 'Yetki',
    desc: 'Yönetici tarafından verilen yardımcı moderatör rozeti',
    color: '#10b981',
    adminOnly: true,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2.8L4.8 5.8V11.4C4.8 16 7.9 19.8 12 21.2C16.1 19.8 19.2 16 19.2 11.4V5.8L12 2.8Z"
          fill="#10b981"
          fillOpacity="0.24"
          stroke="#34d399"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M9.2 12.2L11.1 14.1L15 9.8"
          stroke="#a7f3d0"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'vip_diamond',
    name: 'VIP Elmas',
    kind: 'Özel',
    desc: 'Yönetici tarafından verilen özel prestij rozeti',
    color: '#ec4899',
    adminOnly: true,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7 4.5H17L21 9.8L12 20.2L3 9.8L7 4.5Z"
          fill="#ec4899"
          fillOpacity="0.24"
          stroke="#f472b6"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M3.5 9.8H20.5M7 4.5L9.5 9.8L12 20.2L14.5 9.8L17 4.5"
          stroke="#fbcfe8"
          strokeWidth="1.2"
          strokeOpacity="0.85"
        />
      </svg>
    ),
  },
  {
    id: 'tactician',
    name: 'Taktikçi / Kaptan',
    kind: 'Yetki',
    desc: 'Ekip içi strateji ve maç kaptanı',
    color: '#38bdf8',
    adminOnly: true,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill="#0284c7" fillOpacity="0.24" stroke="#38bdf8" strokeWidth="1.8" />
        <path
          d="M15.8 8.2L13.5 13.5L8.2 15.8L10.5 10.5L15.8 8.2Z"
          fill="#bae6fd"
          stroke="#7dd3fc"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'draw_champ',
    name: 'Çiz & Bil Şampiyonu',
    kind: 'Oyun',
    desc: 'Çiz & Bil liderlik tablosunun ustası',
    color: '#eab308',
    adminOnly: true,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7 4H17V10.2C17 13 14.8 15.2 12 15.2C9.2 15.2 7 13 7 10.2V4Z"
          fill="#facc15"
          fillOpacity="0.28"
          stroke="#facc15"
          strokeWidth="1.8"
        />
        <path
          d="M7 6H4.5C4.5 9.2 5.5 10.8 7 11M17 6H19.5C19.5 9.2 18.5 10.8 17 11"
          stroke="#fde047"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="M12 15.2V19M8.5 19.5H15.5" stroke="#facc15" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'radio_op',
    name: 'Telsiz Operatörü',
    kind: 'Ses Aktif',
    desc: 'Sesli odaların vazgeçilmez sesi',
    color: '#22c55e',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="2.6" fill="#4ade80" />
        <path
          d="M7.8 8.4A5.8 5.8 0 0 0 7.8 15.6M16.2 8.4A5.8 5.8 0 0 1 16.2 15.6"
          stroke="#22c55e"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M4.8 5.6A10 10 0 0 0 4.8 18.4M19.2 5.6A10 10 0 0 1 19.2 18.4"
          stroke="#86efac"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeOpacity="0.72"
        />
      </svg>
    ),
  },
  {
    id: 'night_owl',
    name: 'Gece Kuşu',
    kind: 'Profil',
    desc: 'Gece 02:00 sonrası hâlâ Bunker’da',
    color: '#818cf8',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M19.2 14.5A7.6 7.6 0 0 1 9.5 4.8A7.8 7.8 0 1 0 19.2 14.5Z"
          fill="#818cf8"
          fillOpacity="0.3"
          stroke="#a5b4fc"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M17.5 5.2L18.1 6.8L19.7 7.4L18.1 8L17.5 9.6L16.9 8L15.3 7.4L16.9 6.8L17.5 5.2Z"
          fill="#fde68a"
        />
      </svg>
    ),
  },
  {
    id: 'sharpshooter',
    name: 'Keskin Nişancı',
    kind: 'Oyun',
    desc: 'FPS & rekabetçi maçların taşıyıcısı',
    color: '#ef4444',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="6.8" stroke="#f87171" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="2.2" fill="#ef4444" />
        <path d="M12 2.5V6M12 18V21.5M2.5 12H6M18 12H21.5" stroke="#fca5a5" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'streamer',
    name: 'Canlı Yayıncı',
    kind: 'Yayın',
    desc: 'Ekran paylaşımı & yayın açan üye',
    color: '#c084fc',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="3"
          y="5.5"
          width="18"
          height="12.5"
          rx="3"
          fill="#a855f7"
          fillOpacity="0.25"
          stroke="#c084fc"
          strokeWidth="1.8"
        />
        <path d="M10.2 9.2L15 11.75L10.2 14.3V9.2Z" fill="#f3e8ff" />
        <path d="M8.5 20.5H15.5" stroke="#c084fc" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'dj_sound',
    name: 'Soundboard DJ',
    kind: 'Eğlence',
    desc: 'Anlık ses efektlerinin ve müziğin ustası',
    color: '#06b6d4',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4.5 13V12A7.5 7.5 0 0 1 19.5 12V13" stroke="#22d3ee" strokeWidth="1.8" strokeLinecap="round" />
        <rect
          x="3.5"
          y="12.5"
          width="3.5"
          height="6.2"
          rx="1.6"
          fill="#06b6d4"
          fillOpacity="0.35"
          stroke="#67e8f9"
          strokeWidth="1.5"
        />
        <rect
          x="17"
          y="12.5"
          width="3.5"
          height="6.2"
          rx="1.6"
          fill="#06b6d4"
          fillOpacity="0.35"
          stroke="#67e8f9"
          strokeWidth="1.5"
        />
        <path d="M10 15.5V12.5M12 16.5V11M14 15.5V13" stroke="#a5f3fc" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'chatterbox',
    name: 'Sohbet Kurdu',
    kind: 'Sohbet',
    desc: 'Metin kanallarını canlı tutan üye',
    color: '#fb923c',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4.5 6.5C4.5 5.1 5.6 4 7 4H17C18.4 4 19.5 5.1 19.5 6.5V14C19.5 15.4 18.4 16.5 17 16.5H10.2L6 19.8V16.5H7C5.6 16.5 4.5 15.4 4.5 14V6.5Z"
          fill="#fb923c"
          fillOpacity="0.22"
          stroke="#fdba74"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="9.2" cy="10.2" r="1.15" fill="#fed7aa" />
        <circle cx="12" cy="10.2" r="1.15" fill="#fed7aa" />
        <circle cx="14.8" cy="10.2" r="1.15" fill="#fed7aa" />
      </svg>
    ),
  },
  {
    id: 'cinema',
    name: 'Sinema Gecesi',
    kind: 'Ortak İzle',
    desc: 'Ortak İzle & film gecelerinin organizatörü',
    color: '#f43f5e',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="3.5"
          y="5.5"
          width="17"
          height="13"
          rx="2.6"
          fill="#f43f5e"
          fillOpacity="0.22"
          stroke="#fb7185"
          strokeWidth="1.8"
        />
        <path d="M7.5 5.5V18.5M16.5 5.5V18.5M3.5 9.8H7.5M3.5 14.2H7.5M16.5 9.8H20.5M16.5 14.2H20.5" stroke="#fda4af" strokeWidth="1.4" />
      </svg>
    ),
  },
  {
    id: 'sailor',
    name: 'Denizci',
    kind: 'Deniz',
    desc: 'Açık denizlerin ve mavi suların kaptanı',
    color: '#2563eb',
    adminOnly: false,
    renderSvg: (s = 16) => (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="9.5"
          fill="#2563eb"
          fillOpacity="0.22"
          stroke="#3b82f6"
          strokeWidth="1.6"
        />
        <circle cx="12" cy="6.4" r="1.7" stroke="#93c5fd" strokeWidth="1.6" />
        <path d="M12 8.2V18.2" stroke="#bfdbfe" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M8.8 11.2H15.2" stroke="#93c5fd" strokeWidth="1.7" strokeLinecap="round" />
        <path
          d="M6.8 14.2C7.3 16.9 9.4 18.4 12 18.4C14.6 18.4 16.7 16.9 17.2 14.2"
          stroke="#60a5fa"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M5.7 15.1L6.8 13.7L8.2 14.9M18.3 15.1L17.2 13.7L15.8 14.9"
          stroke="#bfdbfe"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
];

export const BADGE_BY_ID = Object.fromEntries(BUNKER_BADGES.map((b) => [b.id, b]));
export const PERSONAL_BADGES = BUNKER_BADGES.filter((b) => !b.adminOnly);
export const ADMIN_AWARD_BADGES = BUNKER_BADGES.filter((b) => b.adminOnly);

export function mergeUserBadges(awardedBadges, personalBadges) {
  const seen = new Set();
  const out = [];
  for (const id of [...(awardedBadges || []), ...(personalBadges || [])]) {
    if (BADGE_BY_ID[id] && !seen.has(id)) {
      seen.add(id);
      out.push(BADGE_BY_ID[id]);
    }
  }
  return out;
}

export function CustomBadgeIcon({ id, size = 16, className = '' }) {
  const badge = BADGE_BY_ID[id];
  if (!badge) return null;
  const label = `${badge.name} — ${badge.desc}`;
  return (
    <span
      className={`bunker-svg-badge ${className}`}
      title={label}
      aria-label={badge.name}
      style={{ width: size, height: size }}
    >
      {badge.renderSvg(size)}
    </span>
  );
}
