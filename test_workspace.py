"""Check the responsive desktop panes in an offline installation."""
import os, shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=browser.new_page(viewport=dict(width=1500,height=900))
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.set_default_timeout(11000)
    ev=t.evaluate
    def shot(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            t.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'450.png'))
    t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    t.wait_for_function('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    t.context.set_offline(True)
    assert ev("$('inspector').contains($('gain')) && $('inspector').offsetWidth===252")
    shot('wide')
    # Simulate the installed window CSS in desktop Chromium without OS integration.
    ev("""() => {
      const rule=[...document.styleSheets[0].cssRules].find(r=>r.media?.mediaText.includes('window-controls-overlay'))
      rule.media.mediaText='screen'
    }""")
    assert t.inner_text('#captionFile')==ev('D.name')
    assert ev("$('caption').offsetHeight>0 && document.querySelector('footer').getBoundingClientRect().bottom<=innerHeight")
    shot('caption')
    ev('switchTab(1)')
    t.wait_for_timeout(300)
    shot('captionSection')
    t.focus('#rightSplit')
    t.keyboard.press('ArrowLeft')
    assert ev("$('inspector').offsetWidth===264")
    t.click('#inspectClose')
    t.reload()
    t.wait_for_function('D.demo')
    assert not t.is_visible('#inspector')
    t.keyboard.press('F8')
    assert ev("$('inspector').offsetWidth===264")
    t.click('#moreGain')
    gain=t.input_value('#gain')
    for w in [1024,390,1180,1200,1280]:
        t.set_viewport_size(dict(width=w,height=820))
        t.wait_for_function("id=>$(id).contains($('gain'))",arg='dock' if w<1180 else 'inspector')
        assert t.input_value('#gain')==gain
        assert t.is_visible('#inspectToggle')==(w>=1180)
        assert ev('document.documentElement.scrollWidth<=innerWidth')
    t.keyboard.press('F9')
    ev('setTheme(8);switchTab(1)')
    t.wait_for_timeout(300)
    shot('section')
    t.click('#inspectToggle')
    assert not t.is_visible('#inspector')
    assert not errors,errors
    browser.close()
    print('Offline pane persistence, shortcuts, display state and responsive layout passed.')
