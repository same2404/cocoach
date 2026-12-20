// Copyright (c) 2026 FC Auggen Manager. All rights reserved.

// Fehler-Signal für Handy und PC:
// Zeigt echte Fehler sichtbar an, vibriert auf dem Handy, sendet optional eine
// Browser-Benachrichtigung und liefert die Diagnose zum direkten Kopieren an
// OpenCode. Es wird absichtlich NICHT automatisch an einen externen Dienst
// gesendet (keine Zugangsdaten im Code, keine ungewollte Datenweitergabe).

const BOX_ID = 'fca-diag';
const TITLE_KEY = 'fca_original_title';
const OPENCODE_URL_KEY = 'fca_opencode_url';

let lastKey = '';
let lastTime = 0;

function currentView(): string {
  try {
    return `${window.location.pathname}${window.location.search}${window.location.hash}` || '(unbekannt)';
  } catch {
    return '(unbekannt)';
  }
}

export function buildDiagnosticText(title: string, detail?: string): string {
  return [
    '⚠️ CoCoach Fehler-Diagnose',
    `Zeit: ${new Date().toISOString()}`,
    `Fehler: ${title}`,
    detail ? `Details:\n${detail}` : '',
    `Bereich: ${currentView()}`,
    `URL: ${window.location.href}`,
    `Gerät: ${navigator.userAgent}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function signal(title: string) {
  try {
    const vibrate = (navigator as any).vibrate;
    if (typeof vibrate === 'function') vibrate([250, 120, 250]);
  } catch {}

  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('⚠️ Fehler in CoCoach', {
        body: `${title} – Details in der App öffnen und kopieren.`,
        tag: 'cocoach-error',
      });
    }
  } catch {}
}

function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => fallbackCopy(text),
      );
    }
  } catch {}
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function makeButton(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  btn.style.cssText = [
    'background:#ffffff',
    'color:#7f1d1d',
    'border:2px solid #ffffff',
    'border-radius:10px',
    'padding:10px 14px',
    'font:700 13px/1.2 system-ui, sans-serif',
    'min-height:44px',
    'cursor:pointer',
  ].join(';');
  btn.addEventListener('click', onClick);
  return btn;
}

function renderBox(title: string, detail: string, text: string) {
  let box = document.getElementById(BOX_ID) as HTMLDivElement | null;
  if (box) box.remove();

  box = document.createElement('div');
  box.id = BOX_ID;
  box.style.cssText = [
    'position:fixed',
    'bottom:0',
    'left:0',
    'right:0',
    'z-index:99999',
    'background:#7f1d1d',
    'color:#ffffff',
    'font:13px/1.5 system-ui, sans-serif',
    'padding:12px 16px 16px',
    'max-height:60vh',
    'overflow:auto',
    'border-top:4px solid #f87171',
    'box-shadow:0 -8px 30px rgba(0,0,0,.35)',
  ].join(';');

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:900;font-size:15px;';
  const heading = document.createElement('span');
  heading.textContent = '⚠️ CoCoach-Fehler';
  const close = makeButton('✕', () => hideDiagnostic());
  close.style.cssText += ';min-height:36px;padding:4px 12px;';
  header.appendChild(heading);
  header.appendChild(close);
  box.appendChild(header);

  const message = document.createElement('div');
  message.style.cssText = 'font-weight:700;margin-top:6px;';
  message.textContent = title;
  box.appendChild(message);

  if (detail) {
    const pre = document.createElement('pre');
    pre.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-height:18vh;overflow:auto;background:rgba(0,0,0,.25);border-radius:8px;padding:8px;margin:8px 0;font:12px/1.4 monospace;';
    pre.textContent = detail;
    box.appendChild(pre);
  }

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;';
  box.appendChild(actions);

  const copyBtn = makeButton('📋 Diagnose kopieren', () => {
    copyText(text).then((ok) => {
      copyBtn.textContent = ok ? '✓ Kopiert – an OpenCode einfügen' : '✕ Kopieren fehlgeschlagen';
    });
  });
  actions.appendChild(copyBtn);

  const signalBtn = makeButton('🔔 Handy-Signal', () => {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('🔔 CoCoach-Signal aktiv', { body: 'Fehler werden jetzt gemeldet.' });
        signalBtn.textContent = '✓ Signal aktiv';
        return;
      }
      Notification.requestPermission().then((result) => {
        signalBtn.textContent = result === 'granted' ? '✓ Signal aktiv' : 'Signal nicht erlaubt';
      });
    } catch {
      signalBtn.textContent = 'Signal nicht verfügbar';
    }
  });
  actions.appendChild(signalBtn);

  const openCodeInput = document.createElement('input');
  openCodeInput.type = 'url';
  openCodeInput.placeholder = 'OpenCode-Link einmal eintragen';
  try {
    openCodeInput.value = localStorage.getItem(OPENCODE_URL_KEY) || '';
  } catch {}
  openCodeInput.style.cssText = [
    'flex:1 1 220px',
    'min-width:180px',
    'min-height:44px',
    'border-radius:10px',
    'border:2px solid #ffffff',
    'padding:8px 10px',
    'font:13px/1.2 system-ui, sans-serif',
  ].join(';');
  openCodeInput.addEventListener('change', () => {
    try { localStorage.setItem(OPENCODE_URL_KEY, openCodeInput.value.trim()); } catch {}
  });
  actions.appendChild(openCodeInput);

  const openBtn = makeButton('➜ OpenCode', () => {
    const url = openCodeInput.value.trim();
    if (!url) {
      openCodeInput.focus();
      openBtn.textContent = 'Bitte Link eintragen';
      return;
    }
    try { localStorage.setItem(OPENCODE_URL_KEY, url); } catch {}
    window.open(url, '_blank', 'noopener,noreferrer');
  });
  actions.appendChild(openBtn);

  const hint = document.createElement('div');
  hint.style.cssText = 'margin-top:8px;font-size:12px;opacity:.95;';
  hint.textContent = 'So geht\'s: 1) Diagnose kopieren 2) OpenCode öffnen 3) Einfügen – ich korrigiere und pushe.';
  box.appendChild(hint);

  document.body.appendChild(box);
}

export function showDiagnostic(title: string, detail?: string) {
  const safeDetail = detail || '';
  const key = `${title}|${safeDetail}`;
  const now = Date.now();
  if (key === lastKey && now - lastTime < 2000) return;
  lastKey = key;
  lastTime = now;

  try {
    if (!sessionStorage.getItem(TITLE_KEY)) {
      sessionStorage.setItem(TITLE_KEY, document.title);
    }
    document.title = '⚠️ ' + title;
  } catch {}

  try { console.error('[FCA-Diag]', title, safeDetail); } catch {}
  signal(title);
  renderBox(title, safeDetail, buildDiagnosticText(title, safeDetail));
}

export function hideDiagnostic() {
  try {
    document.getElementById(BOX_ID)?.remove();
    const original = sessionStorage.getItem(TITLE_KEY);
    if (original) document.title = original;
  } catch {}
}
