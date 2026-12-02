import { StyleSheet, View } from 'react-native';
import { theme } from '../../theme';
import { EventLedgerDetailPane } from './EventLedgerDetailPane';
import { EventReceiptPane } from './event-receipt-pane';

export { GroupFinancePane, TransactionEditorModal } from './AccountingMainPane';

type EventLedgerProps = {
  groupId: string;
  eventId: string;
  startsAt: string;
  active?: boolean;
  canWrite: boolean;
  canAttach: boolean;
};

export function EventFinancePane(props: EventLedgerProps) {
  return (
    <View style={styles.stack}>
      <EventLedgerDetailPane
        groupId={props.groupId}
        eventId={props.eventId}
        canWrite={props.canWrite}
        eventStartsAt={props.startsAt}
        embedded
        active={props.active}
      />
      <EventReceiptPane
        groupId={props.groupId}
        eventId={props.eventId}
        startsAt={props.startsAt}
        canAttach={props.canAttach}
        active={props.active}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: theme.space[12] },
});