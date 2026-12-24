// Keep credentials in the fragment so link previews never send them to the landing route.
// Apple App Store numeric ID: apps/gathering-mobile/eas.json submit.production.ios.ascAppId.
const APP_STORE_ID = '6835749438';

function appStoreUrl(): string {
  const fromEnv = (process.env.JCI_APP_STORE_URL ?? '').trim();
  if (/^https:\/\/apps\.apple\.com\/[A-Za-z0-9\/_.?=&%-]*$/.test(fromEnv)) return fromEnv;
  return `https://apps.apple.com/app/id${APP_STORE_ID}`;
}

export const joinPage = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>JCI KOREA 모임 초대</title>
<style>body{margin:4vh auto;padding:24px;max-width:380px;font:17px/1.65 system-ui;color:#193660}
a,button{display:block;box-sizing:border-box;width:100%;text-align:center;background:#193660;color:white;border:none;border-radius:14px;padding:14px;margin:10px 0;font:inherit;text-decoration:none}
.store,button{background:#edf3fb;color:#193660}.store{font-weight:600}
strong{font-size:22px;letter-spacing:.5px}h1{margin:0 0 20px}h2{font-size:18px;margin:26px 0 4px}
.step{display:inline-block;min-width:26px;height:26px;line-height:26px;border-radius:13px;background:#193660;color:#fff;text-align:center;font-size:14px;margin-right:8px}
p{font-size:16px;margin:6px 0 12px}.hint{color:#4a5f80;font-size:15px}hr{border:0;border-top:1px solid #dce5f1;margin:28px 0}</style>
<h1>모임 초대</h1><p id="error">초대 링크를 다시 확인해 주세요.</p>
<main hidden>
<section aria-labelledby="s1"><h2 id="s1"><span class="step">1</span>앱 다운로드</h2>
<p class="hint">JCI KOREA 앱이 없다면 먼저 설치해 주세요.</p>
<a class="store" id="play" href="https://play.google.com/store/apps/details?id=kr.jcikorea.app" target="_blank" rel="noopener noreferrer">Google Play에서 다운로드</a>
<a class="store" id="appstore" href="${appStoreUrl()}" target="_blank" rel="noopener noreferrer">App Store에서 다운로드</a></section>
<section aria-labelledby="s2"><h2 id="s2"><span class="step">2</span>앱에서 바로 모임 참여</h2>
<a id="open">앱에서 모임 참여하기</a>
<p class="hint">앱이 설치되어 있으면 모임 참여 화면이 바로 열립니다. 앱을 처음 설치했다면 설치 후 이 초대 링크를 다시 열고 위 버튼을 눌러 주세요. 로그인·가입이 필요하면 마친 뒤 참여 화면으로 이어집니다.</p></section>
<hr><section aria-labelledby="s3"><h2 id="s3">코드로 참여하기</h2>
<p class="hint">버튼으로 앱이 열리지 않으면 아래 코드를 복사한 뒤 앱에 로그인하세요. 내 모임 → 모임 찾기에서 코드를 붙여 넣고 ‘초대 확인’을 누르세요.</p>
<strong></strong><button>모임 코드 복사</button></section></main>
<script>
const match = /^#([A-F0-9]{4}(?:-[A-F0-9]{4}){3})\\/([A-Za-z0-9_-]{43})$/.exec(location.hash);
if (match) {
  document.querySelector('#error').hidden = true;
  document.querySelector('main').hidden = false;
  document.querySelector('strong').textContent = match[1];
  const token = match[2];
  const ua = navigator.userAgent || '';
  const open = document.querySelector('#open');
  if (/android/i.test(ua)) {
    // Opens the app when installed; otherwise falls back to this invite page.
    open.href = 'intent://invite/' + token + '#Intent;scheme=jcikorea;package=kr.jcikorea.app;S.browser_fallback_url=' + encodeURIComponent(location.href) + ';end';
  } else {
    open.href = 'jcikorea://invite/' + token;
  }
  document.querySelector('button').onclick = async function () {
    try { await navigator.clipboard.writeText(match[1]); this.textContent = '복사되었습니다'; }
    catch { this.textContent = '위 코드를 길게 눌러 복사하세요'; }
  };
}
</script></html>`;
