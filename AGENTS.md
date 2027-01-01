# MegaDive — start here (for humans and coding agents)

Read [PROJECT_STATE.md](PROJECT_STATE.md) first. It explains the architecture, recent work, known limitations, approved direction and how to validate changes. Read [README.md](README.md) for user-facing controls, [ACTIVITY-SDK.md](ACTIVITY-SDK.md) for the activity contract, and [android/README.md](android/README.md) before touching native code.

## Ground rules

- **!!! ALWAYS PUSH TO GITHUB FIRST !!!** The owner requires that hosted application source NEVER get ahead of `shaunkahler/MegaDive` on GitHub. Reconcile the latest authorized Site checkout with `main`, test, commit and push code-only changes, verify the remote commit/tree, then publish the corresponding source. Never leave finished work solely in a private Site or local checkout. Exclude private deployment identity, media, secrets, credentials and signing keys from the public repo; do not publish if the GitHub push fails.

- **World first:** MegaDive is a spatial home, browser and runtime, not a conventional desktop. Keep the sightline open. Menus are sparse radial symbols, with invisible angular hit sectors; do not add translucent backing panels, permanent chrome or unnecessary explanatory text. World objects should also serve as interfaces.
- Preserve the **right-stick-free Quest preset** and right grip's game-focus release. Do not assume a working right thumbstick or change controller behavior silently. Keep natural head tracking live when seated or gaming.
- Prefer local operation and lazy-loading modules. Existing activity lifecycle, bounded resource allocation, exclusive game input, and safe native bridge are intentional. Do not run third-party code inside the privileged shell.
- Preserve the hosted site's **owner-only access and existing R2 binding**. Do not publish user ROMs, private storage objects, runtime secrets, API credentials, signing keys or account passwords. Do not place uploads in Git history, static assets, or deployment archives. Use the documented owner-authorized private import path for provided files, not a public repo or Google password.
- Keep hosted and native capabilities distinct: the hosted WebXR preview cannot access the Android native compositor, Wi-Fi, or filesystem bridge. Do not claim physical Quest validation based on desktop or mocked tests.
- Other deployments may use the owner's storage gateway through server secrets `MEGADIVE_STORAGE_URL` and `MEGADIVE_STORAGE_KEY`. Keep the key on the server, send it only as `X-MegaDive-Key`, and never call the gateway rotate or revoke routes. ChatGPT Sites keeps the existing R2 `/api/media` Worker.
- Keep edits narrow. Check live project/version and source HEAD before changing a hosted deployment; preserve existing Site identity and audience, never create a duplicate. Never overwrite working features from an older GitHub snapshot.
- Games, Watch and Music are independent services. Watch contains curated cover-flow channels; local videos remain under Watch → More → Local videos, using the same persistent media library but an independent activity. A game stays on its bound TV while the visible official Watch and Radio players use separate docks on flat screens. Keep their queues, transport, visibility and game input independent. Never fake official iframe rendering inside immersive WebXR; preserve the external-link fallback. The home radial leads with Music, Games and Watch; bundled demos stay under More. Keep the original `/api/media/games` Worker routes working, and keep new `/api/media/items` calls falling back to those routes until the owner's Sites Worker is updated. Local videos must persist beyond 32 MiB; online videos should stream or upload in chunks rather than loading whole files into memory.

## Fast verification

Use Node 22+ (Node 24 tested). No npm dependencies are needed for the static/world assets.

```sh
npm test        # unit, integration, mock transport, real Three/Rapier math
npm run build   # bundles the Worker in dist/server/index.js
npm run dev     # local visual preview only; not production storage/native APIs
```

In a managed Sites environment use the supported `sites-preview start <checkout>` workflow, not a second preview server. Source the hosting project through its authorized Sites source helper; use the matching project ID in `.openai/hosting.json`. Build, test, publish privately, then verify the deployment. If an operation fails, report what actually failed and don't claim it worked. Keep PROJECT_STATE.md and this file aligned with important completed changes and explicit user-approved decisions.
