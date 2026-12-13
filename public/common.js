// Shared browser helpers
async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
  return j;
}

async function sha256Hex(data) {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function normaliseName(name) {
  return String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (s, n = 10) => (s && s.length > n * 2 ? s.slice(0, n + 2) + '…' + s.slice(-6) : s);

async function renderStatus() {
  const el = document.getElementById('status');
  if (!el) return;
  try {
    const s = await api('/api/status');
    el.className = 'pill ' + (s.registryUp && s.chainId ? 'up' : 'down');
    el.textContent = s.registryUp ? `Compellio Registry · chain ${s.chainId ?? 'offline'}` : 'Registry offline';
  } catch (_) { el.className = 'pill down'; el.textContent = 'Offline'; }
}
document.addEventListener('DOMContentLoaded', renderStatus);
