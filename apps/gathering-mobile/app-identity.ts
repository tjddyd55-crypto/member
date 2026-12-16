/** 화면과 스토어에 보이는 이름. app-identity.js와 같게 유지한다. */
// Metro는 EXPO_PUBLIC_ 변수만 번들에 넣는다. QA 빌드는 EXPO_PUBLIC_APP_VARIANT=qa 로 빌드한다.
const IS_QA = ['qa', 'development', 'dev'].includes((process.env.EXPO_PUBLIC_APP_VARIANT ?? '').trim().toLowerCase());

export const APP_DISPLAY_NAME = IS_QA ? 'JCI KOREA QA' : 'JCI KOREA';

/** 스토어 앱 식별자. app-identity.js와 같게 유지한다. */
export const IOS_BUNDLE_ID = IS_QA ? 'kr.jcikorea.app.qa' : 'kr.jcikorea.app';
export const ANDROID_PACKAGE = IS_QA ? 'kr.jcikorea.app.qa' : 'kr.jcikorea.app';
