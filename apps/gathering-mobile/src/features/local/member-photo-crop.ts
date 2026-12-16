/** 원본 픽셀 기준 3:4 중심 크롭 영역을 계산한다. */
export function computeCenterCrop3x4(imageWidth: number, imageHeight: number) {
  const targetRatio = 3 / 4;
  if (!Number.isFinite(imageWidth) || !Number.isFinite(imageHeight) || imageWidth <= 0 || imageHeight <= 0) {
    return { x: 0, y: 0, width: 3, height: 4 };
  }
  const imageRatio = imageWidth / imageHeight;
  let cropWidth: number;
  let cropHeight: number;
  if (imageRatio > targetRatio) {
    cropHeight = imageHeight;
    cropWidth = Math.round(imageHeight * targetRatio);
  } else {
    cropWidth = imageWidth;
    cropHeight = Math.round(imageWidth / targetRatio);
  }
  return {
    x: Math.max(0, Math.round((imageWidth - cropWidth) / 2)),
    y: Math.max(0, Math.round((imageHeight - cropHeight) / 2)),
    width: cropWidth,
    height: cropHeight,
  };
}

export function assertAspect3x4(boxWidth: number, boxHeight: number) {
  const ratio = boxWidth / boxHeight;
  const target = 3 / 4;
  if (Math.abs(ratio - target) > 0.02) {
    throw new Error('MemberPhoto는 3:4 비율이어야 합니다.');
  }
}