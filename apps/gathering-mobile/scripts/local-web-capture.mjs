// P3-06: 로컬 화면 360/390/430 웹 스크린샷 (가상 데이터, 목 API). 사용법:
//   expo export --platform web --output-dir <dir> 후
//   node scripts/local-web-capture.mjs <dir> <outDir>
// 실제 회원정보/서버를 쓰지 않는다. 모든 이름·연락처는 가상 값이다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [dist, outDir] = [process.argv[2], process.argv[3]];
if (!dist || !outDir) throw new Error('usage: local-web-capture.mjs <dist> <outDir>');
fs.mkdirSync(outDir, { recursive: true });

const LOCAL_ID = 'local-fixture-1';
const WIDTHS = (process.env.WIDTHS ?? '360,390,430').split(',').map(Number);
const SCREENS = [
  { name: 'home', url: '/local' },
  { name: 'members', url: '/local/members' },
  { name: 'member-detail', url: '/local/members/mp-1' },
  { name: 'presidents', url: '/local/presidents' },
  { name: 'my-edit', url: '/local/me/edit' },
];

const detail = (id, name, cls) => ({
  id, localId: LOCAL_ID, memberNumber: '000' + id.slice(-1), name, hanjaName: null, englishName: null,
  phone: '010-0000-0001', email: 'sample@example.invalid', birthDate: '1980-01-01', birthCalendarType: 'SOLAR',
  currentPositionText: '감사', spouseName: null, homePhone: null, homeFax: null, hobby: '독서', specialty: null,
  introduction: '가상 소개 문구입니다.', helpOffer: '가상 도움 분야', helpWanted: null, memberClass: cls, hasPhoto: false,
  addresses: [{ kind: 'HOME', postalCode: '00000', roadAddress: '가상시 샘플로 1', jibunAddress: null, detailAddress: '101호', sameAsKind: null, legacyText: null }],
  companies: [{ id: 'c1', companyName: '가상상사', position: '대표', industry: '도소매', businessField: '유통', description: null, services: '가상 서비스', address: '가상시 샘플로 2', phone: null, fax: null, email: null, website: null, isPrimary: true, sortOrder: 0 }],
  families: [{ id: 'f1', relationship: 'CHILD', name: '가상자녀', birthDate: null, phone: null, sortOrder: 0 }],
});

const items = [
  ['mp-1', '가상 일호', 'YB'], ['mp-2', '가상 이호', 'OB'], ['mp-3', '가상 삼호', 'YB'],
].map(([id, name, cls]) => ({
  id, name, position: '감사', memberClass: cls, primaryCompany: { name: '가상상사', industry: '도소매' },
  hasCroppedPhoto: false, phone: '010-0000-0001', birthDate: '1980-01-01', birthCalendarType: 'SOLAR', memberNumber: '0001', joinedAt: '2020-01-01',
}));

function mock(urlPath) {
  const p = urlPath.split('?')[0];
  if (p === '/api/gathering/auth/me')
    return { user: { id: 'u1', phone: null, status: 'ACTIVE' }, profile: { displayName: '가상 일호', birthDate: null, sex: null, directoryConsentAt: '2020-01-01T00:00:00Z', affiliation: null } };
  if (p === '/api/local/me')
    return { affiliation: { localJcName: '가상JC', local: { id: LOCAL_ID, name: '가상 로컬 JC', districtName: '가상지구' } }, state: 'ACTIVE', membership: { status: 'ACTIVE', role: 'MEMBER' } };
  if (p === `/api/local/${LOCAL_ID}/members`) return { items, nextCursor: null };
  if (p.startsWith(`/api/local/${LOCAL_ID}/members/`)) return detail('mp-1', '가상 일호', 'YB');
  if (p === `/api/local/${LOCAL_ID}/me/profile`) return { profile: detail('mp-1', '가상 일호', 'YB'), privacySettings: [] };
  if (p === `/api/local/${LOCAL_ID}/me/profile/history`) return { items: [] };
  if (p === '/api/gathering/groups') return { items: [] };
  return {};
}

const mime = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.css': 'text/css', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  let f = path.join(dist, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.setHeader('content-type', mime[path.extname(f)] ?? 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const report = [];
for (const width of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    localStorage.setItem('gk_access_token', 'fixture-access');
    localStorage.setItem('gk_refresh_token', 'fixture-refresh');
  });
  await ctx.route('**/api/**', (route) => {
    const u = new URL(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mock(u.pathname + u.search)) });
  });
  for (const s of SCREENS) {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { errors.push(String(e).slice(0, 300)); console.error('PAGEERR', s.name, width, String(e).slice(0, 300)); });
    await page.goto(base + s.url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    const file = path.join(outDir, `${s.name}-${width}.png`);
    await page.screenshot({ path: file, fullPage: true });
    report.push({ screen: s.name, width, horizontalOverflow: overflow.sw > overflow.cw, scrollWidth: overflow.sw, pageErrors: errors.length });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
server.close();
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
