// OFFLINE TEST DOUBLE, not used in the real demo.
// Mimics the subset of the Compellio Registry API (DCAP.Web, /api/v1/TAR) and an
// Ethereum JSON-RPC node that DiplomaChain uses, so the app can be tested without
// Docker. Behaviour copied from DCAP.Web's TARController / TAR model:
//   checksum = "0x" + upper-case hex SHA-256 of JCS(payload) (Getting Started guide, step 5)
//   id       = urn:tar:eip155.<chainId>:<contract address>, version starts at 1, PUT adds a version
// Run: node mock/mock-registry.js   (Registry on :8080, chain RPC on :8545)

const http = require('http');
const crypto = require('crypto');
const { jcs } = require('../lib/canonical');

const CHAIN_ID = 31337;
const OWNER = '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266';
const tars = [];        // { id, receipt, checksum, version, raw }
const contracts = {};   // address -> [checksumHex]

const view = (t) => ({ id: t.id, receipt: t.receipt, data: JSON.parse(t.raw), checksum: t.checksum, version: t.version, _sdHashes: null });

function addOrUpdate(id, raw) {
  const sum = crypto.createHash('sha256').update(jcs(JSON.parse(raw)), 'utf8').digest('hex');
  let tid = id;
  if (!tid) {
    const addr = '0x' + crypto.randomBytes(20).toString('hex');
    contracts[addr] = [];
    tid = `urn:tar:eip155.${CHAIN_ID}:${addr}`;
  }
  const addr = tid.split(':').pop();
  contracts[addr].push(sum);
  const t = { id: tid, receipt: crypto.randomUUID(), checksum: '0x' + sum.toUpperCase(), version: tars.filter((x) => x.id === tid).length + 1, raw };
  tars.push(t);
  return t;
}
const latest = (id) => tars.filter((x) => x.id === id).sort((a, b) => b.version - a.version)[0];

function body(req) { return new Promise((r) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => r(s)); }); }
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); }

http.createServer(async (req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const base = '/api/v1/TAR';
  if (u === '/swagger/v1/swagger.json') return json(res, 200, { openapi: '3.0.1', info: { title: 'mock' } });
  if (req.method === 'POST' && u === base) {
    const raw = await body(req);
    try { JSON.parse(raw); } catch (_) { return json(res, 400); }
    return json(res, 201, view(addOrUpdate(null, raw)));
  }
  if (req.method === 'PUT' && u.startsWith(base + '/')) {
    const id = u.slice(base.length + 1);
    if (!latest(id)) return json(res, 404);
    return json(res, 201, view(addOrUpdate(id, await body(req))));
  }
  if (req.method === 'GET' && u.startsWith(base + '/version/')) {
    let rest = u.slice((base + '/version/').length), raw = false;
    if (rest.startsWith('raw/')) { raw = true; rest = rest.slice(4); }
    const i = rest.lastIndexOf(':');
    const t = tars.find((x) => x.id === rest.slice(0, i) && x.version === Number(rest.slice(i + 1)));
    if (!t) return json(res, 404);
    if (raw) { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(t.raw); }
    return json(res, 200, view(t));
  }
  if (req.method === 'GET' && u.startsWith(base + '/')) {
    const t = latest(u.slice(base.length + 1));
    return t ? json(res, 200, view(t)) : json(res, 404);
  }
  json(res, 404);
}).listen(8080, () => console.log('[mock] Registry API on http://localhost:8080'));

// --- minimal JSON-RPC chain ---
http.createServer(async (req, res) => {
  const { id, method, params } = JSON.parse(await body(req));
  const ok = (result) => json(res, 200, { jsonrpc: '2.0', id, result });
  const err = (message) => json(res, 200, { jsonrpc: '2.0', id, error: { code: 3, message } });
  if (method === 'eth_chainId') return ok('0x' + CHAIN_ID.toString(16));
  if (method === 'eth_getCode') return ok(contracts[params[0].toLowerCase()] ? '0x6080' : '0x');
  if (method === 'eth_call') {
    const c = contracts[params[0].to.toLowerCase()];
    if (!c) return ok('0x');
    const sel = params[0].data.slice(0, 10);
    if (sel === '0x0644f83a') return ok('0x' + c.length.toString(16).padStart(64, '0'));
    if (sel === '0x8da5cb5b') return ok('0x' + OWNER.slice(2).padStart(64, '0'));
    if (sel === '0x4c9c2757') {
      const i = parseInt(params[0].data.slice(10), 16);
      return c[i] ? ok('0x' + c[i]) : err('execution reverted');
    }
  }
  err('unsupported');
}).listen(8545, () => console.log('[mock] Chain JSON-RPC on http://localhost:8545 (chainId 31337)'));
