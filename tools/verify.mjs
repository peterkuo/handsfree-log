import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fixedHTML } from './history.mjs';
import { offlineHTML } from './offline.mjs';
import { isAllowedPreviewFile } from './preview.mjs';
import { validateDirectoryNames } from './directory-names.mjs';

const req = createRequire(import.meta.url);
const { messages, detectLanguage } = req('../locales.js');
const HandsfreeEngine = req('../engine.js');
const ZipKit = req('../zip.js');
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

function stripAllowedCatalogLink(html) {
  return html.replace(
    /<a id="moreApps" class="more-apps-link" href="https:\/\/peterkuo\.github\.io\/webApps\/" target="_blank" rel="noopener noreferrer" data-text="moreApps">[^<]*<\/a>/,
    ''
  );
}

test('no duplicate HTML ids and every script parses cleanly', () => {
  const html = read('index.html');
  const seen = new Set();
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    assert.ok(!seen.has(id), 'Duplicate id: ' + id);
    seen.add(id);
  }
  for (const file of readdirSync('.').filter(f => f.endsWith('.js'))) {
    // Syntax check only via vm compilation
    runInNewContext('new Function(' + JSON.stringify(read(file)) + ')');
  }
});

test('manual update instructions require a visible update control', () => {
  const page = read('index.html');
  assert.match(page, /id="update"[^>]*hidden[^>]*>[^<]*<\/button>\s*<p data-text="browserUpdates"/);
  assert.match(read('style.css'), /#update\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(page, /id="offline"[\s\S]*?<\/a>\s*<p data-text="downloadHelp"/);
  assert.doesNotMatch(read('offline.html'), /data-text="(?:updates|browserUpdates|downloadHelp)"/);
});

test('18 languages core keys complete, en/zh-TW/zh-CN full app strings, primary fallback rule', () => {
  assert.equal(Object.keys(messages).length, 18);
  const coreKeys = [
    'name', 'appTitle', 'pastTitle', 'pastCurrent', 'pastHint', 'openPast', 'savePast',
    'pastAll', 'pastLoading', 'pastEmpty', 'pastUnavailable', 'language', 'auto',
    'help', 'close', 'installApple', 'installAndroid', 'download', 'browserUpdates',
    'updates', 'downloadHelp', 'fixedVersion', 'author', 'moreApps', 'clear',
    'checkUpdate', 'checking', 'latest', 'updated', 'updateFailed'
  ];
  for (const [lang, t] of Object.entries(messages)) {
    assert.equal(detectLanguage([lang]), lang);
    for (const field of coreKeys) assert.ok(t[field]?.trim(), lang + ' ' + field);
  }
  // Full coverage required for en, zh-TW, zh-CN in Beta
  for (const lang of ['en', 'zh-TW', 'zh-CN']) {
    for (const field of Object.keys(messages.en)) {
      assert.ok(messages[lang][field]?.trim(), lang + ' missing ' + field);
    }
    for (const [, field] of read('index.html').matchAll(/data-text="([^"]+)"/g)) {
      assert.ok(messages[lang][field]?.trim(), lang + ' missing data-text ' + field);
    }
  }
  assert.equal(detectLanguage(['pl-PL', 'pt-BR']), 'en');
  assert.equal(detectLanguage(['zh-Hant-CN']), 'zh-TW');
  assert.equal(detectLanguage(['zh-Hans-HK']), 'zh-CN');
  assert.equal(detectLanguage([], 'fr-CA'), 'fr');
});

test('R042 pure text byline and catalog link preserved', () => {
  const html = read('index.html');
  assert.match(html, /<span class="byline"> by TaiOne<\/span>/);
  assert.match(html, /href="https:\/\/peterkuo\.github\.io\/webApps\/" target="_blank" rel="noopener noreferrer"/);
  assert.match(read('offline.html'), /href="https:\/\/peterkuo\.github\.io\/webApps\/" target="_blank" rel="noopener noreferrer"/);
});

test('one portable file with same version and full license', () => {
  const html = read('offline.html');
  assert.equal(html, offlineHTML(), 'Rebuild with node tools/offline.mjs');
  assert.ok(html.includes(read('LICENSE').trimEnd()));
  assert.match(read('version.js').trim(), /^const RELEASE = 'v(?:\d{3}|[1-9]\d{3,})';$/);
  assert.ok(html.includes(read('version.js').trim()));
  assert.doesNotMatch(stripAllowedCatalogLink(html), /(?:href|src)\s*=|goatcounter|google-site-verification/i);
  assert.doesNotMatch(read('style.css'), /@import\b|url\(/i);
  assert.match(read('index.html'), /href="\.\/offline\.html" download=/);
});

test('keyboard shortcuts trigger the download link', () => {
  let keydown, calls = 0;
  runInNewContext(read('download.js'), {
    document: {
      addEventListener(type, fn) { if (type === 'keydown') keydown = fn; },
      getElementById(id) { assert.equal(id, 'offline'); return { click() { calls++; } }; }
    }
  });
  for (const [ctrlKey, metaKey] of [[false, true], [true, false], [false, false]]) {
    keydown({ ctrlKey, metaKey, key: 's', cancelable: true, preventDefault() {} });
  }
  assert.equal(calls, 2);
});

test('cache and home screen assets are local', () => {
  const files = new Set();
  const self = { registration: { scope: 'https://example.org/project/' }, addEventListener() {} };
  runInNewContext(read('sw.js') + '\nfor (const f of files) seen.add(f);',
    { self, seen: files, importScripts() {}, RELEASE: 'test' });
  for (const f of files) assert.ok(f.startsWith('./') && existsSync(f), f);
  for (const [, url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) assert.ok(files.has(url), url);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  for (const icon of manifest.icons) assert.ok(files.has(icon.src), icon.src);
});

test('Help distinguishes browser and installed updates from fixed offline files', () => {
  const page = read('index.html');
  const file = read('offline.html');
  assert.match(page, /id="update".*data-text="checkUpdate"/);
  assert.match(page, /id="update"[\s\S]*?data-text="browserUpdates"[\s\S]*?id="offline"[\s\S]*?data-text="downloadHelp"/);
  assert.match(file, /data-text="fixedVersion"/);
  assert.doesNotMatch(file, /data-text="updates"|serviceWorker|location\.reload|id="offline"|id="update"|\bfetch\(/);
  assert.equal(messages['zh-TW'].checkUpdate, '檢查更新並安裝');
  assert.match(messages['zh-TW'].fixedVersion, /即使連網也不會自動更新/);
});

test('reserve extra space below the top inset', () => {
  assert.match(read('index.html'), /viewport-fit=cover/);
  const css = read('style.css');
  assert.match(css, /calc\(env\(safe-area-inset-top,\s*0px\) \+ var\(--top-gap\)\)/);
  assert.match(css, /--top-gap:\s*[1-9]\d*px/);
});

test('localized public directory names (all 18 filled and valid)', () => {
  const names = JSON.parse(read('tools/directory-names.json'));
  assert.deepEqual(Object.keys(names).sort(), Object.keys(messages).sort());
  validateDirectoryNames(names, 'handsfree-log');
});

test('one public GoatCounter visit, isolated from private URLs and offline use', () => {
  const entry = 'https://peterkuo.github.io/handsfree-log/';
  const code = read('site.js').split('// Count public page visits only.')[1].split('// End page count.')[0];
  function simulate(url, online = true, frame = false) {
    const hits = [], handlers = new Set();
    const document = {
      visibilityState: 'hidden', title: 'private',
      addEventListener: (_, fn) => handlers.add(fn),
      removeEventListener: (_, fn) => handlers.delete(fn)
    };
    const self = {};
    runInNewContext(code.slice(code.indexOf('\n')), {
      location: new URL(url), navigator: { onLine: online }, window: { self, top: frame ? {} : self },
      document, fetch: (u, options) => { hits.push([new URL(u), options]); return Promise.reject(Error('blocked')); }
    });
    assert.equal(hits.length, 0);
    document.visibilityState = 'visible';
    for (let i = 0; i < 2; i++) for (const fn of handlers) fn();
    return hits;
  }
  for (const suffix of ['?lang=ja&room=private#private', 'index.html']) {
    const hits = simulate(entry + suffix);
    assert.equal(hits.length, 1);
    const [[u, options]] = hits;
    assert.equal(u.origin + u.pathname, 'https://taione.goatcounter.com/count');
    assert.deepEqual([...u.searchParams.keys()], ['p', 't', 'rnd']);
    assert.equal(u.searchParams.get('p'), '/handsfree-log/');
    assert.equal(u.searchParams.get('t'), 'handsfree-log');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'origin');
  }
  for (const addr of ['file:///handsfree-log/index.html', 'http://localhost/handsfree-log/',
    'https://example.org/handsfree-log/', entry + 'other.html', entry + 'offline.html', entry + 'nested/']) {
    assert.equal(simulate(addr).length, 0);
  }
  assert.equal(simulate(entry, false).length, 0);
  assert.equal(simulate(entry, true, true).length, 0);
});

test('history stays on demand and archive builder isolates storage cleanly', () => {
  const html = read('offline.html'), license = read('LICENSE');
  const version = html.match(/const RELEASE = '(v\d+)';/)[1];
  const archived = fixedHTML(html, version, license);
  assert.match(archived, /Content-Security-Policy/);
  assert.match(archived, new RegExp('archive:handsfree-log:' + version + ':'));
  assert.doesNotMatch(read('sw.js'), /\.\/history\//);
  assert.doesNotMatch(html, /id="versions"|\.\/history\/|src="\.\/versions\.js"/);
  assert.throws(() => fixedHTML(html + 'fetch(url)', version, license));
  assert.throws(() => fixedHTML(html, version, ''));
  assert.throws(() => fixedHTML(html + 'localStorage.clear()', version, license));
});

test('preview server allows every local asset referenced by index.html and sw.js', () => {
  const files = new Set();
  const self = { registration: { scope: 'https://example.org/project/' }, addEventListener() {} };
  runInNewContext(read('sw.js') + '\nfor (const f of files) seen.add(f);',
    { self, seen: files, importScripts() {}, RELEASE: 'test' });
  for (const [, url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) files.add(url);
  for (const f of files) {
    if (f === './') continue;
    const rel = f.replace(/^\.\//, '');
    assert.ok(isAllowedPreviewFile(rel), 'preview.mjs must allow ' + rel);
  }
});

test('interactive controls with ids in index.html are wired in scripts', () => {
  const html = read('index.html');
  const scripts = readdirSync('.').filter(f => f.endsWith('.js') && f !== 'sw.js').map(read).join('\n');
  const dialogFormCloseIds = new Set(
    [...html.matchAll(/<form[^>]*method="dialog"[^>]*>[\s\S]*?<\/form>/gi)]
      .flatMap(m => [...m[0].matchAll(/<button\b[^>]*\bid="([^"]+)"/gi)].map(b => b[1]))
  );
  for (const [, tag, id] of html.matchAll(/<(button|select|input)\b[^>]*\bid="([^"]+)"/gi)) {
    if (dialogFormCloseIds.has(id)) continue;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wired = new RegExp(`(['"\`#])${escaped}\\b`).test(scripts);
    assert.ok(wired, `Orphan <${tag} id="${id}"> in index.html is never referenced by any script`);
  }
});

test('no silent audio keep-alive loops (R020)', () => {
  const scripts = readdirSync('.').filter(f => f.endsWith('.js')).map(read).join('\n');
  assert.doesNotMatch(scripts, /createBufferSource.*loop|osc\.start\(0\)(?!.*osc\.stop)/s);
  assert.match(read('engine.js'), /osc\.stop\(/);
});

test('HandsfreeEngine state machine: HandIn -> Settling -> BlurSkip -> Capture -> DupSkip', () => {
  const sm = HandsfreeEngine.createStateMachine({ settleMs: 400, sensitivity: 'std', sharpFloor: 14, dupGuard: true });
  const sigA = new Float32Array(192).fill(100);
  const sigB = new Float32Array(192).fill(160);

  sm.arm(0);
  assert.equal(sm.getState(), 'armed');

  // Hand enters (needs 2 consecutive frames)
  assert.equal(sm.step({ now: 100, motion: 12, sharpness: 20, sig: sigA }).event, null);
  assert.equal(sm.step({ now: 150, motion: 14, sharpness: 20, sig: sigA }).event, 'handIn');
  assert.equal(sm.getState(), 'hand');

  // Hand withdraws -> settling
  sm.step({ now: 300, motion: 1.0, sharpness: 5, sig: sigA });
  assert.equal(sm.getState(), 'settling');

  // Settles 400ms while blurry -> blurReject
  const blurRes = sm.step({ now: 750, motion: 0.8, sharpness: 5, sig: sigA });
  assert.equal(blurRes.event, 'blurReject');
  assert.equal(sm.getState(), 'hand');

  // Now sharp -> settles and captures #1
  sm.step({ now: 850, motion: 0.5, sharpness: 35, sig: sigA });
  const cap1 = sm.step({ now: 1300, motion: 0.3, sharpness: 35, sig: sigA });
  assert.equal(cap1.event, 'capture');
  assert.equal(cap1.index, 1);
  assert.equal(sm.getState(), 'cooldown');

  // After cooldown, same unchanged frame -> duplicateSkip
  sm.step({ now: 1800, motion: 0.2, sharpness: 35, sig: sigA });
  sm.step({ now: 1850, motion: 15, sharpness: 35, sig: sigA });
  sm.step({ now: 1900, motion: 15, sharpness: 35, sig: sigA });
  sm.step({ now: 2000, motion: 0.5, sharpness: 35, sig: sigA });
  const dupRes = sm.step({ now: 2450, motion: 0.4, sharpness: 35, sig: sigA });
  assert.equal(dupRes.event, 'duplicateSkip');

  // New distinct frame -> captures #2
  sm.step({ now: 2550, motion: 15, sharpness: 35, sig: sigB });
  sm.step({ now: 2600, motion: 15, sharpness: 35, sig: sigB });
  sm.step({ now: 2700, motion: 0.5, sharpness: 38, sig: sigB });
  const cap2 = sm.step({ now: 3150, motion: 0.2, sharpness: 38, sig: sigB });
  assert.equal(cap2.event, 'capture');
  assert.equal(cap2.index, 2);
});

test('HandsfreeEngine persistent blur enters blurHold instead of looping and recovers cleanly', () => {
  const sm = HandsfreeEngine.createStateMachine({ settleMs: 400, sensitivity: 'std', sharpFloor: 14, dupGuard: true });
  const sig = new Float32Array(192).fill(90);
  sm.arm(0);
  sm.step({ now: 100, motion: 12, sharpness: 4, sig });
  sm.step({ now: 150, motion: 14, sharpness: 4, sig });
  sm.step({ now: 250, motion: 0.5, sharpness: 4, sig });
  // 1st blur -> blurReject, back to hand for one retry
  const r1 = sm.step({ now: 700, motion: 0.4, sharpness: 4, sig });
  assert.equal(r1.event, 'blurReject');
  assert.equal(sm.getState(), 'hand');
  // 2nd consecutive blur -> blurPersist & blurHold (no silent loop)
  sm.step({ now: 750, motion: 0.4, sharpness: 4, sig });
  const r2 = sm.step({ now: 1200, motion: 0.3, sharpness: 4, sig });
  assert.equal(r2.event, 'blurPersist');
  assert.equal(sm.getState(), 'blurHold');
  // Stays in blurHold while blurry
  const r3 = sm.step({ now: 2000, motion: 0.2, sharpness: 5, sig });
  assert.equal(r3.state, 'blurHold');
  assert.equal(r3.progress, 0);
  // Recovers automatically when focus becomes sharp
  const r4 = sm.step({ now: 2100, motion: 0.2, sharpness: 32, sig });
  assert.equal(r4.state, 'settling');
  const cap = sm.step({ now: 2550, motion: 0.2, sharpness: 32, sig });
  assert.equal(cap.event, 'capture');
});

test('Laplacian sharpness reliably separates crisp edges from smooth blur', () => {
  const w = 64, h = 48;
  const sharp = new Float32Array(w * h);
  const flat = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sharp[y * w + x] = ((x >> 2) ^ (y >> 2)) & 1 ? 240 : 20;
      flat[y * w + x] = 128 + Math.sin(x * 0.1) * 4;
    }
  }
  const sScore = HandsfreeEngine.computeLaplacianSharpness(sharp, w, h);
  const fScore = HandsfreeEngine.computeLaplacianSharpness(flat, w, h);
  assert.ok(sScore > 40, 'Expected sharp score > 40, got ' + sScore);
  assert.ok(fScore < 5, 'Expected flat/blurry score < 5, got ' + fScore);
});

test('ZipKit generates valid PKZIP archive with CRC-32 and UTF-8 BOM CSV', () => {
  const csv = ZipKit.buildCsvBytes(['No', 'Note'], [[1, '點鈔, "OK"']]);
  assert.equal(csv[0], 0xef);
  assert.equal(csv[1], 0xbb);
  assert.equal(csv[2], 0xbf);
  const zip = ZipKit.buildZipBytes([
    { name: '001.jpg', data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), date: new Date('2026-12-25T10:00:00Z') },
    { name: 'manifest.csv', data: csv, date: new Date('2026-12-25T10:00:00Z') }
  ]);
  const dv = new DataView(zip.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50); // Local header
  assert.equal(dv.getUint32(zip.length - 22, true), 0x06054b50); // EOCD
  assert.equal(dv.getUint16(zip.length - 12, true), 2); // 2 entries
});
