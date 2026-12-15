import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { GatheringGroupDetail } from '@member/contracts';
import { api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen, Title } from '../../../../src/design/ui';
import { useInvalidatedRefresh } from '../../../../src/state/useInvalidatedRefresh';
import { theme } from '../../../../src/theme';
import { PlanSummary } from '../../../../src/features/group/settings/PlanSummary';
import { BasicSection } from '../../../../src/features/group/settings/BasicSection';
import { MembersSection } from '../../../../src/features/group/settings/MembersSection';
import { OfficersSection } from '../../../../src/features/group/settings/OfficersSection';
import {
  resolveSettingsSection,
  SETTINGS_SECTION_LABELS,
  type SettingsSectionId,
  visibleSettingsSections,
} from '../../../../src/features/group/settings/sections';

export default function GroupSettingsScreen() {
  const params = useLocalSearchParams<{ groupId: string; section?: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const [group, setGroup] = useState<GatheringGroupDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const hasData = useRef(false);

  const load = useCallback(async () => {
    if (!hasData.current) setStatus('loading');
    try {
      setGroup(await api.group(groupId));
      hasData.current = true;
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '모임 설정을 불러오지 못했습니다.');
      if (!hasData.current) setStatus('error');
    }
  }, [groupId]);

  useInvalidatedRefresh(groupId, 'group', load);

  const visible = group ? visibleSettingsSections(group.permissions) : [];
  const sectionParam = typeof params.section === 'string' ? params.section : undefined;
  const active = resolveSettingsSection(sectionParam, visible);

  const selectSection = (id: SettingsSectionId) => {
    if (id === active) return;
    router.setParams({ section: id });
  };

  return (
    <Screen>
      <Title>모임 설정</Title>
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
      {status === 'ready' && visible.length > 0 ? (
        <View style={styles.stack}>
          {visible.length > 1 ? (
            <View style={styles.segmentRow}>
              {visible.map((id) => (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active === id }}
                  onPress={() => selectSection(id)}
                  style={[styles.segment, active === id ? styles.segmentActive : null]}
                >
                  <Text
                    style={[styles.segmentLabel, active === id ? styles.segmentLabelActive : null]}
                    numberOfLines={1}
                  >
                    {SETTINGS_SECTION_LABELS[id]}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {active === 'basic' ? <BasicSection groupId={groupId} /> : null}
          {active === 'officers' ? <OfficersSection groupId={groupId} /> : null}
          {active === 'members' ? <MembersSection groupId={groupId} /> : null}
          <PlanSummary groupId={groupId} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: theme.space[16] },
  segmentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[8] },
  segment: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[8],
    borderRadius: theme.radius[8],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border.default,
    backgroundColor: theme.colors.bg.subtle,
  },
  segmentActive: {
    backgroundColor: theme.colors.primary.default,
    borderColor: theme.colors.primary.default,
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text.primary,
  },
  segmentLabelActive: { color: '#fff' },
});