/** Expo 설정은 Node가 .ts를 읽지 못한다. 값은 app-identity.ts와 같게 유지한다. */
const { readVariant, QA_ANDROID_PACKAGE, QA_IOS_BUNDLE_ID, QA_DISPLAY_NAME } = require('./app-variant.js');

const APP_VARIANT = readVariant(process.env);
const IS_QA = APP_VARIANT === 'qa';
const APP_DISPLAY_NAME = IS_QA ? QA_DISPLAY_NAME : 'JCI KOREA';
const IOS_BUNDLE_ID = IS_QA ? QA_IOS_BUNDLE_ID : 'kr.jcikorea.app';
const ANDROID_PACKAGE = IS_QA ? QA_ANDROID_PACKAGE : 'kr.jcikorea.app';

module.exports = {
  APP_VARIANT,
  APP_DISPLAY_NAME,
  IOS_BUNDLE_ID,
  ANDROID_PACKAGE,
};
