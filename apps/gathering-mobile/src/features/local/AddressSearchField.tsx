import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Body, Button, KeyboardSheet, TextField } from '../../design/ui';
import { theme } from '../../theme';
import { api, type AddressSearchItem, type AddressSearchResponse } from '../../api/client';

const PAGE_SIZE = 10;

export type AddressFieldValue = {
  postalCode: string;
  roadAddress: string;
  detailAddress: string;
};

type Props = {
  label?: string;
  value: AddressFieldValue;
  onChange: (next: AddressFieldValue) => void;
};

export function AddressSearchField({ label = '주소', value, onChange }: Props) {
  const insets = useSafeAreaInsets();
  const [modalOpen, setModalOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<AddressSearchResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [searchedKeyword, setSearchedKeyword] = useState('');

  const close = useCallback(() => {
    if (busy) return;
    setModalOpen(false);
    setKeyword('');
    setResults(null);
    setError('');
  }, [busy]);

  const runSearch = useCallback(async () => {
    const trimmed = keyword.trim();
    if (trimmed.length < 2) {
      setError('검색어는 2자 이상 입력하세요.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await api.addressSearch(trimmed, 1, PAGE_SIZE);
      setResults(response);
      setPage(1);
      setSearchedKeyword(trimmed);
    } catch (caught: unknown) {
      setResults(null);
      setError(caught instanceof Error ? caught.message : '주소를 검색하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }, [keyword]);

  const loadMore = useCallback(async () => {
    if (!results || busy || !searchedKeyword) return;
    const nextPage = page + 1;
    setBusy(true);
    setError('');
    try {
      const response = await api.addressSearch(searchedKeyword, nextPage, PAGE_SIZE);
      setResults({ ...response, items: [...results.items, ...response.items] });
      setPage(nextPage);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : '주소를 더 불러오지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }, [busy, page, results, searchedKeyword]);

  const hasMore = Boolean(results && results.items.length < results.total && results.items.length >= page * PAGE_SIZE);

  const selectItem = useCallback(
    (item: AddressSearchItem) => {
      onChange({
        ...value,
        postalCode: item.postalCode,
        roadAddress: item.roadAddress,
      });
      close();
    },
    [close, onChange, value],
  );

  return (
    <View style={{ gap: 8 }}>
      {label ? (
        <Text style={{ ...theme.typography.body, fontWeight: '500', color: theme.colors.text.primary }}>{label}</Text>
      ) : null}
      <TextField
        label="우편번호"
        value={value.postalCode}
        editable={false}
        placeholder="주소 검색으로 채웁니다"
      />
      <TextField
        label="도로명 주소"
        value={value.roadAddress}
        editable={false}
        placeholder="주소 검색으로 채웁니다"
      />
      <TextField
        label="상세 주소"
        value={value.detailAddress}
        onChangeText={(detailAddress) => onChange({ ...value, detailAddress })}
        placeholder="동·호수 등을 입력하세요"
      />
      <Button label="주소 검색" onPress={() => setModalOpen(true)} />

      <Modal transparent visible={modalOpen} animationType="slide" onRequestClose={close}>
        <KeyboardSheet>
          <View
            style={{
              backgroundColor: '#fff',
              padding: theme.layout.horizontalGutter,
              paddingLeft: theme.layout.horizontalGutter + insets.left,
              paddingRight: theme.layout.horizontalGutter + insets.right,
              paddingBottom: Math.max(theme.layout.horizontalGutter, insets.bottom),
              gap: 8,
              maxHeight: '90%',
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              marginTop: 'auto',
            }}
          >
            <Text style={{ ...theme.typography.body, fontWeight: '600', color: theme.colors.text.primary }}>
              도로명주소 검색
            </Text>
            <TextField
              label="검색어"
              value={keyword}
              onChangeText={setKeyword}
              placeholder="도로명·건물명 등"
              onSubmitEditing={() => void runSearch()}
            />
            <Button label="검색" loading={busy} onPress={() => void runSearch()} />
            {error ? (
              <Text style={{ ...theme.typography.bodySmall, color: theme.colors.status.error }}>{error}</Text>
            ) : null}
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
              {results?.items.map((item, index) => (
                <Pressable
                  key={`${item.postalCode}-${index}`}
                  onPress={() => selectItem(item)}
                  style={{
                    paddingVertical: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.border.default,
                  }}
                >
                  <Body>{item.roadAddress}</Body>
                  <Text style={{ ...theme.typography.bodySmall, color: theme.colors.text.secondary }}>
                    {`${item.jibunAddress} · ${item.postalCode}`}
                  </Text>
                </Pressable>
              ))}
              {hasMore ? (
                <Button label="결과 더 보기" variant="secondary" loading={busy} onPress={() => void loadMore()} />
              ) : null}
              {results && results.items.length === 0 ? (
                <Text style={{ ...theme.typography.bodySmall, color: theme.colors.text.secondary }}>
                  검색 결과가 없습니다.
                </Text>
              ) : null}
            </ScrollView>
            <Button label="닫기" variant="secondary" onPress={close} />
          </View>
        </KeyboardSheet>
      </Modal>
    </View>
  );
}