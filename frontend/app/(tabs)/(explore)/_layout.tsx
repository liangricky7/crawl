import { Stack } from 'expo-router';

export default function ExploreLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* the Group and What's next? sheets draw over the map, with the tab bar still showing */}
      <Stack.Screen name="group" options={{ presentation: 'containedTransparentModal', animation: 'fade' }} />
      <Stack.Screen name="vote" options={{ presentation: 'containedTransparentModal', animation: 'fade' }} />
    </Stack>
  );
}
