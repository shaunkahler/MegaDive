# MegaDive spatial browser — experimental 0.10.0

The APK bundles the WebGL/WebXR world. A native foreground service runs the browser engine on a private Android virtual display, serves the bundled world from authenticated IPv4 loopback, composites WebView frames and maps world-space input back to the WebView. The foreground VR interface is separate from the native service. Files and settings never launch external Android activities from the world.

## First-run setup

1. Build and install the 0.10.0 APK over 0.9.1, 0.8, 0.7, 0.6 or 0.5 using the same package (`xr.megadive.browser.v5`) and development signing certificate. Stop any old renderer before testing. If upgrading from earlier builds signed by a different key, the Android package manager may require a fresh install; preserve files first.
2. Open MegaDive once, allow notification and display controls as desired, and choose folders/documents. The picker requests read/write permission; providers and Android can decline write access. The app retains only the grants actually returned by the system.
3. Optional: for **direct Wi-Fi** control, enable developer mode and authorize ADB on your own device. Use **Copy ADB controller start command** on the native setup screen, then run that private command on your authorized ADB host. (The command contains a random pairing secret, so don't share it.) Use **Check Wi-Fi controller** to verify that the local shell helper answers. If you use wireless ADB, the command can also be run from a paired ADB client on the same phone. The setup may need to be repeated after a device reboot, controller termination, reinstall, or device-specific restrictions. Root is not required.
4. Select **Finish setup & launch Homeworld**. The world should open in the device browser. On a Quest-compatible browser select Enter VR.
5. The floating Browser panel preserves the spatial Chromium surface and both Shift-capable keyboards. Use External only if you explicitly want to leave for the device browser.

## In-world panels

- **Files:** Browse granted folders, preview text/images/first-page PDFs, create folders and empty text files, rename writable child files/folders, edit small UTF-8 text files (8 KB limit, verifies original bytes before replacing), and confirm permanent file deletion. No recursive folder deletion; protected locations and provider capabilities are respected. The file picker is only needed for initial/on-demand grant setup outside the world, never for routine operations. For unpreviewable file types, metadata is shown rather than launching another activity.
- **Settings:** Change volume, brightness/mode and screen timeout directly, subject to the initial Android permission. Network/battery values reflect the device. Adjust locally persisted movement preferences (click/snap/smooth turn, angle and walk speed), or switch worlds using the dock.
- **Internet / Wi-Fi:** When the optional controller is connected, turn Wi-Fi on/off, scan/list nearby networks, and request connection to open/OWE/WPA2/WPA3 personal networks, using the in-world keyboard. Operations report acceptance or failure; the status panel reads the actual Android network state separately. Network connection can be asynchronous. Enterprise/WEP and OEM-specific variants are not supported. Without the optional controller, the buttons stay unavailable rather than opening Android Settings. Bluetooth direct control is not implemented in 0.7.

## Activity runtime

Use right grip or Menu to open the radial launcher. Aim toward an icon and pull the trigger anywhere in its sector. Hide parks an activity, More → Running resumes it and Done closes it. TV can pin the existing native browser frame surface while other activities are focused. Select the screen to return to controls, or choose TV → Stop screen to clear the browser. Native video compatibility and capture throughput need hardware verification. Install activity manifests through the launcher by URL or authorized file; the APK stores the registry in its existing private catalog. The default HTTPS requests are direct browser CORS requests with credentials omitted, no native bridge token, redirects rejected, and an explicit review step for POST. Public endpoints must allow the shell origin; authenticated third-party API connections are not implemented. The local AI prompt uses the same user-configured loopback model endpoint as the world generator, but sends only the typed prompt (not the scene).

## Creation platform

The catalog is saved in app-private storage and cached in the shell. GLB files selected from a previously authorized SAF folder can be imported into the hash-addressed model cache. Use world JSON export for portable scene data; referenced GLB files must be copied/imported separately. The native HTML lab previews locally authored standalone HTML in a sandbox outside immersive XR, with no native bridge or remote dependencies. The file must fit the 240 KB HTML limit.

For local AI, start an OpenAI-compatible text model server on the same Android device, listening on IPv4 localhost, then enter its port and model name in Create → Local AI. For example, if you already have llama.cpp and a compatible GGUF on the device:

```sh
llama-server -m /path/to/local-model.gguf --host 127.0.0.1 --port 8080
```

The relay contacts only 127.0.0.1 on the configured port and sends the prompt plus scene JSON. Review the generated world proposal before applying it. There is no bundled LLM, remote model service or automatic installation. Availability/performance depend on the device and model.

## Optional Wi-Fi controller architecture

Modern Android restricts radio toggling and network configuration for ordinary apps targeting a recent SDK. The optional controller uses a separate, user-started Android shell (UID 2000) process running **only** fixed `cmd wifi` operations. The APK's entry point is `xr.megadive.browser.WifiShell`. The native setup screen generates the command with the installed app UID and private pairing secret, so it is specific to your device/install.

Transport is an abstract Unix domain socket, not a TCP/network server. Each side checks the peer's kernel-reported UID. The shell helper also requires a per-install random secret. Only the authenticated MegaDive backend may request radio state changes, scans, results or personal Wi-Fi connection actions. Command arguments are passed as a literal array (never through a shell interpreter). Passwords are masked in the VR UI, cleared after submission, not written into MegaDive storage, and not returned in command output; Android stores the network when the system accepts it. The transient shell command argument is visible to sufficiently privileged device inspection tools. Use the stop button in native setup to shut the helper down. This is an explicitly authorized developer-mode experiment, not root or an arbitrary command API.

Android/OEM versions may refuse some shell operations, use different scan formatting, kill the detached process, or block app-to-shell local sockets with SELinux. If this happens, leave the controller disabled rather than weakening Android security. The typical first debug check is to run the generated startup command in a foreground ADB shell (remove nohup/background redirection) and examine startup errors. No Wi-Fi or direct shell IPC claims have been verified on physical S22/Quest hardware.

## Security

The world bridge listens only on IPv4 loopback, random port and 256-bit capability passed in the local URL fragment. It checks Host, Origin and Fetch Metadata; no CORS or native JS bridge is granted to embedded websites. WebView permission prompts, file chooser and TLS bypass are denied. The APK's capture is limited to its own virtual display. Document operations take opaque IDs, use only retained SAF grants, recheck write access and provider flags, and validate file names. Changes to existing text require matching original UTF-8 bytes; delete requires explicit confirmation. The app requires no broad all-files permission. Use only folders and files you intend to let MegaDive manage. Do not expose the loopback or local controller outside this device.

## Build and test

Requires Java 17+, Android platform 35 / build-tools 35, Eclipse ECJ 3.38+, zip and keytool:

```bash
ANDROID_JAR=/path/to/android-35/android.jar \
BUILD_TOOLS=/path/to/build-tools/35.0.0 \
ECJ_JAR=/path/to/ecj.jar \
./android/build-apk.sh /absolute/path/MegaDive-Spatial-Browser.apk
node --test tests/*.test.*
```

A local development keystore is generated on first build. Reuse it (set MEGADIVE_KEYSTORE) for updates. Keep it private; never commit or distribute it. Pure Java Wi-Fi tests in tests/native/WifiShellTest.java can run with Android jar, ECJ, and a standalone org.json jar (before android.jar on the classpath). They cover command validation and sample scan-output parsing, not Android device IPC. The browser tests exercise the actual world script with mocked native transport.

Other limitations: Quest browser loopback/WebXR and physical device rendering/input still need testing. WebView DRM/sign-in may be restricted. Embedded websites must be HTTPS; external browser mode is retained. No native launcher/game integration or arbitrary application settings API.

## 0.9 module integration

The loopback server exposes the trusted lazy module assets, an opaque emulator helper with child-only CSP, and the SoundCloud widget origin in the parent frame policy. Retro Games browses granted folders directly. Choose a game to load it without a preview or import step. If the list is empty, grant a folder during setup and refresh. The granted Files surface also accepts uncompressed ROMs and matching .state files, bounded to 16 MiB. The native bridge remains capability-protected; the emulator child receives only the selected File and input masks. The 0.9 Android sources are updated; a signed APK and actual Quest/S22 validation require the Android build tools and the retained development signing key.

Controller bindings and thumb-rest turn mode are saved in the native preferences endpoint (validated, fixed control IDs). The right-stick-free game preset ignores broken right-stick input; choose Thumb rest or Stick click for world turning to avoid the right axis. Thumb rests depend on WebXR controller support and real-device testing.
