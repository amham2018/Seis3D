"""App setup, missing asset recovery and offline launch in a fresh browser profile."""
from pathlib import Path
import os
import shutil
import sys

from playwright.sync_api import sync_playwright


def run(url):
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page(viewport=dict(width=1200, height=750))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        ev, wait = page.evaluate, page.wait_for_function

        def capture(name):
            if os.environ.get('SEIS3D_LOG_DIR'):
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

        page.goto(url)
        wait('D.demo')
        wait('navigator.serviceWorker.ready.then(()=>true)')
        manifest = ev("fetch(document.querySelector('link[rel=manifest]').href).then(r=>r.json())")
        assert manifest['display'] == 'standalone' and manifest['scope'] == './'
        assert manifest['id'] == manifest['start_url'] == './index.html'
        assert [i['sizes'] for i in manifest['icons']] == ['192x192','512x512']
        page.click('#appSetup')
        wait("$('shellStatus').textContent.includes('Ready offline')")
        assert page.is_hidden('#repairShell')
        capture('ready')
        # Only remove an app icon in this disposable context.
        assert ev("""async()=>{
            const key=(await caches.keys()).find(k=>k.startsWith('seis3d-shell-'))
            return (await caches.open(key)).delete('./icon192.png')
        }""")
        page.click('#verifyShell')
        page.wait_for_selector('#repairShell')
        assert page.inner_text('#shellStatus').startswith('1 of ')
        capture('missing')
        page.context.set_offline(True)
        page.click('#repairShell')
        wait("!$('verifyShell').disabled")
        assert 'Restore failed' in page.inner_text('#shellStatus'), page.inner_text('#shellStatus')
        page.context.set_offline(False)
        page.click('#verifyShell')
        page.click('#repairShell')
        wait("$('shellStatus').textContent.includes('Ready offline')")
        assert ev('D.demo')
        page.context.set_offline(True)
        page.goto(url+manifest['start_url'][2:])
        wait('D.demo')
        page.click('#appSetup')
        wait("$('shellStatus').textContent.includes('Ready offline')")
        print(page.inner_text('#shellStatus'), flush=True)
        # Simulate the prompt lifecycle without installing software.
        ev("""window.dispatchEvent(Object.assign(new Event('beforeinstallprompt',{cancelable:true}),
            {prompt:async()=>{},userChoice:Promise.resolve({outcome:'dismissed'})}))""")
        page.click('#installApp')
        assert page.is_hidden('#installApp')
        ev("window.dispatchEvent(new Event('appinstalled'))")
        assert 'Installed' in page.inner_text('#installHelp')
        page.set_viewport_size(dict(width=390,height=760))
        assert ev("document.documentElement.scrollWidth<=innerWidth && lab.scrollWidth<=lab.clientWidth")
        assert not errors, errors
        browser.close()
        print('Manifest, setup, recovery, offline demo, simulated install events and mobile passed.')


if __name__ == '__main__':
    run(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
