/**
 * 앱 변형(variant). 운영 앱과 QA 앱을 패키지명·이름·API로 함께 분리한다.
 * - 기본(미설정 또는 production): kr.jcikorea.app / "JCI KOREA" / EXPO_PUBLIC_API_BASE_URL 그대로.
 * - EXPO_PUBLIC_APP_VARIANT=qa (또는 APP_VARIANT=qa): kr.jcikorea.app.qa / "JCI KOREA QA" / dev API 고정.
 * QA 변형에 운영 API를 지정하면 빌드를 중단한다.
 * app-identity.js(Node)와 app-identity.ts(Metro)가 같은 규칙을 쓴다.
 */
const QA_ANDROID_PACKAGE = 'kr.jcikorea.app.qa';
const QA_IOS_BUNDLE_ID = 'kr.jcikorea.app.qa';
const QA_DISPLAY_NAME = 'JCI KOREA QA';
const QA_API_BASE_URL = 'https://api-development-46a6.up.railway.app';
const PROD_API_BASE_URL = 'https://gathering-api-production.up.railway.app';

function readVariant(env) {
  const raw = (env.EXPO_PUBLIC_APP_VARIANT || env.APP_VARIANT || '').trim().toLowerCase();
  if (raw === '' || raw === 'production' || raw === 'prod') return 'production';
  if (raw === 'qa' || raw === 'development' || raw === 'dev') return 'qa';
  throw new Error(`알 수 없는 APP_VARIANT: ${raw} (production 또는 qa)`);
}

function resolveApiBaseUrl(env, variant, fallback) {
  const given = (env.EXPO_PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (variant === 'qa') {
    if (given && given === PROD_API_BASE_URL) {
      throw new Error('QA 앱(APP_VARIANT=qa)은 운영 API를 쓸 수 없습니다.');
    }
    return given || QA_API_BASE_URL;
  }
  return given || fallback;
}

module.exports = {
  QA_ANDROID_PACKAGE,
  QA_IOS_BUNDLE_ID,
  QA_DISPLAY_NAME,
  QA_API_BASE_URL,
  PROD_API_BASE_URL,
  readVariant,
  resolveApiBaseUrl,
};
