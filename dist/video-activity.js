import {createActivity as createLibrary} from './retro-activity.js';
// A distinct local-video shelf so a loaded emulator never covers Watch.
export function createActivity(api){
 const a=createLibrary(api);a.action('shelf-filter','video');return a;
}
