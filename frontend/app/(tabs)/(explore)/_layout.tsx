import { Stack } from 'expo-router';

export default function ExploreLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* the Group sheet draws over the map, with the tab bar still showing */}
      <Stack.Screen name="group" options={{ presentation: 'containedTransparentModal', animation: 'fade' }} />
    </Stack>
  );
}
