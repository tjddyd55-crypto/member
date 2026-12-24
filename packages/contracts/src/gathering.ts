import { z } from 'zod';

export const gatheringPhoneSchema = z
  .string()
  .trim()
  .min(8, '휴대폰 번호를 정확히 입력하세요.')
  .max(20, '휴대폰 번호를 정확히 입력하세요.');
export const gatheringPasswordSchema = z
  .string()
  .min(8, '비밀번호는 8자 이상이어야 합니다.')
  .max(72, '비밀번호는 72자 이하여야 합니다.')
  .regex(/[A-Za-z]/, '비밀번호에 영문을 포함하세요.')
  .regex(/[0-9]/, '비밀번호에 숫자를 포함하세요.');

export const gatheringDisplayNameSchema = z
  .string()
  .trim()
  .min(1, '이름을 입력하세요.')
  .max(40, '이름은 40자 이하여야 합니다.');
export const gatheringLocalJcSchema = z
  .string()
  .trim()
  .min(1, '소속 로컬을 입력하세요.')
  .max(60, '소속 로컬은 60자 이하여야 합니다.');

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isIsoCalendarDate(value: string) {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function kstDateKey(instant = new Date()) {
  const shifted = new Date(instant.getTime() + KST_OFFSET_MS);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(
    shifted.getUTCDate(),
  ).padStart(2, '0')}`;
}

function dateParts(value: string) {
  const match = ISO_DATE.exec(value);
  return {
    year: Number(match?.[1] ?? 0),
    month: Number(match?.[2] ?? 0),
    day: Number(match?.[3] ?? 0),
  };
}

function koreanAge(birthDate: string, now = new Date()) {
  const birth = dateParts(birthDate);
  const today = dateParts(kstDateKey(now));
  return today.year - birth.year - (today.month < birth.month || (today.month === birth.month && today.day < birth.day) ? 1 : 0);
}

export const gatheringSexSchema = z.enum(['MALE', 'FEMALE'], {
  errorMap: () => ({ message: '성별을 선택하세요.' }),
});

export const gatheringBirthDateSchema = z
  .string()
  .trim()
  .regex(ISO_DATE, '생년월일을 입력하세요.')
  .superRefine((value, ctx) => {
    if (!isIsoCalendarDate(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '생년월일을 정확히 입력하세요.' });
      return;
    }
    const today = kstDateKey();
    if (value > today || value < '1900-01-01' || koreanAge(value) > 120) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '생년월일을 다시 확인하세요.' });
    }
  });

const gatheringLocalIdSchema = z.string().cuid('소속 로컬JC를 선택해 주세요.');
const gatheringAffiliationFields = {
  localId: gatheringLocalIdSchema.optional(),
  localJcName: gatheringLocalJcSchema.optional(),
};

function hasAffiliation(value: { localId?: string; localJcName?: string }) {
  return Boolean(value.localId || value.localJcName);
}

const affiliationRequired = {
  path: ['localId'],
  message: '소속 로컬JC를 선택해 주세요.',
};

const gatheringMemberIdentitySchema = z.object({
  name: gatheringDisplayNameSchema,
  phone: gatheringPhoneSchema,
  ...gatheringAffiliationFields,
  birthDate: gatheringBirthDateSchema,
  sex: gatheringSexSchema,
});

export const gatheringManualMemberUpdateSchema = gatheringMemberIdentitySchema.refine(hasAffiliation, affiliationRequired);

export const gatheringManualMemberCreateSchema = gatheringMemberIdentitySchema.extend({
  role: z.enum(['MEMBER', 'SECRETARY', 'TREASURER', 'EXECUTIVE']).optional(),
  title: z.string().trim().min(1).max(40).optional(),
}).refine(hasAffiliation, affiliationRequired);

export const gatheringManualMemberLinkSchema = z.object({
  targetMembershipId: z.string().min(1),
});

export type GatheringManualMemberInput = z.infer<typeof gatheringManualMemberCreateSchema>;

export const gatheringRegisterSchema = gatheringMemberIdentitySchema.extend({
  password: gatheringPasswordSchema,
  directoryConsent: z.literal(true, {
    errorMap: () => ({ message: '모임 안 연락처 공개에 동의해야 합니다.' }),
  }),
}).refine(hasAffiliation, affiliationRequired);

export const gatheringLoginSchema = z.object({
  phone: gatheringPhoneSchema,
  password: z.string().min(1, '비밀번호를 입력하세요.').max(72, '비밀번호는 72자 이하여야 합니다.'),
});

export const gatheringRefreshSchema = z.object({
  refreshToken: z.string().min(20),
});

export const gatheringLogoutSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

export const gatheringProfileSchema = z.object({
  name: gatheringDisplayNameSchema,
  ...gatheringAffiliationFields,
  birthDate: gatheringBirthDateSchema,
  sex: gatheringSexSchema,
  directoryConsent: z.literal(true, {
    errorMap: () => ({ message: '모임 안 연락처 공개에 동의해야 합니다.' }),
  }),
}).refine(hasAffiliation, affiliationRequired);

export const gatheringRecoveryRedeemSchema = z.object({
  phone: gatheringPhoneSchema,
  recoveryCode: z
    .string()
    .trim()
    .min(8, '복구 코드를 정확히 입력하세요.')
    .max(32, '복구 코드를 정확히 입력하세요.'),
  newPassword: gatheringPasswordSchema,
});

export const gatheringRecoveryRequestSchema = z.object({
  phone: gatheringPhoneSchema,
  note: z.string().trim().max(500).optional(),
});

const gatheringGroupScopeFields = {
  scopeDistrictId: z.string().cuid().nullish(),
  scopeLocalId: z.string().cuid().nullish(),
};

export const gatheringGroupCreateSchema = z.object({
  name: gatheringDisplayNameSchema,
  description: z.string().trim().max(500).optional(),
  ...gatheringGroupScopeFields,
});

export const gatheringGroupUpdateSchema = z
  .object({
    name: gatheringDisplayNameSchema.optional(),
    description: z.string().trim().max(500).nullable().optional(),
    inviteRequiresApproval: z.boolean().optional(),
    ...gatheringGroupScopeFields,
  })
  .refine((value) => Object.keys(value).length > 0, '변경할 항목이 없습니다.');

export const gatheringInviteCreateSchema = z.object({
  expiresInHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .optional(),
  requiresApproval: z.boolean().optional(),
  maxUses: z.number().int().min(1).max(1000).nullable().optional(),
  revokeInviteId: z.string().min(1).optional(),
  groupId: z.string().optional(),
});

export const gatheringAcceptInviteSchema = z.object({
  directoryConsent: z.literal(true, {
    errorMap: () => ({ message: '모임 안 연락처 공개에 동의해야 합니다.' }),
  }),
});

export const gatheringRoleAssignSchema = z
  .object({
    userId: z.string().min(1).optional(),
    membershipId: z.string().min(1).optional(),
    role: z.enum(['SECRETARY', 'TREASURER', 'EXECUTIVE']),
    title: z.string().trim().min(1).max(40).optional(),
    groupId: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.userId && !value.membershipId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['membershipId'],
        message: '회원을 선택하세요.',
      });
    }
    if (value.role === 'EXECUTIVE' && !value.title) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['title'],
        message: '추가 집행부 직함이 필요합니다.',
      });
    }
  });

export const gatheringMemberQuerySchema = z.object({
  q: z.string().trim().max(40).optional(),
  status: z.enum(['ACTIVE', 'PENDING']).optional(),
});

export const gatheringMembershipDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
});

export const gatheringEventWriteSchema = z.object({
  title: z.string().trim().min(1).max(80),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().nullable().optional(),
  place: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
});

export const gatheringEventUpdateSchema = gatheringEventWriteSchema
  .partial()
  .extend({
    status: z.enum(['SCHEDULED', 'CANCELLED']).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, '변경할 항목이 없습니다.');

export const gatheringAttendanceSchema = z.object({
  status: z.enum(['ATTENDING', 'DECLINED', 'UNDECIDED']),
});

export const gatheringRangeQuerySchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  order: z.enum(['asc', 'desc']).optional(),
  status: z.enum(['SCHEDULED', 'CANCELLED']).optional(),
});

export const gatheringMediaItemSchema = z.object({
  kind: z.enum(['PHOTO', 'VIDEO']),
  mimeType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().positive(),
  durationMs: z.number().int().positive().optional(),
  width: z.number().int().positive().max(20000).optional(),
  height: z.number().int().positive().max(20000).optional(),
  originalName: z.string().trim().max(200).optional(),
});

export const gatheringMediaUploadSchema = z.object({
  items: z.array(gatheringMediaItemSchema).min(1).max(20),
});

export const gatheringMediaCompleteSchema = z.object({
  sizeBytes: z.number().int().positive(),
});

export const gatheringMediaListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const gatheringAlbumQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const gatheringMediaReportSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export const gatheringMediaResolveSchema = z.object({
  status: z.enum(['RESOLVED', 'DISMISSED']),
});

export const gatheringTransactionSchema = z.object({
  direction: z.enum(['INCOME', 'EXPENSE']),
  label: z.string().trim().min(1).max(80),
  amountWon: z.number().int(),
  paidAt: z.string().datetime({ offset: true }),
  note: z.string().trim().max(500).nullable().optional(),
  adjustment: z.boolean().optional(),
  kind: z.enum(['GENERAL', 'CARRY_OVER']).optional(),
  carryOverSourceYear: z.number().int().min(2000).max(2100).optional(),
  relatedMembershipId: z.string().min(1).nullable().optional(),
  counterpartyName: z.string().trim().min(1).max(60).nullable().optional(),
});

export const gatheringLedgerQuerySchema = z.object({
  type: z.enum(['all', 'income', 'expense', 'sponsorship']).optional().default('all'),
  eventId: z.string().min(1).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const gatheringReceiptLinkSchema = z.object({
  transactionId: z.string().min(1).nullable(),
});

export const gatheringDueSchema = z.object({
  membershipId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  displayName: z.string().trim().min(1).max(40).optional(),
  manualPayerName: z.string().trim().min(1).max(40).optional(),
  year: z.number().int().min(2000).max(2100),
  amountWon: z.number().int().optional(),
  paidAmountWon: z.number().int(),
  paidAt: z.string().datetime({ offset: true }).nullable().optional(),
  status: z.enum(['UNPAID', 'PARTIAL', 'PAID', 'WAIVED']).optional(),
  increment: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(8).max(64).optional(),
});

export const gatheringReceiptItemSchema = z.object({
  mimeType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().positive(),
  originalName: z.string().trim().max(200).optional(),
});

export const gatheringReceiptUploadSchema = z.object({
  items: z.array(gatheringReceiptItemSchema).min(1).max(10),
});

export const gatheringSponsorshipKindSchema = z.enum(['CHANJO', 'HYEOPCHAN']);

export const gatheringSponsorshipBodySchema = z
  .object({
    kind: gatheringSponsorshipKindSchema,
    title: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).nullable().optional(),
    valueWon: z.number().int().min(0).nullable().optional(),
    quantity: z.string().trim().max(40).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    occurredAt: z.string().datetime({ offset: true }),
    eventId: z.string().min(1).nullable().optional(),
    providerMembershipId: z.string().min(1).nullable().optional(),
    providerName: z.string().trim().min(1).max(60).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.providerMembershipId && !value.providerName?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '제공자는 회원 선택 또는 이름 입력 중 하나가 필요합니다.',
        path: ['providerMembershipId'],
      });
    }
  });

export const gatheringSponsorshipQuerySchema = z.object({
  eventId: z.string().min(1).optional(),
  membershipId: z.string().min(1).optional(),
  kind: gatheringSponsorshipKindSchema.optional(),
});

export const gatheringMemberSponsorshipQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const gatheringFinanceQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const gatheringAccountDeleteSchema = z.object({
  password: z.string().min(1, '비밀번호를 입력하세요.').max(72, '비밀번호는 72자 이하여야 합니다.'),
  confirm: z.literal(true, {
    errorMap: () => ({ message: '계정 삭제에 동의해야 합니다.' }),
  }),
});

export const gatheringBlockSchema = z.object({
  userId: z.string().min(1),
});

export const gatheringPushSchema = z
  .object({
    permission: z.enum(['granted', 'denied']),
    platform: z.enum(['IOS', 'ANDROID']),
    token: z.string().trim().min(16).max(256).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.permission === 'granted' && !value.token) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['token'],
        message: '알림 토큰이 필요합니다.',
      });
    }
  });

export type GatheringRegisterBody = z.infer<typeof gatheringRegisterSchema>;
export type GatheringLoginBody = z.infer<typeof gatheringLoginSchema>;
export type GatheringProfileBody = z.infer<typeof gatheringProfileSchema>;

export type GatheringAuthUser = {
  id: string;
  phone: string | null;
  status: string;
};

export type JcOrgChoice = { id: string; name: string; displayName: string };

export type JcDistrictChoice = JcOrgChoice & { localCount: number };

export type JcDistrictRef = Pick<JcOrgChoice, 'id' | 'displayName'>;

export type JcLocalSearchResult = JcOrgChoice & { district: JcDistrictRef };

export type GatheringAffiliationView = {
  localJcName: string;
  localId: string | null;
  district: JcDistrictRef | null;
  localDisplayName: string;
  affiliationNeedsReselect: boolean;
};

export type GatheringAuthProfile = GatheringAffiliationView & {
  displayName: string;
  birthDate: string | null;
  sex: 'MALE' | 'FEMALE' | null;
  directoryConsentAt: string;
};

export type GatheringSessionResponse = {
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
  user: GatheringAuthUser;
  profile: GatheringAuthProfile | null;
  identityLimitation: string;
  recoveryCodes?: string[];
};

export type GatheringGroupScope = {
  scopeDistrictId: string | null;
  scopeLocalId: string | null;
};

export type GatheringGroupSummary = GatheringGroupScope & {
  id: string;
  name: string;
  description: string | null;
  membershipStatus: 'ACTIVE' | 'PENDING';
  roles: string[];
  presidentName: string | null;
  memberCount: number;
  financeYear: number | null;
};

export type GatheringFinanceYearView = {
  year: number;
  startsAt: string;
  endsAt: string;
  status: string;
  openingBalanceWon: number;
};

export type GatheringGroupDetail = GatheringGroupScope & {
  id: string;
  name: string;
  description: string | null;
  inviteRequiresApproval: boolean;
  fiscalStartMonth: number;
  fiscalStartDay: number;
  roles: string[];
  permissions: string[];
  president: { userId: string; displayName: string; localJcName: string } | null;
  memberCount: number;
  financeYear: GatheringFinanceYearView | null;
  pendingCount: number | null;
};

export type GatheringMemberView = GatheringAffiliationView & {
  membershipId: string;
  userId: string | null;
  isAppRegistered: boolean;
  linkCandidate?: Pick<
    GatheringMemberView,
    'membershipId' | 'displayName' | 'localJcName' | 'phone'
  > | null;
  displayName: string;
  phone: string | null;
  birthDate: string | null;
  age: number | null;
  sex: 'MALE' | 'FEMALE' | null;
  status: string;
  roles: Array<{ id: string; role: string; title: string | null }>;
};

export type GatheringInviteView = {
  id: string;
  expiresAt: string;
  revokedAt: string | null;
  requiresApproval: boolean;
  maxUses: number | null;
  useCount: number;
};

export type GatheringInviteCreated = {
  invite: GatheringInviteView;
  token: string;
  link: string;
};

export type GatheringEventView = {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  place: string | null;
  description: string | null;
  status: 'SCHEDULED' | 'CANCELLED';
  ended: boolean;
  myAttendance: 'ATTENDING' | 'DECLINED' | 'UNDECIDED' | null;
  counts: { attending: number; declined: number; undecided: number };
};

export type GatheringOfficerView = {
  assignmentId: string;
  userId: string | null;
  membershipId: string;
  isAppRegistered: boolean;
  displayName: string;
  role: string;
  title: string | null;
  assignedAt: string;
};

export type GatheringOfficerTermView = {
  id: string;
  userId: string | null;
  membershipId: string | null;
  isAppRegistered: boolean;
  displayName: string;
  role: string;
  title: string | null;
  fiscalYear: number;
  startedAt: string;
  endedAt: string | null;
};

export type GatheringInvitePreview = {
  groupName: string;
  requiresApproval: boolean;
  expiresAt: string;
};

export type GatheringMediaView = {
  originalName?: string | null;
  hasPoster: boolean;
  id: string;
  kind: 'PHOTO' | 'VIDEO';
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  createdAt: string;
  uploaderUserId: string;
  mine: boolean;
  canDelete?: boolean;
};

export type GatheringMediaUploadItem = {
  id: string;
  kind: 'PHOTO' | 'VIDEO';
  uploadUrl: string;
  expiresAt: string;
  headers: Record<string, string>;
};

export type GatheringAlbumEvent = {
  eventId: string;
  title: string;
  startsAt: string;
  createdAt: string;
  year: number;
  photoCount: number;
  videoCount: number;
};

export type GatheringAlbumFolder = {
  folderId: string;
  title: string;
  createdAt: string;
  photoCount: number;
  videoCount: number;
  canManage: boolean;
};

export type GatheringAlbumItem =
  | ({ type: 'event' } & GatheringAlbumEvent)
  | ({ type: 'folder' } & GatheringAlbumFolder);

export type GatheringAlbumYear = {
  year: number;
  photoCount: number;
  videoCount: number;
};

export type GatheringTransactionView = {
  id: string;
  eventId: string | null;
  direction: 'INCOME' | 'EXPENSE';
  label: string;
  amountWon: number;
  paidAt: string;
  note: string | null;
  adjustment: boolean;
  fiscalYear: number;
  locked?: boolean;
  /** 관련 회원 (회원 목록에서 선택) */
  relatedMembershipId?: string | null;
  /** 관련 회원 직접 입력 이름 */
  counterpartyName?: string | null;
};

export type GatheringReceiptView = {
  id: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string | null;
  immutable: boolean;
  transactionId?: string | null;
  createdAt: string;
};

export type GatheringDueView = {
  id: string;
  userId: string | null;
  membershipId: string | null;
  manualPayerName?: string | null;
  displayName: string;
  amountWon: number;
  paidAmountWon: number;
  paidAt: string | null;
  status: string;
};

export type GatheringHomeEventRef = {
  id: string;
  title: string;
  startsAt: string;
  place: string | null;
};

export type GatheringHomeSummary = {
  group: { id: string; name: string };
  year: {
    id: number;
    label: string;
    status: string;
    startsOn: string;
    endsOn: string;
  } | null;
  hasArchive: boolean;
  officers: {
    presidentName: string | null;
    title: string | null;
    count: number;
  };
  counts: {
    activeMembers: number;
    eventsThisYear: number;
    photosThisYear: number;
  };
  balanceWon: number | null;
  nextEvent: GatheringHomeEventRef | null;
  recentEvent: GatheringHomeEventRef | null;
  quickActions: string[];
};

export type GatheringPresentYearTotals = {
  carryOverIncomeWon: number;
  deficitCarryOverWon: number;
  incomeWon: number;
  expenseWon: number;
  duesWon: number;
  totalIncomeWon: number;
  totalExpenseWon: number;
  balanceWon: number;
};

export type GatheringSponsorshipSummary = {
  count: number;
  valuedCount: number;
  valuedSumWon: number;
};

export type GatheringLedgerEntryType =
  | 'TRANSACTION'
  | 'SPONSORSHIP'
  | 'CARRY_OVER_HANDOVER'
  | 'DEFICIT_CARRY_OVER'
  | 'DUES_TOTAL';

export type GatheringEventYearLedger = {
  year: number;
  event: {
    id: string;
    title: string;
    startsAt: string;
    place: string | null;
  };
  incomeWon: number;
  expenseWon: number;
  balanceWon: number;
  transactions: GatheringTransactionView[];
  sponsorships: GatheringSponsorshipView[];
  sponsorshipSummary: GatheringSponsorshipSummary;
  receiptCount: number;
};

export type GatheringMemberSponsorshipPage = {
  year: number;
  items: GatheringSponsorshipView[];
};

export type GatheringSponsorshipView = {
  id: string;
  kind: 'CHANJO' | 'HYEOPCHAN';
  title: string;
  description: string | null;
  valueWon: number | null;
  quantity: string | null;
  note: string | null;
  occurredAt: string;
  eventId: string | null;
  providerMembershipId: string | null;
  providerUserId: string | null;
  providerName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GatheringLedgerItem = {
  id: string;
  entryType: GatheringLedgerEntryType;
  affectsBalance: boolean;
  direction: 'INCOME' | 'EXPENSE';
  amountWon: number;
  occurredAt: string;
  label: string;
  eventId?: string | null;
  kind?: 'GENERAL' | 'CARRY_OVER';
  transactionId?: string;
  sponsorshipId?: string;
  transaction?: GatheringTransactionView;
  sponsorship?: GatheringSponsorshipView;
};

export type GatheringLedgerPage = {
  year: number;
  presentTotals: GatheringPresentYearTotals;
  items: GatheringLedgerItem[];
  nextCursor: string | null;
};

export type GatheringFinanceArchiveItem = {
  yearId: number;
  label: string;
  startsOn: string;
  endsOn: string;
  closedAt: string | null;
  finalBalanceWon: number;
};

export type GatheringFinanceEntryEvent = {
  id: string;
  title: string;
  startsAt: string;
  status: 'SCHEDULED' | 'CANCELLED';
};

export type GatheringFinanceSummary = {
  year: number;
  status: string;
  startsAt: string;
  endsAt: string;
  openingBalanceWon: number;
  incomeWon: number;
  expenseWon: number;
  balanceWon: number;
  eventIncomeWon: number;
  generalIncomeWon: number;
  generalExpenseWon: number;
  general: { incomeWon: number; expenseWon: number; netWon: number; items: GatheringTransactionView[] };
  duesWon: number;
  presentTotals: GatheringPresentYearTotals;
  sponsorshipSummary: GatheringSponsorshipSummary;
  years: Array<{ year: number; status: string; startsAt: string; endsAt: string }>;
  dues: GatheringDueView[];
  events: Array<{
    eventId: string;
    title: string;
    incomeWon: number;
    expenseWon: number;
    netWon: number;
    startsAt?: string;
    sponsorshipCount?: number;
    receiptCount?: number;
  }>;
};

export type GatheringStorageUsage = {
  mediaBytes: number;
  receiptBytes: number;
  otherBytes: number;
  usedBytes: number;
  quotaBytes: number;
  subscriptionActive: boolean;
};
