// Records the 2-minute demo video of DiplomaChain Kosovo with English captions.
// Needs the app (http://localhost:3000) with the Compellio Registry + chain running,
// and Google Chrome installed. Output: demo/video/*.webm
// Run: node demo/record-demo.js
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const APP = process.env.APP_URL || 'http://localhost:3000';
const PDF = path.join(__dirname, 'diploma-altin-sollova.pdf');
const OUT = path.join(__dirname, 'video');
const NAME = 'Altin Sollova';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function caption(page, text, holdMs = 0) {
  await page.evaluate((t) => {
    let el = document.getElementById('__cap');
    if (!el) {
      el = document.createElement('div');
      el.id = '__cap';
      el.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);max-width:1000px;width:max-content;background:rgba(15,22,48,.92);color:#fff;font:600 21px/1.4 system-ui,Segoe UI,sans-serif;padding:14px 22px;border-radius:12px;z-index:99999;box-shadow:0 8px 30px rgba(0,0,0,.3);text-align:center';
      document.body.appendChild(el);
    }
    el.textContent = t;
    el.style.display = t ? 'block' : 'none';
  }, text);
  if (holdMs) await sleep(holdMs);
}

async function slowType(page, selector, text) {
  await page.click(selector);
  await page.type(selector, text, { delay: 45 });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const launch = { headless: false, args: ['--window-size=1300,800'] };
  let browser;
  try { browser = await chromium.launch({ ...launch, channel: 'chrome' }); }
  catch (_) { try { browser = await chromium.launch({ ...launch, channel: 'msedge' }); } catch (e) { browser = await chromium.launch(launch); } }
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept('Issued in error'));

  // 1. Intro
  await page.goto(APP + '/');
  await sleep(800);
  await caption(page, 'DiplomaChain Kosovo: diplomas any employer can verify with one scan, built on the Compellio Registry API.', 6500);
  await caption(page, 'Today an employer has to write to the faculty and wait days to confirm a diploma.', 5000);

  // 2. Issue
  await page.goto(APP + '/issuer');
  await caption(page, 'The university registrar issues a new diploma in the issuer portal.', 1500);
  await slowType(page, '[name=fullName]', NAME);
  await page.selectOption('[name=degree]', 'Bachelor of Science');
  await slowType(page, '[name=fieldOfStudy]', 'Computer Engineering');
  await slowType(page, '[name=faculty]', 'Faculty of Electrical and Computer Engineering');
  await page.fill('[name=graduationDate]', '2026-07-01');
  await slowType(page, '[name=grade]', '9.1');
  await slowType(page, '[name=ects]', '180');
  await caption(page, 'The signed diploma PDF is fingerprinted (SHA-256) in the browser. The file itself is never uploaded.', 0);
  await page.setInputFiles('#file', PDF);
  await sleep(3500);
  await caption(page, 'Issue: the credential is registered as a TAR on the Compellio Registry (POST /api/v1/TAR) and its checksum is anchored on the blockchain.', 0);
  await page.click('#issueBtn');
  await page.waitForSelector('.toast.ok', { timeout: 60000 });
  await page.evaluate(() => document.querySelector('.toast.ok').scrollIntoView({ block: 'center', behavior: 'smooth' }));
  await sleep(6500);
  await caption(page, 'Privacy by design: the registry holds no name, only initials and a salted hash of the name.', 5500);

  // 3. Diploma with QR
  const diplomaHref = await page.getAttribute('.toast.ok a', 'href');
  await page.goto(APP + diplomaHref);
  await caption(page, 'The graduate receives the diploma with a QR code that points to its record on the registry.', 7000);

  // 4. Verify
  await page.goto(APP + '/issuer');
  await page.waitForSelector('#rows a.btn.ghost[href*="verify"]');
  const verifyHref = await page.getAttribute('#rows tr:first-child a[href*="verify"]', 'href');
  await page.goto(verifyHref);
  await page.waitForSelector('.verdict.valid', { timeout: 60000 });
  await caption(page, 'An employer scans the QR code. The verifier reads the TAR from the Compellio Registry...', 4500);
  await caption(page, '...recomputes the SHA-256 checksum itself, reads the anchor directly from the blockchain, checks the issuer wallet and the revocation status.', 7000);
  await caption(page, 'Optional: type the name printed on the diploma. It is checked against the salted hash, locally.', 0);
  await slowType(page, '#name', NAME);
  await sleep(3500);
  await caption(page, 'Drop the PDF you received: it matches the original registered by the university.', 0);
  await page.setInputFiles('#file', PDF);
  await page.evaluate(() => document.getElementById('drop').scrollIntoView({ block: 'center' }));
  await sleep(5000);

  // 5. Revoke
  await page.goto(APP + '/issuer');
  await caption(page, 'If a diploma was issued in error, the university revokes it...', 2500);
  await page.click('#rows tr:first-child button.danger');
  await page.waitForSelector('#rows tr:first-child .tag.revoked', { timeout: 60000 });
  await caption(page, '...as a new version of the same TAR (PUT /api/v1/TAR/{id}). Version 1 stays readable: the history is auditable.', 5000);
  await page.goto(verifyHref);
  await page.waitForSelector('.verdict.revoked', { timeout: 60000 });
  await caption(page, 'Every verifier now sees the diploma as revoked, with its full history.', 3000);
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
  await sleep(3500);

  // 6. Outro
  await page.goto(APP + '/');
  await caption(page, 'Next: a pilot with one faculty at the University of Prishtina, then a national trust list of issuer wallets with the accreditation agency.', 6500);
  await caption(page, 'DiplomaChain Kosovo · Altin Sollova · BlockJump Open Innovation Challenges 2026', 4000);

  const video = page.video();
  await context.close();
  const final = path.join(OUT, 'DiplomaChain-Kosovo-demo.webm');
  await video.saveAs(final);
  try { await video.delete(); } catch (_) { /* keep */ }
  await browser.close();
  console.log('\nVideo saved: ' + final);
})().catch((e) => { console.error(e); process.exit(1); });
