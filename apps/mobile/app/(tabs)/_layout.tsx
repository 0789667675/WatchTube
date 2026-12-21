import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n';
import { colors } from '@/theme';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          height: 54 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 8),
          paddingTop: 6,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarLabel: t('tabs.home') }} />
      <Tabs.Screen name="shorts" options={{ title: t('tabs.shorts'), tabBarLabel: t('tabs.shorts') }} />
      <Tabs.Screen name="trending" options={{ title: t('tabs.trending'), tabBarLabel: t('tabs.trending') }} />
      <Tabs.Screen name="search" options={{ title: t('tabs.search'), tabBarLabel: t('tabs.search') }} />
      <Tabs.Screen name="account" options={{ title: t('tabs.account'), tabBarLabel: t('tabs.account') }} />
    </Tabs>
  );
}
