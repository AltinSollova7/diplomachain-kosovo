// DiplomaChain Kosovo: verifiable digital diplomas on the Compellio Registry API.
// Zero-framework Node server (Node 18+). Run: npm install && npm start

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');

const { RegistryClient } = require('./lib/registry');
const { readAnchors, rpc } = require('./lib/chain');
const { registryChecksum, normHex, holderHash, initials, jcs, sha256Hex } = require('./lib/canonical');

const PORT = Number(process.env.PORT || 3000);
const REGISTRY_URL = process.env.REGISTRY_URL || 'http://localhost:8080';
const CHAIN_RPC = process.env.CHAIN_RPC || 'http://localhost:8545';
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const ISSUER_NAME = process.env.ISSUER_NAME || 'Demo University of Prishtina';
const ISSUER_ID = process.env.ISSUER_ID || 'did:web:demo-university.example';
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'issued.json');
const TRUSTED_FILE = path.join(__dirname, 'trusted-issuers.json');

const registry = new RegistryClient(REGISTRY_URL);
const PROFILE_FILE = path.join(DATA_DIR, 'profile.json');

// ---------- TAR Profile: describes the "Kosovo diploma" record type ----------
// Registered once on the Registry; every diploma points to it in its @context.
const PROFILE = {
  '@context': { '@version': 1.1, schema: 'http://schema.org/', xsd: 'http://www.w3.org/2001/XMLSchema#' },
  '@id': 'https://diplomachain.example/kosovo/profile/diploma/v1',
  '@type': 'TARProfile',
  name: 'Kosovo higher-education diploma',
  version: '1.0',
  fields: {
    'credentialSubject.holderInitials': 'Initials of the graduate',
    'credentialSubject.holderHash': 'SHA-256(salt | normalised full name); salt printed only on the diploma',
    'credentialSubject.degree': 'schema:EducationalOccupationalCredential credentialCategory',
    'credentialSubject.fieldOfStudy': 'Programme of study',
    'credentialSubject.faculty': 'Awarding faculty',
    'credentialSubject.graduationDate': 'xsd:date',
    'credentialSubject.ects': 'Total ECTS credits',
    'credentialSubject.grade': 'Average grade (scale 6-10)',
    'credentialSubject.diplomaNumber': 'Issuer diploma number',
    'evidence.documentSha256': 'SHA-256 of the signed diploma PDF',
    'credentialStatus.state': 'valid | revoked',
  },
};
async function profileId() {
  if (fs.existsSync(PROFILE_FILE)) return JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8')).tarId;
  const { tar } = await registry.register(PROFILE);
  fs.writeFileSync(PROFILE_FILE, JSON.stringify({ tarId: tar.id, checksum: tar.checksum }, null, 2));
  console.log('Registered TAR Profile', tar.id);
  return tar.id;
}

// ---------- issuer-side records (the university's own database) ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
const loadDb = () => (fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : []);
const saveDb = (rows) => fs.writeFileSync(DB_FILE, JSON.stringify(rows, null, 2));
const trusted = () => (fs.existsSync(TRUSTED_FILE) ? JSON.parse(fs.readFileSync(TRUSTED_FILE, 'utf8')) : []);

function verifyLink(tarId, salt) {
  return `${PUBLIC_URL}/verify?id=${encodeURIComponent(tarId)}${salt ? '#s=' + salt : ''}`;
}

// ---------- credential payload registered as a TAR ----------
function buildCredential(input, salt, status = { state: 'valid' }, profile) {
  return {
    '@context': ['https://www.w3.org/2018/credentials/v1', profile || input.profileTarId],
    type: ['VerifiableCredential', 'KosovoDiplomaCredential'],
    schemaVersion: '1.0',
    issuer: { id: ISSUER_ID, name: ISSUER_NAME },
    issuanceDate: input.issuanceDate,
    credentialSubject: {
      holderInitials: initials(input.fullName),
      holderHash: holderHash(salt, input.fullName), // no name, no personal number on the registry
      degree: input.degree,
      fieldOfStudy: input.fieldOfStudy,
      faculty: input.faculty,
      graduationDate: input.graduationDate,
      ects: input.ects ? Number(input.ects) : undefined,
      grade: input.grade || undefined,
      diplomaNumber: input.diplomaNumber,
    },
    evidence: input.documentSha256 ? { documentSha256: input.documentSha256.toLowerCase() } : undefined,
    credentialStatus: status,
  };
}

// ---------- verification logic ----------
async function verify(tarId) {
  const result = { tarId, checks: [], verdict: 'invalid' };
  const add = (key, ok, label, detail) => result.checks.push({ key, ok, label, detail });

  const history = await registry.history(tarId);
  if (!history.length) {
    add('found', false, 'Record found on the Compellio Registry', 'No TAR with this id');
    return result;
  }
  const latest = history[history.length - 1];
  result.latest = { version: latest.version, checksum: latest.checksum, data: latest.data };
  result.history = history.map((t) => ({ version: t.version, checksum: t.checksum, state: t.data?.credentialStatus?.state, reason: t.data?.credentialStatus?.reason, at: t.data?.credentialStatus?.at || t.data?.issuanceDate }));
  add('found', true, 'Record found on the Compellio Registry', `Version ${latest.version} of ${tarId}`);

  // 1) data integrity: recompute the checksum ourselves and compare with the Registry's.
  //    Primary: SHA-256(JCS(payload)) as in the Getting Started guide; fallback: SHA-256 of the raw stored JSON.
  const candidates = [sha256Hex(jcs(latest.data))];
  const raw = await registry.getRaw(tarId, latest.version);
  if (raw) candidates.push(sha256Hex(raw));
  const match = candidates.find((h) => h === normHex(latest.checksum));
  result.recomputed = candidates;
  add('integrity', !!match, 'Credential data is unchanged (SHA-256 matches)', match ? `sha256(${match === candidates[0] ? 'JCS(payload)' : 'raw payload'}) = ${match.slice(0, 16)}…` : `Registry says ${normHex(latest.checksum).slice(0, 16)}…, data hashes to ${candidates[0].slice(0, 16)}…`);

  // 2) blockchain anchor, read directly from the chain
  try {
    const a = await readAnchors(CHAIN_RPC, tarId);
    if (!a.ok) throw new Error(a.error);
    const onChain = a.checksums.map((c) => c.checksum);
    // The anchor must equal both the Registry checksum and our own recomputation.
    const anchored = onChain.includes(normHex(latest.checksum)) && (!match || onChain.includes(match));
    result.chain = { chainId: a.chainId, address: a.address, totalVersions: a.totalVersions, anchors: a.checksums.length };
    add('anchor', anchored, 'Checksum is anchored on the blockchain', `Contract ${a.address.slice(0, 10)}… on chain ${a.chainId}, ${a.checksums.length} anchor(s)`);

    // 3) issuer: contract owner must be a recognised issuer wallet
    const ownerRet = await rpc(CHAIN_RPC, 'eth_call', [{ to: a.address, data: '0x8da5cb5b' }, 'latest']);
    const owner = '0x' + ownerRet.slice(-40);
    const t = trusted().find((x) => x.wallet.toLowerCase() === owner.toLowerCase());
    result.issuerWallet = owner;
    add('issuer', !!t, 'Issued by a recognised institution', t ? `${t.name} (${owner.slice(0, 10)}…)` : `Unknown issuer wallet ${owner}`);
  } catch (e) {
    add('anchor', false, 'Checksum is anchored on the blockchain', `Chain not reachable: ${e.message}`);
  }

  // 4) status
  const st = latest.data?.credentialStatus || {};
  const valid = st.state === 'valid';
  add('status', valid, 'Diploma has not been revoked', valid ? 'Status: valid' : `Revoked: ${st.reason || 'no reason given'}`);

  const allOk = result.checks.every((c) => c.ok);
  result.verdict = allOk ? 'valid' : (st.state === 'revoked' ? 'revoked' : 'invalid');
  return result;
}

// ---------- HTTP plumbing ----------
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const s = Buffer.concat(chunks).toString('utf8');
  return s ? JSON.parse(s) : {};
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function serveStatic(res, file) {
  const p = path.join(__dirname, 'public', file);
  if (!p.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(p)) return send(res, 404, 'Not found', 'text/plain');
  const type = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' }[path.extname(p)] || 'application/octet-stream';
  send(res, 200, fs.readFileSync(p), type);
}

async function diplomaPage(res, tarId) {
  const row = loadDb().find((r) => r.tarId === tarId);
  if (!row) return send(res, 404, 'Diploma not found in this issuer\'s records', 'text/plain');
  const link = verifyLink(row.tarId, row.salt);
  const qr = await QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
  const tpl = fs.readFileSync(path.join(__dirname, 'public', 'diploma.html'), 'utf8');
  const html = tpl
    .replace('{{QR}}', () => qr)
    .replace(/{{(\w+)}}/g, (_, k) => esc({
      ISSUER: ISSUER_NAME, NAME: row.input.fullName, DEGREE: row.input.degree, FIELD: row.input.fieldOfStudy,
      FACULTY: row.input.faculty, DATE: row.input.graduationDate, NUMBER: row.input.diplomaNumber,
      GRADE: row.input.grade || '', TARID: row.tarId, LINK: link,
    }[k]));
  send(res, 200, html, 'text/html; charset=utf-8');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, PUBLIC_URL);
  const p = url.pathname;
  try {
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return serveStatic(res, 'index.html');
    if (req.method === 'GET' && p === '/issuer') return serveStatic(res, 'issuer.html');
    if (req.method === 'GET' && p === '/verify') return serveStatic(res, 'verify.html');
    if (req.method === 'GET' && p.startsWith('/static/')) return serveStatic(res, p.slice(8));
    if (req.method === 'GET' && p === '/diploma') return diplomaPage(res, url.searchParams.get('id'));

    if (req.method === 'GET' && p === '/api/status') {
      let chain = null;
      try { chain = parseInt(await rpc(CHAIN_RPC, 'eth_chainId', []), 16); } catch (_) { /* down */ }
      return send(res, 200, { profileTarId: fs.existsSync(PROFILE_FILE) ? JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8')).tarId : null, registry: REGISTRY_URL, registryUp: await registry.ping(), chainRpc: CHAIN_RPC, chainId: chain, issuer: ISSUER_NAME });
    }

    if (req.method === 'GET' && p === '/api/diplomas') {
      return send(res, 200, loadDb().map((r) => ({ tarId: r.tarId, fullName: r.input.fullName, degree: r.input.degree, fieldOfStudy: r.input.fieldOfStudy, graduationDate: r.input.graduationDate, state: r.state, version: r.version, checksum: r.checksum, verifyUrl: verifyLink(r.tarId, r.salt) })).reverse());
    }

    if (req.method === 'POST' && p === '/api/diplomas') {
      const input = await readBody(req);
      for (const k of ['fullName', 'degree', 'fieldOfStudy', 'faculty', 'graduationDate']) {
        if (!input[k] || !String(input[k]).trim()) return send(res, 400, { error: `Missing field: ${k}` });
      }
      input.issuanceDate = new Date().toISOString();
      input.diplomaNumber = input.diplomaNumber || `UP-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
      input.profileTarId = await profileId();
      const salt = crypto.randomBytes(16).toString('hex');
      const { tar } = await registry.register(buildCredential(input, salt));
      const rows = loadDb();
      rows.push({ tarId: tar.id, salt, input, state: 'valid', version: tar.version, checksum: tar.checksum });
      saveDb(rows);
      return send(res, 201, { tarId: tar.id, version: tar.version, checksum: tar.checksum, verifyUrl: verifyLink(tar.id, salt), diplomaUrl: `/diploma?id=${encodeURIComponent(tar.id)}` });
    }

    if (req.method === 'POST' && p === '/api/diplomas/revoke') {
      const { tarId, reason } = await readBody(req);
      const rows = loadDb();
      const row = rows.find((r) => r.tarId === tarId);
      if (!row) return send(res, 404, { error: 'Unknown diploma' });
      const status = { state: 'revoked', reason: reason || 'Revoked by issuer', at: new Date().toISOString() };
      const { tar } = await registry.update(tarId, buildCredential(row.input, row.salt, status));
      Object.assign(row, { state: 'revoked', version: tar.version, checksum: tar.checksum });
      saveDb(rows);
      return send(res, 200, { tarId, version: tar.version, checksum: tar.checksum });
    }

    if (req.method === 'GET' && p === '/api/verify') {
      const id = url.searchParams.get('id');
      if (!id) return send(res, 400, { error: 'Missing id' });
      return send(res, 200, await verify(id));
    }

    send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    send(res, 502, { error: e.message });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`DiplomaChain Kosovo on ${PUBLIC_URL}`);
    console.log(`  Registry API: ${REGISTRY_URL}   Chain RPC: ${CHAIN_RPC}`);
  });
}
module.exports = { server, verify, buildCredential };
