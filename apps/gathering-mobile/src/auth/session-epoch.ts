/**
 * 로그아웃과 다른 계정 로그인이, 늦게 도착한 갱신 응답보다 우선하게 한다.
 * 토큰을 저장하거나 지우는 작업은 runSessionWrite 안에서만 이어 붙인다.
 * 그 콜백 안에서 다시 runSessionWrite를 호출하면 같은 큐를 기다리다 멈춘다.
 */
let sessionEpoch = 0;
let writeQueue: Promise<void> = Promise.resolve();

export function readSessionEpoch() {
  return sessionEpoch;
}

export function bumpSessionEpoch() {
  sessionEpoch += 1;
  return sessionEpoch;
}

export function runSessionWrite<T>(write: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(write, write);
  writeQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
