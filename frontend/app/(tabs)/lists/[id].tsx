import { listPlaces, removePlace } from '../../../src/lists';
import { PlaceIds } from '../../../src/PlaceIds';

// newest first
export default () => <PlaceIds load={listPlaces} remove={removePlace} place="/lists/place/[id]" from="list"
  empty="Nothing here yet. Save places from their page in Explore." />;
