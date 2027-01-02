"""Independent selective edit and original-format SEG-Y copy checks."""
import os
from pathlib import Path
import shutil
import struct
import sys

from playwright.sync_api import sync_playwright
from test_record_review import synthetic


def apply_word(page, byte, value, kind='1'):
    page.fill('#byte', str(byte))
    page.select_option('#typ', kind)
    page.fill('#replacement', str(value))
    assert page.is_enabled('#wordApply'), page.inner_text('#wordNote')
    page.click('#wordApply')


def verify_edit(page, data, endian, screenshots=False):
    ev = page.evaluate
    size = struct.unpack_from(endian+'H', data, 3220)[0]
    fmt = struct.unpack_from(endian+'H', data, 3224)[0]
    stride = 240 + {1:4, 3:2, 5:4}[fmt]*size
    original = ev('Array.from(D.headers)')
    ev('usePool([9,8,7,6,5,4,3,2]);editPanel()')
    page.select_option('#wordPreset','121')
    assert page.input_value('#byte')=='121' and page.input_value('#typ')=='1'
    page.fill('#replacement','36')
    assert ev('wordRows.rows[0].cells[0].textContent')=='10'
    assert ev('wordRows.rows[0].cells[4].textContent')==('00 24' if endian=='>' else '24 00')

    def snap(key):
        if not screenshots:
            return
        for width, height, theme in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
            page.set_viewport_size(dict(width=width,height=height))
            ev(f'setTheme({theme})')
            assert ev('wordDesk.scrollWidth<=wordDesk.clientWidth+1')
            if os.getenv('SEIS3D_LOG_DIR'):
                page.mouse.move(1,1)
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'{key}-{width}-{theme}.png')

    snap('preview')
    page.click('#wordApply')
    assert page.is_enabled('#wordSave')
    assert page.is_disabled('#wordApply')
    snap('applied')
    # A second edit to a disjoint selection must not drop the first one.
    ev('usePool([0,1]);editPanel()')
    apply_word(page,123,17)
    assert '10 changed' in page.inner_text('#wordState')
    with page.expect_download() as download:
        page.click('#wordSave')
    copy = download.value.path()
    expected = bytearray(data)
    for j in range(10):
        word, value = (123,17) if j<2 else (121,36)
        struct.pack_into(endian+'h', expected, 3600+j*stride+word-1, value)
    assert copy.read_bytes()==expected
    page.click('#wordUndo')
    ev('editPanel()')
    assert '8 changed' in page.inner_text('#wordState')
    page.click('#wordUndo')
    assert ev('Array.from(D.headers)')==original
    ev('chooseAll();editPanel()')
    assert page.is_disabled('#wordSave')
    ev('closeLab()')
    print('Selective copy and undo passed', endian, fmt, (len(data)-3600)//stride, flush=True)
    return copy


def run():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        page=browser.new_page()
        page.set_default_timeout(12000)
        ev=page.evaluate
        errors=[]
        page.on('pageerror', lambda e:errors.append(str(e)))
        page.goto(sys.argv[1].split('#')[0]+'#nordbank')
        page.wait_for_function('D.demo')
        ev('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.reload()
        page.wait_for_function('D.demo')

        def load(name,data):
            page.set_input_files('#file',dict(name=name,mimeType='application/octet-stream',buffer=data))
            page.click('#skipSegy')
            page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)

        for endian in ('>','<'):
            data=synthetic(endian)
            load('Shelf-96.sgy',data)
            copy=verify_edit(page,data,endian,endian=='>')
            load('Shelf-96-edited.sgy',copy.read_bytes())
            assert ev('raw(0,123,2)===17&&raw(9,121,2)===36&&raw(10,121,2)===0')
            ev('editPanel()')
            page.locator('.wordBand i').nth(114).click()
            assert page.input_value('#byte')=='115'
            page.fill('#replacement','36')
            page.select_option('#typ','2')
            for start in [5,35,71,116,155,181,195,213,229,239]:
                page.fill('#byte',str(start))
                assert page.is_disabled('#wordApply')
            page.fill('#byte','121')
            for key,setting in [('shotLineByte',123),('line2D',dict(line=123,position=135,step=1))]:
                ev('([key,v])=>{D.options[key]=v;editPanel()}',[key,setting])
                page.fill('#replacement','36')
                page.select_option('#typ','2')
                assert page.is_disabled('#wordApply')
                ev('key=>delete D.options[key]',key)
            ev('fields[20][1]=123;editPanel()')
            page.select_option('#typ','2')
            page.fill('#replacement','36')
            assert page.is_disabled('#wordApply')
            ev('fields[20][1]=189;editPanel()')
            page.select_option('#typ','1')
            for value in ['32768','0.1','-32769']:
                page.fill('#replacement',value)
                assert page.is_disabled('#wordApply')
            # Reverting to original removes the net change. Undo restores it.
            ev('usePool([0]);editPanel()')
            apply_word(page,121,42)
            apply_word(page,121,0)
            assert page.is_disabled('#wordSave')
            page.click('#wordUndo')
            ev('editPanel()')
            assert page.is_enabled('#wordSave')
            page.click('#wordUndo')
            ev('editPanel()')
            apply_word(page,201,123.5,'6')
            assert ev('val(0,22)===123.5')
            page.click('#wordUndo')
            assert ev('val(0,22)===0')
        assert not errors,errors
        browser.close()


if __name__=='__main__':
    run()
