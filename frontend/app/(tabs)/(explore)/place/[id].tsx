import { ScrollView, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { router, useLocalSearchParams, useSegments } from 'expo-router';
import { BackButton } from '../../../../src/BackButton';
import { placeCache } from '../../../../src/api';
import { setNextOrigin } from '../../../../src/outings';
import { PlaceView } from '../../../../src/PlaceView';
import { colors, shadow, ui } from '../../../../src/theme';

// a place as its own page, from Lists, History or the vote sheet (Explore's results open in its sheet instead)
export default function PlaceScreen() {
  const { id, list, outing } = useLocalSearchParams<{ id: string; list?: string; outing?: string }>();
  const inExplore = useSegments().includes('(explore)'); // also mounted in the Lists and History stacks
  const at = placeCache.get(id)?.location;
  return (
    <View style={ui.root}>
      {at && (
        <MapView style={styles.map} pointerEvents="none" scrollEnabled={false} zoomEnabled={false} pitchEnabled={false} rotateEnabled={false}
          showsPointsOfInterests={false} initialRegion={{ ...at, latitude: at.latitude - 0.002, latitudeDelta: 0.012, longitudeDelta: 0.012 }}>
          <Marker coordinate={at} tracksViewChanges={false}><View style={styles.dot} /></Marker>
        </MapView>
      )}
      <ScrollView contentContainerStyle={{ paddingTop: at ? 230 : 110 }}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <PlaceView id={id} list={list} outing={outing} onRemoved={() => router.back()}
            // to the map to search from here: back down Explore's stack (it may be under the vote sheet), or over from another tab
            onGoHere={loc => { setNextOrigin(loc); if (inExplore) router.dismissTo('/'); else router.navigate('/'); }}
            // dismissTo reuses the vote sheet if this page was opened from it
            onSuggested={() => (inExplore ? router.dismissTo('/vote') : router.navigate('/vote'))} />
        </View>
      </ScrollView>
      <BackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  map: { position: 'absolute', top: 0, left: 0, right: 0, height: 300 },
  dot: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.bg },
  sheet: {
    minHeight: 600, backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 32, gap: 14, ...shadow,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.handle },
});
