import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ApiError,
  api,
  type LocalMemberCompany,
  type LocalMemberProfileDetail,
  type LocalProfileHistoryItem,
} from '../../api/client';
import { Button, ErrorState, LoadingState, Notice, TextField } from '../../design/ui';
import { theme } from '../../theme';
import { keyboardAvoidingBehavior } from '../forms/values';
import { formatKoreanDateTime } from '../forms/values';
import { BirthDateField } from '../forms/demographics';
import { AddressSearchField, type AddressFieldValue } from './AddressSearchField';
import { MemberPhotoEditor } from './MemberPhotoEditor';
import { MyInfoSmsConsentSection } from './MyInfoSmsConsentSection';
import { MEMBER_BOOK_COLORS, formatDisplayName, formatMemberBookPhoneDisplay, memberClassLabel } from './member-book';
import {
  MY_INFO_ADDRESS_KINDS,
  MY_INFO_PRIVACY_FIELD_KEYS,
  MY_INFO_PRIVACY_LABELS,
  MY_INFO_PRIVACY_VISIBILITY_LABEL,
  FAMILY_CONSENT_TEXT,
  MAX_MY_INFO_COMPANIES,
  addressKindLabel,
  buildAddressPutBody,
  buildCompanyCreateBody,
  buildCompanyPatchBody,
  buildFamilyCreateBody,
  buildFamilyPatchBody,
  buildPrivacyPatch,
  buildProfilePatchPayload,
  addressSameAsOptions,
  sameAsKindLabel,
  companyFormFromRow,
  cyclePrivacyVisibility,
  defaultPrivacyForm,
  emptyAddressForm,
  emptyCompanyForm,
  emptyFamilyForm,
  familyFormFromRow,
  familyRelationshipOptions,
  formatProfileHistoryAction,
  formatProfileHistoryFields,
  editableSectionsFromBundle,
  isAddressFormDirty,
  isBasicFormDirty,
  isPrivacyFormDirty,
  mergeEditableSectionsAfterBundle,
  myInfoEditPhotoBlockStyle,
  myInfoScreenDirty,
  reorderCompanyIds,
  type MyInfoAddressForm,
  type MyInfoAddressKind,
  type MyInfoBasicForm,
  type MyInfoCompanyForm,
  type MyInfoFamilyForm,
  type MyInfoPrivacyForm,
  type MyInfoEditableSectionsSnapshot,
  type MyInfoProfileBundle,
  type MyInfoSectionRefresh,
  validateAddressForm,
  validateBasicForm,
  validateCompanyForm,
  validateFamilyForm,
} from './my-info-edit';

type SectionNotice = { kind: 'success' | 'error'; text: string } | null;

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';
}

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <View style={styles.sectionAccent} />
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </Text>
      </View>
      <View style={styles.sectionDivider} />
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function SectionFeedback({ notice }: { notice: SectionNotice }) {
  if (!notice) return null;
  const color = notice.kind === 'success' ? theme.colors.status.success : theme.colors.status.error;
  return <Text style={[styles.feedback, { color }]}>{notice.text}</Text>;
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      hitSlop={{ top: 4, bottom: 4 }}
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function MyInfoEditPane({
  localId,
  onDirtyChange,
}: {
  localId: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'unlinked'>('loading');
  const [loadMessage, setLoadMessage] = useState('');
  const [profile, setProfile] = useState<LocalMemberProfileDetail | null>(null);

  const [basicBaseline, setBasicBaseline] = useState<MyInfoBasicForm | null>(null);
  const [basicForm, setBasicForm] = useState<MyInfoBasicForm | null>(null);
  const [basicNotice, setBasicNotice] = useState<SectionNotice>(null);
  const [basicSaving, setBasicSaving] = useState(false);

  const [addressBaselines, setAddressBaselines] = useState<Record<MyInfoAddressKind, MyInfoAddressForm> | null>(null);
  const [addressForms, setAddressForms] = useState<Record<MyInfoAddressKind, MyInfoAddressForm> | null>(null);
  const [addressNotice, setAddressNotice] = useState<Partial<Record<MyInfoAddressKind, SectionNotice>>>({});
  const [addressSaving, setAddressSaving] = useState<MyInfoAddressKind | null>(null);

  const [privacyBaseline, setPrivacyBaseline] = useState<MyInfoPrivacyForm | null>(null);
  const [privacyForm, setPrivacyForm] = useState<MyInfoPrivacyForm | null>(null);
  const [privacyNotice, setPrivacyNotice] = useState<SectionNotice>(null);
  const [privacySaving, setPrivacySaving] = useState(false);

  const [companies, setCompanies] = useState<LocalMemberCompany[]>([]);
  const [companyDraft, setCompanyDraft] = useState<MyInfoCompanyForm | null>(null);
  const [companyBaseline, setCompanyBaseline] = useState<MyInfoCompanyForm | null>(null);
  const [companyNotice, setCompanyNotice] = useState<SectionNotice>(null);
  const [companySaving, setCompanySaving] = useState(false);
  const [companyOrderSaving, setCompanyOrderSaving] = useState(false);

  const [families, setFamilies] = useState(profile?.families ?? []);
  const [familyDraft, setFamilyDraft] = useState<MyInfoFamilyForm | null>(null);
  const [familyBaseline, setFamilyBaseline] = useState<MyInfoFamilyForm | null>(null);
  const [familyNotice, setFamilyNotice] = useState<SectionNotice>(null);
  const [familySaving, setFamilySaving] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<LocalProfileHistoryItem[] | null>(null);
  const [historyNotice, setHistoryNotice] = useState<SectionNotice>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const sectionsSnapshotRef = useRef<MyInfoEditableSectionsSnapshot | null>(null);

  const commitEditableSections = useCallback((next: MyInfoEditableSectionsSnapshot) => {
    sectionsSnapshotRef.current = next;
    setBasicBaseline(next.basicBaseline);
    setBasicForm(next.basicForm);
    setAddressBaselines(next.addressBaselines);
    setAddressForms(next.addressForms);
    setPrivacyBaseline(next.privacyBaseline);
    setPrivacyForm(next.privacyForm);
  }, []);

  const applyProfileBundle = useCallback(
    (
      bundle: MyInfoProfileBundle,
      refresh: MyInfoSectionRefresh,
      draftCleanup?: { family?: boolean; company?: boolean },
    ) => {
      setProfile(bundle.profile);
      setCompanies([...bundle.profile.companies].sort((a, b) => a.sortOrder - b.sortOrder));
      setFamilies([...bundle.profile.families]);

      if (refresh.kind === 'full' || !sectionsSnapshotRef.current) {
        commitEditableSections(editableSectionsFromBundle(bundle));
        setFamilyDraft(null);
        setFamilyBaseline(null);
        setCompanyDraft(null);
        setCompanyBaseline(null);
        return;
      }

      commitEditableSections(mergeEditableSectionsAfterBundle(bundle, sectionsSnapshotRef.current, refresh));

      if (draftCleanup?.family) {
        setFamilyDraft(null);
        setFamilyBaseline(null);
      }
      if (draftCleanup?.company) {
        setCompanyDraft(null);
        setCompanyBaseline(null);
      }
    },
    [commitEditableSections],
  );

  const reload = useCallback(async () => {
    setLoadMessage('');
    setStatus('loading');
    try {
      const bundle = await api.getLocalMyProfile(localId);
      applyProfileBundle(bundle, { kind: 'full' });
      setStatus('ready');
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'MEMBER_PROFILE_NOT_LINKED' || error.status === 404)) {
        setStatus('unlinked');
        return;
      }
      setLoadMessage(offlineMessage(error));
      setStatus('error');
    }
  }, [applyProfileBundle, localId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!basicBaseline || !basicForm || !addressBaselines || !addressForms || !privacyBaseline || !privacyForm) {
      return;
    }
    sectionsSnapshotRef.current = {
      basicBaseline,
      basicForm,
      addressBaselines,
      addressForms,
      privacyBaseline,
      privacyForm,
    };
  }, [addressBaselines, addressForms, basicBaseline, basicForm, privacyBaseline, privacyForm]);

  const addressDirty = useMemo(() => {
    if (!addressBaselines || !addressForms) return false;
    return MY_INFO_ADDRESS_KINDS.some((kind) => isAddressFormDirty(addressBaselines[kind], addressForms[kind]));
  }, [addressBaselines, addressForms]);

  const dirty = useMemo(
    () =>
      myInfoScreenDirty({
        basic: basicBaseline != null && basicForm != null && isBasicFormDirty(basicBaseline, basicForm),
        addresses: addressDirty,
        privacy:
          privacyBaseline != null && privacyForm != null && isPrivacyFormDirty(privacyBaseline, privacyForm),
        familyDraft: familyDraft != null && (familyBaseline == null || JSON.stringify(familyDraft) !== JSON.stringify(familyBaseline)),
        companyDraft:
          companyDraft != null && (companyBaseline == null || JSON.stringify(companyDraft) !== JSON.stringify(companyBaseline)),
      }),
    [addressDirty, basicBaseline, basicForm, companyBaseline, companyDraft, familyBaseline, familyDraft, privacyBaseline, privacyForm],
  );

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const saveBasic = async () => {
    if (!basicForm || !basicBaseline) return;
    const validation = validateBasicForm(basicForm);
    if (validation) {
      setBasicNotice({ kind: 'error', text: validation });
      return;
    }
    const patch = buildProfilePatchPayload(basicBaseline, basicForm);
    if (!patch) {
      setBasicNotice({ kind: 'error', text: '변경된 항목이 없습니다.' });
      return;
    }
    setBasicSaving(true);
    setBasicNotice(null);
    try {
      await api.patchLocalMyProfile(localId, patch);
      const bundle = await api.getLocalMyProfile(localId);
      applyProfileBundle(bundle, { kind: 'basic' });
      setBasicNotice({ kind: 'success', text: '기본 정보를 저장했습니다.' });
    } catch (error) {
      setBasicNotice({ kind: 'error', text: offlineMessage(error) });
    } finally {
      setBasicSaving(false);
    }
  };

  const patchAddressForm = (kind: MyInfoAddressKind, next: MyInfoAddressForm) => {
    setAddressForms((current) => (current ? { ...current, [kind]: next } : current));
    setAddressNotice((current) => ({ ...current, [kind]: null }));
  };

  const saveAddress = async (kind: MyInfoAddressKind) => {
    if (!addressForms || !addressBaselines) return;
    const form = addressForms[kind];
    const validation = validateAddressForm(kind, form);
    if (validation) {
      setAddressNotice((current) => ({ ...current, [kind]: { kind: 'error', text: validation } }));
      return;
    }
    const body = buildAddressPutBody(form);
    if (!body) {
      setAddressNotice((current) => ({ ...current, [kind]: { kind: 'error', text: '저장할 주소가 없습니다.' } }));
      return;
    }
    setAddressSaving(kind);
    setAddressNotice((current) => ({ ...current, [kind]: null }));
    try {
      await api.putLocalMyAddress(localId, kind, body);
      const bundle = await api.getLocalMyProfile(localId);
      applyProfileBundle(bundle, { kind: 'address', addressKind: kind });
      setAddressNotice((current) => ({
        ...current,
        [kind]: { kind: 'success', text: `${addressKindLabel(kind)} 주소를 저장했습니다.` },
      }));
    } catch (error) {
      setAddressNotice((current) => ({ ...current, [kind]: { kind: 'error', text: offlineMessage(error) } }));
    } finally {
      setAddressSaving(null);
    }
  };

  const deleteAddress = (kind: MyInfoAddressKind) => {
    Alert.alert(`${addressKindLabel(kind)} 주소 삭제`, '저장된 주소를 삭제할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setAddressSaving(kind);
            try {
              await api.deleteLocalMyAddress(localId, kind);
              const bundle = await api.getLocalMyProfile(localId);
              applyProfileBundle(bundle, { kind: 'address', addressKind: kind });
              setAddressNotice((current) => ({
                ...current,
                [kind]: { kind: 'success', text: '주소를 삭제했습니다.' },
              }));
            } catch (error) {
              setAddressNotice((current) => ({
                ...current,
                [kind]: { kind: 'error', text: offlineMessage(error) },
              }));
            } finally {
              setAddressSaving(null);
            }
          })();
        },
      },
    ]);
  };

  const savePrivacy = async () => {
    if (!privacyForm || !privacyBaseline) return;
    const fields = buildPrivacyPatch(privacyBaseline, privacyForm);
    if (!fields) {
      setPrivacyNotice({ kind: 'error', text: '변경된 공개 설정이 없습니다.' });
      return;
    }
    setPrivacySaving(true);
    setPrivacyNotice(null);
    try {
      const result = await api.putLocalMyPrivacy(localId, fields);
      const privacy = defaultPrivacyForm(result.privacySettings);
      setPrivacyBaseline(privacy);
      setPrivacyForm(privacy);
      setPrivacyNotice({ kind: 'success', text: '공개 설정을 저장했습니다.' });
    } catch (error) {
      setPrivacyNotice({ kind: 'error', text: offlineMessage(error) });
    } finally {
      setPrivacySaving(false);
    }
  };

  const loadHistory = async () => {
    if (historyItems != null) return;
    setHistoryLoading(true);
    setHistoryNotice(null);
    try {
      const result = await api.getLocalMyProfileHistory(localId);
      setHistoryItems(result.items);
    } catch (error) {
      setHistoryNotice({ kind: 'error', text: offlineMessage(error) });
    } finally {
      setHistoryLoading(false);
    }
  };

  const saveFamily = async () => {
    if (!familyDraft) return;
    const creating = !familyDraft.id;
    const validation = validateFamilyForm(familyDraft, creating);
    if (validation) {
      setFamilyNotice({ kind: 'error', text: validation });
      return;
    }
    setFamilySaving(true);
    setFamilyNotice(null);
    try {
      if (creating) {
        await api.createLocalMyFamily(localId, buildFamilyCreateBody(familyDraft));
      } else if (familyBaseline) {
        const patch = buildFamilyPatchBody(familyBaseline, familyDraft);
        if (!patch) {
          setFamilyNotice({ kind: 'error', text: '변경된 항목이 없습니다.' });
          return;
        }
        await api.patchLocalMyFamily(localId, familyDraft.id!, patch);
      }
      const bundle = await api.getLocalMyProfile(localId);
      applyProfileBundle(bundle, { kind: 'lists' }, { family: true });
      setFamilyNotice({ kind: 'success', text: creating ? '가족 정보를 등록했습니다.' : '가족 정보를 저장했습니다.' });
    } catch (error) {
      setFamilyNotice({ kind: 'error', text: offlineMessage(error) });
    } finally {
      setFamilySaving(false);
    }
  };

  const deleteFamilyRow = (id: string) => {
    Alert.alert('가족 정보 삭제', '이 가족 정보를 삭제할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setFamilySaving(true);
            try {
              await api.deleteLocalMyFamily(localId, id);
              const bundle = await api.getLocalMyProfile(localId);
              applyProfileBundle(bundle, { kind: 'lists' });
              setFamilyNotice({ kind: 'success', text: '가족 정보를 삭제했습니다.' });
            } catch (error) {
              setFamilyNotice({ kind: 'error', text: offlineMessage(error) });
            } finally {
              setFamilySaving(false);
            }
          })();
        },
      },
    ]);
  };

  const saveCompany = async () => {
    if (!companyDraft) return;
    const validation = validateCompanyForm(companyDraft);
    if (validation) {
      setCompanyNotice({ kind: 'error', text: validation });
      return;
    }
    setCompanySaving(true);
    setCompanyNotice(null);
    try {
      if (!companyDraft.id) {
        await api.createLocalMyCompany(localId, buildCompanyCreateBody(companyDraft));
      } else if (companyBaseline) {
        const patch = buildCompanyPatchBody(companyBaseline, companyDraft);
        if (!patch) {
          setCompanyNotice({ kind: 'error', text: '변경된 항목이 없습니다.' });
          return;
        }
        await api.patchLocalMyCompany(localId, companyDraft.id, patch);
      }
      const bundle = await api.getLocalMyProfile(localId);
      applyProfileBundle(bundle, { kind: 'lists' }, { company: true });
      setCompanyNotice({
        kind: 'success',
        text: companyDraft.id ? '사업체 정보를 저장했습니다.' : '사업체를 등록했습니다.',
      });
    } catch (error) {
      setCompanyNotice({ kind: 'error', text: offlineMessage(error) });
    } finally {
      setCompanySaving(false);
    }
  };

  const deleteCompanyRow = (id: string) => {
    Alert.alert('사업체 삭제', '이 사업체를 삭제할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setCompanySaving(true);
            try {
              await api.deleteLocalMyCompany(localId, id);
              const bundle = await api.getLocalMyProfile(localId);
              applyProfileBundle(bundle, { kind: 'lists' });
              setCompanyNotice({ kind: 'success', text: '사업체를 삭제했습니다.' });
            } catch (error) {
              setCompanyNotice({ kind: 'error', text: offlineMessage(error) });
            } finally {
              setCompanySaving(false);
            }
          })();
        },
      },
    ]);
  };

  const reorderCompany = async (id: string, direction: 'up' | 'down') => {
    const ids = companies.map((row) => row.id);
    const nextIds = reorderCompanyIds(ids, id, direction);
    if (nextIds.join() === ids.join()) return;
    setCompanyOrderSaving(true);
    setCompanyNotice(null);
    try {
      await api.putLocalMyCompanyOrder(localId, nextIds);
      const bundle = await api.getLocalMyProfile(localId);
      applyProfileBundle(bundle, { kind: 'lists' });
      setCompanyNotice({ kind: 'success', text: '순서를 변경했습니다.' });
    } catch (error) {
      setCompanyNotice({ kind: 'error', text: offlineMessage(error) });
    } finally {
      setCompanyOrderSaving(false);
    }
  };

  if (status === 'loading' && !profile) return <LoadingState />;
  if (status === 'unlinked' && !profile) {
    return (
      <View style={styles.unlinked} accessibilityRole="summary">
        <Text style={styles.unlinkedTitle}>아직 회원 프로필이 연결되지 않았습니다.</Text>
        <Text style={styles.unlinkedBody}>
          로컬 관리자가 회원 프로필을 연결하면 여기에서 내 정보를 확인하고 수정할 수 있습니다.
        </Text>
      </View>
    );
  }
  if (status === 'error' && !profile) {
    return <ErrorState message={loadMessage} onRetry={() => void reload()} />;
  }
  if (!profile || !basicForm || !addressForms || !privacyForm) {
    return <ErrorState message="프로필을 불러오지 못했습니다." onRetry={() => void reload()} />;
  }

  const classLabel = memberClassLabel(profile.memberClass as 'YB' | 'OB' | null);
  const lockedMobileDisplay = formatMemberBookPhoneDisplay(profile.phone) ?? '—';

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={keyboardAvoidingBehavior(Platform.OS)}
      keyboardVerticalOffset={insets.top}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(theme.space[24], insets.bottom + theme.space[16]) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <SectionCard title="증명사진">
          <View style={myInfoEditPhotoBlockStyle()}>
            <MemberPhotoEditor localId={localId} memberProfileId={profile.id} />
          </View>
        </SectionCard>

        <SectionCard title="관리자 관리 항목">
          <Notice>
            이름·연락처·회원번호·직책·구분은 로컬 관리자가 관리합니다. 변경이 필요하면 관리자에게 문의하세요.
          </Notice>
          <View style={styles.lockedRow}>
            <Text style={styles.lockedLabel}>이름</Text>
            <Text style={styles.lockedValue} numberOfLines={2} ellipsizeMode="tail">
              {formatDisplayName(profile)}
            </Text>
          </View>
          <View style={styles.lockedRow}>
            <Text style={styles.lockedLabel}>휴대폰</Text>
            <Text style={styles.lockedValue}>{lockedMobileDisplay}</Text>
          </View>
          <View style={styles.lockedRow}>
            <Text style={styles.lockedLabel}>회원번호</Text>
            <Text style={styles.lockedValue}>{profile.memberNumber ?? '—'}</Text>
          </View>
          <View style={styles.lockedRow}>
            <Text style={styles.lockedLabel}>직책</Text>
            <Text style={styles.lockedValue}>{profile.currentPositionText ?? '—'}</Text>
          </View>
          <View style={styles.lockedRow}>
            <Text style={styles.lockedLabel}>구분</Text>
            <Text style={styles.lockedValue}>{classLabel ?? '—'}</Text>
          </View>
        </SectionCard>

        <SectionCard title="기본 정보">
          <TextField label="한자명" value={basicForm.hanjaName} onChangeText={(hanjaName) => setBasicForm({ ...basicForm, hanjaName })} />
          <TextField label="영문명" value={basicForm.englishName} onChangeText={(englishName) => setBasicForm({ ...basicForm, englishName })} />
          <TextField
            label="이메일"
            value={basicForm.email}
            onChangeText={(email) => setBasicForm({ ...basicForm, email })}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <BirthDateField
            value={basicForm.birthDate}
            onChange={(birthDate) => setBasicForm({ ...basicForm, birthDate })}
          />
          <View style={styles.chipRow}>
            <Chip
              label="양력"
              selected={basicForm.birthCalendarType === 'SOLAR'}
              onPress={() => setBasicForm({ ...basicForm, birthCalendarType: 'SOLAR' })}
            />
            <Chip
              label="음력"
              selected={basicForm.birthCalendarType === 'LUNAR'}
              onPress={() => setBasicForm({ ...basicForm, birthCalendarType: 'LUNAR' })}
            />
          </View>
          <TextField label="집전화" value={basicForm.homePhone} onChangeText={(homePhone) => setBasicForm({ ...basicForm, homePhone })} keyboardType="phone-pad" />
          <TextField label="팩스" value={basicForm.homeFax} onChangeText={(homeFax) => setBasicForm({ ...basicForm, homeFax })} keyboardType="phone-pad" />
          <TextField label="취미" value={basicForm.hobby} onChangeText={(hobby) => setBasicForm({ ...basicForm, hobby })} />
          <TextField label="특기" value={basicForm.specialty} onChangeText={(specialty) => setBasicForm({ ...basicForm, specialty })} />
          <TextField label="소개" value={basicForm.introduction} onChangeText={(introduction) => setBasicForm({ ...basicForm, introduction })} multiline />
          <TextField label="도움 줄 수 있는 것" value={basicForm.helpOffer} onChangeText={(helpOffer) => setBasicForm({ ...basicForm, helpOffer })} multiline />
          <TextField label="도움이 필요한 것" value={basicForm.helpWanted} onChangeText={(helpWanted) => setBasicForm({ ...basicForm, helpWanted })} multiline />
          <SectionFeedback notice={basicNotice} />
          <Button label="기본 정보 저장" loading={basicSaving} onPress={() => void saveBasic()} />
        </SectionCard>

        {MY_INFO_ADDRESS_KINDS.map((kind) => {
          const form = addressForms[kind];
          const addressValue: AddressFieldValue = {
            postalCode: form.postalCode,
            roadAddress: form.roadAddress,
            detailAddress: form.detailAddress,
          };
          return (
            <SectionCard key={kind} title={`주소 · ${addressKindLabel(kind)}`}>
              {addressSameAsOptions(kind).length ? (
                <View style={styles.chipRow}>
                  <Chip
                    label="직접 입력"
                    selected={form.mode !== 'same'}
                    onPress={() => patchAddressForm(kind, { ...form, mode: 'manual', sameAsKind: null })}
                  />
                  {addressSameAsOptions(kind).map((ref) => (
                    <Chip
                      key={ref}
                      label={sameAsKindLabel(ref)}
                      selected={form.mode === 'same' && form.sameAsKind === ref}
                      onPress={() => patchAddressForm(kind, { ...emptyAddressForm(), mode: 'same', sameAsKind: ref })}
                    />
                  ))}
                </View>
              ) : null}
              {form.mode === 'same' && form.sameAsKind ? (
                <Text style={styles.sameHint} numberOfLines={2}>
                  {`${addressKindLabel(form.sameAsKind)} 주소와 동일하게 표시됩니다.`}
                </Text>
              ) : (
                <AddressSearchField
                  label={addressKindLabel(kind)}
                  value={addressValue}
                  onChange={(next) =>
                    patchAddressForm(kind, {
                      ...form,
                      mode: 'manual',
                      sameAsKind: null,
                      postalCode: next.postalCode,
                      roadAddress: next.roadAddress,
                      detailAddress: next.detailAddress,
                    })
                  }
                />
              )}
              <SectionFeedback notice={addressNotice[kind] ?? null} />
              <View style={styles.rowButtons}>
                <Button
                  label="저장"
                  loading={addressSaving === kind}
                  onPress={() => void saveAddress(kind)}
                />
                <Button
                  label="삭제"
                  variant="secondary"
                  loading={addressSaving === kind}
                  onPress={() => deleteAddress(kind)}
                />
              </View>
            </SectionCard>
          );
        })}

        <SectionCard title="가족">
          {families.map((row) => (
            <View key={row.id} style={styles.listCard}>
              <Text style={styles.listTitle} numberOfLines={1}>
                {row.name}
              </Text>
              <View style={styles.rowButtons}>
                <Button
                  label="편집"
                  variant="secondary"
                  onPress={() => {
                    const draft = familyFormFromRow(row);
                    setFamilyDraft(draft);
                    setFamilyBaseline(draft);
                    setFamilyNotice(null);
                  }}
                />
                <Button label="삭제" variant="secondary" onPress={() => deleteFamilyRow(row.id)} />
              </View>
            </View>
          ))}
          {familyDraft ? (
            <View style={styles.editorCard}>
              <View style={styles.chipRow}>
                {familyRelationshipOptions().map((option) => (
                  <Chip
                    key={option.id}
                    label={option.label}
                    selected={familyDraft.relationship === option.id}
                    onPress={() => setFamilyDraft({ ...familyDraft, relationship: option.id })}
                  />
                ))}
              </View>
              <TextField label="이름" value={familyDraft.name} onChangeText={(name) => setFamilyDraft({ ...familyDraft, name })} />
              <BirthDateField
                value={familyDraft.birthDate}
                onChange={(birthDate) => setFamilyDraft({ ...familyDraft, birthDate })}
              />
              {!familyDraft.id ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: familyDraft.consent }}
                  onPress={() => setFamilyDraft({ ...familyDraft, consent: !familyDraft.consent })}
                  style={styles.consentRow}
                >
                  <View style={[styles.consentBox, familyDraft.consent && styles.consentBoxOn]} />
                  <Text style={styles.consentText}>{FAMILY_CONSENT_TEXT}</Text>
                </Pressable>
              ) : null}
              <SectionFeedback notice={familyNotice} />
              <View style={styles.rowButtons}>
                <Button label="저장" loading={familySaving} onPress={() => void saveFamily()} />
                <Button
                  label="취소"
                  variant="secondary"
                  onPress={() => {
                    setFamilyDraft(null);
                    setFamilyBaseline(null);
                    setFamilyNotice(null);
                  }}
                />
              </View>
            </View>
          ) : (
            <Button
              label="가족 추가"
              variant="secondary"
              onPress={() => {
                setFamilyDraft(emptyFamilyForm());
                setFamilyBaseline(null);
                setFamilyNotice(null);
              }}
            />
          )}
        </SectionCard>

        <SectionCard title="회사 · 사업체">
          <Text style={styles.caption}>
            최대 {MAX_MY_INFO_COMPANIES}개 · {companies.length}개 등록됨
          </Text>
          {companies.map((row, index) => (
            <View key={row.id} style={styles.listCard}>
              <Text style={styles.listTitle} numberOfLines={2} ellipsizeMode="tail">
                {row.companyName}
                {row.isPrimary ? ' · 대표' : ''}
              </Text>
              <View style={styles.rowButtons}>
                <Button label="위로" variant="secondary" disabled={index === 0 || companyOrderSaving} onPress={() => void reorderCompany(row.id, 'up')} />
                <Button
                  label="아래로"
                  variant="secondary"
                  disabled={index === companies.length - 1 || companyOrderSaving}
                  onPress={() => void reorderCompany(row.id, 'down')}
                />
                <Button
                  label="편집"
                  variant="secondary"
                  onPress={() => {
                    const draft = companyFormFromRow(row);
                    setCompanyDraft(draft);
                    setCompanyBaseline(draft);
                    setCompanyNotice(null);
                  }}
                />
                <Button label="삭제" variant="secondary" onPress={() => deleteCompanyRow(row.id)} />
              </View>
            </View>
          ))}
          {companyDraft ? (
            <View style={styles.editorCard}>
              <TextField label="회사명" value={companyDraft.companyName} onChangeText={(companyName) => setCompanyDraft({ ...companyDraft, companyName })} />
              <TextField label="직위" value={companyDraft.position} onChangeText={(position) => setCompanyDraft({ ...companyDraft, position })} />
              <TextField label="업종" value={companyDraft.industry} onChangeText={(industry) => setCompanyDraft({ ...companyDraft, industry })} />
              <TextField label="사업분야" value={companyDraft.businessField} onChangeText={(businessField) => setCompanyDraft({ ...companyDraft, businessField })} />
              <TextField label="소개" value={companyDraft.description} onChangeText={(description) => setCompanyDraft({ ...companyDraft, description })} multiline />
              <TextField label="제공 서비스" value={companyDraft.services} onChangeText={(services) => setCompanyDraft({ ...companyDraft, services })} multiline />
              <TextField label="주소" value={companyDraft.address} onChangeText={(address) => setCompanyDraft({ ...companyDraft, address })} />
              <TextField label="전화" value={companyDraft.phone} onChangeText={(phone) => setCompanyDraft({ ...companyDraft, phone })} keyboardType="phone-pad" />
              <TextField label="팩스" value={companyDraft.fax} onChangeText={(fax) => setCompanyDraft({ ...companyDraft, fax })} keyboardType="phone-pad" />
              <TextField label="이메일" value={companyDraft.email} onChangeText={(email) => setCompanyDraft({ ...companyDraft, email })} keyboardType="email-address" autoCapitalize="none" />
              <TextField label="홈페이지" value={companyDraft.website} onChangeText={(website) => setCompanyDraft({ ...companyDraft, website })} autoCapitalize="none" />
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: companyDraft.isPrimary }}
                onPress={() => setCompanyDraft({ ...companyDraft, isPrimary: !companyDraft.isPrimary })}
                style={styles.consentRow}
              >
                <View style={[styles.consentBox, companyDraft.isPrimary && styles.consentBoxOn]} />
                <Text style={styles.consentText}>대표 사업체로 지정</Text>
              </Pressable>
              <SectionFeedback notice={companyNotice} />
              <View style={styles.rowButtons}>
                <Button label="저장" loading={companySaving} onPress={() => void saveCompany()} />
                <Button
                  label="취소"
                  variant="secondary"
                  onPress={() => {
                    setCompanyDraft(null);
                    setCompanyBaseline(null);
                    setCompanyNotice(null);
                  }}
                />
              </View>
            </View>
          ) : (
            <Button
              label="사업체 추가"
              variant="secondary"
              disabled={companies.length >= MAX_MY_INFO_COMPANIES}
              onPress={() => {
                setCompanyDraft(emptyCompanyForm());
                setCompanyBaseline(null);
                setCompanyNotice(null);
              }}
            />
          )}
          {!companyDraft && companyNotice ? <SectionFeedback notice={companyNotice} /> : null}
        </SectionCard>

        <SectionCard title="공개 설정">
          {MY_INFO_PRIVACY_FIELD_KEYS.map((fieldKey) => (
            <Pressable
              key={fieldKey}
              accessibilityRole="button"
              accessibilityLabel={`${MY_INFO_PRIVACY_LABELS[fieldKey]}, ${MY_INFO_PRIVACY_VISIBILITY_LABEL[privacyForm[fieldKey]]}`}
              onPress={() =>
                setPrivacyForm({
                  ...privacyForm,
                  [fieldKey]: cyclePrivacyVisibility(privacyForm[fieldKey]),
                })
              }
              style={styles.privacyRow}
            >
              <Text style={styles.privacyLabel} numberOfLines={2} ellipsizeMode="tail">
                {MY_INFO_PRIVACY_LABELS[fieldKey]}
              </Text>
              <Text style={styles.privacyValue}>{MY_INFO_PRIVACY_VISIBILITY_LABEL[privacyForm[fieldKey]]}</Text>
            </Pressable>
          ))}
          <SectionFeedback notice={privacyNotice} />
          <Button label="공개 설정 저장" loading={privacySaving} onPress={() => void savePrivacy()} />
        </SectionCard>

        <SectionCard title="문자 수신">
          <MyInfoSmsConsentSection localId={localId} />
        </SectionCard>

        <SectionCard title="변경 이력">
          <Button
            label={historyOpen ? '이력 접기' : '변경 이력 보기'}
            variant="secondary"
            loading={historyLoading}
            onPress={() => {
              const next = !historyOpen;
              setHistoryOpen(next);
              if (next) void loadHistory();
            }}
          />
          {historyOpen ? (
            <View style={styles.historyList}>
              {historyLoading ? <Text style={styles.caption}>불러오는 중…</Text> : null}
              <SectionFeedback notice={historyNotice} />
              {historyItems?.length === 0 ? <Text style={styles.caption}>변경 이력이 없습니다.</Text> : null}
              {historyItems?.map((row) => (
                <View key={row.id} style={styles.historyRow}>
                  <Text style={styles.historyAction}>{formatProfileHistoryAction(row.action)}</Text>
                  <Text style={styles.caption}>{formatKoreanDateTime(row.createdAt)}</Text>
                  {row.fields.length ? (
                    <Text style={styles.caption} numberOfLines={3}>
                      {formatProfileHistoryFields(row.fields)}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
        </SectionCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingTop: theme.space[8],
    gap: theme.space[12],
    flexGrow: 1,
  },
  section: {
    paddingBottom: theme.space[12],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: MEMBER_BOOK_COLORS.line,
    gap: theme.space[8],
  },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: theme.space[8], minWidth: 0 },
  sectionAccent: {
    width: 3,
    alignSelf: 'stretch',
    minHeight: 18,
    borderRadius: 2,
    backgroundColor: MEMBER_BOOK_COLORS.gold,
  },
  sectionTitle: {
    color: MEMBER_BOOK_COLORS.navy,
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
  },
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: MEMBER_BOOK_COLORS.line,
  },
  sectionBody: { gap: theme.space[8] },
  lockedRow: {
    gap: theme.space[4],
    paddingBottom: theme.space[8],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: MEMBER_BOOK_COLORS.line,
    minWidth: 0,
  },
  lockedLabel: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
  lockedValue: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, flexShrink: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[8] },
  chip: {
    minHeight: 44,
    paddingHorizontal: theme.space[12],
    paddingVertical: theme.space[8],
    justifyContent: 'center',
    borderRadius: theme.radius[12],
    borderWidth: 1,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: MEMBER_BOOK_COLORS.light,
    maxWidth: '100%',
  },
  chipSelected: {
    borderColor: MEMBER_BOOK_COLORS.navy,
    backgroundColor: MEMBER_BOOK_COLORS.navy,
  },
  chipLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13 },
  chipLabelSelected: { color: MEMBER_BOOK_COLORS.paper },
  sameHint: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  rowButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[8] },
  feedback: { fontSize: 13 },
  listCard: {
    padding: theme.space[8],
    borderRadius: theme.radius[12],
    backgroundColor: MEMBER_BOOK_COLORS.light,
    gap: theme.space[8],
  },
  listTitle: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  editorCard: { gap: theme.space[8] },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[8] },
  consentBox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: MEMBER_BOOK_COLORS.line,
    marginTop: 2,
  },
  consentBoxOn: { backgroundColor: MEMBER_BOOK_COLORS.navy },
  consentText: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13, flex: 1, flexShrink: 1 },
  caption: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space[8],
    minHeight: 44,
    paddingVertical: theme.space[8],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: MEMBER_BOOK_COLORS.line,
    minWidth: 0,
  },
  privacyLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, flex: 1, flexShrink: 1 },
  privacyValue: { color: MEMBER_BOOK_COLORS.navy, fontSize: 13, fontWeight: '600', flexShrink: 0 },
  historyList: { gap: theme.space[8] },
  historyRow: { gap: theme.space[4], paddingVertical: theme.space[4], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: MEMBER_BOOK_COLORS.line },
  historyAction: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '600' },
  unlinked: { gap: theme.space[8], paddingVertical: theme.space[16], paddingHorizontal: theme.layout.horizontalGutter },
  unlinkedTitle: { color: MEMBER_BOOK_COLORS.navy, fontSize: 16, fontWeight: '700' },
  unlinkedBody: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 14, lineHeight: 20 },
});