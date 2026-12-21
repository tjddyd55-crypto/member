import { toIsoFromLocal } from '../schedule/range';

export function keyboardAvoidingBehavior(platform: string): 'padding' | undefined {
  return platform === 'ios' ? 'padding' : undefined;
}

export function keyboardBottomPadding(keyboardHeight: number, minimum = 120) {
  return keyboardHeight > 0 ? Math.max(minimum, keyboardHeight + 48) : minimum;
}

export function keyboardScrollDelta(
  fieldBottom: number,
  viewportBottom: number,
  keyboardScreenY = Infinity,
  margin = 24,
) {
  return Math.max(0, fieldBottom - (Math.min(viewportBottom, keyboardScreenY) - margin));
}

export function formatKoreanDate(date: Date) {
  return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
}

export function dateInputValue(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function timeInputValue(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function dateFromDateInput(value: string, base: Date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const next = new Date(base);
  next.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(next.getTime()) ? null : next;
}

export function timeFromTimeInput(value: string, base: Date) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const next = new Date(base);
  next.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return Number.isNaN(next.getTime()) ? null : next;
}

export function formatKoreanTime(date: Date) {
  return new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

export function formatKoreanDateTime(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
}

/** 피커가 고른 달력 날짜와 시각을 기존 로컬 ISO 변환으로 넘긴다. */
export function eventStartsAt(date: Date, time: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(time.getHours()).padStart(2, '0');
  const minutes = String(time.getMinutes()).padStart(2, '0');
  return toIsoFromLocal(`${date.getFullYear()}-${month}-${day}`, `${hours}:${minutes}`);
}

/** 기존 결제 시각의 한국 달력 날짜를 기기 로컬 피커 값으로 옮긴다. */
export function calendarDateFromPaidAt(paidAt: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(paidAt));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(value('year'), value('month') - 1, value('day'), 12);
}

/** 납부일·결제일은 한국 시각 정오로 저장한다. */
export function paidAtFromCalendarDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return new Date(`${date.getFullYear()}-${month}-${day}T12:00:00+09:00`).toISOString();
}

export function composeAddress(road: string, detail: string) {
  const base = road.trim();
  const extra = detail.trim();
  if (!base) return extra;
  if (!extra) return base;
  return `${base} ${extra}`;
}

export function parsePostcodeMessage(raw: string) {
  try {
    const data = JSON.parse(raw) as { zonecode?: string; roadAddress?: string; jibunAddress?: string; address?: string };
    const address = data.roadAddress?.trim() || data.jibunAddress?.trim() || data.address?.trim();
    if (!address) return null;
    const zonecode = data.zonecode?.trim();
    return zonecode ? `(${zonecode}) ${address}` : address;
  } catch {
    return null;
  }
}

export const POSTCODE_BASE_URL = 'https://postcode.map.kakao.com';

export function postcodePage(keyword: string) {
  const query = JSON.stringify(keyword.trim()).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body,#wrap{height:100%;margin:0}</style>
</head>
<body style="margin:0">
<div id="wrap" style="width:100%;height:100%"></div>
<script>function report(status){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(status);}</script>
<script onerror="report('failed')" src="https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js"></script>
<script>
try {
new (window.kakao && window.kakao.Postcode ? window.kakao.Postcode : daum.Postcode)({
  onsearch: function(data) { report(Number(data.count) === 0 ? 'empty' : 'results'); },
  oncomplete: function (data) {
    var payload = { zonecode: data.zonecode || '', roadAddress: data.roadAddress || '', jibunAddress: data.jibunAddress || '', address: data.address || '' };
    var raw = JSON.stringify(payload);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(raw);
    } else if (window.parent) {
      window.parent.postMessage(raw, '*');
    }
  },
  banner: false,
  useBannerLink: false,
  width: '100%',
  height: '100%'
}).embed(document.getElementById('wrap'), { q: ${query}, autoClose: false });
} catch (error) { report('failed'); }
</script>
</body></html>`;
}

export const POSTCODE_PAGE = postcodePage('');

export type UploadLinkState = {
  expiresAt: string;
  pausedAt?: string | null;
  revokedAt?: string | null;
};

export function uploadLinkStatus(link: UploadLinkState, now = Date.now()) {
  if (link.revokedAt) return '폐기됨';
  if (new Date(link.expiresAt).getTime() <= now) return '만료됨';
  if (link.pausedAt) return '일시중지';
  return '사용 중';
}
