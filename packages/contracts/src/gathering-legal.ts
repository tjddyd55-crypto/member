/**
 * 보험 저장소 src/config/businessInfo.config.ts 의 공개 사업자 정보.
 * 이 앱의 약관·개인정보 처리방침만 이 값을 쓴다.
 */
export const businessInfo = {
  businessName: '올인원솔루션',
  representativeName: '박성용',
  businessRegistrationNumber: '232-51-00991',
  businessAddress: '서울특별시 광진구 천호대로114길 39 (능동)',
  businessEmail: 'tjddyd55@naver.com',
  customerServicePhone: '010-2222-1382',
  privacyOfficerName: '박성용',
  mailOrderRegistrationNumber: '제 2026-서울광진-1256 호',
} as const;

export const privacyPolicy = {
  title: 'JCI KOREA 개인정보 처리방침',
  notice: '시행일 2026년 12월 23일',
  paragraphs: [
    `${businessInfo.businessName}(대표 ${businessInfo.representativeName}, 사업자등록번호 ${businessInfo.businessRegistrationNumber})가 모임 앱의 개인정보를 처리합니다.`,
    `주소 ${businessInfo.businessAddress}`,
    `연락 ${businessInfo.businessEmail} · ${businessInfo.customerServicePhone}`,
    `개인정보 보호책임자 ${businessInfo.privacyOfficerName}`,
    '가입과 로그인에 이름, 전화번호, 비밀번호, 소속 로컬, 생년월일, 성별이 필요합니다. 계정과 권한을 관리하기 위해 사용자 ID를 부여하고 비밀번호는 해시로 저장합니다. 필수 정보 제공을 거부하면 가입할 수 없습니다.',
    '회원이 선택한 기능에 따라 일정, 사진·영상, 문서와 게시물, 회비 납부 내역, 장부와 영수증을 저장합니다. 알림을 사용하는 경우 기기 식별자에 해당하는 푸시 토큰을 알림 전송에 사용합니다. 선택 정보를 제공하지 않으면 해당 기능 이용이 제한될 수 있습니다.',
    '모임 회원은 명부에서 이름, 소속 로컬, 전화번호, 생년월일과 성별을 볼 수 있습니다. 연락처로 전화하거나 문자를 보낼 수 있습니다. 모임 자료는 권한에 따라 제공되며 공유 링크를 보낼 때는 수신자를 확인해 주세요.',
    '사용자가 요청하거나 동의한 공유, 서비스 제공을 위한 처리 위탁 및 법령상 필요한 경우 외에는 개인정보를 제3자에게 제공하지 않습니다. 광고 추적에 사용하지 않습니다.',
    '전송 구간을 암호화하고 모임별 접근 권한을 확인합니다. 파일은 비공개 저장소에 보관하고 유효기간이 짧은 서명 주소로 제공합니다.',
    '계정 정보는 계정 유지 중 보관합니다. 내 모임 → 내 정보 및 설정 → 계정 삭제에서 비밀번호를 확인하고 탈퇴할 수 있습니다. 협의회장은 먼저 역할을 인계해야 합니다.',
    '삭제 요청 처리 시 모임 프로필, 소속 로컬, 세션, 복구 코드, 푸시 토큰과 사진·영상·영수증의 원본 파일명을 삭제합니다. 회원수첩 자격이 없으면 전화번호와 이메일을 제거하고 계정을 비활성화합니다. 회원수첩 자격이 있으면 해당 계정과 연락처는 유지합니다.',
    '탈퇴 후에도 모임의 기록 보존을 위해 사진·영상, 장부, 영수증과 회계 스냅샷의 금액·일자가 남습니다. 프로필의 이름·전화번호 연결은 끊습니다. 내부 사용자 ID, 탈퇴·역할 이력과 감사 기록은 권한 변경과 처리 이력 확인을 위해 유지합니다. 이들 보존 기록에는 자동 삭제 기한이 정해져 있지 않습니다.',
    '개인정보 열람·정정·삭제, 처리 정지, 동의 철회 및 불편 신고는 위 개인정보 보호책임자에게 이메일 또는 전화로 요청할 수 있습니다.',
  ],
} as const;

export const termsPolicy = {
  title: '이용약관 초안',
  notice:
    '법률 검토 전 초안입니다. 스토어 결제 정책이 정해지기 전에는 앱 안에서 이용료를 걷지 않습니다.',
  paragraphs: [
    `${businessInfo.businessName}가 모임 앱을 제공합니다. 통신판매업 신고 ${businessInfo.mailOrderRegistrationNumber}.`,
    `모임은 회원이 만들고, 초대 링크로 참여합니다. 협의회장, 총무, 재무의 권한은 서버가 검사합니다.`,
    `사진과 영상은 모임 회원이 올리고, 다른 모임의 파일은 열 수 없습니다. 신고와 차단을 할 수 있고, 운영자가 검토합니다.`,
    `회계 마감 뒤의 장부와 영수증은 고칠 수 없습니다. 정정은 다음 해 거래로 남깁니다.`,
    `이용권은 모임 단위이며 이 앱 화면에 결제나 계좌를 두지 않습니다. 기간이 끝나면 이미 올린 파일은 볼 수 있고 새 사진·영상은 올릴 수 없습니다.`,
  ],
} as const;
