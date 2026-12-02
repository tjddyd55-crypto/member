import { Redirect, useLocalSearchParams } from 'expo-router';

export default function ManageScreen() {
  const params = useLocalSearchParams<{ groupId: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  return <Redirect href={`/(app)/groups/${groupId}/settings?section=members`} />;
}