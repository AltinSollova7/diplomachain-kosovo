// Serialization and hashing helpers.
//
// The Compellio Registry computes a TAR's checksum as SHA-256 over the raw JSON
// text it receives ("0x" + upper-case hex). To make that checksum reproducible by
// anyone, we always send ASCII-only JSON (non-ASCII characters such as "ë" are
// written as \uXXXX escapes), so the text the Registry stores, returns and hashes
// is byte-for-byte the text we sent.

const crypto = require('crypto');

function toAsciiJson(obj) {
  return JSON.stringify(obj).replace(/[\u007f-￿]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

// JSON Canonicalization Scheme (RFC 8785): sorted keys (UTF-16 order), no
// whitespace, ECMAScript number/string serialisation. The Getting Started guide
// specifies the anchored checksum as SHA-256(JCS(payload)).
function jcs(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : jcs(x))).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort()
    .map((k) => JSON.stringify(k) + ':' + jcs(v[k])).join(',') + '}';
}

// Same format the Registry returns in `checksum`.
function registryChecksum(rawJson) {
  return '0x' + sha256Hex(rawJson).toUpperCase();
}

function normHex(h) {
  return String(h || '').toLowerCase().replace(/^0x/, '');
}

// Holder binding without putting personal data on the registry:
// holderHash = SHA-256(salt + "|" + normalised full name). The salt is only
// printed on the diploma (inside the QR link fragment), never registered.
function normaliseName(name) {
  return String(name || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

function holderHash(salt, fullName) {
  return sha256Hex(salt + '|' + normaliseName(fullName));
}

function initials(fullName) {
  return String(fullName || '').trim().split(/\s+/).filter(Boolean)
    .map((p) => p[0].toUpperCase() + '.').join(' ');
}

module.exports = { jcs, toAsciiJson, sha256Hex, registryChecksum, normHex, normaliseName, holderHash, initials };
