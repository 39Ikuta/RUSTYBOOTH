# Photobooth

Photobooth is a Windows x64 desktop app built with Tauri v2. Take a three-shot photo strip or a single Polaroid, or import JPEG and PNG images. A second window shows the live camera, recent shots and a QR code for the finished print when Google Drive is connected.

## Run the app

Open the [latest Windows x64 release](https://github.com/39Ikuta/RUSTYBOOTH/releases/latest) and download one file.

- **Installer** — Run the file ending in `_x64-setup.exe` to install Photobooth.
- **Standalone** — Save **Photobooth.exe** in a folder and double-click it. Microsoft Edge WebView2 Runtime is required.

Both downloads are unsigned. You can compare `Get-FileHash .\Photobooth.exe` or the installer’s SHA-256 hash with the value in the release notes. No Node.js or local server is needed.

The first public build uses a fresh settings profile on Windows. If you used a preview, export your event from that version before switching. Import it in Event studio and choose your save locations again. Existing photos stay in their original folders.

1. Open **Save locations** and choose a local folder. The default is `Downloads\Photobooth` in your Windows profile.
2. In **Event studio**, choose Christmas, Birthday, Wedding, Party, Waves or Classic. Customize the text, date, logo, backdrop, colors, music and voice reactions. **New event** starts a separate gallery. Changing a preset keeps the current gallery.
3. Choose **Try demo** to rehearse or **Start camera** to use a webcam. Pick a format and a 5 or 10 second timer. The timer runs before each shot.
4. Set Windows displays to **Extend** and select **Second screen**. Press **F** for full screen and **Esc** to exit. The guest window shows the finished print for five seconds, then returns to live video. With the camera off, it cycles through recent shots.

**Saving behavior** — The booth automatically saves finished camera prints and imports. Demo captures stay in memory unless you choose Download. Imported photos still save during a demo. Use **Download** to save an edited version or another copy.

## Hands-free start

Open **Settings**, turn on **Hand gestures**, choose **Open palm** or **Peace sign**, and select **Done**. Start the camera. Hold the selected sign steady for 1.5 seconds until the progress bar fills. One hold starts the full countdown sequence for a strip or Polaroid. Lower your hand and pose. The normal save locations apply, including any configured Drive folder.

The operator and guest screens show the same prompt. **Cancel** stops a countdown. After a session, lower the sign for at least 0.8 seconds to rearm. You can still take photos manually. Detection pauses during print review, saving, and settings changes. If saving fails, check the copy before enabling gestures again.

Gestures start off on every launch. Demo mode always uses manual controls. Recognition runs locally on reduced frames from the existing camera. The worker processes one frame at a time and sends no images to an external service. It requires a current WebView2 runtime with WebAssembly SIMD support.

## Google Drive and guest access

- For a second copy, select a streamed folder in Google Drive for desktop. Paste the matching folder link or let the app detect it. Select **Check & save**. A folder URL alone cannot upload files.
- Use a dedicated folder for each audience. The app leaves sharing permissions unchanged. The gallery filters by event, but anyone with folder access can still see other photos there.
- The app verifies that the individual file opens without sign-in before displaying its QR code. Select a previous shot to retrieve its code. Press **Q** to enlarge the code and use the arrow keys to browse the gallery.
- If Drive is offline, check the local copy and reconnect Drive. Use **Download** while the print is current to retry a failed folder write. Failed writes are not queued. If a local write fails, the app opens **Save As**.

**Using another PC** — Export the event in Event studio and import the JSON on the other PC. This transfers the design and event ID, including custom artwork. Photos and machine settings stay separate. Set up save locations on each PC.

## Build from source

Use Windows x64 with stable Rust MSVC, Visual Studio C++ Build Tools, the Windows SDK and WebView2. Run these PowerShell commands from the repository root.

```powershell
cargo build --locked --release --manifest-path src-tauri/Cargo.toml
$target = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { "src-tauri/target" }
$exe = Join-Path $target "release/photobooth.exe"
& $exe
```

For a Windows installer, run `tauri bundle --bundles nsis` from the repository root with the Tauri v2 CLI installed. The installer appears in `release/bundle/nsis` under the Cargo target directory.

## Test

Run the gesture timing tests with Node.js, then run the Rust tests and the Windows smoke test after building. The smoke test uses Python, Playwright and a temporary directory on NTFS. It launches the built executable with a synthetic 1080p camera, a separate WebView2 profile and simulated Drive folders.

```powershell
node --test tests/gesture-gate.cjs
cargo test --locked --release --manifest-path src-tauri/Cargo.toml
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r tests/requirements.txt
.\.venv\Scripts\python.exe tests/smoke.py $exe
```

## Repository contents

- [frontend](frontend/) contains the operator and guest windows, event editor, print layout and bundled media. The operator owns the camera and sends preview frames to the guest window.
- [src-tauri](src-tauri/) contains the Rust window controls, file operations, gallery and Drive link checks.
- [tests](tests/) contains the desktop smoke test. Rust unit tests live alongside the storage code.

Keep photos, exported designs, machine settings and signing keys outside the source tree. The build embeds the contents of `frontend/`, including files that Git ignores. Publish installers as release assets.

The local detector uses [MediaPipe Tasks Vision 0.10.35](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.35) with the [Gesture Recognizer v1 model](https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task). The [runtime license](frontend/assets/gestures/LICENSE) and runtime files are bundled alongside the model.

Bundled third-party notices are available for [Fredoka](frontend/assets/fredoka-license.txt), [Nunito](frontend/assets/nunito-license.txt), [Leckerli One](frontend/assets/leckerli-one-license.txt) and the [QR generator](frontend/assets/qrcode-license.txt).
