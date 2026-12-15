import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { tabSlotWidth } from './tab-layout';
import { theme } from '../../theme';
import { activeGlobalBottomTab, GLOBAL_BOTTOM_TABS } from './global-bottom-tab';

const ACTIVE_BAR_HEIGHT = 3;

type Props = {
  pathname: string;
  bottomInset: number;
  onSelect: (href: string) => void;
};

export function GlobalBottomTabBar({ pathname, bottomInset, onSelect }: Props) {
  const { width } = useWindowDimensions();
  const slot = tabSlotWidth(width, theme.layout.horizontalGutter, GLOBAL_BOTTOM_TABS.length);
  const labelSize = slot < 58 ? 11 : slot < 72 ? 12 : 13;
  const active = activeGlobalBottomTab(pathname);

  return (
    <View
      style={[
        styles.bar,
        {
          paddingBottom: Math.max(bottomInset, theme.space[4]),
          paddingLeft: theme.layout.horizontalGutter,
          paddingRight: theme.layout.horizontalGutter,
        },
      ]}
      accessibilityRole="tablist"
    >
      {GLOBAL_BOTTOM_TABS.map((tab) => {
        const selected = active === tab.id;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            onPress={() => onSelect(tab.href)}
            style={styles.slot}
          >
            <View style={[styles.indicator, selected && styles.indicatorOn]} />
            <Text
              style={[
                styles.label,
                { fontSize: labelSize },
                selected && styles.labelOn,
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border.default,
    backgroundColor: theme.colors.bg.default,
  },
  slot: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[4],
    paddingTop: ACTIVE_BAR_HEIGHT,
  },
  indicator: {
    position: 'absolute',
    top: 0,
    left: theme.space[4],
    right: theme.space[4],
    height: ACTIVE_BAR_HEIGHT,
    backgroundColor: 'transparent',
  },
  indicatorOn: {
    backgroundColor: theme.colors.text.primary,
  },
  label: {
    lineHeight: 18,
    textAlign: 'center',
    color: theme.colors.text.secondary,
  },
  labelOn: {
    color: theme.colors.text.primary,
    fontWeight: '700',
  },
});