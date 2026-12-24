import { SHOW_INVITATIONS } from '../../../../../src/features/invitations/visibility';
import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import type { GatheringEventView } from '@member/contracts';
import { hasEventEnded } from '@member/gathering-domain';
import {
  Linking,
  Platform,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { api, ApiError } from '../../../../../src/api/client';
import { EventInvitationRsvpPane } from '../../../../../src/features/invitations/EventInvitationRsvpPane';
import { DocumentsPane } from '../../../../../src/features/documents/DocumentsPane';
import { EventFinancePane } from '../../../../../src/features/finance/FinancePanes';
import { MediaPane } from '../../../../../src/features/media/MediaPane';
import { AddressField, DateTimeField } from '../../../../../src/design/pickers';
import { useToast } from '../../../../../src/design/toast';
import {
  Body,
  Button,
  ErrorState,
  LoadingState,
  Screen,
  TextField,
} from '../../../../../src/design/ui';
import { UploadLinkPanel } from '../../../../../src/features/media/UploadLinkPanel';
import { eventStartsAt } from '../../../../../src/features/forms/values';
import {
  ATTENDANCE_OPTIONS,
  EVENT_TABS,
  attendanceSummary,
  eventActions,
  eventCopyAddress,
  eventLocation,
  eventMapQuery,
  eventMapUrls,
  eventTabLabelSize,
  initialEventTab,
  parseEventAddress,
  splitEventLocation,
  type EventTab,
} from '../../../../../src/features/events/detail';
import { theme } from '../../../../../src/theme';
import { groupHomeHref } from '../../../../../src/features/group/app-menu';

export default function EventDetailScreen() {
  const params = useLocalSearchParams<{ groupId: string; eventId: string; tab?: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const eventId = typeof params.eventId === 'string' ? params.eventId : '';
  // Reset all local drafts, uploads and tabs when another event opens in this route.
  return (
    <EventDetail
      key={`${groupId}/${eventId}`}
      groupId={groupId}
      eventId={eventId}
      initialTab={initialEventTab(params.tab)}
    />
  );
}

function EventDetail({
  groupId,
  eventId,
  initialTab,
}: {
  groupId: string;
  eventId: string;
  initialTab: EventTab;
}) {
  const { width, fontScale } = useWindowDimensions();
  const showToast = useToast();
  const tabLabelSize = eventTabLabelSize(Math.max(328, width - 2 * theme.layout.horizontalGutter), fontScale);
  const [tab, setTab] = useState(initialTab);
  const [visited, setVisited] = useState<EventTab[]>([initialTab]);
  const [event, setEvent] = useState<GatheringEventView | null>(null);
  const ended = event && (event.ended ?? hasEventEnded(event));
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const attendancePending = useRef(false);
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [place, setPlace] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => new Date());
  const [time, setTime] = useState(() => new Date());
  const [actions, setActions] = useState(() => eventActions([]));

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const [next, group] = await Promise.all([api.event(groupId, eventId), api.group(groupId)]);
      setEvent(next);
      setActions(eventActions(group.permissions));
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '행사를 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [eventId, groupId]);
  useEffect(() => {
    void load();
  }, [load]);

  function selectTab(id: EventTab) {
    setTab(id);
    setMessage('');
    setVisited((current) => (current.includes(id) ? current : [...current, id]));
  }

  const edit = () => {
    if (!event) return;
    const location = splitEventLocation(event.place);
    setTitle(event.title);
    setPlace(location.place);
    setAddress(location.address);
    setDescription(event.description ?? '');
    setDate(new Date(event.startsAt));
    setTime(new Date(event.startsAt));
    setFormError('');
    setEditing(true);
  };
  const attend = async (next: (typeof ATTENDANCE_OPTIONS)[number]['status']) => {
    if (attendancePending.current) return;
    attendancePending.current = true;
    setSavingAttendance(true);
    setMessage('');
    try {
      setEvent(await api.setAttendance(groupId, eventId, next));
      setMessage('참석 여부를 저장했습니다.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.code === 'EVENT_ENDED') {
        showToast(error.message);
        await load();
      } else {
        setMessage(error instanceof Error ? error.message : '참석 여부를 저장하지 못했습니다.');
      }
    } finally {
      attendancePending.current = false;
      setSavingAttendance(false);
    }
  };
  const save = async (cancel = false) => {
    if (saving) return;
    setFormError('');
    const startsAt = eventStartsAt(date, time);
    const location = eventLocation(place, address);
    if (!cancel) {
      if (!title.trim() || title.trim().length > 80) {
        setFormError('행사명은 1~80자로 입력해 주세요.');
        return;
      }
      if (!startsAt) {
        setFormError('날짜와 시간을 다시 고르세요.');
        return;
      }
      if (location.length > 120) {
        setFormError('장소와 상세 주소는 합쳐서 120자까지 입력할 수 있습니다.');
        return;
      }
    }
    setSaving(true);
    try {
      const updated = await api.updateEvent(
        groupId,
        eventId,
        cancel
          ? { status: 'CANCELLED' }
          : {
              title: title.trim(),
              startsAt: startsAt!,
              place: location,
              description: description.trim(),
            },
      );
      setEvent(updated);
      setEditing(false);
      setMessage(cancel ? '행사를 취소했습니다.' : '행사를 수정했습니다.');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '행사를 바꾸지 못했습니다.');
    } finally {
      setSaving(false);
    }
  };
  const copyAddress = async (value: string | null) => {
    try {
      const copied = await Clipboard.setStringAsync(eventCopyAddress(value));
      showToast(copied ? '주소를 복사했어요' : '주소를 복사하지 못했어요');
    } catch {
      showToast('주소를 복사하지 못했어요');
    }
  };
  const openMap = async (value: string | null) => {
    const [appUrl, webUrl] = eventMapUrls(eventMapQuery(value));
    try {
      // react-native-web resolves openURL for unknown schemes, so the fallback would never run there.
      await Linking.openURL(Platform.OS === 'web' ? webUrl : appUrl);
    } catch {
      try {
        await Linking.openURL(webUrl);
      } catch {
        showToast('지도를 열지 못했습니다.');
      }
    }
  };
  const location = parseEventAddress(event?.place ?? null);
  const header =
    status === 'ready' && event ? (
      <>
        <View style={styles.heading}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            style={styles.back}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace(groupHomeHref(groupId, `/groups/${groupId}/events/${eventId}`))
            }
          >
            <Text style={styles.backLabel}>←</Text>
          </Pressable>
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.headerTitle}>
            {event.title}
          </Text>
          {actions.edit && event.status === 'SCHEDULED' ? (
            <Pressable accessibilityRole="button" style={styles.edit} onPress={edit}>
              <Text style={styles.editLabel}>수정</Text>
            </Pressable>
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>

        <View style={styles.tabStrip}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabs}
          >
            {EVENT_TABS.map(([id, label]) => (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === id }}
                style={[styles.tab, tab === id && styles.selectedTab]}
                onPress={() => selectTab(id)}
              >
                <Text
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  maxFontSizeMultiplier={1.3}
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    { fontSize: tabLabelSize },
                    tab === id && styles.selectedLabel,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </>
    ) : undefined;
  return (
    <Screen header={header} scrollKey={tab}>
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
      {status === 'ready' && event ? (
        <View style={styles.content}>
          {message ? (
            <Text accessibilityLiveRegion="polite" style={styles.feedback}>
              {message}
            </Text>
          ) : null}
          <View style={[styles.stack, tab !== 'info' && styles.hidden]}>
            <Text accessibilityRole="header" style={styles.title}>
              {event.title}
            </Text>
            <View style={styles.dateRow}>
              <Text accessible={false} accessibilityElementsHidden importantForAccessibility="no">
                📅
              </Text>
              <Text style={styles.date} maxFontSizeMultiplier={1.4}>
                {new Date(event.startsAt).toLocaleString('ko-KR', {
                  timeZone: 'Asia/Seoul',
                  year: 'numeric',
                  month: 'numeric',
                  day: 'numeric',
                  weekday: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>

            {location.placeName || location.full ? (
              <View>
                {location.placeName && location.full ? (
                  <Text style={styles.place}>{location.placeName}</Text>
                ) : null}
                <View style={styles.addressRow}>
                  <Text style={[styles.address, !location.full && styles.place]}>
                    {location.full || location.placeName}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="주소 복사"
                    style={styles.copy}
                    onPress={() => void copyAddress(event.place)}
                  >
                    <Text style={styles.editLabel}>복사</Text>
                  </Pressable>
                </View>
                <Button
                  label="지도 열기"
                  variant="text"
                  onPress={() => void openMap(event.place)}
                />
              </View>
            ) : null}
            {event.status === 'CANCELLED' ? <Body>취소된 행사</Body> : null}
            {event.description ? <Body>{event.description}</Body> : null}
            {event.status === 'SCHEDULED' && ended ? (
              <>
                <Text style={styles.endedLabel}>종료된 일정 · 참석 응답 마감</Text>
                <Button label="사진·영상 올리기" variant="secondary" onPress={() => selectTab('media')} />
              </>
            ) : null}
            <Body>{attendanceSummary(event.counts)}</Body>
            {SHOW_INVITATIONS && actions.invitations ? (
              <EventInvitationRsvpPane groupId={groupId} eventId={eventId} appCounts={event.counts} />
            ) : null}
            {SHOW_INVITATIONS && actions.invitations ? (
              <Button
                label="초대장"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/(app)/groups/[groupId]/invitations',
                    params: { groupId, eventId },
                  })
                }
              />
            ) : null}
            {event.status === 'SCHEDULED' && !ended ? (
              <View style={styles.attendance}>
                {ATTENDANCE_OPTIONS.map((item) => (
                  <Pressable
                    key={item.status}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: event.myAttendance === item.status,
                      disabled: savingAttendance,
                    }}
                    disabled={savingAttendance}
                    style={[
                      styles.attendanceButton,
                      event.myAttendance === item.status && styles.attendanceSelected,
                    ]}
                    onPress={() => void attend(item.status)}
                  >
                    <Text
                      style={[
                        styles.attendanceLabel,
                        event.myAttendance === item.status && styles.attendanceSelectedLabel,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          {visited.includes('media') ? (
            <View style={tab !== 'media' && styles.hidden}>
              <MediaPane
                contentInset={12}
                eventId={eventId}
                groupId={groupId}
                active={tab === 'media'}
                uploadLinks={
                  actions.uploadLink ? (
                    <UploadLinkPanel groupId={groupId} eventId={eventId} />
                  ) : undefined
                }
              />
            </View>
          ) : null}
          {visited.includes('documents') ? (
            <View style={tab !== 'documents' && styles.hidden}>
              <DocumentsPane groupId={groupId} eventId={eventId} active={tab === 'documents'} />
            </View>
          ) : null}
          {visited.includes('finance') ? (
            <View style={tab !== 'finance' && styles.hidden}>
              <EventFinancePane
                startsAt={event.startsAt}
                canAttach={actions.receipt}
                canWrite={actions.finance}
                eventId={eventId}
                groupId={groupId}
                active={tab === 'finance'}
              />
            </View>
          ) : null}
          {actions.edit && editing ? (
            <Modal
              visible
              animationType="slide"
              onRequestClose={() => {
                if (!saving) setEditing(false);
              }}
          >
              <Screen modal>
                <Text style={styles.modalTitle}>행사 수정</Text>
                <TextField label="행사명" value={title} onChangeText={setTitle} maxLength={80} />
                <DateTimeField label="행사 날짜" mode="date" value={date} onChange={setDate} />
                <DateTimeField label="시작 시간" mode="time" value={time} onChange={setTime} />
                <TextField label="장소" value={place} onChangeText={setPlace} />
                <AddressField label="상세 주소" value={address} onChange={setAddress} />
                <TextField
                  label="설명"
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  maxLength={2000}
                />
                {formError ? <Body>{formError}</Body> : null}
                <Button label="변경 저장" loading={saving} onPress={() => void save()} />
                <Button
                  label="행사 취소"
                  disabled={saving}
                  variant="secondary"
                  onPress={() => void save(true)}
                />
                <Button
                  label="닫기"
                  disabled={saving}
                  variant="text"
                  onPress={() => setEditing(false)}
                />
              </Screen>
            </Modal>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}
const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerTitle: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.text.primary,
  },
  title: {
    flex: 1,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    color: theme.colors.text.primary,
  },
  dateRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  date: {
    flex: 1,
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '700',
    color: theme.colors.text.primary,
  },
  back: { width: 44, minHeight: 44, justifyContent: 'center' },
  backLabel: { fontSize: 22, color: theme.colors.text.secondary },
  edit: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  editLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.primary.default },
  // 종이 인덱스 탭: 탭 뒤 배경은 위 헤더와 같은 흰색으로 두어 각 탭의 둥근 윗모서리가 또렷하게 보이게 하고,
  // 탭 사이를 간격(6)으로 띄운 뒤 탭 줄 아래 1px 선을 전체 폭으로 이어서 긋는다.
  // 선택된 탭은 흰색으로 그 선을 덮어 아래 본문 흰 면과 하나로 이어진다.
  tabStrip: {
    backgroundColor: '#FFFFFF',
    paddingTop: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  tabs: { flexGrow: 1, flexDirection: 'row', gap: 6, alignItems: 'flex-end' },
  tab: {
    flex: 1,
    minWidth: 80,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: '#CBD5E1',
    backgroundColor: '#EDF2F7',
  },
  tabLabel: { fontSize: 14, fontWeight: '600', color: '#64748B' },
  selectedLabel: { color: '#0F172A', fontWeight: '700' },
  selectedTab: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderBottomWidth: 0,
    marginBottom: -1,
    zIndex: 2,
  },
  // 인덱스 탭 아래 흰 본문: 상단 여백 20을 두어 내용이 탭 줄에 붙지 않고 인덱스 페이지 안에 놓이게 한다.
  content: {
    paddingTop: 20,
    paddingBottom: 12,
    marginTop: -theme.layout.horizontalGutter,
    gap: 12,
  },
  place: {
    ...theme.typography.body,
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text.primary,
  },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  address: { ...theme.typography.body, flex: 1, color: theme.colors.text.secondary },
  copy: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  stack: { gap: 12 },
  hidden: { display: 'none' },
  feedback: { fontSize: 14, color: theme.colors.text.primary },
  endedLabel: { fontSize: 13, fontWeight: '600', color: theme.colors.text.secondary },
  attendance: { flexDirection: 'row', gap: 4 },
  attendanceButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: 8,
    backgroundColor: theme.colors.bg.default,
  },
  attendanceSelected: {
    backgroundColor: theme.colors.text.primary,
    borderColor: theme.colors.text.primary,
  },
  attendanceLabel: { fontSize: 15, color: theme.colors.text.primary },
  attendanceSelectedLabel: { color: theme.colors.text.onPrimary, fontWeight: '700' },
  modalTitle: { ...theme.typography.sectionTitle, color: theme.colors.text.primary },
});
