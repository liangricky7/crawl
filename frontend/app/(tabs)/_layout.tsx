import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { colors } from '../../src/theme';

const tab = (title: string, icon: keyof typeof Icon.glyphMap) => ({
  title,
  tabBarIcon: ({ color }: { color: ColorValue }) => <Icon name={icon} size={26} color={color as string} />,
});

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.green,
      tabBarInactiveTintColor: colors.ink,
      tabBarStyle: { backgroundColor: colors.cream, borderTopColor: colors.hairline },
      tabBarLabelStyle: { fontWeight: '600' },
    }}>
      <Tabs.Screen name="(explore)" options={tab('Explore', 'magnify')} />
      <Tabs.Screen name="outings" options={tab('Outings', 'map-marker-path')} />
      <Tabs.Screen name="lists" options={tab('My Lists', 'bookmark-outline')} />
      <Tabs.Screen name="account" options={tab('Account', 'account-outline')} />
    </Tabs>
  );
}
