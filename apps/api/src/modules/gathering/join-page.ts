// Keep credentials in the fragment so link previews never send them to the landing route.
// Keep the existing TEST link available until the Korean listing is public.
const published = process.env.JCI_PLAY_PUBLISHED === 'true';
export const joinPage = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>JCI KOREA 모임 초대</title>
<style>body{margin:5vh auto;padding:24px;max-width:380px;font:17px/1.65 system-ui;color:#193660}
a,button{display:block;box-sizing:border-box;width:100%;text-align:center;background:#193660;color:white;border:none;border-radius:14px;padding:14px;margin:12px 0;font:inherit;text-decoration:none}
#install,button{background:#edf3fb;color:#193660}strong{font-size:22px}h1{margin:0 0 20px}h2{font-size:18px;margin:24px 0 4px}p{font-size:16px;margin:6px 0 12px}hr{border:0;border-top:1px solid #dce5f1;margin:28px 0}</style>
<h1>모임 초대</h1><p id="error">초대 링크를 다시 확인해 주세요.</p>
<main hidden><a id="open">앱에서 모임 열기</a>
<h2>아직 앱이 없으신가요?</h2>
${published ? '<a id="install" href="https://play.google.com/store/apps/details?id=kr.jcikorea.app" target="_blank" rel="noopener noreferrer">Google Play에서 앱 설치하기</a><p>설치 후 이 초대 링크를 다시 열고 ‘앱에서 모임 열기’를 눌러 주세요.</p>' : '<p>Google Play 정식 출시 준비 중입니다. 초대 링크를 보관해 두고 출시 후 다시 열어 주세요.</p><a id="test">JCI KOREA TEST 202에서 열기</a>'}
<hr><h2>코드로 참여하기</h2>
<p>아래 코드를 복사한 뒤 앱에 가입하거나 로그인하세요. 내 모임 → 모임 찾기에서 코드를 붙여 넣고 ‘초대 확인’을 누르세요.</p>
<strong></strong><button>모임 코드 복사</button></main>
<script>
const match = /^#([A-F0-9]{4}(?:-[A-F0-9]{4}){3})\\/([A-Za-z0-9_-]{43})$/.exec(location.hash);
if (match) {
  document.querySelector('#error').hidden = true;
  document.querySelector('main').hidden = false;
  document.querySelector('strong').textContent = match[1];
  document.querySelector('#open').href = 'jcikorea://invite/' + match[2];
  const test = document.querySelector('#test');
  if (test) test.href = 'jcikoreatest202://invite/' + match[2];
  document.querySelector('button').onclick = async function () {
    try { await navigator.clipboard.writeText(match[1]); this.textContent = '복사되었습니다'; }
    catch { this.textContent = '위 코드를 길게 눌러 복사하세요'; }
  };
}
</script></html>`;
