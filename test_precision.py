"""Precision controls on the public synthetic demo."""
from pathlib import Path
import os
import shutil
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=browser.new_page(viewport=dict(width=1320,height=950))
    errors=[]
    t.on('pageerror',lambda e: errors.append(str(e)))
    ev=t.evaluate
    t.set_default_timeout(12000)
    t.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/').split('#')[0]+'#nordbank')
    t.wait_for_function('D.demo')

    def snap(name):
        if os.getenv('SEIS3D_LOG_DIR'):
            t.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(name+'.png'))

    def enter(selector,value):
        t.fill(selector,value)
        t.press(selector,'Enter')

    assert t.locator('#dock input[type=range]:visible').count()==0
    snap('precisionDark')
    t.click('#nextA')
    assert ev('num("nA")')==1064
    t.click('#prevB')
    assert ev('num("nB")')==2089
    t.click('#nextZ')
    assert ev('num("nZ")')==668
    enter('#nZ','665')
    assert ev('num("nZ")')==664
    enter('#nA','-9999')
    assert t.is_disabled('#prevA') and ev('A')==0
    enter('#nA','1063')
    t.press('#nA','ArrowUp')
    assert ev('num("nA")')==1064
    enter('#nA','')
    assert ev('num("nA")')==1064
    ev('setTheme(13);setPalette(1)')
    t.click('#moreGain')
    assert ev('num("gain")')==105
    enter('#gain','135')
    t.select_option('#scaleChoice','150')
    assert ev('V===1.5 && Math.abs(limit-clip/1.35)<1e-6')
    snap('precisionLight')
    t.select_option('#scaleChoice','custom')
    enter('#scaleValue','163')
    assert ev('V===1.63 && num("vert")===163')
    enter('#gain','0')
    assert ev('num("gain")')==135
    t.check('#flip')
    t.click('#resetAmplitude')
    assert ev('V===1 && num("gain")===100 && !$("flip").checked')
    t.click('#quickWig')
    enter('#spacing','17')
    enter('#stroke','1.5')
    assert ev('wiggleSpace===17&&strokeSize===1.5')
    assert t.locator('#dock input[type=range]:visible').count()==0
    snap('precisionWiggle')
    t.press('#strength','End')
    assert ev('fillOpacity===1')
    t.press('#strength','Home')
    assert ev('fillOpacity===0')
    t.press('#stroke','ArrowRight')
    assert ev('strokeSize===1.75')
    t.click('#tree button:text-is("3D volume")')
    t.select_option('#mode',index=3)
    enter('#clipX','74')
    assert ev('num("clipX")===74')
    assert t.locator('#dock input[type=range]:visible').count()==0
    t.select_option('#mode',index=0)
    for w in (768,390):
        t.set_viewport_size(dict(width=w,height=820))
        assert ev('$("dock").scrollWidth<=$("dock").clientWidth')
    assert not errors,errors
    print('Precision, physical steps, gain, custom scale, reset, wiggle and narrow panels passed.')
    browser.close()
