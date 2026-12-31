# MegaDive Activity SDK — v1
An activity is a small spatial experience with a declarative surface and an API contract, not a web page or a privileged JavaScript extension. MegaDive renders the surface in the current world, manages input and lifecycle, and invokes declared HTTPS endpoints after user actions.

## Quick start
1. Inside MegaDive, open **More → Manage apps → API example**.
2. Review the public GitHub endpoint and install. Find **Three.js stars** under **More → Installed** and open it.
3. Select **Fetch star count**. The public API's JSON value appears in the world. Choose Done to dismiss it.
4. To make your own activity, edit one of the examples in `examples/`, then import the JSON file or select Install URL and enter a public HTTPS URL serving the manifest as JSON. For native Android, file import works through your previously granted folders.

`examples/github-stars.activity.json` is a working, public read-only integration. It does not use your GitHub credentials. `examples/echo.activity.json` and `examples/board.activity.json` are templates: change their example.com endpoint URLs to your service. `examples/demo-service.mjs` is a small single-user Node backend implementing echo and a tile-board API. Run with Node 22+:

```sh
node examples/demo-service.mjs
```

Expose your own demo behind an HTTPS reverse proxy on a public hostname and replace the template URLs. The demo listens only at 127.0.0.1 by default; do not expose its shared in-memory board as a production multi-user service.

## Manifest contract
A manifest has the following minimum shape:

```json
{
  "format": "megadive-activity-v1",
  "id": "example.quick-prompt",
  "name": "Quick prompt",
  "version": "1.0.0",
  "icon": "chat",
  "description": "Ask a service",
  "endpoints": [
    {"id": "ask", "method": "POST", "url": "https://api.example.com/echo"}
  ],
  "surface": {
    "layout": "card",
    "title": "Ask a question",
    "fields": [
      {"id": "prompt", "type": "text", "label": "Prompt", "maxLength": 1000}
    ],
    "actions": [
      {
        "id": "ask",
        "label": "Ask",
        "endpoint": "ask",
        "input": ["prompt"],
        "required": ["prompt"],
        "response": "answer"
      }
    ]
  }
}
```

Developer response: `{"answer":"Your answer"}`. A GET action sends declared inputs as query parameters and a POST action sends them as a JSON object. An action optionally selects a primitive response by a dotted property path, e.g. `result.message`. No templates, dynamic URL expressions, or scripting are evaluated. The optional card `display: "metric"` centers numeric results in a large readable display; otherwise results are paginated plain text.

- `id`: 2–4 dotted lower-case identifier segments; `md.*` reserved for system activities. Stable ID identifies an installation. Installing a replacement requires review.
- `icon`: timer, ai, note, web, world, create, board, files, settings, play, map, app, music, chat, chart.
- `layout`: card or board. Card supports up to 3 fields and 4 actions; board supports 1 field and 3 actions. Field types are text or choice; choices are `[{label,value}]` (up to 6). Text length 1–1000; default text up to 240.
- Up to four exact public HTTPS endpoints, GET or POST, no custom port, credentials, URL query or fragment, literal IP, or local hostname. Each action chooses one endpoint and explicit input keys.
- Board: `{rows,cols,initial,select,response}`. 2–8 rows and columns; initial and returned cells are flat row-major arrays of short strings. `select: "cell"` exposes the selected square as `from`; `select: "move"` adds `to`. E.g. an 8×8 board's upper-left cell is a8. An endpoint's returned state must match the declared dimensions. Use your own chess/game engine or API on the backend; the board renderer does not implement chess rules.
- Manifest cap: 16 KiB, registry cap: 20 third-party entries, up to 6 pinned. HTTPS reply cap: 64 KiB, 15-second client timeout, JSON content type. Response output is bounded and rendered as text, never HTML or code.

## Security and lifecycle
- Open → user selects an action → optional POST review → request → validated result → Done. Opening/installation never automatically sends action requests. Parking/switching aborts outstanding client fetches, but preserves form, output and board state in the current session. Closing via Done discards that session. Four in-memory interactive sessions are permitted; timers can continue in the background, and a separate single media surface can play independently. A remote POST already accepted by a service may still complete; cancellation is not rollback.
- The registry and pins persist in MegaDive's local catalog. The private system note persists locally. Third-party inputs and replies are session-only.
- Requests use browser fetch, CORS, credentials omitted, no referrer, no redirects, and no native capability token, custom authorization headers or other privileged data. The declared service will see the explicitly selected request inputs and normal connection metadata (e.g., source IP). Browser DNS/network protections still apply; hostname validation is not a replacement for browser network security.
- A public service must return an appropriate Access-Control-Allow-Origin and permit POST/Content-Type preflight when used; the example demo permits public, credential-free requests. Use an appropriate origin and authentication policy for your own production APIs. Never embed secrets in a manifest.
- The Android file/settings/browser bridge is separate. Imported manifests cannot read local files, location, world state, account tokens, or execute arbitrary scripts. An API response cannot install another activity or invoke an endpoint.
- OAuth/account linking, authenticated service credentials, third-party streams, third-party background execution, custom renderer packages, native app integrations and persistent per-user third-party sessions are not part of v1. The local built-in AI activity uses a user-configured on-device OpenAI-compatible model server, not ChatGPT account access.

## Trusted host API (MegaDive 1.2)
```js
megadive.activities.list(); // metadata only
megadive.activities.open("example.quick-prompt");
megadive.activities.park(); // hide and retain focused session
megadive.activities.running(); // current session names / phases, including TV
megadive.activities.close(); // close focused session
megadive.activities.close("example.quick-prompt"); // close by ID
megadive.activities.reviewManifest(manifest); // opens install review
```
This API belongs to the MegaDive shell, not untrusted imported code. Platform-level scene, worlds, player, assets, navigation, browser, device, storage and file surfaces continue to live in the existing common API.

## Trusted module loading and media

The built-in Circuit Run is loaded with an explicit same-origin dynamic import when first opened; module state is held only while its session is open. The game is suspended while parked and released on close. An imported declarative manifest cannot declare a code URL or call this module loader. MegaDive 0.9 adds an explicit trusted module registry (`dist/activity-modules.js`) shared by Retro Games and SoundCloud. An allowlisted module exports `createActivity(host)` and returns `action(command,value)`, `draw(surface)`, optional `focus()`, `park()`, `close()`, and `phase()`. UI, sessions, lifecycle, editor and file selection come from the host. `host.input.capture(owner,sink,onRelease)` obtains exclusive input, `release(owner)` emits zero and relinquishes it; neutral rearm and world-return gating prevent a held stick from triggering both contexts. The 0.9.1 host exposes validated, persisted Quest controller bindings independent of world turning, including an accessible right-stick-free preset. The right grip is reserved for release and cannot be remapped. This is **trusted internal** functionality; manifest-only apps have no executable module or controller permission. The official SoundCloud embed's unversioned message protocol is source/origin-checked, and its third-party script remains cross-origin. EmulatorJS 4.2.3 runs in an opaque child, with in-memory saves, bounded transferable frames, and explicit local ROM selection. These browser adapters are experimental and require real-device integration tests.

TV uses a separate spatial surface and an on-demand video decoder, or the existing Android browser compositor for a pinned website. It is not exposed to untrusted manifests. Direct media must be user-selected: video files or HTTPS CORS-enabled URLs. YouTube is an Android browser shortcut, not a Data API integration. The hosted shell cannot sample cross-origin iframe pixels.

## Test locally
Run `node --test tests/*.test.*`. Tests cover endpoint/manifest validation, payload field scoping, JSON response limits, board selection and response mapping, registry persistence, permission review, POST confirmation, cancellation, ray-hit zones, and compatibility with the existing platform.
