import React, { useState } from 'react';

function Spoiler({ text }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      className={`msg-spoiler ${revealed ? 'revealed' : ''}`}
      onClick={() => setRevealed((v) => !v)}
      title={revealed ? 'Gizle' : 'Spoilerı görmek için tıkla'}
    >
      {text}
    </button>
  );
}

// Safe Discord-style inline formatter (no innerHTML / XSS safe)
// Supports: **bold**, *italic*, ~~strike~~, `code`, ||spoiler||, @mentions, https:// links
const TOKEN_REGEX =
  /(https?:\/\/[^\s<]+)|(\*\*[^*\n]+\*\*)|(\|\|[^|\n]+\|\|)|(~~[^~\n]+~~)|(`[^`\n]+`)|(\*[^*\n]+\*)|(@[a-zA-Z0-9_.\-\u00c0-\u024f]+)/g;

export function formatMessageText(text) {
  if (!text) return null;
  const parts = [];
  let lastIndex = 0;
  let match;
  let key = 0;

  TOKEN_REGEX.lastIndex = 0;
  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const [full, url, bold, spoiler, strike, code, italic, mention] = match;
    if (url) {
      parts.push(
        <a
          key={key++}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="msg-link"
        >
          {url}
        </a>
      );
    } else if (bold) {
      parts.push(<strong key={key++}>{bold.slice(2, -2)}</strong>);
    } else if (spoiler) {
      parts.push(<Spoiler key={key++} text={spoiler.slice(2, -2)} />);
    } else if (strike) {
      parts.push(<del key={key++}>{strike.slice(2, -2)}</del>);
    } else if (code) {
      parts.push(
        <code key={key++} className="msg-inline-code">
          {code.slice(1, -1)}
        </code>
      );
    } else if (italic) {
      parts.push(<em key={key++}>{italic.slice(1, -1)}</em>);
    } else if (mention) {
      parts.push(
        <span key={key++} className="msg-mention">
          {mention}
        </span>
      );
    } else {
      parts.push(full);
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

function hasMentionToken(lowerText, rawHandle) {
  if (!rawHandle) return false;
  const escaped = rawHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[\\s.,!?;:()\\[\\]])${escaped}(?=$|[\\s.,!?;:()\\[\\]])`, 'i');
  return re.test(lowerText);
}

export function messageMentionsUser(text, profile) {
  if (!text) return false;
  const lower = text.toLocaleLowerCase('tr-TR');
  if (
    hasMentionToken(lower, '@everyone') ||
    hasMentionToken(lower, '@here') ||
    hasMentionToken(lower, '@herkes')
  ) {
    return true;
  }
  if (profile?.username && hasMentionToken(lower, `@${profile.username.toLocaleLowerCase('tr-TR')}`)) {
    return true;
  }
  if (profile?.displayName) {
    const disp = profile.displayName.toLocaleLowerCase('tr-TR').trim();
    if (disp && hasMentionToken(lower, `@${disp}`)) {
      return true;
    }
    const compact = disp.replace(/\s+/g, '');
    if (compact && compact !== disp && hasMentionToken(lower, `@${compact}`)) {
      return true;
    }
  }
  return false;
}
