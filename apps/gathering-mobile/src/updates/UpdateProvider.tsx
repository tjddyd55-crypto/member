import * as Updates from 'expo-updates';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Text, View } from 'react-native';
import { Button } from '../design/ui';

const Check = createContext<() => void>(() => {});
export const useUpdateCheck = () => useContext(Check);

export function UpdateProvider({ children }: { children: ReactNode }) {
  if (Platform.OS === 'web' || !Updates.isEnabled) return <>{children}</>;
  return <NativeUpdates>{children}</NativeUpdates>;
}

type Stage = 'idle' | 'checking' | 'offer' | 'applying';

function NativeUpdates({ children }: { children: ReactNode }) {
  const state = Updates.useUpdates();
  const [stage, setStage] = useState<Stage>('idle');
  const dismissed = useRef(false);
  const busy = useRef(false);

  function fail() {
    busy.current = false;
    setStage('idle');
    dismissed.current = true;
    Alert.alert('업데이트를 완료하지 못했습니다', '내 정보 및 설정에서 다시 시도해 주세요.');
  }

  // ON_LOAD already checks and downloads on cold start. Join it without a second fetch.
  useEffect(() => {
    if (stage === 'idle' && !dismissed.current && (state.isDownloading || state.isUpdatePending)) {
      setStage('offer');
    }
    if (stage === 'applying' && !busy.current && !state.isDownloading) {
      if (state.isUpdatePending) {
        busy.current = true;
        void Updates.reloadAsync().catch(fail);
      } else if (state.downloadError) {
        fail();
      }
    }
  }, [stage, state.isDownloading, state.isUpdatePending, state.downloadError]);

  async function check() {
    if (busy.current || stage !== 'idle') return;
    if (state.isUpdatePending || state.isDownloading) {
      setStage('offer');
      return;
    }
    if (state.isChecking) {
      Alert.alert('업데이트 확인 중입니다', '잠시 후 다시 시도해 주세요.');
      return;
    }
    busy.current = true;
    setStage('checking');
    try {
      const result = await Updates.checkForUpdateAsync();
      busy.current = false;
      if (result.isAvailable || result.isRollBackToEmbedded) {
        setStage('offer');
      } else {
        setStage('idle');
        Alert.alert('현재 최신 버전입니다');
      }
    } catch {
      fail();
    }
  }

  async function apply() {
    if (busy.current || stage !== 'offer') return;
    setStage('applying');
    if (state.isDownloading) return;
    busy.current = true;
    try {
      if (!state.isUpdatePending) {
        const result = await Updates.fetchUpdateAsync();
        if (!result.isNew && !result.isRollBackToEmbedded) {
          fail();
          return;
        }
      }
      await Updates.reloadAsync();
    } catch {
      fail();
    }
  }

  function later() {
    if (stage !== 'offer' || busy.current) return;
    dismissed.current = true;
    setStage('idle');
  }

  const progress = state.downloadProgress;
  return (
    <Check.Provider value={() => void check()}>
      {children}
      <Modal transparent visible={stage !== 'idle'} onRequestClose={later}>
        <View style={{ flex: 1, backgroundColor: '#0006', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: 'white', borderRadius: 20, padding: 16, gap: 14 }}>
            <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '700', color: '#19385f' }}>
              {stage === 'offer' ? '새로운 업데이트가 있습니다' :
                stage === 'checking' ? '업데이트 확인 중' :
                state.isUpdatePending ? '앱을 다시 시작합니다' : '업데이트 다운로드 중'}
            </Text>
            {state.isDownloading && typeof progress === 'number' && (
              <Text accessibilityLiveRegion="polite">다운로드 {Math.round(progress * 100)}%</Text>
            )}
            {stage === 'offer' ? (
              <>
                <Text>지금 적용하면 앱이 다시 시작됩니다. 저장하지 않은 내용은 사라질 수 있습니다.</Text>
                <Button label="지금 업데이트" onPress={() => void apply()} />
                <Button label="나중에" variant="text" onPress={later} />
              </>
            ) : <ActivityIndicator color="#19385f" />}
          </View>
        </View>
      </Modal>
    </Check.Provider>
  );
}

export function UpdateButton() {
  const check = useUpdateCheck();
  if (Platform.OS === 'web' || !Updates.isEnabled) return null;
  return <Button label="앱 업데이트 확인" variant="text" onPress={check} />;
}
