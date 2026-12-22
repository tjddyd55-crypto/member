// Keep credentials in the fragment so link previews never send them to the landing route.
// test/jci-apk-202-1222: .github/workflows/jci-apk-202.yml rewrites the scheme before prebuild.
export const joinPage = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>JCI KOREA 모임 초대</title>
<style>body{margin:12vh auto;padding:24px;max-width:380px;font:17px/1.65 system-ui;color:#193660}
a,button{display:block;box-sizing:border-box;width:100%;text-align:center;background:#193660;color:white;border:none;border-radius:14px;padding:14px;margin:12px 0;font:inherit;text-decoration:none}
#test,button{background:#edf3fb;color:#193660}strong{font-size:22px}</style>
<h1>모임 초대</h1><p id="error">초대 링크를 다시 확인해 주세요.</p>
<main hidden><a id="open">앱에서 모임 열기</a><a id="test">JCI KOREA TEST 202에서 열기</a>
<p>앱이 열리지 않으면 가입 또는 로그인 후 내 모임에서 ‘모임 찾기’를 누르고 아래 코드를 입력하세요.</p>
<strong></strong><button>모임 코드 복사</button></main>
<script>
const match = /^#([A-F0-9]{4}(?:-[A-F0-9]{4}){3})\\/([A-Za-z0-9_-]{43})$/.exec(location.hash);
if (match) {
  document.querySelector('#error').hidden = true;
  document.querySelector('main').hidden = false;
  document.querySelector('strong').textContent = match[1];
  document.querySelector('#open').href = 'jcikorea://invite/' + match[2];
  document.querySelector('#test').href = 'jcikoreatest202://invite/' + match[2];
  document.querySelector('button').onclick = async function () {
    try { await navigator.clipboard.writeText(match[1]); this.textContent = '복사되었습니다'; }
    catch { this.textContent = '위 코드를 길게 눌러 복사하세요'; }
  };
}
</script></html>`;
