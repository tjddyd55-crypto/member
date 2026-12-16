import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, api } from '../../api/client';
import { Button, ErrorState, LoadingState, Notice, TextField } from '../../design/ui';
import { theme } from '../../theme';
import { keyboardAvoidingBehavior } from '../forms/values';
import { AddressSearchField } from './AddressSearchField';
import { BirthDateField } from '../forms/demographics';
import { DateTextField } from '../../design/pickers';
import { MEMBER_BOOK_COLORS, memberClassLabel } from './member-book';
import {
  type AdminMemberForm,
  adminMemberFormFromProfile,
  applySearchToAdminAddress,
  adminAddressToSearchValue,
  buildAdminMemberCreateBody,
  buildAdminMemberPatchBody,
  emptyAdminMemberForm,
  isAdminMemberFormDirty,
  validateAdminMemberForm,
  type AdminMemberFieldErrors,
} from './admin-member-form';

type Props = {
  localId: string;
  mode: 'create' | 'edit';
  memberProfileId?: string;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: (profileId: string, name: string) => void;
};

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) {
    if (error.status === 403) return '관리자 권한이 없습니다.';
    return error.message;
  }
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';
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
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function AdminMemberFormPane({ localId, mode, memberProfileId, onDirtyChange, onSaved }: Props) {
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadMessage, setLoadMessage] = useState('');
  const [baseline, setBaseline] = useState<AdminMemberForm | null>(null);
  const [form, setForm] = useState<AdminMemberForm | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AdminMemberFieldErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoadMessage('');
    setStatus('loading');
    setSuccess('');
    try {
      if (mode === 'create') {
        const empty = emptyAdminMemberForm();
        setBaseline(empty);
        setForm(empty);
        setStatus('ready');
        return;
      }
      if (!memberProfileId) {
        setLoadMessage('회원을 찾을 수 없습니다.');
        setStatus('error');
        return;
      }
      const profile = await api.getLocalMemberProfile(localId, memberProfileId);
      const mapped = adminMemberFormFromProfile(profile);
      setBaseline(mapped);
      setForm(mapped);
      setStatus('ready');
    } catch (error) {
      setLoadMessage(offlineMessage(error));
      setStatus('error');
    }
  }, [localId, memberProfileId, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!baseline || !form) return false;
    return isAdminMemberFormDirty(baseline, form);
  }, [baseline, form]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const patchForm = (patch: Partial<AdminMemberForm>) => {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
    setFieldErrors({});
    setFormError('');
    setSuccess('');
  };

  const save = async () => {
    if (!form || !baseline) return;
    const errors = validateAdminMemberForm(form);
    if (errors) {
      setFieldErrors(errors);
      setFormError('입력값을 확인해 주세요.');
      return;
    }
    setSaving(true);
    setFormError('');
    setFieldErrors({});
    try {
      if (mode === 'create') {
        const body = buildAdminMemberCreateBody(form);
        const result = await api.adminCreateMemberProfile(localId, body);
        setSuccess(`「${result.profile.name}」 회원을 등록했습니다.`);
        const empty = emptyAdminMemberForm();
        setBaseline(empty);
        setForm(empty);
        onSaved?.(result.profile.id, result.profile.name);
        return;
      }
      if (!memberProfileId) return;
      const patchBody = buildAdminMemberPatchBody(baseline, form);
      if (!patchBody) {
        setFormError('변경된 항목이 없습니다.');
        return;
      }
      await api.adminPatchMemberProfile(localId, memberProfileId, patchBody);
      setSuccess('회원 정보를 저장했습니다.');
      setBaseline(form);
      onSaved?.(memberProfileId, form.name.trim());
    } catch (error) {
      if (error instanceof ApiError && error.code === 'MEMBER_NUMBER_DUPLICATE') {
        setFieldErrors({ memberNumber: error.message });
      }
      setFormError(offlineMessage(error));
    } finally {
      setSaving(false);
    }
  };

  if (status === 'loading' && !form) return <LoadingState />;
  if (status === 'error' && !form) {
    return <ErrorState message={loadMessage} onRetry={() => void load()} />;
  }
  if (!form) return <ErrorState message="폼을 불러오지 못했습니다." onRetry={() => void load()} />;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={keyboardAvoidingBehavior(Platform.OS)}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 48 : 0}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + theme.space[16] }]}
        keyboardShouldPersistTaps="handled"
      >
        {formError ? <Notice>{formError}</Notice> : null}
        {success ? <Text style={styles.success}>{success}</Text> : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>기본 정보</Text>
          <TextField
            label="이름 (필수)"
            value={form.name}
            onChangeText={(name) => patchForm({ name })}
            error={fieldErrors.name}
            maxLength={100}
          />
          <TextField
            label="회원번호"
            value={form.memberNumber}
            onChangeText={(memberNumber) => patchForm({ memberNumber })}
            error={fieldErrors.memberNumber}
            maxLength={50}
          />
          <TextField
            label="휴대폰"
            value={form.phone}
            onChangeText={(phone) => patchForm({ phone })}
            error={fieldErrors.phone}
            keyboardType="phone-pad"
            maxLength={30}
          />
          <BirthDateField value={form.birthDate} onChange={(birthDate) => patchForm({ birthDate })} />
          {fieldErrors.birthDate ? <Text style={{ color: theme.colors.status.error, fontSize: 13 }}>{fieldErrors.birthDate}</Text> : null}
          <DateTextField label="입회일 (선택)" optional value={form.joinedAt} onChange={(joinedAt) => patchForm({ joinedAt })} />
          {fieldErrors.joinedAt ? <Text style={{ color: theme.colors.status.error, fontSize: 13 }}>{fieldErrors.joinedAt}</Text> : null}
          {mode === 'edit' ? (
            <Text style={styles.helperText}>
              입회일은 변경할 때만 입력하세요(비워 두면 기존 값 유지, 삭제는 지원하지 않음)
            </Text>
          ) : null}
          <Text style={styles.subLabel}>구분</Text>
          <View style={styles.chipRow}>
            {(['YB', 'OB'] as const).map((id) => (
              <Chip
                key={id}
                label={memberClassLabel(id) ?? id}
                selected={form.memberClass === id}
                onPress={() => {
                  const isSelected = form.memberClass === id;
                  if (mode === 'edit' && isSelected && baseline?.memberClass === id) return;
                  patchForm({ memberClass: isSelected ? null : id });
                }}
              />
            ))}
          </View>
          <TextField
            label="직책"
            value={form.position}
            onChangeText={(position) => patchForm({ position })}
            error={fieldErrors.position}
            maxLength={120}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>회사 (선택)</Text>
          <TextField
            label="회사명"
            value={form.company.companyName}
            onChangeText={(companyName) =>
              patchForm({ company: { ...form.company, companyName } })
            }
            error={fieldErrors.company}
            maxLength={200}
          />
          {mode === 'edit' &&
          baseline?.company.companyName.trim() &&
          !form.company.companyName.trim() ? (
            <Text style={styles.helperText}>
              회사 삭제는 지원하지 않습니다. 이름을 비우면 변경되지 않습니다.
            </Text>
          ) : null}
          <TextField
            label="직위"
            value={form.company.position}
            onChangeText={(position) => patchForm({ company: { ...form.company, position } })}
            maxLength={120}
          />
          <TextField
            label="업종"
            value={form.company.industry}
            onChangeText={(industry) => patchForm({ company: { ...form.company, industry } })}
            maxLength={120}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>자택 주소 (선택)</Text>
          {fieldErrors.homeAddress ? <Text style={styles.fieldError}>{fieldErrors.homeAddress}</Text> : null}
          <AddressSearchField
            label="자택"
            value={adminAddressToSearchValue(form.homeAddress)}
            onChange={(next) => patchForm({ homeAddress: applySearchToAdminAddress(form.homeAddress, next) })}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>직장 주소 (선택)</Text>
          {fieldErrors.workAddress ? <Text style={styles.fieldError}>{fieldErrors.workAddress}</Text> : null}
          <AddressSearchField
            label="직장"
            value={adminAddressToSearchValue(form.workAddress)}
            onChange={(next) => patchForm({ workAddress: applySearchToAdminAddress(form.workAddress, next) })}
          />
        </View>

        <Button
          label={mode === 'create' ? '회원 등록' : '변경 사항 저장'}
          loading={saving}
          onPress={() => void save()}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: {
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingTop: theme.space[12],
    gap: theme.space[12],
  },
  section: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: theme.space[12],
    gap: theme.space[8],
  },
  sectionTitle: {
    color: MEMBER_BOOK_COLORS.navy,
    fontSize: 15,
    fontWeight: '700',
    borderLeftWidth: 3,
    borderLeftColor: MEMBER_BOOK_COLORS.gold,
    paddingLeft: theme.space[8],
  },
  subLabel: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[8] },
  chip: {
    paddingHorizontal: theme.space[12],
    paddingVertical: theme.space[8],
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: MEMBER_BOOK_COLORS.light,
    flexShrink: 1,
  },
  chipSelected: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: '#e8edf5' },
  chipLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14 },
  chipLabelSelected: { color: MEMBER_BOOK_COLORS.navy, fontWeight: '700' },
  success: { color: theme.colors.status.success, fontSize: 14 },
  fieldError: { color: theme.colors.status.error, fontSize: 13 },
  helperText: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12, lineHeight: 18 },
});