import { StatusBar } from 'react-native';
import { Slot } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DialogHost } from '../src/dialog';

export default function Root() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" />
      <Slot />
      <DialogHost />
    </GestureHandlerRootView>
  );
}
