import {createActivity as createStations} from './radio-activity.js';
import {normalizeRadioCatalog} from './radio-catalog.js';
export async function loadWatchCatalog(fetcher=fetch){
 const r=await fetcher('/api/media/watch',{cache:'no-store',credentials:'same-origin'});
 if(!r.ok)throw Error('Private Watch channels unavailable.');
 return normalizeRadioCatalog(await r.json());
}
// Reuse the tested station queue, not the music instance or its storage.
export function createActivity(api){
 return createStations({...api,loadRadio:api.loadWatch||loadWatchCatalog,stopRadioPlayer:api.stopWatchPlayer,openOfficialRadio:api.openOfficialWatch,hidePanel:api.hideWatchPanel||api.hidePanel},{watch:true});
}
