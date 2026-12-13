// End-to-end test: issue -> verify (valid) -> tamper checks -> revoke -> verify (revoked).
// Needs the app on :3000 and a Registry + chain (real Docker stack or `npm run mock`).
const BASE = process.env.APP_URL || 'http://localhost:3000';
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok  -', m); };
const j = async (p, o) => { const r = await fetch(BASE + p, { headers: { 'Content-Type': 'application/json' }, ...o }); return { status: r.status, body: await r.json() }; };

(async () => {
  const st = await j('/api/status');
  assert(st.body.registryUp, 'Registry API reachable');
  const issued = await j('/api/diplomas', { method: 'POST', body: JSON.stringify({ fullName: 'Altin Sollova', degree: 'Bachelor of Science', fieldOfStudy: 'Computer Engineering', faculty: 'Faculty of Electrical and Computer Engineering', graduationDate: '2026-07-01', grade: '9.1', ects: 180, documentSha256: 'a'.repeat(64) }) });
  assert(issued.status === 201 && /^urn:tar:eip155\.\d+:0x/.test(issued.body.tarId), 'diploma registered as TAR ' + issued.body.tarId);
  const v1 = await j('/api/verify?id=' + encodeURIComponent(issued.body.tarId));
  for (const c of v1.body.checks) assert(c.ok, 'check: ' + c.label);
  assert(v1.body.verdict === 'valid', 'verdict valid');
  assert(!JSON.stringify(v1.body.latest.data).includes('Sollova'), 'no personal name on the registry');
  const rv = await j('/api/diplomas/revoke', { method: 'POST', body: JSON.stringify({ tarId: issued.body.tarId, reason: 'Issued in error' }) });
  assert(rv.body.version === 2, 'revocation registered as version 2');
  const v2 = await j('/api/verify?id=' + encodeURIComponent(issued.body.tarId));
  assert(v2.body.verdict === 'revoked', 'verdict revoked after revocation');
  assert(v2.body.checks.find((c) => c.key === 'anchor').ok, 'new version anchored on-chain');
  const bad = await j('/api/verify?id=' + encodeURIComponent('urn:tar:eip155.31337:0x' + '0'.repeat(40)));
  assert(bad.body.verdict === 'invalid', 'unknown id is rejected');
  console.log('\nAll checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
