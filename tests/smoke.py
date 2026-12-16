"""Exercise the compiled Windows desktop booth with WebView2's synthetic webcam."""
from pathlib import Path
import os
import json
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright


def wait_until(view, expression):
    # Poll via CDP so the app's strict script policy stays in effect.
    for _ in range(80):
        if view.evaluate(expression):
            return
        view.wait_for_timeout(75)
    raise AssertionError(expression)


def close_window(pid, is_guest):
    """Send a native close to the matching Tauri window, not just its WebView."""
    import ctypes
    from ctypes import wintypes as w
    user = ctypes.windll.user32
    matches = []

    @ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    def collect(handle, _):
        owner = w.DWORD()
        user.GetWindowThreadProcessId(handle, ctypes.byref(owner))
        if owner.value == pid and user.IsWindowVisible(handle):
            title = ctypes.create_unicode_buffer(256)
            user.GetWindowTextW(handle, title, len(title))
            if 'Photobooth' in title.value and ('Guest' in title.value) == is_guest:
                matches.append(handle)
        return True

    user.EnumWindows(collect, 0)
    assert len(matches) == 1
    assert user.PostMessageW(matches[0], 0x0010, 0, 0)


def run(exe, profile):
    fixture = profile.parent / 'camera.y4m'
    with fixture.open("wb") as f:
        f.write(b"YUV4MPEG2 W1920 H1080 F24:1 Ip A1:1 C420jpeg\n")
        for i in range(12):
            f.write(b"FRAME\n" + bytes([80+5*i]) * (1920*1080) + bytes([120]) * (1920*1080//2))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        endpoint = f"http://127.0.0.1:{sock.getsockname()[1]}"
        flags = (f"--remote-debugging-port={sock.getsockname()[1]} "
                 "--use-fake-device-for-media-stream --use-fake-ui-for-media-stream "
                 f'--use-file-for-fake-video-capture="{fixture}" '
                 "--mute-audio")
    local = profile.parent / 'Local'
    drive = profile.parent / 'Streamed'
    drive.mkdir()
    fixture_id = 'testFolder123456'
    Path(str(drive)+':user.drive.id').write_text(fixture_id)
    config = profile.parent / 'config'
    settings = config / 'app.rustybooth.desktop' / 'storage.json'
    settings.parent.mkdir(parents=True)
    settings.write_text(json.dumps(dict(localFolder=str(local), folder='', link='')))
    env = dict(os.environ, LOCALAPPDATA=str(config), WEBVIEW2_USER_DATA_FOLDER=str(profile),
               WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=flags)
    process = subprocess.Popen([exe], env=env)
    try:
        with sync_playwright() as p:
            for _ in range(80):
                try:
                    urlopen(endpoint + '/json/version', timeout=.4).close()
                    break
                except OSError:
                    if process.poll() is not None:
                        raise RuntimeError("Photobooth exited before connecting")
                    time.sleep(.2)
            browser = p.chromium.connect_over_cdp(endpoint)
            context = browser.contexts[0]
            errors = []
            context.on("weberror", lambda error: errors.append(str(error.error)))
            context.on("console", lambda msg: print("Console:", msg.text[:180])
                       if msg.type == "error" else None)
            page = context.pages[0]
            page.set_default_timeout(8000)
            page.wait_for_load_state("networkidle")
            print("Loaded", page.url, page.title(), page.viewport_size)
            assert page.evaluate("studio.storage.localFolder") == str(local)
            assert "Local auto-save on" in page.locator("body").inner_text()
            page.click('#storageButton')
            page.fill('[name=folder]',str(drive))
            page.fill('[name=link]','https://drive.google.com/drive/folders/anotherFolder')
            page.click('#storageForm .primary')
            wait_until(page, "document.querySelector('#storageMessage').innerText.includes('does not match')")
            page.fill('[name=link]','')
            page.click('#storageForm .primary')
            page.locator('#storage').wait_for(state='hidden')
            assert json.loads(settings.read_text())['link'].endswith(fixture_id)
            print("PASS isolated local and streamed folder settings, mismatch rejected")
            page.screenshot(path=str(profile.parent / 'operator.png'))
            assert page.evaluate("isSecureContext && !!navigator.mediaDevices")
            assert page.evaluate("document.querySelectorAll('#looks button').length") == 6
            page.locator('#audio').click()
            page.locator('#display').click()

            def get_guest():
                for _ in range(60):
                    for view in context.pages:
                        if "guest.html" in view.url and not view.is_closed():
                            view.wait_for_load_state("networkidle")
                            view.set_default_timeout(8000)
                            return view
                    page.wait_for_timeout(150)
                raise AssertionError("Guest did not launch: " + page.locator('#notice').text_content())

            guest = get_guest()
            print("Guest", guest.url)
            assert page.title() == 'Photobooth'
            assert guest.title() == 'Photobooth | Guest display'
            assert page.evaluate("studio.active.eventName") == 'Photobooth'
            page.click('#settingsButton')
            assert not page.is_checked('#handEnabled')
            assert page.is_checked('[value=Open_Palm]')
            assert page.locator('#handOptions input').first.is_disabled()
            page.check('#handEnabled')
            page.click('#settings [data-close]')
            page.locator('#demo').click()
            assert page.locator('#handHint').is_hidden()
            guest.locator('#feed').wait_for(state='visible')
            guest.screenshot(path=str(profile.parent / 'demo.png'))
            await_frame = "document.querySelector('#feed').width === 960"
            wait_until(guest, await_frame)
            assert guest.locator('video').count() == 0
            page.locator('#stop').click()
            guest.locator('#feed').wait_for(state='hidden')
            print("PASS demo camera, guest transport and stop")
            page.bring_to_front()
            context.grant_permissions(['camera'], origin=page.url)
            page.evaluate("""() => {
              const devices = navigator.mediaDevices;
              const real = devices.getUserMedia.bind(devices);
              window.calls = 0;
              devices.getUserMedia = opts => {
                if (!window.calls++) return Promise.reject(new DOMException('denied','NotAllowedError'));
                return real(opts).then(s=>{
                  const t=s.getVideoTracks()[0];
                  window.result = [t.getSettings().width, t.readyState];
                  t.addEventListener('ended',()=>console.error('Track ended', t.readyState));
                  return s;
                }).catch(e => {console.error(e.name + ': ' + e.message); throw e});
              };
            }""")
            page.locator('#start').click()
            wait_until(page, "document.querySelector('#notice').textContent.includes('blocked')")
            page.locator('#start').click()
            page.locator('video').wait_for(state='visible')
            assert page.evaluate("window.result") == [1920, 'live']
            guest.locator('#feed').wait_for(state='visible')
            print("PASS simulated denial and retry, camera live")
            wait_until(page, "handsFree.hint?.text.includes('Open palm')")
            wait_until(guest, "document.querySelector('#handHint').textContent.includes('Open palm')")
            page.click('#settingsButton')
            page.locator('[value=Victory]').check()
            page.click('#settings [data-close]')
            wait_until(guest, "document.querySelector('#handHint').textContent.includes('Peace sign')")
            page.click('#settingsButton')
            page.uncheck('#handEnabled')
            page.click('#settings [data-close]')
            wait_until(guest, "document.querySelector('#handHint').hidden")
            assert page.evaluate("handsFree.hint === null && window.calls === 2")
            print("PASS gesture defaults, local worker, live guest hints and off switch")
            page.locator('#formats button').nth(1).click()
            page.select_option('#seconds','10')
            page.locator('#start').click()
            wait_until(guest, "document.querySelector('#timer').textContent === '10'")
            page.locator('#start').click()
            wait_until(guest, "!document.querySelector('#timer').textContent")
            page.select_option('#seconds','5')
            page.locator('#start').click()
            guest.locator('#printPreview').wait_for(state="visible",timeout=12000)
            start = time.monotonic()
            assert guest.evaluate("document.querySelector('#printPreview').naturalHeight") == 1190
            guest.screenshot(path=str(profile.parent / 'print.png'))
            guest.locator('#printPreview').wait_for(state="hidden")
            duration = time.monotonic()-start
            assert 4.3 <= duration <= 5.7, duration
            assert guest.locator('#feed').is_visible()
            saved = list(local.glob('*.png'))
            assert saved[0].name.startswith('PHOTOBOOTH-Polaroid-')
            assert len(saved)==1 and saved[0].read_bytes()==(drive/saved[0].name).read_bytes()
            assert guest.locator('#total').inner_text()=='1'
            assert guest.locator('#qrImage').is_hidden()
            print("PASS local + Drive identical PNG, no QR without file identity")
            print("PASS cancel, Polaroid and live return", round(duration,2))
            close_window(process.pid, True)
            guest.wait_for_event('close',timeout=5000)
            page.wait_for_timeout(800)
            page.locator('#display').click()
            guest = get_guest()
            guest.locator('#feed').wait_for(state='visible')
            assert page.evaluate("window.calls") == 2
            print("PASS reopen guest with no new camera acquisition")
            page.select_option('#type','JPEG')
            page.locator('#formats button').first.click()
            page.locator('#start').click()
            guest.locator('#printPreview').wait_for(state="visible",timeout=30000)
            assert guest.evaluate("document.querySelector('#printPreview').naturalHeight") == 2650
            assert page.evaluate("window.calls") == 2
            wait_until(page, "document.querySelector('#driveStatus').textContent.includes('Saved to Drive folder')")
            strip = next(local.glob('*Strip*.jpeg'))
            assert strip.read_bytes()==(drive/strip.name).read_bytes()
            assert strip.read_bytes().startswith(b'\xff\xd8\xff')
            print("PASS three-shot JPEG strip on same camera")
            page.locator('#clear').click()
            guest.locator('#printPreview').wait_for(state="hidden")
            guest.locator('#feed').wait_for(state="hidden")
            page.locator('#files').set_input_files(str(profile.parent / 'demo.png'))
            guest.locator('#printPreview').wait_for(state='visible')
            assert page.locator('#showPrint').is_enabled()
            assert not errors, errors
            print("PASS reset and PNG import")
            guest.locator('#full').click()
            wait_until(guest, "window.innerWidth >= screen.width - 4")
            guest.bring_to_front()
            guest.keyboard.press('Escape')
            wait_until(guest, "window.innerWidth < screen.width - 4")
            print("PASS guest full screen and Escape")
            page.click('#design')
            assert page.locator('#presets button').count()==6
            page.click('#newEvent')
            page.fill('#eventName','Test Birthday')
            page.fill('#greeting','Welcome, friends!')
            page.click('#applyEvent')
            wait_until(guest, "document.querySelector('header strong').innerText==='Welcome, friends!'")
            wait_until(guest, "document.querySelector('#total').innerText==='0'")
            assert guest.locator('#qrImage').is_hidden()
            print('PASS theme sync and event gallery isolation')
            page.locator('#files').set_input_files(str(strip))
            guest.locator('#printPreview').wait_for(state='visible')
            wait_until(page, "document.querySelector('#driveStatus').textContent.includes('Saved to Drive folder')")
            assert len(list(drive.glob('*-e*.jpeg')))==1
            assert not errors, errors
            print('PASS JPEG import, event ID, dual save')
            close_window(process.pid, False)
            process.wait(timeout=8)
            print("PASS shutdown")
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=10)


if __name__ == '__main__':
    out = Path(tempfile.mkdtemp(prefix='photobooth-smoke-'))
    print('Synthetic test output', out)
    run(Path(sys.argv[1]).resolve(), out / "webview")
