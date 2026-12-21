import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Linking, Modal, Platform, Pressable, StyleSheet, Text, type TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { WebView } from 'react-native-webview';
import { theme } from '../theme';
import {
  POSTCODE_BASE_URL,
  postcodePage,
  composeAddress,
  dateFromDateInput,
  dateInputValue,
  formatKoreanDate,
  formatKoreanTime,
  parsePostcodeMessage,
  timeFromTimeInput,
  timeInputValue,
} from '../features/forms/values';
import { Button, TextField } from './ui';

export function DateTimeField({
  label,
  mode,
  value,
  onChange,
}: {
  label: string;
  mode: 'date' | 'time';
  value: Date;
  onChange: (next: Date) => void;
}) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const shown = mode === 'date' ? formatKoreanDate(value) : formatKoreanTime(value);
  const change = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (event.type === 'dismissed') {
      setOpen(false);
      return;
    }
    if (selected) onChange(selected);
  };
  const webValue = mode === 'date' ? dateInputValue(value) : timeInputValue(value);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {Platform.OS === 'web' ? (
        createElement('input', {
          type: mode === 'date' ? 'date' : 'time',
          value: webValue,
          'aria-label': label,
          onChange: (event: { target: { value: string } }) => {
            const next =
              mode === 'date' ? dateFromDateInput(event.target.value, value) : timeFromTimeInput(event.target.value, value);
            if (next) onChange(next);
          },
          style: webInputStyle,
        })
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.input}>
          <Text style={styles.value}>{shown}</Text>
        </Pressable>
      )}
      {open && Platform.OS === 'android' ? (
        <DateTimePicker locale="ko-KR" value={value} mode={mode} display="default" onChange={change} />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Modal transparent visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
          <View style={styles.sheetBackdrop}>
            <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.sheetDismiss} onPress={() => setOpen(false)} />
            <View style={[styles.sheet, { paddingBottom: theme.space[16] + insets.bottom, paddingLeft: theme.layout.horizontalGutter + insets.left, paddingRight: theme.layout.horizontalGutter + insets.right }]}>
              <DateTimePicker value={value} mode={mode} display="spinner" locale="ko-KR" onChange={change} />
              <Button label="완료" variant="secondary" onPress={() => setOpen(false)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

export function AddressField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [search, setSearch] = useState<{ query: string; html: string; baseUrl: string } | null>(null);
  const [notice, setNotice] = useState('');
  const failed = () => setNotice('주소 검색에 연결하지 못했습니다. 다시 검색하거나 주소를 직접 입력해 주세요.');
  const submit = () => {
    const query = keyword.trim();
    if (query.length < 2) {
      setNotice('도로명이나 건물명을 두 글자 이상 입력해 주세요.');
      return;
    }
    Keyboard.dismiss();
    setNotice('');
    setSearch({ query, html: postcodePage(query), baseUrl: POSTCODE_BASE_URL });
  };

  const [road, setRoad] = useState(value);
  const [detail, setDetail] = useState('');
  const [open, setOpen] = useState(false);
  const composed = composeAddress(road, detail);
  const detailRef = useRef<TextInput>(null);
  const pendingFocus = useRef(false);

  const focusDetail = useCallback(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    detailRef.current?.focus();
  }, []);

  useEffect(() => {
    if (open || !pendingFocus.current || Platform.OS === 'ios') return;
    // Android has no Modal onDismiss callback, so wait for its slide transition.
    const timer = setTimeout(focusDetail, Platform.OS === 'android' ? 350 : 50);
    return () => clearTimeout(timer);
  }, [open, focusDetail]);


  useEffect(() => {
    if (value !== composed) {
      setRoad(value);
      setDetail('');
    }
  }, [composed, value]);

  const apply = (nextRoad: string, nextDetail: string) => {
    setRoad(nextRoad);
    setDetail(nextDetail);
    onChange(composeAddress(nextRoad, nextDetail));
  };

  const selectAddress = (address: string) => {
    apply(address, detail);
    pendingFocus.current = true;
    setOpen(false);
  };


  return (
    <View style={styles.field}>
      <TextField
        label={label}
        value={road}
        placeholder="주소 직접 입력 또는 아래에서 검색"
        onChangeText={(next) => apply(next, detail)}
      />
      <Button label="주소 검색" variant="secondary" onPress={() => {
        pendingFocus.current = false;
        setKeyword('');
        setSearch(null);
        setNotice('');
        setOpen(true);
      }} />
      <TextField
        ref={detailRef}
        label="상세 주소 (선택)"
        value={detail}
        onChangeText={(next) => apply(road, next)}
        placeholder="동, 호수"
      />
      <Modal
        animationType="slide"
        visible={open}
        onDismiss={focusDetail}
        onRequestClose={() => setOpen(false)}
      >
        <SafeAreaView style={styles.modal}>
          <Button label="닫기" variant="text" onPress={() => setOpen(false)} />
          {notice ? <Text accessibilityLiveRegion="polite" style={styles.value}>{notice}</Text> : null}
          {!search ? (
            <View style={styles.field}>
              <TextField label="도로명, 지번 또는 건물명" placeholder="예) 세종대로 110"
                value={keyword} onChangeText={setKeyword} autoFocus returnKeyType="search"
                onSubmitEditing={submit} maxLength={100} />
              <Button label="검색" onPress={submit} />
              <Button label="입력한 주소 그대로 사용" variant="secondary" disabled={!keyword.trim()}
                onPress={() => selectAddress(keyword.trim())} />
            </View>
          ) : (
            <>
              <Button label="다시 검색 · 직접 입력" variant="secondary" onPress={() => {
                setSearch(null);
                setNotice('');
              }} />
              {Platform.OS === 'web' ? (
                <WebPostcode query={search.query} onSelect={selectAddress} onFailure={failed} />
              ) : (
                <WebView
                  source={{ html: search.html, baseUrl: search.baseUrl }}
                  onError={failed}
                  nestedScrollEnabled
                  javaScriptEnabled
                  domStorageEnabled
                  originWhitelist={['*']}
                  setSupportMultipleWindows={false}
                  onShouldStartLoadWithRequest={({ url, isTopFrame, navigationType }) => {
                    if (url === 'about:blank') return true;
                    try {
                      const { origin, protocol } = new URL(url);
                      if (origin === POSTCODE_BASE_URL || origin === 'https://postcode.map.daum.net' || origin === 'https://t1.kakaocdn.net') return true;
                      if (
                        (isTopFrame || navigationType === 'click') &&
                        (protocol === 'http:' || protocol === 'https:')
                      ) {
                        void Linking.openURL(url).catch(() => undefined);
                      }
                    } catch {
                      return false;
                    }
                    return false;
                  }}
                  onMessage={(event) => {
                    const raw = event.nativeEvent.data;
                    if (raw === 'failed') return failed();
                    if (raw === 'empty') return setNotice('검색 결과가 없습니다. 도로명과 건물번호로 다시 검색해 주세요.');
                    if (raw === 'results') return setNotice('');
                    const address = parsePostcodeMessage(raw);
                    if (address) selectAddress(address);
                  }}
                />
              )}
            </>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

type PostcodeConstructor = new (options: {
  oncomplete: (data: { zonecode: string; roadAddress: string; jibunAddress: string }) => void;
  banner: boolean;
  useBannerLink: boolean;
  width: string;
  height: string;
}) => { embed: (container: HTMLDivElement, options: { q: string; autoClose: boolean }) => void };

function WebPostcode({ query, onSelect, onFailure }: { query: string; onFailure: () => void; onSelect: (road: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  const failureRef = useRef(onFailure);

  useEffect(() => {
    onSelectRef.current = onSelect;
    failureRef.current = onFailure;
  }, [onSelect, onFailure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const browser = window as Window & {
      kakao?: { Postcode?: PostcodeConstructor };
      daum?: { Postcode?: PostcodeConstructor };
    };
    const getPostcode = () => browser.kakao?.Postcode ?? browser.daum?.Postcode;
    let active = true;
    const embed = () => {
      const Postcode = getPostcode();
      if (!active || containerRef.current !== container) return;
      if (!Postcode) return failureRef.current();

      new Postcode({
        oncomplete: ({ zonecode, roadAddress, jibunAddress }) => {
          if (!active || containerRef.current !== container) return;
          const address = parsePostcodeMessage(JSON.stringify({ zonecode, roadAddress, jibunAddress }));
          if (address) onSelectRef.current(address);
        },
        banner: false,
        useBannerLink: false,
        width: '100%',
        height: '100%',
      }).embed(container, { q: query, autoClose: false });
    };

    let script: HTMLScriptElement | undefined;
    if (getPostcode()) {
      embed();
    } else {
      script = document.createElement('script');
      script.src = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
      script.async = true;
      script.onerror = () => { if (active) failureRef.current(); };
      script.addEventListener('load', embed);
      document.head.appendChild(script);
    }

    return () => {
      active = false;
      script?.removeEventListener('load', embed);
      script?.remove();
      container.replaceChildren();
    };
  }, [query]);

  return createElement('div', {
    role: 'region',
    'aria-label': '주소 검색',
    ref: containerRef,
    style: { width: '100%', height: '100%', flex: 1, minHeight: 0 },
  });
}

const styles = StyleSheet.create({
  field: { gap: theme.space[8] },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clear: { ...theme.typography.bodySmall, color: theme.colors.text.secondary, textDecorationLine: 'underline' },
  pickRow: { flexDirection: 'row', gap: theme.space[8] },
  pickDate: { flex: 1, minWidth: 0 },
  pickTime: { minWidth: 104, alignItems: 'center' },
  placeholder: { color: theme.colors.text.secondary },
  label: { ...theme.typography.bodySmall, color: theme.colors.text.primary, fontWeight: '500' },
  input: {
    minHeight: theme.layout.inputMinHeight,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[12],
    paddingHorizontal: theme.layout.horizontalGutter,
    justifyContent: 'center',
    backgroundColor: theme.colors.bg.default,
  },
  value: { ...theme.typography.body, color: theme.colors.text.primary },
  modal: { flex: 1, backgroundColor: theme.colors.bg.default, padding: theme.layout.horizontalGutter },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheetDismiss: { flex: 1 },
  sheet: {
    gap: theme.space[12],
    padding: theme.layout.horizontalGutter,
    backgroundColor: theme.colors.bg.default,
    borderTopLeftRadius: theme.radius[12],
    borderTopRightRadius: theme.radius[12],
  },
});

const webInputStyle = {
  minHeight: theme.layout.inputMinHeight,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: theme.colors.border.default,
  borderRadius: theme.radius[12],
  paddingLeft: theme.layout.horizontalGutter,
  paddingRight: theme.layout.horizontalGutter,
  fontSize: 16,
  color: theme.colors.text.primary,
  backgroundColor: theme.colors.bg.default,
};

function parseDateText(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0), 0, 0);
  if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
  return d;
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

/**
 * 문자열 값('YYYY-MM-DD' 또는 'YYYY-MM-DD HH:mm')을 그대로 유지하면서 달력·시간 선택으로 고르는 입력.
 * mode='datetime'이면 날짜와 시간을 각각 고른다. optional이면 '지우기'로 빈 값으로 되돌릴 수 있다.
 */
export function DateTextField({
  label,
  value,
  onChange,
  mode = 'date',
  optional = false,
  placeholder,
  testID,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  mode?: 'date' | 'datetime';
  optional?: boolean;
  placeholder?: string;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<null | 'date' | 'time'>(null);
  const parsed = parseDateText(value);
  const base = parsed ?? new Date();
  const empty = !value.trim();
  const dateText = parsed
    ? formatKoreanDate(parsed)
    : empty
      ? (placeholder ?? (optional ? '날짜 선택 (선택)' : '날짜 선택'))
      : value;
  const timeText = parsed && mode === 'datetime' && /\d{2}:\d{2}$/.test(value.trim()) ? formatKoreanTime(parsed) : '시간 선택';

  const commit = (next: Date, part: 'date' | 'time') => {
    const merged = new Date(base);
    if (part === 'date') merged.setFullYear(next.getFullYear(), next.getMonth(), next.getDate());
    else merged.setHours(next.getHours(), next.getMinutes(), 0, 0);
    const day = `${merged.getFullYear()}-${pad2(merged.getMonth() + 1)}-${pad2(merged.getDate())}`;
    onChange(mode === 'datetime' ? `${day} ${pad2(merged.getHours())}:${pad2(merged.getMinutes())}` : day);
  };

  const change = (event: DateTimePickerEvent, selected?: Date) => {
    const part = open ?? 'date';
    if (Platform.OS === 'android') setOpen(null);
    if (event.type === 'dismissed' || !selected) return;
    commit(selected, part);
  };

  const webInput = (type: 'date' | 'time') =>
    createElement('input', {
      type,
      'aria-label': type === 'date' ? label : `${label} 시간`,
      value:
        parsed && !(type === 'time' && empty)
          ? type === 'date'
            ? dateInputValue(parsed)
            : timeInputValue(parsed)
          : '',
      onChange: (event: { target: { value: string } }) => {
        const v = event.target.value;
        if (!v) {
          if (optional) onChange('');
          return;
        }
        const next = type === 'date' ? dateFromDateInput(v, base) : timeFromTimeInput(v, base);
        if (next) commit(next, type);
      },
      style: { ...webInputStyle, flex: 1, minWidth: 0 },
    });

  return (
    <View style={styles.field} testID={testID}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {optional && !empty ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${label} 지우기`} onPress={() => onChange('')} hitSlop={8}>
            <Text style={styles.clear}>지우기</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.pickRow}>
        {Platform.OS === 'web' ? (
          webInput('date')
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label} 날짜 선택`}
            onPress={() => setOpen('date')}
            style={[styles.input, styles.pickDate]}
          >
            <Text style={[styles.value, empty && styles.placeholder]} numberOfLines={1}>
              📅 {dateText}
            </Text>
          </Pressable>
        )}
        {mode === 'datetime' ? (
          Platform.OS === 'web' ? (
            webInput('time')
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label} 시간 선택`}
              onPress={() => setOpen('time')}
              style={[styles.input, styles.pickTime]}
            >
              <Text style={[styles.value, empty && styles.placeholder]} numberOfLines={1}>
                {timeText}
              </Text>
            </Pressable>
          )
        ) : null}
      </View>
      {open && Platform.OS === 'android' ? (
        <DateTimePicker locale="ko-KR" value={base} mode={open} display="default" onChange={change} />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Modal transparent visible={open !== null} animationType="slide" onRequestClose={() => setOpen(null)}>
          <View style={styles.sheetBackdrop}>
            <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.sheetDismiss} onPress={() => setOpen(null)} />
            <View
              style={[
                styles.sheet,
                {
                  paddingBottom: theme.space[16] + insets.bottom,
                  paddingLeft: theme.layout.horizontalGutter + insets.left,
                  paddingRight: theme.layout.horizontalGutter + insets.right,
                },
              ]}
            >
              <DateTimePicker value={base} mode={open ?? 'date'} display="spinner" locale="ko-KR" onChange={change} />
              <Button label="완료" variant="secondary" onPress={() => setOpen(null)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
