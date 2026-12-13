// Thin client for the Compellio Registry API (DCAP.Web), v1.
// Docs: http://localhost:8080/swagger once the Registry is running.

const { toAsciiJson } = require('./canonical');

class RegistryClient {
  constructor(baseUrl) {
    this.base = baseUrl.replace(/\/$/, '') + '/api/v1/TAR';
    // The Registry does not support parallel registrations: serialise writes.
    this.queue = Promise.resolve();
  }

  async _json(res, what) {
    const text = await res.text();
    if (!res.ok) throw new Error(`${what} failed: HTTP ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }

  _serial(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  // POST /api/v1/TAR -> 201 { id, receipt, data, checksum, version }
  register(payload) {
    const body = toAsciiJson(payload);
    return this._serial(async () => {
      const res = await fetch(this.base, {
        method: 'POST', headers: { 'Content-Type': 'application/json', accept: 'application/json' }, body,
      });
      return { tar: await this._json(res, 'Register TAR'), rawSent: body };
    });
  }

  // PUT /api/v1/TAR/{id} -> new version of the same TAR
  update(id, payload) {
    const body = toAsciiJson(payload);
    return this._serial(async () => {
      const res = await fetch(`${this.base}/${encodeURIComponent(id)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', accept: 'application/json' }, body,
      });
      return { tar: await this._json(res, 'Update TAR'), rawSent: body };
    });
  }

  // GET /api/v1/TAR/{id} -> latest version
  async get(id) {
    const res = await fetch(`${this.base}/${encodeURIComponent(id)}`, { headers: { accept: 'application/json' } });
    if (res.status === 404) return null;
    return this._json(res, 'Get TAR');
  }

  // GET /api/v1/TAR/version/{id}:{n}
  async getVersion(id, n) {
    const res = await fetch(`${this.base}/version/${encodeURIComponent(id + ':' + n)}`, { headers: { accept: 'application/json' } });
    if (res.status === 404) return null;
    return this._json(res, 'Get TAR version');
  }

  // GET /api/v1/TAR/version/raw/{id}:{n} -> the exact JSON text that was hashed
  async getRaw(id, n) {
    const res = await fetch(`${this.base}/version/raw/${encodeURIComponent(id + ':' + n)}`, { headers: { accept: 'text/plain' } });
    if (!res.ok) return null;
    let text = await res.text();
    // Some content negotiations wrap the string in JSON quotes.
    if (text.startsWith('"')) { try { text = JSON.parse(text); } catch (_) { /* keep */ } }
    return text;
  }

  async history(id) {
    const latest = await this.get(id);
    if (!latest) return [];
    const out = [];
    for (let v = 1; v <= latest.version; v++) {
      const t = v === latest.version ? latest : await this.getVersion(id, v);
      if (t) out.push(t);
    }
    return out;
  }

  async ping() {
    try {
      // Any HTTP answer (even 404 for an unknown id) means the Registry is up.
      const res = await fetch(`${this.base}/urn:tar:ping`, { headers: { accept: 'application/json' } });
      return res.status < 500;
    } catch (_) { return false; }
  }
}

module.exports = { RegistryClient };
