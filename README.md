# MegaDive — spatial homeworld

MegaDive is a local-first WebXR environment with a built-in creation engine. The Android APK bundles Three.js 0.180.0, Rapier 0.19.3 (WASM), the browser compositor, and the native companion. Built-in worlds and creation tools load without a CDN, Google Cloud, or a backend account.

## Start here for development

[AGENTS.md](AGENTS.md) is the short project-specific coding-agent guide; [PROJECT_STATE.md](PROJECT_STATE.md) maps the current architecture, deployments, decisions, verified work and remaining device tests. [ACTIVITY-SDK.md](ACTIVITY-SDK.md) covers the activity interface.

With Node.js 22+: `npm test`, `npm run build` (hosted Worker), and `npm run dev` (isolated local visual preview). The dev server intentionally does not access the owner's production R2 library or Android native bridge. Publishing the existing private hosted Site and building the Android APK are distinct workflows.

## Lounge seating

In The overlook and The studio, point at a couch cushion and select to sit. Existing coastal benches are usable too. The camera moves to seat height while preserving live natural headset tracking. Locomotion remains paused, and the normal radial launcher and game controls still work. Select **Stand up** from the menu, or use the world Jump control (A/X, Space, or the mobile Stand button) to leave the seat and resume locomotion. Save/load restores a clear standing spot rather than placing you inside a couch.

Point at a lounge CRT, or at the summoned media surface, to open Music, Games and Watch for that screen. The chosen game, video, or now-playing music view uses the single shared media surface on that screen. If something is already showing, **Move here** places it on the screen you selected. One video decoder and one media surface are available, so two screens cannot play different videos or games at the same time. Nothing auto-plays. Headset-specific seated height and controller behavior still require physical Quest testing.

## Activities

Open the menu with **right grip** in Living mode, **Q** on a keyboard, or **Menu** on a phone. Aim in a direction to highlight an icon, then pull the trigger to select it. The invisible sectors extend beyond the icons. Small hand movements near a boundary keep the current choice stable. The center goes back in submenus. Walking dismisses the menu.

On a phone, tap a radial icon or drag from the center and release in the direction you want. Games and Watch use a real horizontal touch shelf: swipe across covers, tap a title, and tap Play game when the core is ready. While playing outside VR (phone or desktop), the emulator is displayed directly over a frozen view of the world; if a TV was selected (or a lounge couch is occupied), a temporary capture camera looks straight at the CRT at screen height and fits its live picture into the largest region above the controls that is not occupied by the radio. Returning to the world restores your original seat or standing pose. Continuous world rendering, physics and TV copies stay paused. Return to world at the top left pauses and parks the same game, dismissing the activity rather than opening a paused-game overlay. The frozen world fills the entire viewport; one translucent touch gamepad floats over the world without a backing panel. In portrait its thumb clusters match the reference positions about 63% down the viewport, with shoulder and system buttons below; slide a thumb across the D-pad for cardinal and diagonal movement, and the pinned emulator’s duplicate menu/touch UI stays hidden after startup. The radio can continue in its top-right dock while you play a game. In short landscape layouts its transport sits immediately to the left of the player to leave room for the right thumb. In VR, only the single spatial game surface remains during capture; head tracking and the texture stay live while physics and object animations freeze. The flat camera caps horizontal FOV at 82°; rotation recomposes one still image rather than restarting the core. On supported mobile browsers, the first deliberate tap requests fullscreen; an installed fullscreen web app can start without browser chrome. The explicit Full screen button remains independent of Enter VR, even on a phone/browser that reports WebXR support. The game screen and touchpad resize for portrait or landscape; video offers a Resume/Pause button when the shelf closes. Tap the empty center to dismiss the main menu. On desktop, you can also cycle through choices with the arrow keys or Tab, press Enter to choose, and press Escape to go back.

The top-level menu is **Music**, **Games**, **Watch**, **World** and **More**. Music opens your private radio station shelf. Games and Watch open the shared shelf filtered to games or videos. **World** holds worlds, Create, Map and Return home. **More** contains Browser, Ask AI, Files, Settings, Timer, bundled demos, a video link, SoundCloud, app management and up to six pinned shortcuts. Open **More → Running** to resume a parked activity. Hide keeps the activity in memory and Done closes it. Timers keep counting while you do something else. The shell keeps up to four sessions in memory.

Install third-party activities as a `.activity.json` file or HTTPS manifest URL. Review declared endpoint(s), then install; no app code runs inside the shell. The developer's API supplies JSON values and board state, and MegaDive renders interaction and controls. The bundled API example is a real read-only public GitHub integration. See [the Activity SDK developer guide](ACTIVITY-SDK.md) and the manifests and demo backend in `examples/`.

## Radio, Retro Games and SoundCloud

- **Local game folders:** Open Games → ⋯ → **Link game folder**. On browsers supporting durable directory handles, choose a folder once; MegaDive remembers its read-only handle and reads each ROM directly when selected. Use **Reconnect folder** if the browser asks for permission again, **Refresh** to discover changes, or **Unlink folder** to forget the location without deleting files. Other browsers show **Import local folder**, which copies supported ROMs and covers to device-only browser storage (no uploads). The Android companion lists folders it has been granted through Android. Name artwork like the ROM (e.g. `Demo.nes` and `Demo.png`), adjacent or in a covers/artwork subfolder. Find and console filtering plus 18-item pages keep large catalogs light; more than 48 titles switch to compact rows.
- **Library:** Games or Watch. Games and videos share one sideways shelf of covers, filtered to the choice you opened. Select **Add** and choose your own uncompressed NES, SNES, GB, GBC, GBA, or Genesis ROM (up to 16 MiB) or a video. If the Quest file chooser stays hidden, leave VR and use the same tab. Added items stay on the shelf; cloud copies cache locally when a game is first played. Left stick, arrow keys or the mouse wheel scroll the shelf; trigger, Enter or Select launches the highlighted cover. Games open in the emulator; videos play on the TV. **Art** attaches a custom cover to the selected item. Missing artwork falls back to a title and system tile. Clearing site data removes local copies. The Android build also lists supported files from granted folders. EmulatorJS 4.2.3/Libretro cores are downloaded only when a game is opened; ROMs, BIOS and cores are not bundled. Play game acquires exclusive input. The private hosted site keeps the existing R2 library: the shelf lists those games through the original `/api/media/games` routes when needed, and uses `/api/media/items` after the Worker is updated. Other deployments can list and play the same ROMs through a server-side storage gateway; the browser never receives the gateway key. Online videos upload in chunks and stream with range requests on the Sites Worker. When the gateway cannot store videos, they stay on this device. Local videos persist in this browser up to 2 GiB. The library has a 1 GiB upper capacity. No remote game server or storage credentials are exposed to the browser. Parking pauses emulation but keeps its in-memory state; close frees the runtime. Export/load matching save states is experimental.
- **Radio:** Music or a screen's Music choice opens a swipeable station shelf. Select a station, then Play. Shuffle cycles through that station without repetition; Shuffle everything balances stations, includes catalog recordings outside mood assignments and deduplicates overlapping recordings. Original order retains supplied sequence. Previous and Skip move the queue; the cursor persists locally. Unverified links are metadata candidates and require an explicit Play action for each track; they never start after automatic advancement. Only sources with explicit current-availability, embedding, recording-version and rights-holder verification can auto-advance. A visible official YouTube player provides playback, independent native controls and a link to the original page; unavailable links can be skipped. Return to world or closing the station interface parks the activity without recreating its player. On phone/desktop the same official player remains in a minimal 200×200 top-right dock, with separate Previous, Play/Pause and Next buttons immediately below; open Menu → Music for Play/Pause, Previous, Skip, Open radio or Stop. Explicit Stop/closing the running activity, a hidden browser tab, or entering immersive VR without a visible official player ends playback. The candidate/verified queue rules remain unchanged. In immersive VR, Play opens an official YouTube page after exiting VR; provider video pixels are never copied onto a WebGL surface or audio extracted. The remote private catalog is loaded only when Radio opens.
- **SoundCloud:** More → SoundCloud (or Radio → SoundCloud) → enter a public track or playlist URL → Load → Play. A screen can show the track title and a simple visualizer; SoundCloud’s own pixels cannot be copied onto the TV. Audio can continue while the world or another activity is active; reopen SoundCloud to pause, skip, change volume, or stop. Only provider-authorized embedded playback, subject to availability, autoplay and network restrictions; in 2D, Original player exposes the official controls if needed. No account linking or download.
- **Input focus:** VR head tracking remains live. Locomotion, snap-turn, jump, object interaction and world controller shortcuts are gated while the game captures input. Right grip releases the game, pauses it, and returns to the world after sticks/buttons are neutral. Escape/Q or the touch Return control do the same. On desktop a standard mapped gamepad or keyboard works; on mobile a touch gamepad appears.

| Game control | Quest-style controllers | Keyboard |
| --- | --- | --- |
| D-pad | Left thumbstick | Arrows or WASD |
| A / B | Right A / B | X / Z |
| X / Y | Left X / Y | V / C |
| L / R | Left / right trigger | J / K |
| Select / Start (right-stick-free preset) | Left grip / left stick press | Shift / Enter |
| Return to world | Right grip | Escape or Q |

**Controller setup:** Retro Games → Controller setup. Default **Right stick free** completely ignores right stick drift and moves Start to left stick press. Standard restores the old right-click mapping. Every listed digital input can be mapped to any virtual RetroPad button or Off; the optional thumb-rest sensors are Off by default, and the right grip stays reserved. The left thumbstick remains D-pad. Settings are saved locally and to Android preferences when connected; one global XR mapping applies across ROMs. World turning remains independent: Settings → Turn input → Thumb rest uses a fresh touch of either capacitive thumb-rest sensor on supported Touch profiles. Stick click, snap stick and smooth turning remain options. When returning to click/thumb-rest world mode, right stick drift cannot hold the neutral gate.

Both activities are trusted lazy modules registered through the common activity system; remote vendor code is not loaded into the privileged shell. Emulator rendering uses a sandboxed, opaque frame and bounded bitmap copies. SoundCloud uses a cross-origin widget with a restricted message adapter. Browser/Quest playback, core compatibility, actual controller mapping and APK performance require physical-device verification. A network connection is required for new core downloads and SoundCloud.

## TV and arcade

- **Watch:** Watch (including a screen’s Watch choice) opens the independent swipeable curated-channel shelf. Tap a channel to shuffle its videos; Shuffle everything balances across the channels. On flat screens the visible official Watch player is separate from the Radio dock, and the in-game Watch shortcut opens its shelf without releasing the emulator. Watch → More → Local videos opens the independent local/online video-file shelf. **More → Video link** still accepts a local video file or a direct HTTPS video URL that supports browser CORS and a device-supported codec. Select the active surface to pause, move or stop it. A single hardware/browser video decoder and video texture are allocated only on playback. Local shelf videos persist in browser storage; online shelf videos stream from the private library.
- **Screens:** Lounge CRTs and the summoned media surface are the same kind of target. Each can show a game, a video, or music now-playing art. The game is attached to its own spatial texture slot; direct local video/browser remains in the other slot. Official YouTube Watch and Radio playback use visible flat-screen players, not WebGL textures. Start Radio before a game, and use Watch during the game; landscape is recommended for all three on narrow phones. Entering immersive VR interrupts the official embeds, which cannot be shown as spatial textures in Quest Browser.
- **YouTube on Android:** More → Video link → Skateboarding, Retro gaming, YouTube, or paste a YouTube watch/playlist link. This opens the native browser. Start the video, select **Pin TV** at the bottom of the browser, then open another activity. Select the pinned screen for browser controls; Video link → Stop clears that WebView. This uses the existing single native compositor (up to ~8 frame captures/sec), so opening another web page replaces the pinned browser's content. No scraping, ad removal, YouTube account integration, or proprietary playback bypass. Actual video compatibility, latency, audio and thermal load need device testing.
- **Circuit Run:** More → Demos → Circuit Run dynamically imports a small original, offline turn-based arcade puzzle. Collect each charge and reach the exit. Hide preserves the run and Done discards it. This separate original puzzle remains offline and is not Libretro. Orb relay, Three in a row and Explore stay in the same Demos group.
- **Resource policy:** one focused interactive canvas, separate game/direct media texture slots, independent visible Watch and Radio players, four logical activity sessions. Timers and user-started media progress while parked; parked network actions are aborted and other games freeze. No untrusted downloaded source code can run in the privileged world. Module code is loaded on demand from the trusted app origin and cached by the browser; arbitrary remote installable native cores are a future step.


## Start here

- **Living:** walk, explore, collect orbs, ride vehicles, equip a jetpack, interact with objects and open portals.
- **Create:** build shapes, select scene objects, edit position/rotation/scale/color, grab and two-hand scale, freeze/unfreeze, configure gravity/collision/spin and attach an interaction. Changes autosave with 12 undo/redo revisions per world.
- **Worlds:** create, rename, switch, export/import JSON, and return to a locally remembered position. The three built-ins are The overlook, The studio, and Orb relay. Scenery in the built-in bases is fixed; authored objects are editable.
- **Model library:** import uncompressed, self-contained GLB 2.0 files from device storage (16 MiB per model), filter names/tags and place copies. JSON exports reference model hashes; move model files separately when moving to another device.
- **Voice / commands:** use typed commands offline, or dictate using the browser's optional speech recognition service, review, then execute. Example: “add a cube”, “move it up 2 meters”, “make it twice as big”, “freeze it”, “open browser”. Speech availability and privacy depend on the browser.
- **Local AI:** configure the port and model name of an OpenAI-compatible server on the **same device** (e.g., a local llama.cpp server exposing `/v1/chat/completions`). Describe a world and review a validated scene-data proposal before applying it. No LLM weight or cloud API key is included; generation depends on the local model.
- **World source:** edit portable data JSON, export it and import it. Native Files can preview standalone HTML in an isolated 2D sandbox; arbitrary code cannot access the privileged shell. HTML files are not automatically converted into immersive scenes.
- **Explore:** play the bundled offline Orb relay, or save HTTPS WebXR destinations and confirm before leaving the world. Independent experiences require a separate WebXR session; auto-return isn't guaranteed.
- **Map / Performance:** zoomable top-down view of player, environment and authored objects; FPS, draw calls, triangle count and physics status.
- **Browser, Files, Settings:** all existing 0.5 controls continue to use the native capability bridge.

## Controls

| Input | Action |
| --- | --- |
| Left thumbstick | Walk relative to view; scroll browser when pointing at its surface |
| Thumbstick click | Left/right snap turn; adjustable angle, smooth and deflect-snap modes in Settings |
| Trigger | Choose the highlighted direction or select a control or object. In Create, hold the selected object to grab, optionally both triggers to scale |
| Right / left grip | Menu / Settings in Living mode, Menu / Commands in Create mode. Release vehicle or equipment first. |
| Face buttons, where exposed | Jump / boost and Create/Living shortcut; controller profiles differ |
| Desktop | WASD, drag look, Space jump, Q activities, E browser, C Create/Living, Tab cycle choices, Enter select, Esc back or hide, R home, [ / ] snap |
| Touch | Joystick, drag look, tap panel and HUD controls |

## Shared API

The trusted shell exposes `window.megadive` (v1.2). World documents and downloaded HTML never receive that object or the native capability token. The runtime, UI, local command parser and AI proposal flow share the same strict schema and catalog.

| Namespace | API |
| --- | --- |
| activities | list, open, park, running, close, reviewManifest (trusted shell) |
| scene | list, select, create, update, remove, duplicate |
| worlds | list, current, create, open, undo, redo, export |
| player | pose, home, jump |
| navigate | world, browser, experience |
| browser | open, navigate |
| device | status, openSettings |
| files | open |
| assets | list, place |
| storage | get, set (8 KB per world) |
| events | on, emit (trusted shell event bus) |
| permissions | list, request |

Example trusted shell call: `megadive.scene.update(id, {color:'#e6bc79', scale:[2,2,2]})`. Navigation to arbitrary HTTPS destinations is user-mediated. The Android service provides fixed authenticated APIs for browser frames/input, authorized files, settings, catalog, GLB bytes and local AI. It exposes no arbitrary shell execution to web content. See [Android setup](android/README.md).

## Local architecture

- `activity-core.js` and `activity-ui.js`: data-only package validation, registry, user-reviewed HTTPS transport, native spatial card and board rendering, opening/closing activities.
- `platform-core.js`: validated scene data, history, storage, commands, capability API.
- `creator-ui.js`: editor, object wheel, world browser, model library, commands, map, games, AI review.
- `spatial-runtime.js`, `world-objects.js`, `physical-world.js`: renderer, objects, raycast, character and rigid-body simulation (approximate collider proxies, not triangle mesh collision).
- `asset-library.js`: self-contained GLB validation, hash-addressed cache, native file storage or IndexedDB.
- `world.js`: orchestration and authenticated companion transport. Native `PlatformStore.java`: app-private atomic catalog and model cache, local AI relay, isolated HTML lab.
- Vendored dependencies: Three.js core, GLTFLoader and BufferGeometryUtils, MIT; @dimforge/rapier3d-compat v0.19.3, Apache-2.0. License files in `dist/`.

## Run and test

Serve `dist/` over HTTPS or localhost. The hosted private preview shares the WebXR creation runtime but uses external navigation; embedded browsing and Android access require the APK. Run `node --test tests/*.test.*` (Node.js 22+). Tests cover activity package validation, API payloads, lifecycle, registry persistence, panel geometry, real Three objects and Rapier physics, scene data, malformed imports, command resolution, API scope, panel geometry, and mocked native transport. The desktop renderer and placing/recoloring an object were tested in a live browser in 0.6. In 0.7, the launcher, timer/dismissal, manifest review/installation and a real GitHub API response were verified in the browser. Native platform permissions, device-browser WebXR, controller profiles, HTML lab and local inference await physical-device validation.

Limits for the first release: 18 local worlds, 96 editable objects per world, 48 local model records / 96 MiB native cache, 12 retained edit revisions subject to catalog storage cap. Dynamic runtime poses, collected game state and equipment are session state; world edits are persisted. No online multiplayer, marketplace, automatic arbitrary HTML-to-XR conversion, app launcher or OS shell replacement.


### Private service ROM imports

For owner-authorized non-browser imports, the Worker provides `POST /api/media/service/games?name=<URL-encoded filename>`. Send the raw uncompressed ROM body, the platform-issued Site service credential via `OAI-Sites-Authorization`, and a dedicated `X-MegaDive-Upload-Key` matching the production secret `MEGADIVE_SERVICE_UPLOAD_KEY`. Keep both credentials in secure runtime memory; never embed them in browser code, source, or URLs. This restricted route only uploads supported ROMs, using the same size limits, name validation, quota, and deduplication as the browser import. It refuses browser-origin, cookie, and visitor-identity requests and cannot delete entries. If the secret is unavailable, the owner must issue a new secret and deploy; do not make MegaDive public to enable an import. Unpack user-provided archives locally before posting supported files.

An optional independently managed storage gateway can use the separate runtime secret `MEGADIVE_GATEWAY_UPLOAD_KEY` on the same upload-only service route. The existing import credential remains valid. List and download still require the private Sites dispatch boundary.

### Private radio catalog

The authorized owner-private Sites Worker stores one metadata-only JSON object at a fixed R2 key, `radio/catalog-v1.json`. No personal catalog belongs in the public source or deployment archive. Set server-only `MEGADIVE_RADIO_OWNER_ID` (Site-specific stable user ID; preferred) or `MEGADIVE_RADIO_OWNER_EMAIL` to match the signed-in owner. Anonymous visitors, non-owner signed-in users, and unconfigured owners are denied. Browser reads use `GET /api/media/radio`; the catalog response is private, no-store.

A separate dedicated `MEGADIVE_RADIO_UPLOAD_KEY` authorizes only `GET/POST /api/media/service/radio` with the Site service bearer and `X-MegaDive-Upload-Key`. Upload `Content-Type: application/json`, at most 8 MiB; the server validates and replaces the fixed catalog object. ROM credentials cannot read or write it, and the radio credential cannot import ROMs. No browser cookie, visitor identity or Origin is permitted on the service route.

Schema (synthetic sample; omitted or null YouTube candidate IDs remain unlinked. Each of the four optional boolean fields `verified_current_availability`, `verified_embedding`, `verified_recording_version`, and `verified_rightsholder` defaults to false):

```json
{"schema_version":1,"stations":[{"id":"example","name":"Example station","description":"An owner-curated mood","track_ids":["track:example"],"original_track_ids":["track:example"]}],"tracks":{"track:example":{"title":"Example title","artist":"Example artist","album":null,"video_id":null}}}
```

### Public source checkout

The public GitHub repository is updated and verified before hosted deployment. Private deployment identity, runtime secrets, ROMs, media and signing material are excluded. `npm test` and `npm run build` work using `.openai/hosting.example.json`; Sites deployment requires an authorized checkout with its own `.openai/hosting.json` and private storage binding. Keep those values out of public Git history.

### Private Watch catalog
The hosted owner-gated GET /api/media/watch returns a version-1 station catalog (same schema as Radio). Its JSON is stored in ordered MEGADIVE_WATCH_CATALOG_0 through _15 runtime secret chunks; never put personal recommendations in Git, static assets, or archive. Owner authorization uses the existing radio owner identity, not a browser-supplied credential. Watch has its own queue snapshot key and provider error handling. The catalog contains listing references only; actual embed availability is determined by YouTube. The native APK and external storage-gateway deployment do not currently serve this private route.
