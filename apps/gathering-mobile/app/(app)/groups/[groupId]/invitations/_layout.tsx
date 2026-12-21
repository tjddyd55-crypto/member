import { Redirect, Slot, useLocalSearchParams } from 'expo-router';
import { SHOW_INVITATIONS } from '../../../../../src/features/invitations/visibility';

export default function InvitationLayout() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  if (!SHOW_INVITATIONS) {
    return <Redirect href={{ pathname: '/(app)/groups/[groupId]', params: { groupId } }} />;
  }
  return <Slot />;
}
