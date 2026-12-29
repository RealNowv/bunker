import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Scissors, ClipboardPaste, CheckSquare, Link2, ExternalLink } from 'lucide-react';

const SUPPORTS_POPOVER =
  typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

function setReactInputValue(el, nextValue, nextCursor) {
  if (!el) return;
  const proto =
    el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) {
    setter.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
  if (typeof nextCursor === 'number') {
    try {
      el.setSelectionRange(nextCursor, nextCursor);
    } catch {}
  }
}

let lastCopiedText = '';

async function copyTextSafe(text) {
  if (!text) return false;
  lastCopiedText = text;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export default function GlobalContextMenu({ onToast }) {
  const [menu, setMenu] = useState(null);
  const menuRef = useRef(null);
  const isOpenRef = useRef(false);
  isOpenRef.current = Boolean(menu);

  useEffect(() => {
    const onContextMenu = (e) => {
      // Never interfere with custom in-app context menus (e.g. UserContextMenu)
      if (e.defaultPrevented) return;

      const target = e.target;
      const tag = target?.tagName?.toLowerCase() || '';
      const isInput = (tag === 'input' && !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color'].includes(target.type)) || tag === 'textarea';
      const isEditable = isInput && !target.disabled && !target.readOnly;

      let selectedText = '';
      if (isInput) {
        const s = typeof target.selectionStart === 'number' ? target.selectionStart : 0;
        const end = typeof target.selectionEnd === 'number' ? target.selectionEnd : 0;
        if (end > s) {
          selectedText = (target.value || '').slice(s, end);
        }
      } else {
        selectedText = window.getSelection?.()?.toString() || '';
      }

      const linkEl = target?.closest?.('a[href]');
      const linkHref = linkEl?.href || '';
      const imgEl = tag === 'img' ? target : target?.closest?.('img');
      const imgSrc = imgEl?.currentSrc || imgEl?.src || '';

      const hasAnything = Boolean(isEditable || selectedText.trim() || linkHref || imgSrc);
      if (!hasAnything) return;

      e.preventDefault();

      const estW = 220;
      const estH = isEditable ? 200 : 120;
      const x = Math.max(8, Math.min(e.clientX, window.innerWidth - estW - 8));
      const y = Math.max(8, Math.min(e.clientY, window.innerHeight - estH - 8));
      const portalHost = target?.closest?.('dialog[open]') || document.body;

      setMenu({
        x,
        y,
        target,
        portalHost,
        isInput,
        isEditable,
        selStart: isInput ? (target.selectionStart ?? (target.value || '').length) : 0,
        selEnd: isInput ? (target.selectionEnd ?? (target.value || '').length) : 0,
        selectedText,
        linkHref,
        imgSrc,
      });
    };

    const close = () => setMenu(null);
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && isOpenRef.current) {
        e.preventDefault();
        e.stopPropagation();
        setMenu(null);
      }
    };
    const onDialogCancel = (e) => {
      if (isOpenRef.current) {
        e.preventDefault();
        setMenu(null);
      }
    };
    const onMouseDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenu(null);
      }
    };
    const onNativeCopyOrCut = () => {
      const active = document.activeElement;
      const tag = active?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea') {
        const s = typeof active.selectionStart === 'number' ? active.selectionStart : 0;
        const end = typeof active.selectionEnd === 'number' ? active.selectionEnd : 0;
        if (end > s) {
          lastCopiedText = (active.value || '').slice(s, end);
          return;
        }
      }
      const sel = window.getSelection?.()?.toString() || '';
      if (sel) lastCopiedText = sel;
    };

    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('cancel', onDialogCancel, true);
    document.addEventListener('copy', onNativeCopyOrCut, true);
    document.addEventListener('cut', onNativeCopyOrCut, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('cancel', onDialogCancel, true);
      document.removeEventListener('copy', onNativeCopyOrCut, true);
      document.removeEventListener('cut', onNativeCopyOrCut, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);

  useLayoutEffect(() => {
    if (!menu || !SUPPORTS_POPOVER || !menuRef.current) return;
    const node = menuRef.current;
    try {
      if (!node.matches(':popover-open')) {
        node.showPopover();
      }
    } catch {}
    return () => {
      try {
        if (node.matches(':popover-open')) {
          node.hidePopover();
        }
      } catch {}
    };
  }, [menu]);

  if (!menu) return null;

  const closeMenu = () => setMenu(null);

  const onPrimaryMouseDown = (fn) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    fn();
  };

  async function handleCut() {
    const el = menu.target;
    if (!menu.isEditable || !el || !menu.selectedText) {
      closeMenu();
      return;
    }
    await copyTextSafe(menu.selectedText);
    const val = el.value || '';
    const next = val.slice(0, menu.selStart) + val.slice(menu.selEnd);
    setReactInputValue(el, next, menu.selStart);
    closeMenu();
  }

  async function handleCopy() {
    if (menu.selectedText) {
      const ok = await copyTextSafe(menu.selectedText);
      if (ok) onToast?.('Kopyalandı');
    }
    closeMenu();
  }

  function insertTextAtSelection(el, text) {
    const val = el.value || '';
    const start = typeof menu.selStart === 'number' ? menu.selStart : val.length;
    const end = typeof menu.selEnd === 'number' ? menu.selEnd : val.length;
    const next = val.slice(0, start) + text + val.slice(end);
    setReactInputValue(el, next, start + text.length);
  }

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('CLIPBOARD_TIMEOUT')), ms)),
    ]);
  }

  async function handlePaste() {
    const el = menu.target;
    closeMenu();
    if (!menu.isEditable || !el) return;

    let permState = 'unknown';
    try {
      if (navigator.permissions?.query) {
        const res = await withTimeout(navigator.permissions.query({ name: 'clipboard-read' }), 300);
        permState = res?.state || 'unknown';
      }
    } catch {}

    let readFailed = permState === 'denied';
    const readTimeoutMs = permState === 'granted' ? 1000 : lastCopiedText ? 500 : 3000;

    if (permState !== 'denied') {
      // 1. Read plain text from OS clipboard first (fast path, never hangs indefinitely)
      try {
        if (navigator.clipboard?.readText) {
          const text = await withTimeout(navigator.clipboard.readText(), readTimeoutMs);
          if (text) {
            insertTextAtSelection(el, text);
            return;
          }
        }
      } catch {
        readFailed = true;
      }

      // 2. If OS clipboard had no text and read didn't fail, check for clipboard image
      if (!readFailed) {
        try {
          if (navigator.clipboard?.read) {
            const clipItems = await withTimeout(navigator.clipboard.read(), 800);
            for (const item of clipItems) {
              const imgType = item.types.find((t) => t.startsWith('image/'));
              if (imgType) {
                const blob = await item.getType(imgType);
                const ext = imgType.split('/')[1] || 'png';
                const file = new File([blob], `pasted.${ext}`, { type: imgType });
                const dt = new DataTransfer();
                dt.items.add(file);
                const pasteEvent = new ClipboardEvent('paste', {
                  bubbles: true,
                  cancelable: true,
                  clipboardData: dt,
                });
                el.focus();
                el.dispatchEvent(pasteEvent);
                return;
              }
            }
          }
        } catch {}
      }
    }

    // 3. Fallback: try execCommand('paste')
    try {
      const prevVal = el.value || '';
      el.focus();
      const ok = document.execCommand('paste');
      if (ok && (el.value || '') !== prevVal) return;
    } catch {}

    // 4. In-app clipboard fallback (guarantees copy/cut -> paste works even when browser blocks clipboard.readText)
    if (lastCopiedText) {
      insertTextAtSelection(el, lastCopiedText);
      return;
    }

    if (readFailed) {
      onToast?.('Yapıştırmak için Ctrl+V kullanabilirsin.');
    }
  }

  function handleSelectAll() {
    const el = menu.target;
    closeMenu();
    if (menu.isInput && el) {
      el.focus();
      el.select();
    }
  }

  async function handleCopyLink() {
    const ok = await copyTextSafe(menu.linkHref);
    if (ok) onToast?.('Bağlantı kopyalandı');
    closeMenu();
  }

  async function handleCopyImgUrl() {
    const ok = await copyTextSafe(menu.imgSrc);
    if (ok) onToast?.('Görsel bağlantısı kopyalandı');
    closeMenu();
  }

  const menuEl = (
    <div
      ref={menuRef}
      popover={SUPPORTS_POPOVER ? 'manual' : undefined}
      className="global-ctx-menu"
      role="menu"
      style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.isEditable && (
        <>
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            disabled={!menu.selectedText}
            onMouseDown={onPrimaryMouseDown(handleCut)}
          >
            <Scissors size={14} aria-hidden="true" />
            <span>Kes</span>
            <kbd>Ctrl+X</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            disabled={!menu.selectedText}
            onMouseDown={onPrimaryMouseDown(handleCopy)}
          >
            <Copy size={14} aria-hidden="true" />
            <span>Kopyala</span>
            <kbd>Ctrl+C</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            onMouseDown={onPrimaryMouseDown(handlePaste)}
          >
            <ClipboardPaste size={14} aria-hidden="true" />
            <span>Yapıştır</span>
            <kbd>Ctrl+V</kbd>
          </button>
          <div className="global-ctx-sep" />
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            onMouseDown={onPrimaryMouseDown(handleSelectAll)}
          >
            <CheckSquare size={14} aria-hidden="true" />
            <span>Tümünü Seç</span>
            <kbd>Ctrl+A</kbd>
          </button>
        </>
      )}

      {!menu.isEditable && menu.selectedText.trim() && (
        <button
          type="button"
          role="menuitem"
          className="global-ctx-item"
          onMouseDown={onPrimaryMouseDown(handleCopy)}
        >
          <Copy size={14} aria-hidden="true" />
          <span>Kopyala</span>
          <kbd>Ctrl+C</kbd>
        </button>
      )}

      {menu.imgSrc && (
        <>
          {(menu.isEditable || menu.selectedText.trim()) && <div className="global-ctx-sep" />}
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            onMouseDown={onPrimaryMouseDown(handleCopyImgUrl)}
          >
            <Link2 size={14} aria-hidden="true" />
            <span>Görsel Bağlantısını Kopyala</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            onMouseDown={onPrimaryMouseDown(() => {
              window.open(menu.imgSrc, '_blank', 'noopener,noreferrer');
              closeMenu();
            })}
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>Görseli Yeni Sekmede Aç</span>
          </button>
        </>
      )}

      {menu.linkHref && (
        <>
          {(menu.isEditable || menu.selectedText.trim() || menu.imgSrc) && <div className="global-ctx-sep" />}
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            onMouseDown={onPrimaryMouseDown(handleCopyLink)}
          >
            <Link2 size={14} aria-hidden="true" />
            <span>Bağlantıyı Kopyala</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="global-ctx-item"
            onMouseDown={onPrimaryMouseDown(() => {
              window.open(menu.linkHref, '_blank', 'noopener,noreferrer');
              closeMenu();
            })}
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>Bağlantıyı Aç</span>
          </button>
        </>
      )}
    </div>
  );

  return createPortal(menuEl, menu.portalHost || document.body);
}
