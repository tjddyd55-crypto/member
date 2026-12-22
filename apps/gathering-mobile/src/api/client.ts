import { invalidateMutation } from '../state/invalidation';
import Constants from 'expo-constants';
import { SharedRefreshGate } from '@member/gathering-domain';
import type {
  GatheringAlbumEvent,
  GatheringAlbumFolder,
  GatheringAlbumItem,
  GatheringAlbumYear,
  GatheringEventView,
  GatheringEventYearLedger,
  GatheringFinanceArchiveItem,
  GatheringFinanceEntryEvent,
  GatheringFinanceSummary,
  GatheringLedgerPage,
  GatheringMemberSponsorshipPage,
  GatheringReceiptView,
  GatheringSponsorshipView,
  GatheringTransactionView,
  GatheringGroupDetail,
  GatheringHomeSummary,
  GatheringGroupSummary,
  GatheringInviteCreated,
  GatheringInviteView,
  GatheringInvitePreview,
  GatheringMediaUploadItem,
  GatheringMediaView,
  GatheringMemberView,
  GatheringManualMemberInput,
  GatheringOfficerTermView,
  GatheringOfficerView,
  GatheringSessionResponse,
  GatheringStorageUsage,
  JcDistrictChoice,
  JcLocalSearchResult,
  JcOrgChoice,
} from '@member/contracts';
import { readSessionEpoch, runSessionWrite } from '../auth/session-epoch';
import {
  AUTH_REQUEST_TIMEOUT_MS,
  SESSION_CHANGED_CODE,
  SESSION_CHANGED_MESSAGE,
  SESSION_INVALID_CODE,
  SESSION_INVALID_MESSAGE,
  TRANSIENT_SESSION_CODE,
  TRANSIENT_SESSION_MESSAGE,
  readErrorCode,
  repeatedUnauthorizedEndsSession,
  sessionEpochMatches,
  type RefreshOutcome,
} from '../auth/session-recovery';
import { fetchWithTimeout, refreshStoredSession } from './refresh-session';
import { tokenStorage } from '../storage/secure';

const extra = Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined;
export const API_BASE = extra?.apiBaseUrl || 'http://localhost:3001';

export type UploadLinkView = {
  id: string;
  expiresAt: string;
  pausedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export type LocalMeAffiliation = {
  localJcName: string;
  local: { id: string; name: string; districtName: string } | null;
};

export type LocalMeMembership = {
  status: string;
  role: string;
};

export type LocalMeResponse = {
  affiliation: LocalMeAffiliation | null;
  state: string;
  membership: LocalMeMembership | null;
};

export type GatheringInvitationView = {
  id: string;
  groupId: string;
  eventId: string | null;
  authorUserId: string;
  giInvitationId: string | null;
  title: string | null;
  publicUrl: string | null;
  status: 'DRAFT' | 'LINKED' | 'PUBLISHED' | 'ARCHIVED';
  operatingYear: number | null;
  createdAt: string;
  updatedAt: string;
};

export type GatheringInvitationLaunchPrefill = {
  groupName: string;
  title: string | null;
  startsAt: string | null;
  endsAt: string | null;
  place: string | null;
  description: string | null;
};

export type GatheringInvitationLaunch = {
  token: string;
  expiresAt: string;
  launchUrl: string | null;
  templateId: string;
  invitationId: string;
  scope: 'invitation:create' | 'invitation:edit';
  prefill: GatheringInvitationLaunchPrefill;
  free: true;
};

export type GatheringInvitationRecipientCandidate = {
  membershipId: string;
  displayName: string;
  phoneMasked: string | null;
  hasPhone: boolean;
};

export type GatheringInvitationRecipientView = {
  id: string;
  kind: 'MEMBER' | 'EXTERNAL';
  displayName: string;
  membershipId: string | null;
  giRecipientId: string | null;
  revokedAt: string | null;
  tokenIssuedAt: string | null;
  hasResponded: boolean;
  attendance: 'yes' | 'no' | 'maybe' | null;
  guestCount: number | null;
  createdAt: string;
};

export type GatheringInvitationRsvpSummary = {
  yes: number;
  no: number;
  maybe: number;
  invitedResponded: number;
  invitedPending: number;
  publicResponded: number;
  updatedAt: string | null;
};

export type GatheringInvitationSmsQuote = {
  billableCount: number;
  excluded: Array<{ recipientId: string; reason: string }>;
  estimatedCost: number | null;
  costNote: string;
  provider: 'mock' | 'disabled';
};

export type AddressSearchItem = {
  postalCode: string;
  roadAddress: string;
  jibunAddress: string;
  buildingName?: string;
};

export type AddressSearchResponse = {
  provider: 'juso' | 'mock';
  total: number;
  items: AddressSearchItem[];
};

export type LocalMemberSearchItem = {
  id: string;
  membershipId: string | null;
  name: string;
  position: string | null;
  memberClass: 'YB' | 'OB' | null;
  primaryCompany: { name: string | null; industry: string | null } | null;
  hasCroppedPhoto: boolean;
  phone: string | null;
  birthDate: string | null;
  birthCalendarType: 'SOLAR' | 'LUNAR' | null;
  memberNumber: string | null;
  joinedAt: string | null;
};

export type LocalMemberSearchResponse = {
  items: LocalMemberSearchItem[];
  nextCursor: string | null;
};

export type LocalSmsPreview = {
  targetCount: number;
  consentedCount: number;
  excludedNoConsentCount: number;
  excludedNoPhoneCount: number;
  deliverableCount: number;
  estimatedCostKrw: number | null;
  costNote: string;
  charCount: number;
  byteCount: number;
  messageKind: 'SMS' | 'LMS';
  providerStatus: 'disabled' | 'mock';
};

export type LocalSmsBatchSummary = {
  id: string;
  body: string;
  targetType: string;
  status: string;
  recipientCount: number;
  excludedNoConsentCount: number;
  excludedNoPhoneCount: number;
  estimatedCostKrw: number | null;
  scheduledAt: string | null;
  createdAt: string;
};

export type LocalSmsBatchCreateResponse = {
  batch: {
    id: string;
    status: string;
    createdAt: string;
    recipientCount: number;
    excludedNoConsentCount: number;
    excludedNoPhoneCount: number;
    estimatedCostKrw: number | null;
    costNote: string;
    messageKind: 'SMS' | 'LMS';
    providerStatus: 'disabled' | 'mock';
  };
  deliveryDisabledNotice: string;
};

export type LocalSmsMyConsent = {
  consented: boolean;
  updatedAt: string | null;
};

export type LocalMemberSearchField =
  | 'all'
  | 'name'
  | 'company'
  | 'industry'
  | 'service'
  | 'area'
  | 'position';

export type LocalMemberSearchClass = 'YB' | 'OB' | 'all';

export type LocalMemberAddress = {
  kind: string;
  postalCode: string | null;
  roadAddress: string | null;
  jibunAddress: string | null;
  detailAddress: string | null;
  sameAsKind: string | null;
  legacyText: string | null;
};

export type LocalMemberCompany = {
  id: string;
  companyName: string | null;
  position: string | null;
  industry: string | null;
  businessField: string | null;
  description: string | null;
  services: string | null;
  address: string | null;
  phone: string | null;
  fax: string | null;
  email: string | null;
  website: string | null;
  isPrimary: boolean;
  sortOrder: number;
};

export type LocalMemberFamily = {
  id: string;
  relationship: string;
  name: string;
  birthDate: string | null;
  phone: string | null;
  sortOrder: number;
};

export type LocalPrivacyVisibility = 'MEMBERS' | 'ADMINS' | 'PRIVATE';

export type LocalPrivacySetting = {
  fieldKey: string;
  visibility: LocalPrivacyVisibility;
};

export type LocalMyProfileResponse = {
  profile: LocalMemberProfileDetail;
  privacySettings: LocalPrivacySetting[];
};

export type LocalProfileHistoryItem = {
  id: string;
  action: string;
  targetType: string;
  createdAt: string;
  fields: string[];
};

export type LocalMemberPositionHistoryItem = {
  assignmentId: string;
  year: number;
  organization: 'ACTIVE' | 'OB';
  category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
  positionId: string;
  positionName: string;
  termNumber: number | null;
};

export type LocalMemberPositionHistoryResponse = {
  items: LocalMemberPositionHistoryItem[];
};

export type LocalPositionRosterMember = { memberProfileId: string; name: string };

export type LocalPositionRosterPosition = {
  positionId: string;
  name: string;
  termNumber: number | null;
  members: LocalPositionRosterMember[];
};

export type LocalPositionRosterGroup = {
  category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
  positions: LocalPositionRosterPosition[];
};

export type LocalPositionRosterResponse = {
  organization: 'ACTIVE' | 'OB';
  year: number | null;
  availableYears: number[];
  groups: LocalPositionRosterGroup[];
};

export type LocalPositionMaster = {
  id: string;
  localId: string;
  name: string;
  groupName: string | null;
  englishName: string | null;
  organization: 'ACTIVE' | 'OB';
  category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
  defaultCapacity: number;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LocalPositionYearSlot = {
  id: string;
  positionId: string;
  capacity: number;
  sortOrder: number;
  isActive: boolean;
  position: {
    id: string;
    name: string;
    organization: 'ACTIVE' | 'OB';
    category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
    englishName: string | null;
    sortOrder: number;
    isActive: boolean;
  };
};

export type LocalPositionYearSlotsResponse = {
  year: number;
  items: LocalPositionYearSlot[];
};

export type LocalPositionAssignmentAssignee = {
  assignmentId: string;
  memberProfileId: string;
  name: string;
  termNumber: number | null;
};

export type LocalPositionAssignmentSlotItem = {
  slot: {
    positionId: string;
    name: string;
    organization: 'ACTIVE' | 'OB';
    category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
    capacity: number;
    sortOrder: number;
    isActive: boolean;
  };
  assignees: LocalPositionAssignmentAssignee[];
  vacant: number;
};

export type LocalPositionYearAssignmentsResponse = {
  year: number;
  items: LocalPositionAssignmentSlotItem[];
};

export type LocalPositionAssignmentDto = {
  assignmentId: string;
  memberProfileId: string;
  name: string | null;
  positionId: string;
  year: number;
  note: string | null;
  termNumber: number | null;
  sortOrder: number;
};

export type LocalPositionDefaultsResult = {
  created: Array<{ positionId: string; name: string; organization: 'ACTIVE' | 'OB' }>;
  skipped: Array<{ positionId: string; name: string; organization: 'ACTIVE' | 'OB' }>;
  slotsCreated: number;
  year: number | null;
};

export type LocalPositionYearCopyResult = {
  fromYear: number;
  toYear: number;
  slotsCreated: number;
  slotsSkipped: number;
  assignmentsCreated: number;
  skippedMemberInactive: number;
  skippedDuplicate: number;
  skippedCapacityFull: number;
};

export type LocalPositionHistoryEntry = {
  id: string;
  action: string;
  createdAt: string;
  year: number | null;
  positionId: string | null;
  memberProfileId: string | null;
  assignmentId: string | null;
  source: string | null;
  fromYear: number | null;
  toYear: number | null;
};

export type LocalPositionHistoryResponse = {
  items: LocalPositionHistoryEntry[];
  nextCursor: string | null;
  scanLimited?: boolean;
};

export type LocalPreviousPresidentSuggestion = {
  year: number;
  previousYear: number;
  candidates: Array<{ memberProfileId: string; name: string }>;
  alreadyAssigned: boolean;
};

export type LocalSuccessorStatus = 'NOMINATED' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'APPLIED';

export type LocalSuccessorPlanListItem = {
  id: string;
  organization: 'ACTIVE' | 'OB';
  targetYear: number;
  status: LocalSuccessorStatus;
  nominee: { memberProfileId: string; name: string };
  effectiveDate: string | null;
  nominatedAt: string;
  respondedAt: string | null;
  note: string | null;
};

export type LocalSuccessorPlanListResponse = { items: LocalSuccessorPlanListItem[] };

export type LocalSuccessorPlanPreviewResponse = {
  plan: LocalSuccessorPlanListItem;
  assignments: Array<{
    positionName: string;
    category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
    memberName: string | null;
    memberNames: string[];
  }>;
  nomineeIsPresident: boolean;
};

export type LocalHandoverApplyResult = {
  plan: {
    id: string;
    status: 'APPLIED';
    appliedAt: string;
    organization: 'ACTIVE' | 'OB';
    targetYear: number;
  };
  ownerChanged: boolean;
  previousOwnerMembershipId: string | null;
  newOwnerMembershipId: string;
};

export type LocalHandoverStatusResponse = {
  permissionGrantsEnforced: boolean;
  duePlans: Array<{
    id: string;
    targetYear: number;
    effectiveDate: string | null;
    status: LocalSuccessorStatus;
    organization: 'ACTIVE' | 'OB';
  }>;
};

export type LocalPermissionGrantStatus = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'REVOKED';

export type LocalPermissionGrantListItem = {
  id: string;
  membershipId: string;
  memberName: string | null;
  permissionKey: string;
  startsAt: string;
  endsAt: string | null;
  revokedAt: string | null;
  status: LocalPermissionGrantStatus;
  note: string | null;
};

export type LocalPermissionGrantListResponse = {
  items: LocalPermissionGrantListItem[];
  nextCursor: string | null;
};

export type LocalLocalSettingsResponse = {
  rosterConfirmRequires: 'PRESIDENT' | 'SECRETARY_GENERAL';
};

export type LocalSecretaryListItem = {
  year: number;
  organization: 'ACTIVE' | 'OB';
  memberProfileId: string;
  memberName: string;
  assignmentId: string;
  grantKeys: string[];
};

export type LocalRosterConfirmationListItem = {
  id: string;
  organization: 'ACTIVE' | 'OB';
  year: number;
  status: string;
  confirmedAt: string | null;
  revokedAt: string | null;
  note: string | null;
};

export type LocalEmergencyHandoverListItem = {
  id: string;
  status: string;
  nomineeMembershipId: string;
  requestedAt: string;
  decidedAt: string | null;
  reason: string;
  decisionNote: string | null;
};

export type LocalMemberProfileDetail = {
  id: string;
  localId: string;
  memberNumber: string | null;
  name: string;
  hanjaName: string | null;
  englishName: string | null;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  birthCalendarType: string;
  currentPositionText: string | null;
  spouseName: string | null;
  homePhone: string | null;
  homeFax: string | null;
  hobby: string | null;
  specialty: string | null;
  introduction: string | null;
  helpOffer: string | null;
  helpWanted: string | null;
  memberClass: string | null;
  hasPhoto: boolean;
  addresses: LocalMemberAddress[];
  companies: LocalMemberCompany[];
  families: LocalMemberFamily[];
};

export type LocalAdminStructuredAddress = {
  postalCode: string;
  roadAddress: string;
  jibunAddress?: string | null;
  detailAddress?: string | null;
};

export type LocalAdminMemberCompanyInput = {
  companyName?: string;
  position?: string | null;
  industry?: string | null;
};

export type LocalAdminMemberProfileWriteBody = {
  name: string;
  memberNumber?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  joinedAt?: string | null;
  memberClass?: 'YB' | 'OB';
  position?: string | null;
  company?: LocalAdminMemberCompanyInput;
  homeAddress?: LocalAdminStructuredAddress;
  workAddress?: LocalAdminStructuredAddress;
};

export type LocalAdminMemberCreateResponse = { profile: { id: string; name: string } };
export type LocalAdminMemberPatchResponse = { profile: { id: string } };

export type LocalAdminImportPreviewRow = {
  index: number;
  values: Record<string, string | null>;
  errors: string[];
  duplicateInFile: string[];
  duplicateExisting: string[];
};

export type LocalAdminImportPreviewResponse = {
  previewToken: string;
  expiresInSeconds: number;
  rows: LocalAdminImportPreviewRow[];
  summary: { total: number; withErrors: number; withDuplicates: number };
};

export type LocalAdminImportCommitResponse = {
  createdCount: number;
  skippedCount: number;
  profileIds: string[];
};

export type AdminDuplicateReason = 'memberNumber' | 'phone' | 'nameBirth';

export type AdminDuplicateProfileView = {
  memberProfileId: string;
  name: string;
  memberNumber: string | null;
  phoneMasked: string | null;
  linked: boolean;
};

export type AdminDuplicateGroup = {
  groupId: string;
  reasons: AdminDuplicateReason[];
  profiles: AdminDuplicateProfileView[];
};

export type AdminDuplicateCandidatesResponse = {
  autoMerge: false;
  groups: AdminDuplicateGroup[];
};

export type AdminUnlinkedMembershipItem = {
  membershipId: string;
  displayName: string | null;
  phoneMasked: string | null;
  role: string;
  suggestionCount: number;
};

export type AdminUnlinkedMembershipsResponse = {
  items: AdminUnlinkedMembershipItem[];
  nextCursor: string | null;
};

export type AdminProfileLinkSuggestionReason = 'phone' | 'name';

export type AdminProfileLinkConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export type AdminProfileLinkSuggestionItem = {
  memberProfileId: string;
  name: string;
  memberNumber: string | null;
  phoneMasked: string | null;
  reasons: AdminProfileLinkSuggestionReason[];
  confidence: AdminProfileLinkConfidence;
};

export type AdminProfileLinkSuggestionsResponse = {
  requiresAdminConfirmation: true;
  items: AdminProfileLinkSuggestionItem[];
};

export type AdminProfileLinkCandidateItem = {
  memberProfileId: string;
  name: string;
  memberNumber: string | null;
  phoneMasked: string | null;
};

export type AdminProfileLinkCandidatesResponse = {
  items: AdminProfileLinkCandidateItem[];
};

export type AdminProfileLinkBody = {
  memberProfileId: string;
  identityVerified: true;
  verificationNote: string;
};

export type AdminProfileLinkPostResponse = {
  membership: { id: string; memberProfileId: string | null };
};

export type AdminProfileLinkHistoryItem = {
  action: 'LINKED' | 'UNLINKED';
  createdAt: string;
  verificationNote: string;
  actedByDisplayName: string | null;
};

export type AdminProfileLinkHistoryResponse = {
  items: AdminProfileLinkHistoryItem[];
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

type ErrorBody = { error?: { code?: string; message?: string } };

export async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  return execute(path, init, retry, false);
}

async function execute<T>(
  path: string,
  init: RequestInit,
  retry: boolean,
  afterRefresh: boolean,
): Promise<T> {
  const epoch = readSessionEpoch();
  const response = await send(path, init);
  if (response.status === 401 && retry && !path.includes('/auth/login')) {
    return retryAfterRefresh(path, init, epoch);
  }
  return readBody(response, path, init, epoch, afterRefresh);
}

function throwSessionChanged() {
  throw new ApiError(SESSION_CHANGED_MESSAGE, 409, SESSION_CHANGED_CODE);
}

async function send(path: string, init: RequestInit) {
  const accessToken = await tokenStorage.getAccessToken();
  const headers: Record<string, string> = {
    ...(init.body != null ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const url = `${API_BASE}${path}`;
  const next = { ...init, headers };
  if (path === '/api/gathering/auth/me') {
    return fetchWithTimeout(url, next, AUTH_REQUEST_TIMEOUT_MS, fetch);
  }
  return fetch(url, next);
}

async function retryAfterRefresh<T>(path: string, init: RequestInit, requestEpoch: number): Promise<T> {
  if (!sessionEpochMatches(requestEpoch, readSessionEpoch)) throwSessionChanged();
  const outcome = await refreshTokens();
  if (!sessionEpochMatches(requestEpoch, readSessionEpoch)) throwSessionChanged();
  if (outcome === 'refreshed') {
    if (!sessionEpochMatches(requestEpoch, readSessionEpoch)) throwSessionChanged();
    return execute(path, init, false, true);
  }
  if (outcome === 'invalid') {
    throw new ApiError(SESSION_INVALID_MESSAGE, 401, SESSION_INVALID_CODE);
  }
  throw new ApiError(TRANSIENT_SESSION_MESSAGE, 503, TRANSIENT_SESSION_CODE);
}

async function readBody<T>(
  response: Response,
  path: string,
  init: RequestInit,
  epoch: number,
  afterRefresh: boolean,
): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ErrorBody;
    const code = readErrorCode(body);
    if (afterRefresh && repeatedUnauthorizedEndsSession(response.status, code)) {
      await clearOwnedSession(epoch);
    }
    throw new ApiError(body.error?.message ?? `요청 실패 (${response.status})`, response.status, code);
  }
  if (!sessionEpochMatches(epoch, readSessionEpoch)) throwSessionChanged();
  const result = (await response.json()) as T;
  invalidateMutation(path, init.method ?? 'GET');
  return result;
}

let lastRefreshOutcome: RefreshOutcome = 'transient';

async function performRefresh() {
  try {
    const outcome = await refreshStoredSession({
      apiBase: API_BASE,
      epochAtStart: readSessionEpoch(),
      readEpoch: readSessionEpoch,
      getRefreshToken: () => tokenStorage.getRefreshToken(),
      save: (tokens) => tokenStorage.save(tokens),
      clear: () => tokenStorage.clear(),
      fetchImpl: fetch,
      timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
    });
    lastRefreshOutcome = outcome;
    if (outcome === 'invalid') refreshGate.notifyCleared();
    return outcome === 'refreshed';
  } catch {
    lastRefreshOutcome = 'transient';
    return false;
  }
}

const refreshGate = new SharedRefreshGate(performRefresh);

export function onSessionCleared(listener: () => void) {
  return refreshGate.subscribe(listener);
}

function refreshTokens(): Promise<RefreshOutcome> {
  return refreshGate.run().then((refreshed) => (refreshed ? 'refreshed' : lastRefreshOutcome));
}

async function clearOwnedSession(epoch: number) {
  const cleared = await runSessionWrite(async () => {
    if (readSessionEpoch() !== epoch) return false;
    await tokenStorage.clear();
    return true;
  });
  if (cleared) refreshGate.notifyCleared();
}

function receiptPath(groupId: string, scope: string | number) {
  const segment = typeof scope === 'number' ? `finance/years/${scope}` : `events/${scope}`;
  return `/api/gathering/groups/${groupId}/${segment}/receipts`;
}

export const api = {
  jcDistricts() {
    return request<{ items: JcDistrictChoice[] }>('/api/gathering/jc-orgs/districts');
  },
  jcLocals(districtId: string, q?: string) {
    const query = q ? `?q=${encodeURIComponent(q)}` : '';
    return request<{ items: JcOrgChoice[] }>(`/api/gathering/jc-orgs/districts/${districtId}/locals${query}`);
  },
  jcLocalSearch(q: string) {
    return request<{ items: JcLocalSearchResult[] }>(`/api/gathering/jc-orgs/search?q=${encodeURIComponent(q)}`);
  },
  register(body: unknown) {
    return request<GatheringSessionResponse>(
      '/api/gathering/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      false,
    );
  },
  login(phone: string, password: string) {
    return request<GatheringSessionResponse>(
      '/api/gathering/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      },
      false,
    );
  },
  deleteAccount(password: string) {
    return request<{ ok: boolean; memberBookKept: boolean }>('/api/gathering/auth/account/delete', {
      method: 'POST',
      body: JSON.stringify({ password, confirm: true }),
    });
  },
  blockMember(groupId: string, userId: string) {
    return request<{ ok: boolean }>(`/api/gathering/groups/${groupId}/blocks`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },
  logout(refreshToken: string | null) {
    return request<{ ok: boolean }>(
      '/api/gathering/auth/logout',
      {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      },
      false,
    );
  },
  me() {
    return request<Pick<GatheringSessionResponse, 'user' | 'profile' | 'identityLimitation'>>(
      '/api/gathering/auth/me',
    );
  },
  completeProfile(body: unknown) {
    return request<
      Pick<GatheringSessionResponse, 'user' | 'profile' | 'identityLimitation' | 'recoveryCodes'>
    >('/api/gathering/auth/profile', { method: 'POST', body: JSON.stringify(body) });
  },
  redeemRecovery(body: unknown) {
    return request<{ ok: boolean }>(
      '/api/gathering/auth/recovery/redeem',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      false,
    );
  },
  requestRecovery(body: unknown) {
    return request<{ accepted: boolean; message: string }>(
      '/api/gathering/auth/recovery/request',
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
      false,
    );
  },
  groups(q?: string) {
    const query = q ? `?q=${encodeURIComponent(q)}` : '';
    return request<{ items: GatheringGroupSummary[] }>(`/api/gathering/groups${query}`);
  },
  createGroup(body: { name: string; description?: string }) {
    return request<GatheringGroupDetail>('/api/gathering/groups', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  group(groupId: string) {
    return request<GatheringGroupDetail>(`/api/gathering/groups/${groupId}`);
  },
  home(groupId: string) {
    return request<GatheringHomeSummary>(`/api/gathering/groups/${groupId}/home`);
  },
  updateGroup(
    groupId: string,
    body: {
      inviteRequiresApproval?: boolean;
      name?: string;
    },
  ) {
    return request<GatheringGroupDetail>(`/api/gathering/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  members(groupId: string, status: 'ACTIVE' | 'PENDING' = 'ACTIVE', q?: string) {
    const params = new URLSearchParams({ status });
    if (q) params.set('q', q);
    return request<{ items: GatheringMemberView[] }>(
      `/api/gathering/groups/${groupId}/members?${params}`,
    );
  },
  decideMember(groupId: string, membershipId: string, decision: 'APPROVE' | 'REJECT') {
    return request<{ status: string }>(
      `/api/gathering/groups/${groupId}/members/${membershipId}/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      },
    );
  },
  resolveInviteCode(code: string) {
    return request<{ token: string }>('/api/gathering/invite-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },
  inviteLink(groupId: string) {
    return request<{ url: string; code?: string }>(`/api/gathering/groups/${groupId}/invite-link`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  createInvite(groupId: string) {
    return request<GatheringInviteCreated>(`/api/gathering/groups/${groupId}/invites`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  invites(groupId: string) {
    return request<{ items: GatheringInviteView[] }>(`/api/gathering/groups/${groupId}/invites`);
  },
  revokeInvite(groupId: string, inviteId: string) {
    return request<{ ok: true }>(`/api/gathering/groups/${groupId}/invites/${inviteId}/revoke`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  previewInvite(token: string) {
    return request<GatheringInvitePreview>(
      `/api/gathering/invites/${encodeURIComponent(token)}`,
      {},
      false,
    );
  },
  listGroupInvitations(groupId: string, eventId?: string) {
    const query = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
    return request<{ items: GatheringInvitationView[] }>(
      `/api/gathering/groups/${groupId}/invitations${query}`,
    );
  },
  getGroupInvitation(groupId: string, invitationId: string) {
    return request<{ invitation: GatheringInvitationView }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}`,
    );
  },
  launchGroupInvitation(
    groupId: string,
    body: { eventId?: string; invitationId?: string } = {},
  ) {
    return request<GatheringInvitationLaunch>(
      `/api/gathering/groups/${groupId}/invitations/launch`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  listInvitationRecipientCandidates(groupId: string, invitationId: string) {
    return request<{ items: GatheringInvitationRecipientCandidate[] }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/recipients/candidates`,
    );
  },
  addInvitationRecipients(
    groupId: string,
    invitationId: string,
    body: { all?: true; membershipIds?: string[]; externals?: Array<{ name: string }> },
  ) {
    return request<{ createdCount: number; createdIds: string[] }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/recipients`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  listInvitationRecipients(groupId: string, invitationId: string) {
    return request<{ items: GatheringInvitationRecipientView[] }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/recipients`,
    );
  },
  createInvitationRecipientLinks(groupId: string, invitationId: string) {
    return request<{ items: Array<{ recipientId: string; link: string | null; skipped: string | null }> }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/recipients/links`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  revokeInvitationRecipient(groupId: string, invitationId: string, recipientId: string) {
    return request<{ ok: true }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/recipients/${recipientId}/revoke`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  getInvitationShare(groupId: string, invitationId: string) {
    return request<{ publicUrl: string | null; shareText: string }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/share`,
    );
  },
  logInvitationShare(groupId: string, invitationId: string) {
    return request<{ ok: true }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/share/log`,
      { method: 'POST', body: JSON.stringify({ channel: 'LINK' }) },
    );
  },
  putInvitationPublicUrl(groupId: string, invitationId: string, publicUrl: string) {
    return request<{ publicUrl: string }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/public-url`,
      { method: 'PUT', body: JSON.stringify({ publicUrl }) },
    );
  },
  quoteInvitationSms(groupId: string, invitationId: string, recipientIds: string[]) {
    return request<GatheringInvitationSmsQuote>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/sms/quote`,
      { method: 'POST', body: JSON.stringify({ recipientIds }) },
    );
  },
  sendInvitationSms(groupId: string, invitationId: string, recipientIds: string[]) {
    return request<{ status: 'MOCK_SENT'; billableCount: number; provider: string }>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/sms/send`,
      { method: 'POST', body: JSON.stringify({ recipientIds, confirmed: true }) },
    );
  },
  getInvitationRsvpSummary(groupId: string, invitationId: string) {
    return request<GatheringInvitationRsvpSummary>(
      `/api/gathering/groups/${groupId}/invitations/${invitationId}/rsvp-summary`,
    );
  },
  getEventInvitationRsvpSummary(groupId: string, eventId: string) {
    return request<GatheringInvitationRsvpSummary>(
      '/api/gathering/groups/' + groupId + '/events/' + eventId + '/invitation-rsvp-summary',
    );
  },
  events(
    groupId: string,
    from: string,
    to: string,
    options?: { order?: 'asc' | 'desc'; status?: 'SCHEDULED' | 'CANCELLED' },
  ) {
    const params = new URLSearchParams({ from, to });
    if (options?.order) params.set('order', options.order);
    if (options?.status) params.set('status', options.status);
    return request<{ items: GatheringEventView[] }>(
      `/api/gathering/groups/${groupId}/events?${params}`,
    );
  },
  eventsTimeline(
    groupId: string | undefined,
    direction: 'upcoming' | 'past',
    cursor?: string,
    includeLocal = false,
  ) {
    const params = new URLSearchParams({ direction });
    if (cursor) params.set('cursor', cursor);
    if (!groupId && includeLocal) params.set('includeLocal', '1');
    const path = groupId
      ? `/api/gathering/groups/${groupId}/events/timeline`
      : '/api/gathering/calendar/timeline';
    return request<{ items: GatheringEventView[]; nextCursor: string | null }>(`${path}?${params}`);
  },
  calendar(from: string, to: string) {
    const params = new URLSearchParams({ from, to });
    return request<{ items: GatheringEventView[] }>(`/api/gathering/calendar?${params}`);
  },
  createEvent(groupId: string, body: unknown) {
    return request<GatheringEventView>(`/api/gathering/groups/${groupId}/events`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  updateEvent(groupId: string, eventId: string, body: unknown) {
    return request<GatheringEventView>(`/api/gathering/groups/${groupId}/events/${eventId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  event(groupId: string, eventId: string) {
    return request<GatheringEventView>(`/api/gathering/groups/${groupId}/events/${eventId}`);
  },
  setAttendance(groupId: string, eventId: string, status: 'ATTENDING' | 'DECLINED' | 'UNDECIDED') {
    return request<GatheringEventView>(
      `/api/gathering/groups/${groupId}/events/${eventId}/attendance`,
      { method: 'PUT', body: JSON.stringify({ status }) },
    );
  },
  officers(groupId: string) {
    return request<{ current: GatheringOfficerView[]; history: GatheringOfficerTermView[] }>(
      `/api/gathering/groups/${groupId}/officers`,
    );
  },
  createManualMember(groupId: string, body: GatheringManualMemberInput) {
    return request<{ member: GatheringMemberView }>(`/api/gathering/groups/${groupId}/manual-members`, {
      method: 'POST', body: JSON.stringify(body),
    });
  },
  updateManualMember(groupId: string, membershipId: string, body: GatheringManualMemberInput) {
    return request<{ member: GatheringMemberView }>(`/api/gathering/groups/${groupId}/manual-members/${membershipId}`, {
      method: 'PATCH', body: JSON.stringify(body),
    });
  },
  deleteManualMember(groupId: string, membershipId: string) {
    return request<{ ok: true }>(`/api/gathering/groups/${groupId}/manual-members/${membershipId}`, { method: 'DELETE' });
  },
  linkManualMember(groupId: string, membershipId: string, targetMembershipId: string) {
    return request<{ ok: true; membershipId: string; userId: string }>(
      `/api/gathering/groups/${groupId}/manual-members/${membershipId}/link`,
      { method: 'POST', body: JSON.stringify({ targetMembershipId }) },
    );
  },
  assignOfficer(
    groupId: string,
    body: { userId?: string; membershipId?: string; role: 'SECRETARY' | 'TREASURER' | 'EXECUTIVE'; title?: string },
  ) {
    return request<{ assignmentId: string }>(`/api/gathering/groups/${groupId}/officers`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  revokeOfficer(groupId: string, assignmentId: string) {
    return request<{ ok: boolean }>(
      `/api/gathering/groups/${groupId}/officers/${assignmentId}/revoke`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  registerPush(body: {
    permission: 'granted' | 'denied';
    platform: 'IOS' | 'ANDROID';
    token?: string;
  }) {
    return request<{ ok: boolean }>('/api/gathering/push/tokens', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  subscription(groupId: string) {
    return request<{
      status: 'ACTIVE' | 'EXPIRED' | 'NONE' | string;
      expiresAt: string | null;
      uploadsAllowed: boolean;
      usedBytes: number;
      quotaBytes: number;
      policy?: { annualFeeWon: number; storageQuotaBytes: number; invitationFree: boolean; smsBilledSeparately: boolean };
    }>(`/api/gathering/groups/${groupId}/subscription`);
  },
  storage(groupId: string) {
    return request<GatheringStorageUsage>(`/api/gathering/groups/${groupId}/storage`);
  },
  albums(groupId: string, year?: number) {
    const query = year ? `?year=${year}` : '';
    return request<{
      years: GatheringAlbumYear[];
      events: GatheringAlbumEvent[];
      folders: GatheringAlbumFolder[];
      items: GatheringAlbumItem[];
    }>(`/api/gathering/groups/${groupId}/albums${query}`);
  },
  createFolder(groupId: string, title: string) {
    return request<{ id: string; title: string }>(`/api/gathering/groups/${groupId}/folders`, {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  },
  renameFolder(groupId: string, folderId: string, title: string) {
    return request<{ id: string; title: string }>(
      `/api/gathering/groups/${groupId}/folders/${folderId}`,
      { method: 'POST', body: JSON.stringify({ title }) },
    );
  },
  deleteFolder(groupId: string, folderId: string) {
    return request<{ ok: boolean }>(`/api/gathering/groups/${groupId}/folders/${folderId}`, {
      method: 'DELETE',
    });
  },
  copyUploadLink(groupId: string, body: { eventId?: string; folderId?: string }) {
    return request<{ url: string }>(`/api/gathering/groups/${groupId}/upload-link`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  createUploadLink(groupId: string, body: { eventId?: string; folderId?: string }) {
    return request<{ id: string; token: string; expiresAt: string }>(
      `/api/gathering/groups/${groupId}/upload-links`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },
  uploadLinks(groupId: string, query: { eventId?: string; folderId?: string }) {
    const params = new URLSearchParams();
    if (query.eventId) params.set('eventId', query.eventId);
    if (query.folderId) params.set('folderId', query.folderId);
    return request<{ items: UploadLinkView[] }>(
      `/api/gathering/groups/${groupId}/upload-links?${params}`,
    );
  },
  setUploadLinkState(groupId: string, linkId: string, action: 'pause' | 'resume' | 'revoke') {
    return request<{ ok: true }>(
      `/api/gathering/groups/${groupId}/upload-links/${linkId}/${action}`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },
  folderMedia(groupId: string, folderId: string, cursor?: string) {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return request<{
      folder: {
        id: string;
        title: string;
        photoCount: number;
        videoCount: number;
        canManage: boolean;
      };
      items: GatheringMediaView[];
      nextCursor: string | null;
    }>(`/api/gathering/groups/${groupId}/folders/${folderId}/media${query}`);
  },
  eventMedia(groupId: string, eventId: string, cursor?: string) {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return request<{ items: GatheringMediaView[]; nextCursor: string | null }>(
      `/api/gathering/groups/${groupId}/events/${eventId}/media${query}`,
    );
  },
  createFolderUploads(
    groupId: string,
    folderId: string,
    items: Array<{
      kind: 'PHOTO' | 'VIDEO';
      mimeType: string;
      sizeBytes: number;
      durationMs?: number;
      width?: number;
      height?: number;
      originalName?: string;
    }>,
  ) {
    return request<{ items: GatheringMediaUploadItem[] }>(
      `/api/gathering/groups/${groupId}/folders/${folderId}/media/uploads`,
      { method: 'POST', body: JSON.stringify({ items }) },
    );
  },
  resumeFolderMedia(groupId: string, folderId: string, assetId: string) {
    return request<
      | { status: 'READY'; media: GatheringMediaView }
      | {
          status: 'PENDING';
          id: string;
          uploadUrl: string;
          expiresAt: string;
          headers: Record<string, string>;
        }
    >(`/api/gathering/groups/${groupId}/folders/${folderId}/media/${assetId}/resume`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  completeFolderMedia(groupId: string, folderId: string, assetId: string, sizeBytes: number) {
    return request<{ media: GatheringMediaView }>(
      `/api/gathering/groups/${groupId}/folders/${folderId}/media/${assetId}/complete`,
      { method: 'POST', body: JSON.stringify({ sizeBytes }) },
    );
  },
  createMediaUploads(
    groupId: string,
    eventId: string,
    items: Array<{
      kind: 'PHOTO' | 'VIDEO';
      mimeType: string;
      sizeBytes: number;
      durationMs?: number;
      width?: number;
      height?: number;
      originalName?: string;
    }>,
  ) {
    return request<{ items: GatheringMediaUploadItem[] }>(
      `/api/gathering/groups/${groupId}/events/${eventId}/media/uploads`,
      { method: 'POST', body: JSON.stringify({ items }) },
    );
  },
  resumeMedia(groupId: string, eventId: string, assetId: string) {
    return request<
      | { status: 'READY'; media: GatheringMediaView }
      | {
          status: 'PENDING';
          id: string;
          uploadUrl: string;
          expiresAt: string;
          headers: Record<string, string>;
        }
    >(`/api/gathering/groups/${groupId}/events/${eventId}/media/${assetId}/resume`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  completeMedia(groupId: string, eventId: string, assetId: string, sizeBytes: number) {
    return request<{ media: GatheringMediaView }>(
      `/api/gathering/groups/${groupId}/events/${eventId}/media/${assetId}/complete`,
      { method: 'POST', body: JSON.stringify({ sizeBytes }) },
    );
  },
  posterUpload(groupId: string, assetId: string, sizeBytes: number) {
    return request<{ uploadUrl: string; headers: Record<string, string>; expiresAt: string }>(
      `/api/gathering/groups/${groupId}/media/${assetId}/poster-upload`,
      { method: 'POST', body: JSON.stringify({ sizeBytes }) },
    );
  },
  posterComplete(groupId: string, assetId: string) {
    return request<{ ok: boolean }>(
      `/api/gathering/groups/${groupId}/media/${assetId}/poster-complete`,
      { method: 'POST' },
    );
  },
  downloadMedia(groupId: string, assetId: string) {
    return request<{
      url: string;
      posterUrl: string | null;
      expiresAt: string;
      mimeType: string;
      kind: 'PHOTO' | 'VIDEO';
    }>(`/api/gathering/groups/${groupId}/media/${assetId}/download`);
  },
  deleteMedia(groupId: string, assetId: string) {
    return request<{ ok: boolean }>(`/api/gathering/groups/${groupId}/media/${assetId}`, {
      method: 'DELETE',
    });
  },
  finance(groupId: string, year?: number) {
    const query = year ? `?year=${year}` : '';
    return request<GatheringFinanceSummary>(`/api/gathering/groups/${groupId}/finance${query}`);
  },
  financeEntryEvents(groupId: string) {
    return request<{ items: GatheringFinanceEntryEvent[] }>(
      `/api/gathering/groups/${groupId}/finance/entry-events`,
    );
  },
  financeArchive(groupId: string) {
    return request<{ items: GatheringFinanceArchiveItem[] }>(
      `/api/gathering/groups/${groupId}/finance/archive`,
    );
  },
  eventYearLedger(groupId: string, year: number, eventId: string) {
    return request<GatheringEventYearLedger>(
      `/api/gathering/groups/${groupId}/finance/years/${year}/events/${eventId}/ledger`,
    );
  },
  memberSponsorships(groupId: string, membershipId: string, year?: number) {
    const query = year != null ? `?year=${year}` : '';
    return request<GatheringMemberSponsorshipPage>(
      `/api/gathering/groups/${groupId}/members/${membershipId}/sponsorships${query}`,
    );
  },
  linkReceiptTransaction(groupId: string, receiptId: string, transactionId: string | null) {
    return request<GatheringReceiptView>(`/api/gathering/groups/${groupId}/receipts/${receiptId}`, {
      method: 'PATCH',
      body: JSON.stringify({ transactionId }),
    });
  },
  financeLedger(
    groupId: string,
    year: number,
    query?: { type?: 'all' | 'income' | 'expense' | 'sponsorship'; cursor?: string; limit?: number },
  ) {
    const params = new URLSearchParams();
    if (query?.type && query.type !== 'all') params.set('type', query.type);
    if (query?.cursor) params.set('cursor', query.cursor);
    if (query?.limit) params.set('limit', String(query.limit));
    const suffix = params.toString() ? `?${params}` : '';
    return request<GatheringLedgerPage>(
      `/api/gathering/groups/${groupId}/finance/years/${year}/ledger${suffix}`,
    );
  },
  deleteEventMedia(groupId: string, eventId: string, assetIds: string[]) {
    return request<{ ok: boolean; deleted: number }>(
      `/api/gathering/groups/${groupId}/events/${eventId}/media/delete`,
      {
        method: 'POST',
        body: JSON.stringify({ assetIds }),
      },
    );
  },
  updateTransaction(groupId: string, transactionId: string, body: unknown) {
    return request<GatheringTransactionView>(
      `/api/gathering/groups/${groupId}/transactions/${transactionId}`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      },
    );
  },
  deleteTransaction(groupId: string, transactionId: string) {
    return request<{ ok: boolean }>(
      `/api/gathering/groups/${groupId}/transactions/${transactionId}`,
      { method: 'DELETE' },
    );
  },
  eventTransactions(groupId: string, eventId: string) {
    return request<{ items: GatheringTransactionView[] }>(
      `/api/gathering/groups/${groupId}/events/${eventId}/transactions`,
    );
  },
  createTransaction(groupId: string, eventId: string, body: unknown) {
    return request<GatheringTransactionView>(
      `/api/gathering/groups/${groupId}/events/${eventId}/transactions`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  createGeneralTransaction(groupId: string, body: unknown) {
    return request<GatheringTransactionView>(
      `/api/gathering/groups/${groupId}/finance/general-transactions`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  createSponsorship(groupId: string, year: number, body: unknown) {
    return request<GatheringSponsorshipView>(
      `/api/gathering/groups/${groupId}/finance/years/${year}/sponsorships`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  updateSponsorship(groupId: string, sponsorshipId: string, body: unknown) {
    return request<GatheringSponsorshipView>(
      `/api/gathering/groups/${groupId}/sponsorships/${sponsorshipId}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    );
  },
  deleteSponsorship(groupId: string, sponsorshipId: string) {
    return request<{ ok: true }>(
      `/api/gathering/groups/${groupId}/sponsorships/${sponsorshipId}`,
      { method: 'DELETE' },
    );
  },
  yearSponsorships(groupId: string, year: number) {
    return request<{ items: GatheringSponsorshipView[] }>(
      `/api/gathering/groups/${groupId}/finance/years/${year}/sponsorships`,
    );
  },
  createSponsorshipAttachmentUploads(
    groupId: string,
    sponsorshipId: string,
    items: Array<{ mimeType: string; sizeBytes: number; originalName?: string }>,
  ) {
    return request<{
      items: Array<{ id: string; uploadUrl: string; headers: Record<string, string> }>;
    }>(`/api/gathering/groups/${groupId}/sponsorships/${sponsorshipId}/attachments/uploads`, {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  },
  completeSponsorshipAttachment(
    groupId: string,
    sponsorshipId: string,
    attachmentId: string,
    sizeBytes: number,
  ) {
    return request<{ id: string }>(
      `/api/gathering/groups/${groupId}/sponsorships/${sponsorshipId}/attachments/${attachmentId}/complete`,
      { method: 'POST', body: JSON.stringify({ sizeBytes }) },
    );
  },
  saveDue(groupId: string, body: unknown) {
    return request<{ id: string; status: string }>(
      `/api/gathering/groups/${groupId}/finance/dues`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },
  receipts(groupId: string, scope: string | number) {
    return request<{ items: GatheringReceiptView[] }>(
      receiptPath(groupId, scope),
    );
  },
  createReceiptUploads(
    groupId: string,
    scope: string | number,
    items: Array<{ mimeType: string; sizeBytes: number; originalName?: string }>,
  ) {
    return request<{
      items: Array<{ id: string; uploadUrl: string; headers: Record<string, string> }>;
    }>(`${receiptPath(groupId, scope)}/uploads`, {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  },
  completeReceipt(groupId: string, scope: string | number, receiptId: string, sizeBytes: number) {
    return request<GatheringReceiptView>(
      `${receiptPath(groupId, scope)}/${receiptId}/complete`,
      { method: 'POST', body: JSON.stringify({ sizeBytes }) },
    );
  },
  downloadReceipt(groupId: string, receiptId: string) {
    return request<{ url: string; mimeType: string }>(
      `/api/gathering/groups/${groupId}/receipts/${receiptId}/download`,
    );
  },
  handover(groupId: string) {
    return request<{
      preview: {
        incomeWon: number;
        expenseWon: number;
        balanceWon: number;
        dueCount: number;
        receiptCount: number;
      } | null;
      handover: { id: string; status: string; toUserId: string } | null;
      actions: {
        nominate: boolean;
        accept: boolean;
        confirm: boolean;
        finalize: boolean;
        cancel: boolean;
      };
    }>(`/api/gathering/groups/${groupId}/handover`);
  },
  nominateHandover(groupId: string, toUserId: string, idempotencyKey: string) {
    return request<{ id: string }>(`/api/gathering/groups/${groupId}/handover`, {
      method: 'POST',
      body: JSON.stringify({ toUserId, idempotencyKey }),
    });
  },
  acceptHandover(groupId: string, handoverId: string) {
    return request<{ status: string }>(
      `/api/gathering/groups/${groupId}/handover/${handoverId}/accept`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },
  confirmHandover(
    groupId: string,
    handoverId: string,
    preview: {
      incomeWon: number;
      expenseWon: number;
      balanceWon: number;
      dueCount: number;
      receiptCount: number;
    },
  ) {
    return request<{ status: string }>(
      `/api/gathering/groups/${groupId}/handover/${handoverId}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify(preview),
      },
    );
  },
  cancelHandover(groupId: string, handoverId: string) {
    return request<{ status: string }>(
      `/api/gathering/groups/${groupId}/handover/${handoverId}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },
  finalizeHandover(groupId: string, handoverId: string) {
    return request<{ balanceWon: number }>(
      `/api/gathering/groups/${groupId}/handover/${handoverId}/finalize`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },
  reportMedia(groupId: string, assetId: string, reason: string) {
    return request<{ id: string }>(`/api/gathering/groups/${groupId}/media/${assetId}/reports`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
  acceptInvite(token: string) {
    return request<{ groupId: string; status: string; matchedManualMember: boolean }>(
      `/api/gathering/invites/${encodeURIComponent(token)}/accept`,
      {
        method: 'POST',
        body: JSON.stringify({ directoryConsent: true }),
      },
    );
  },
  localMe() {
    return request<LocalMeResponse>('/api/local/me');
  },
  localBylawCurrent(localId: string, organization: 'ACTIVE' | 'OB') {
    return request<import('../features/local/bylaws').BylawCurrent>(
      `/api/local/${localId}/bylaws/current?organization=${organization}`,
    );
  },
  localBylawSearch(localId: string, organization: 'ACTIVE' | 'OB', q: string) {
    return request<import('../features/local/bylaws').BylawSearchResult>(
      `/api/local/${localId}/bylaws/search?organization=${organization}&q=${encodeURIComponent(q)}`,
    );
  },
  localBylawOriginal(localId: string, organization: 'ACTIVE' | 'OB') {
    return request<{ url: string; expiresAt: string }>(
      `/api/local/${localId}/bylaws/original?organization=${organization}`,
    );
  },
  localLibraryFolders(localId: string, query: { parentId?: string } = {}) {
    const q = query.parentId ? `?parentId=${encodeURIComponent(query.parentId)}` : '';
    return request<{ items: import('../features/local/LibraryPane').LibraryFolder[]; canManage: boolean }>(
      `/api/local/${localId}/library/folders${q}`,
    );
  },
  localLibraryFolderCreate(
    localId: string,
    payload: { name: string; audience: 'ALL' | 'YB' | 'OB'; parentId?: string | null },
  ) {
    return request<{ folder: import('../features/local/LibraryPane').LibraryFolder }>(
      `/api/local/${localId}/library/folders`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },
  localLibraryFolderDelete(localId: string, folderId: string) {
    return request<{ ok: true }>(`/api/local/${localId}/library/folders/${folderId}`, { method: 'DELETE' });
  },
  localLibraryFiles(localId: string, query: { folderId?: string } = {}) {
    const q = query.folderId ? `?folderId=${encodeURIComponent(query.folderId)}` : '';
    return request<{ items: import('../features/local/LibraryPane').LibraryFile[]; canManage: boolean }>(
      `/api/local/${localId}/library/files${q}`,
    );
  },
  localLibraryUploadUrl(
    localId: string,
    payload: {
      name: string;
      mimeType?: string;
      sizeBytes: number;
      folderId?: string | null;
      audience?: 'ALL' | 'YB' | 'OB';
    },
  ) {
    return request<{
      fileObjectId: string;
      uploadUrl: string;
      expiresAt: string;
      headers: Record<string, string>;
      folderId: string | null;
      audience: 'ALL' | 'YB' | 'OB';
      name: string;
    }>(`/api/local/${localId}/library/files/upload-url`, { method: 'POST', body: JSON.stringify(payload) });
  },
  localLibraryConfirm(
    localId: string,
    payload: {
      fileObjectId: string;
      name: string;
      folderId?: string | null;
      audience?: 'ALL' | 'YB' | 'OB';
    },
  ) {
    return request<{ file: import('../features/local/LibraryPane').LibraryFile }>(
      `/api/local/${localId}/library/files/confirm`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },
  localLibraryFileDelete(localId: string, fileId: string) {
    return request<{ ok: true }>(`/api/local/${localId}/library/files/${fileId}`, { method: 'DELETE' });
  },
  localLibraryFileDownload(localId: string, fileId: string) {
    return request<{ url: string; expiresAt: string }>(`/api/local/${localId}/library/files/${fileId}/download`);
  },
  localNotices(localId: string) {
    return request<{ items: import('../features/local/NoticesPane').LocalNotice[]; canManage: boolean }>(`/api/local/${localId}/notices`);
  },
  localNoticeCreate(
    localId: string,
    payload: { title: string; body: string | null; audience: 'ALL' | 'YB' | 'OB'; pinned: boolean },
  ) {
    return request<{ notice: import('../features/local/NoticesPane').LocalNotice }>(`/api/local/${localId}/notices`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  localNoticeUpdate(
    localId: string,
    noticeId: string,
    payload: { title: string; body: string | null; audience: 'ALL' | 'YB' | 'OB'; pinned: boolean },
  ) {
    return request<{ notice: import('../features/local/NoticesPane').LocalNotice }>(`/api/local/${localId}/notices/${noticeId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  localNoticePublish(localId: string, noticeId: string) {
    return request<{ notice: import('../features/local/NoticesPane').LocalNotice }>(`/api/local/${localId}/notices/${noticeId}/publish`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  localNoticeUnpublish(localId: string, noticeId: string) {
    return request<{ notice: import('../features/local/NoticesPane').LocalNotice }>(`/api/local/${localId}/notices/${noticeId}/unpublish`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  localNoticeDelete(localId: string, noticeId: string) {
    return request<{ ok: true }>(`/api/local/${localId}/notices/${noticeId}`, { method: 'DELETE' });
  },
  localSmsPreview(
    localId: string,
    payload: { body: string; targetType: 'ALL' | 'YB' | 'OB' | 'SELECTED'; memberProfileIds?: string[] },
  ) {
    return request<LocalSmsPreview>(`/api/local/${localId}/sms/preview`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  localSmsBatchCreate(
    localId: string,
    payload: {
      body: string;
      targetType: 'ALL' | 'YB' | 'OB' | 'SELECTED';
      memberProfileIds?: string[];
      scheduledAt?: string;
    },
  ) {
    return request<LocalSmsBatchCreateResponse>(`/api/local/${localId}/sms/batches`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  localSmsBatches(localId: string) {
    return request<{ items: LocalSmsBatchSummary[] }>(`/api/local/${localId}/sms/batches`);
  },
  localSmsMyConsentGet(localId: string) {
    return request<LocalSmsMyConsent>(`/api/local/${localId}/sms/my-consent`);
  },
  localSmsMyConsentPut(localId: string, consented: boolean) {
    return request<LocalSmsMyConsent>(`/api/local/${localId}/sms/my-consent`, {
      method: 'PUT',
      body: JSON.stringify({ consented }),
    });
  },
  localSchedule(localId: string, range?: { from: string; to: string }) {
    const q = range ? `?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}` : '';
    return request<{ items: import('../features/local/SchedulePane').ScheduleItem[] }>(`/api/local/${localId}/schedule${q}`);
  },
  localEvents(localId: string, range?: { from: string; to: string }) {
    const q = range ? `?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}` : '';
    return request<{
      items: {
        id: string;
        title: string;
        startsAt: string | null;
        endsAt: string | null;
        place: string | null;
        description: string | null;
        status: string;
      }[];
      canManage: boolean;
    }>(`/api/local/${localId}/events${q}`);
  },
  localEvent(localId: string, eventId: string) {
    return request<{
      event: {
        id: string;
        title: string;
        startsAt: string | null;
        endsAt: string | null;
        place: string | null;
        description: string | null;
        status: string;
      };
      canManage: boolean;
    }>(`/api/local/${localId}/events/${eventId}`);
  },
  localEventCreate(
    localId: string,
    payload: { title: string; startsAt: string; endsAt: string | null; place: string | null; description: string | null },
  ) {
    return request<{ event: { id: string } }>(`/api/local/${localId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  localEventUpdate(
    localId: string,
    eventId: string,
    payload: { title: string; startsAt: string; endsAt: string | null; place: string | null; description: string | null },
  ) {
    return request<{ event: { id: string } }>(`/api/local/${localId}/events/${eventId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  localEventDelete(localId: string, eventId: string) {
    return request<{ ok: true }>(`/api/local/${localId}/events/${eventId}`, { method: 'DELETE' });
  },
  localPresidents(localId: string, kind: 'active' | 'ob') {
    return request<{
      kind: 'active' | 'ob';
      items: {
        termStart: number | null;
        termEnd?: number;
        name: string;
        yearStart: number;
        yearEnd?: number;
        memberProfileId: string;
        officers?: { roleLabel: string; names: string[] }[];
      }[];
    }>(`/api/local/${localId}/presidents?kind=${kind}`);
  },
  localMemberPositionHistory(localId: string, memberProfileId: string) {
    return request<LocalMemberPositionHistoryResponse>(
      `/api/local/${localId}/members/${memberProfileId}/position-history`,
    );
  },
  localPositionRoster(localId: string, options: { organization: 'ACTIVE' | 'OB'; year?: number }) {
    const params = new URLSearchParams({ organization: options.organization });
    if (options.year != null) params.set('year', String(options.year));
    return request<LocalPositionRosterResponse>(`/api/local/${localId}/position-roster?${params.toString()}`);
  },
  localListPositions(
    localId: string,
    query?: { organization?: 'ACTIVE' | 'OB'; includeInactive?: boolean },
  ) {
    const params = new URLSearchParams();
    if (query?.organization) params.set('organization', query.organization);
    if (query?.includeInactive) params.set('includeInactive', 'true');
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return request<{ items: LocalPositionMaster[] }>(`/api/local/${localId}/positions${suffix}`);
  },
  localCreatePosition(
    localId: string,
    body: {
      name: string;
      organization: 'ACTIVE' | 'OB';
      category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
      englishName?: string;
      defaultCapacity?: number;
      sortOrder?: number;
    },
  ) {
    return request<{ position: LocalPositionMaster }>(`/api/local/${localId}/positions`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  localPatchPosition(
    localId: string,
    positionId: string,
    body: {
      name?: string;
      category?: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
      englishName?: string | null;
      defaultCapacity?: number;
      sortOrder?: number;
      isActive?: boolean;
    },
  ) {
    return request<{ position: LocalPositionMaster }>(`/api/local/${localId}/positions/${positionId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  localEnsurePositionDefaults(
    localId: string,
    body?: { organization?: 'ACTIVE' | 'OB'; year?: number },
  ) {
    return request<LocalPositionDefaultsResult>(`/api/local/${localId}/positions/defaults`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    });
  },
  localListPositionYearSlots(localId: string, year: number) {
    return request<LocalPositionYearSlotsResponse>(`/api/local/${localId}/positions/years/${year}`);
  },
  localUpsertPositionYearSlots(
    localId: string,
    year: number,
    body: {
      slots: Array<{
        positionId: string;
        capacity?: number;
        sortOrder?: number;
        isActive?: boolean;
      }>;
    },
  ) {
    return request<LocalPositionYearSlotsResponse>(
      `/api/local/${localId}/positions/years/${year}/slots`,
      { method: 'PUT', body: JSON.stringify(body) },
    );
  },
  localListPositionYearAssignments(localId: string, year: number) {
    return request<LocalPositionYearAssignmentsResponse>(
      `/api/local/${localId}/positions/years/${year}/assignments`,
    );
  },
  localCreatePositionAssignment(
    localId: string,
    year: number,
    body: {
      positionId: string;
      memberProfileId: string;
      note?: string;
      termNumber?: number;
    },
  ) {
    return request<{ assignment: LocalPositionAssignmentDto }>(
      `/api/local/${localId}/positions/years/${year}/assignments`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  localPatchPositionAssignment(
    localId: string,
    year: number,
    assignmentId: string,
    body: {
      memberProfileId?: string;
      note?: string | null;
      termNumber?: number | null;
    },
  ) {
    return request<{ assignment: LocalPositionAssignmentDto }>(
      `/api/local/${localId}/positions/years/${year}/assignments/${assignmentId}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    );
  },
  localDeletePositionAssignment(localId: string, year: number, assignmentId: string) {
    return request<{ removed: true }>(
      `/api/local/${localId}/positions/years/${year}/assignments/${assignmentId}`,
      { method: 'DELETE' },
    );
  },
  localCopyPositionYear(
    localId: string,
    toYear: number,
    fromYear: number,
    body?: { includeAssignments?: boolean },
  ) {
    return request<LocalPositionYearCopyResult>(
      `/api/local/${localId}/positions/years/${toYear}/copy-from/${fromYear}`,
      { method: 'POST', body: JSON.stringify(body ?? {}) },
    );
  },
  localListPositionHistory(
    localId: string,
    query?: {
      year?: number;
      memberProfileId?: string;
      positionId?: string;
      limit?: number;
      cursor?: string;
    },
  ) {
    const params = new URLSearchParams();
    if (query?.year != null) params.set('year', String(query.year));
    if (query?.memberProfileId) params.set('memberProfileId', query.memberProfileId);
    if (query?.positionId) params.set('positionId', query.positionId);
    if (query?.limit != null) params.set('limit', String(query.limit));
    if (query?.cursor) params.set('cursor', query.cursor);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return request<LocalPositionHistoryResponse>(`/api/local/${localId}/positions/history${suffix}`);
  },
  localPreviousPresidentSuggestion(localId: string, year: number) {
    return request<LocalPreviousPresidentSuggestion>(
      `/api/local/${localId}/positions/years/${year}/previous-president-suggestion`,
    );
  },
  requestLocalJoin(localId: string) {
    return request<{ membership: LocalMeMembership }>(`/api/local/${localId}/join-request`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  cancelLocalJoin(localId: string) {
    return request<{ membership: LocalMeMembership }>(`/api/local/${localId}/join-request`, {
      method: 'DELETE',
    });
  },
  localMemberPhotoUploadUrl(
    localId: string,
    body: { kind: 'original' | 'cropped'; mimeType: string; size: number },
  ) {
    return request<{
      key: string;
      fileObjectId: string;
      uploadUrl: string;
      expiresAt: string;
      headers: Record<string, string>;
    }>(`/api/local/${localId}/me/photo/upload-url`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  localMemberPhotoCommit(
    localId: string,
    body: {
      originalKey: string;
      croppedKey: string;
      crop: { x: number; y: number; width: number; height: number };
    },
  ) {
    return request<{ ok: true }>(`/api/local/${localId}/me/photo/commit`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  localMemberPhotoDelete(localId: string) {
    return request<{ ok: true }>(`/api/local/${localId}/me/photo`, { method: 'DELETE' });
  },
  localMemberPhotoUrl(localId: string, memberProfileId: string, variant: 'cropped' | 'original' = 'cropped') {
    return request<{ url: string; expiresAt: string; mimeType: string }>(
      `/api/local/${localId}/members/${memberProfileId}/photo?variant=${variant}`,
    );
  },
  addressSearch(keyword: string, page = 1, size = 10) {
    const params = new URLSearchParams({
      keyword,
      page: String(page),
      size: String(size),
    });
    return request<AddressSearchResponse>(`/api/local/address-search?${params.toString()}`);
  },
  searchLocalMembers(
    localId: string,
    options: {
      q?: string;
      field?: LocalMemberSearchField;
      class?: LocalMemberSearchClass;
      cursor?: string;
      limit?: number;
    },
  ) {
    const params = new URLSearchParams();
    if (options.q) params.set('q', options.q);
    if (options.field) params.set('field', options.field);
    if (options.class) params.set('class', options.class);
    if (options.cursor) params.set('cursor', options.cursor);
    if (options.limit != null) params.set('limit', String(options.limit));
    return request<LocalMemberSearchResponse>(`/api/local/${localId}/members?${params.toString()}`);
  },
  getLocalMemberProfile(localId: string, memberProfileId: string) {
    return request<LocalMemberProfileDetail>(`/api/local/${localId}/members/${memberProfileId}`);
  },
  getLocalMyProfile(localId: string) {
    return request<LocalMyProfileResponse>(`/api/local/${localId}/me/profile`);
  },
  patchLocalMyProfile(localId: string, body: Record<string, unknown>) {
    return request<{ profile: Record<string, unknown> }>(`/api/local/${localId}/me/profile`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  putLocalMyAddress(localId: string, kind: string, body: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/local/${localId}/me/addresses/${kind}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },
  deleteLocalMyAddress(localId: string, kind: string) {
    return request<{ deleted: true; kind: string }>(`/api/local/${localId}/me/addresses/${kind}`, {
      method: 'DELETE',
    });
  },
  createLocalMyFamily(localId: string, body: Record<string, unknown>) {
    return request<{ family: LocalMemberFamily }>(`/api/local/${localId}/me/families`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  patchLocalMyFamily(localId: string, familyId: string, body: Record<string, unknown>) {
    return request<{ family: LocalMemberFamily }>(`/api/local/${localId}/me/families/${familyId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  deleteLocalMyFamily(localId: string, familyId: string) {
    return request<{ deleted: true; id: string }>(`/api/local/${localId}/me/families/${familyId}`, {
      method: 'DELETE',
    });
  },
  createLocalMyCompany(localId: string, body: Record<string, unknown>) {
    return request<{ company: LocalMemberCompany }>(`/api/local/${localId}/me/companies`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  patchLocalMyCompany(localId: string, companyId: string, body: Record<string, unknown>) {
    return request<{ company: LocalMemberCompany }>(`/api/local/${localId}/me/companies/${companyId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  deleteLocalMyCompany(localId: string, companyId: string) {
    return request<{ deleted: true; id: string }>(`/api/local/${localId}/me/companies/${companyId}`, {
      method: 'DELETE',
    });
  },
  putLocalMyCompanyOrder(localId: string, ids: string[]) {
    return request<{ ids: string[] }>(`/api/local/${localId}/me/companies/order`, {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    });
  },
  getLocalMyProfileHistory(localId: string) {
    return request<{ items: LocalProfileHistoryItem[] }>(`/api/local/${localId}/me/profile/history`);
  },
  putLocalMyPrivacy(localId: string, fields: Record<string, LocalPrivacyVisibility>) {
    return request<{ privacySettings: LocalPrivacySetting[] }>(`/api/local/${localId}/me/privacy`, {
      method: 'PUT',
      body: JSON.stringify({ fields }),
    });
  },
  adminCreateMemberProfile(
    localId: string,
    body: {
      name: string;
      memberNumber?: string | null;
      phone?: string | null;
      birthDate?: string | null;
      joinedAt?: string | null;
      memberClass?: 'YB' | 'OB';
      position?: string | null;
      company?: { companyName?: string; position?: string | null; industry?: string | null };
      homeAddress?: {
        postalCode: string;
        roadAddress: string;
        jibunAddress?: string | null;
        detailAddress?: string | null;
      };
      workAddress?: {
        postalCode: string;
        roadAddress: string;
        jibunAddress?: string | null;
        detailAddress?: string | null;
      };
    },
  ) {
    return request<{ profile: { id: string; name: string } }>(
      `/api/local/${localId}/admin/member-profiles`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  adminPatchMemberProfile(
    localId: string,
    memberProfileId: string,
    body: Record<string, unknown>,
  ) {
    return request<{ profile: { id: string } }>(
      `/api/local/${localId}/admin/member-profiles/${memberProfileId}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    );
  },
  adminPreviewMemberImport(
    localId: string,
    body: { format: 'csv' | 'xlsx'; fileBase64: string },
  ) {
    return request<{
      previewToken: string;
      expiresInSeconds: number;
      rows: Array<{
        index: number;
        values: Record<string, string | null>;
        errors: string[];
        duplicateInFile: string[];
        duplicateExisting: string[];
      }>;
      summary: { total: number; withErrors: number; withDuplicates: number };
    }>(`/api/local/${localId}/admin/member-profiles/import/preview`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  adminCommitMemberImport(
    localId: string,
    body: { previewToken: string; rows: Array<{ index: number; action: 'create' | 'skip' }> },
  ) {
    return request<{ createdCount: number; skippedCount: number; profileIds: string[] }>(
      `/api/local/${localId}/admin/member-profiles/import/commit`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  adminListDuplicateCandidates(localId: string) {
    return request<AdminDuplicateCandidatesResponse>(`/api/local/${localId}/admin/duplicate-candidates`);
  },
  adminListUnlinkedMemberships(localId: string, query?: { limit?: number; cursor?: string }) {
    const params = new URLSearchParams();
    if (query?.limit != null) params.set('limit', String(query.limit));
    if (query?.cursor) params.set('cursor', query.cursor);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return request<AdminUnlinkedMembershipsResponse>(`/api/local/${localId}/admin/unlinked-memberships${suffix}`);
  },
  adminListProfileLinkSuggestions(localId: string, membershipId: string) {
    return request<AdminProfileLinkSuggestionsResponse>(
      `/api/local/${localId}/admin/members/${membershipId}/profile-link-suggestions`,
    );
  },
  adminListProfileLinkCandidates(localId: string, q: string) {
    return request<AdminProfileLinkCandidatesResponse>(
      `/api/local/${localId}/admin/profile-link-candidates?q=${encodeURIComponent(q)}`,
    );
  },
  adminPostMemberProfileLink(localId: string, membershipId: string, body: AdminProfileLinkBody) {
    return request<AdminProfileLinkPostResponse>(
      `/api/local/${localId}/admin/members/${membershipId}/profile-link`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  adminListProfileLinkHistory(localId: string, membershipId: string) {
    return request<AdminProfileLinkHistoryResponse>(
      `/api/local/${localId}/admin/members/${membershipId}/profile-link-history`,
    );
  },
  localListSuccessorPlans(
    localId: string,
    query?: { organization?: 'ACTIVE' | 'OB'; targetYear?: number },
  ) {
    const params = new URLSearchParams();
    if (query?.organization) params.set('organization', query.organization);
    if (query?.targetYear != null) params.set('targetYear', String(query.targetYear));
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return request<LocalSuccessorPlanListResponse>(`/api/local/${localId}/successor-plans${suffix}`);
  },
  localCreateSuccessorPlan(
    localId: string,
    body: {
      organization?: 'ACTIVE' | 'OB';
      targetYear: number;
      nomineeMemberProfileId: string;
      effectiveDate?: string;
      note?: string;
    },
  ) {
    return request<{ plan: LocalSuccessorPlanListItem }>(`/api/local/${localId}/successor-plans`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  localAcceptSuccessorPlan(localId: string, planId: string) {
    return request<{ plan: LocalSuccessorPlanListItem }>(
      `/api/local/${localId}/successor-plans/${planId}/accept`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  localDeclineSuccessorPlan(localId: string, planId: string) {
    return request<{ plan: LocalSuccessorPlanListItem }>(
      `/api/local/${localId}/successor-plans/${planId}/decline`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  localCancelSuccessorPlan(localId: string, planId: string) {
    return request<{ plan: LocalSuccessorPlanListItem }>(
      `/api/local/${localId}/successor-plans/${planId}/cancel`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  localPatchSuccessorPlan(
    localId: string,
    planId: string,
    body: { effectiveDate?: string | null; note?: string | null },
  ) {
    return request<{ plan: { id: string; effectiveDate: string | null; note: string | null } }>(
      `/api/local/${localId}/successor-plans/${planId}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    );
  },
  localPreviewSuccessorPlan(localId: string, planId: string) {
    return request<LocalSuccessorPlanPreviewResponse>(
      `/api/local/${localId}/successor-plans/${planId}/preview`,
    );
  },
  localApplySuccessorHandover(localId: string, planId: string) {
    return request<LocalHandoverApplyResult>(
      `/api/local/${localId}/successor-plans/${planId}/apply`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  localEvaluateHandovers(localId: string) {
    return request<{ applied: LocalHandoverApplyResult[] }>(
      `/api/local/${localId}/handovers/evaluate`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  localHandoverStatus(localId: string) {
    return request<LocalHandoverStatusResponse>(`/api/local/${localId}/handovers/status`);
  },
  localListPermissionGrants(
    localId: string,
    query?: { membershipId?: string; includeInactive?: boolean; cursor?: string; limit?: number },
  ) {
    const params = new URLSearchParams();
    if (query?.membershipId) params.set('membershipId', query.membershipId);
    if (query?.includeInactive != null) params.set('includeInactive', String(query.includeInactive));
    if (query?.cursor) params.set('cursor', query.cursor);
    if (query?.limit != null) params.set('limit', String(query.limit));
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return request<LocalPermissionGrantListResponse>(`/api/local/${localId}/permission-grants${suffix}`);
  },
  localCreatePermissionGrant(
    localId: string,
    body: {
      membershipId: string;
      permissionKey: string;
      startsAt?: string;
      endsAt?: string;
      note?: string;
    },
  ) {
    return request<{ grant: LocalPermissionGrantListItem & { createdAt?: string } }>(
      `/api/local/${localId}/permission-grants`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  localRevokePermissionGrant(localId: string, grantId: string) {
    return request<{ grant: { id: string; revokedAt: string } }>(
      `/api/local/${localId}/permission-grants/${grantId}`,
      { method: 'DELETE' },
    );
  },
  localGetLocalSettings(localId: string) {
    return request<LocalLocalSettingsResponse>(`/api/local/${localId}/local-settings`);
  },
  localPatchLocalSettings(localId: string, body: { rosterConfirmRequires: 'PRESIDENT' | 'SECRETARY_GENERAL' }) {
    return request<{ rosterConfirmRequires: 'PRESIDENT' | 'SECRETARY_GENERAL' }>(
      `/api/local/${localId}/local-settings`,
      { method: 'PATCH', body: JSON.stringify(body) },
    );
  },
  localListSecretaries(localId: string, query?: { organization?: 'ACTIVE' | 'OB'; year?: number }) {
    const params = new URLSearchParams();
    if (query?.organization) params.set('organization', query.organization);
    if (query?.year != null) params.set('year', String(query.year));
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return request<{ items: LocalSecretaryListItem[] }>(`/api/local/${localId}/secretaries${suffix}`);
  },
  localAppointSecretary(
    localId: string,
    body: {
      organization?: 'ACTIVE' | 'OB';
      year: number;
      memberProfileId: string;
      permissionKeys?: string[];
    },
  ) {
    return request<{
      assignmentId: string;
      grantIds: string[];
      year: number;
      organization: 'ACTIVE' | 'OB';
      permissionKeys: string[];
      memberProfileId: string;
      membershipRole: string;
    }>(`/api/local/${localId}/secretaries`, { method: 'POST', body: JSON.stringify(body) });
  },
  localListRosterConfirmations(localId: string, query?: { organization?: 'ACTIVE' | 'OB'; year?: number }) {
    const params = new URLSearchParams();
    if (query?.organization) params.set('organization', query.organization);
    if (query?.year != null) params.set('year', String(query.year));
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return request<{ items: LocalRosterConfirmationListItem[] }>(
      `/api/local/${localId}/roster-confirmations${suffix}`,
    );
  },
  localConfirmRoster(
    localId: string,
    body: { organization?: 'ACTIVE' | 'OB'; year: number; note?: string },
  ) {
    return request<{ confirmation: { id: string; status: string } }>(
      `/api/local/${localId}/roster-confirmations`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  localRevokeRosterConfirmation(localId: string, confirmationId: string) {
    return request<{ confirmation: LocalRosterConfirmationListItem }>(
      `/api/local/${localId}/roster-confirmations/${confirmationId}/revoke`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
  localListEmergencyHandovers(localId: string) {
    return request<{ items: LocalEmergencyHandoverListItem[] }>(
      `/api/local/${localId}/emergency-handovers`,
    );
  },
  localCreateEmergencyHandover(localId: string, body: { nomineeMembershipId: string; reason: string }) {
    return request<{ item: LocalEmergencyHandoverListItem }>(
      `/api/local/${localId}/emergency-handovers`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },
  localCancelEmergencyHandover(localId: string, requestId: string) {
    return request<{ item: LocalEmergencyHandoverListItem }>(
      `/api/local/${localId}/emergency-handovers/${requestId}/cancel`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },
};
