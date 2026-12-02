import { View, type ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { useSession } from '../../src/auth';
import { SignIn } from '../../src/SignIn';
import { colors, ui } from '../../src/theme';

const tab = (title: string, icon: keyof typeof Icon.glyphMap) => ({
  title,
  tabBarIcon: ({ color }: { color: ColorValue }) => <Icon name={icon} size={26} color={color as string} />,
});

export default function TabsLayout() {
  // everything needs an account (lists, outings, billed search); signing out drops back here and resets the tabs
  const session = useSession();
  if (session === undefined) return <View style={ui.root} />; // still reading the stored session
  if (!session) return <SignIn />;
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.green,
      tabBarInactiveTintColor: colors.ink,
      tabBarStyle: { backgroundColor: colors.cream, borderTopColor: colors.hairline },
      tabBarLabelStyle: { fontWeight: '600' },
    }}>
      {/* back to the map when you leave, so Go Here Next from another tab doesn't stack a second map */}
      <Tabs.Screen name="(explore)" options={{ ...tab('Explore', 'magnify'), popToTopOnBlur: true }} />
      <Tabs.Screen name="outings" options={tab('Outings', 'map-marker-path')} />
      <Tabs.Screen name="lists" options={tab('My Lists', 'bookmark-outline')} />
      <Tabs.Screen name="account" options={tab('Account', 'account-outline')} />
    </Tabs>
  );
}
