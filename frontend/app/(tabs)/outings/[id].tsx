import { removeStop, stopsOf } from '../../../src/outings';
import { PlaceIds } from '../../../src/PlaceIds';

// in the order visited
export default () => <PlaceIds load={stopsOf} remove={removeStop} place="/outings/place/[id]" from="outing"
  empty="No stops yet. Tap Go Here Next on a place's page." />;
