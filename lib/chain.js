// Independent on-chain check: read the checksum anchored in the TAR's smart
// contract directly from the blockchain over JSON-RPC (no Registry involved).
//
// TAR ids look like  urn:tar:eip155.<chainId>:<contractAddress>
// DCAPv2 contract:   totalVersions() -> uint256, getChecksum(uint256) -> bytes32

const SEL_TOTAL = '0x0644f83a';        // keccak256("totalVersions()")[0:4]
const SEL_GET_CHECKSUM = '0x4c9c2757'; // keccak256("getChecksum(uint256)")[0:4]

function parseTarId(id) {
  const m = /^urn:tar:eip155\.(\d+):(0x[0-9a-fA-F]{40})$/.exec(id || '');
  return m ? { chainId: Number(m[1]), address: m[2] } : null;
}

async function rpc(url, method, params) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || 'RPC error');
  return j.result;
}

// Return value may be ABI bytes32 or an ABI-encoded string holding the hex.
function decodeChecksum(ret) {
  const hex = (ret || '').replace(/^0x/, '');
  if (hex.length < 64) return null;
  if (hex.length >= 192 && parseInt(hex.slice(0, 64), 16) === 32) {
    const len = parseInt(hex.slice(64, 128), 16);
    const str = Buffer.from(hex.slice(128, 128 + len * 2), 'hex').toString('utf8');
    return str.toLowerCase().replace(/^0x/, '');
  }
  const word = hex.slice(0, 64);
  return /^0+$/.test(word) ? null : word.toLowerCase();
}

async function readAnchors(rpcUrl, tarId) {
  const p = parseTarId(tarId);
  if (!p) return { ok: false, error: 'TAR id is not an on-chain (eip155) id' };
  const chainHex = await rpc(rpcUrl, 'eth_chainId', []);
  const rpcChainId = parseInt(chainHex, 16);
  const code = await rpc(rpcUrl, 'eth_getCode', [p.address, 'latest']);
  if (!code || code === '0x') return { ok: false, error: 'No contract at this address', ...p, rpcChainId };
  let total = null;
  try { total = parseInt(await rpc(rpcUrl, 'eth_call', [{ to: p.address, data: SEL_TOTAL }, 'latest']), 16); } catch (_) { /* optional */ }
  const checksums = [];
  const upTo = Number.isFinite(total) ? total : 10;
  for (let i = 0; i <= upTo; i++) {
    const data = SEL_GET_CHECKSUM + i.toString(16).padStart(64, '0');
    try {
      const c = decodeChecksum(await rpc(rpcUrl, 'eth_call', [{ to: p.address, data }, 'latest']));
      if (c) checksums.push({ index: i, checksum: c });
    } catch (_) { /* index out of range */ }
  }
  return { ok: true, ...p, rpcChainId, totalVersions: total, checksums };
}

module.exports = { parseTarId, readAnchors, rpc, SEL_TOTAL, SEL_GET_CHECKSUM };
