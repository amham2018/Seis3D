"""Two complete SEG-Y surveys, offline recovery and independent byte comparisons."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import sys

from playwright.sync_api import sync_playwright
from test_header_copy import apply_word
from test_record_review import synthetic


def survey(endian):
    data = bytearray(synthetic(endian))
    struct.pack_into(endian+'H', data, 3254, 1 if endian=='>' else 2)
    for j in range(96):
        pos = 3600+j*752
        struct.pack_into(endian+'H', data, pos+88, 1)
        struct.pack_into(endian+'H', data, pos+114, 128)
        if endian=='<':
            struct.pack_into('<i', data, pos+188, 820+j//12)
    return bytes(data)


def reference(data, endian):
    expected = bytearray(data)
    for j in range(96):
        struct.pack_into(endian+'h', expected, 3600+j*752+120, 36 if endian=='>' else 48)
        if j<8:
            struct.pack_into(endian+'h', expected, 3600+j*752+122, 17)
    return expected


def digest(payload):
    return hashlib.sha256(json.dumps(payload, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        page = browser.new_page(viewport=dict(width=1440, height=900))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(sys.argv[1].split('#')[0]+'#nordbank')
        ev, wait = page.evaluate, page.wait_for_function
        wait('D.demo')
        ev('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.set_default_timeout(10000)

        def load(data, name='Shelf.sgy'):
            ev('window.testOld=D;true')
            page.set_input_files('#file', dict(name=name, mimeType='application/octet-stream', buffer=data))
            page.click('#skipSegy')
            wait("name=>D!==window.testOld&&D.name===name&&!D.preview", arg=name)

        def desk():
            page.click('#projectList')
            page.click('#openRecovery')
            wait('!recAdd.disabled')

        def snap(key, width, height, theme):
            page.set_viewport_size(dict(width=width, height=height))
            ev(f'setTheme({theme})')
            if os.getenv('SEIS3D_LOG_DIR'):
                page.mouse.move(1, 1)
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/f'{key}.png')
            assert ev('recDesk.scrollWidth<=recDesk.clientWidth+1')

        def imported(data, message):
            page.set_input_files('#recFile', dict(name='project.json', mimeType='application/json',
                                                  buffer=json.dumps(data).encode()))
            wait('!recLoad.disabled')
            assert message in page.inner_text('#recStatus'), page.inner_text('#recStatus')

        def save(button):
            with page.expect_download() as dl:
                page.click(button)
            return dl.value.path().read_bytes()

        for i, endian in enumerate(('>', '<')):
            data = survey(endian)
            load(data)
            ev('editPanel()')
            apply_word(page, 121, 36 if i==0 else 48)
            ev('usePool([7,6,5,4,3,2,1,0]); editPanel()')
            apply_word(page, 123, 17)
            page.click('#wordRecovery')
            wait('!recAdd.disabled')
            page.fill('#recLabel', ['North · gain review','South · gain review'][i])
            page.click('#recAdd')
            wait('n=>recEntries.rows.length===n&&!recSave.disabled', arg=i+1)
            assert page.is_disabled('#recRestore')
            if i:
                snap('captured', 1440, 900, 0)
                bundle = json.loads(save('#recSave'))
            page.keyboard.press('Escape')

        assert len(bundle['entries'])==2
        for endian, entry in zip(('>', '<'), bundle['entries']):
            data = survey(endian)
            assert entry['source']==digest([len(data),752,[hashlib.sha256(data).hexdigest()]])
            assert entry['checksum']==digest({k:v for k,v in entry.items() if k!='checksum'})
            assert len(entry['changes'])==104
            assert set(entry)=={'label','name','context','source','changes','checksum'}
        page.reload()
        wait('D.demo')
        assert ev('!recoveryEntries.length')
        load(survey('>'), 'North-renamed.sgy')
        desk()
        bad = json.loads(json.dumps(bundle))
        bad['entries'][1]['changes'][0][-1] = 57
        imported(bad, 'checksum mismatch')
        assert ev('!recoveryEntries.length')
        imported(bundle, 'ready for review')
        assert page.is_disabled('#recRestore')
        page.click('#recNext')
        assert '51–100' in page.inner_text('#recPage')
        page.click('#recPrev')
        snap('verified', 1200, 760, 8)
        page.locator('#recEntries button').nth(1).click()
        assert 'Source mismatch' in page.inner_text('#recStatus')
        assert 'Metres' in page.inner_text('#recMeta') and 'Feet' in page.inner_text('#recMeta')
        assert page.is_disabled('#recAgree')
        snap('mismatch', 1440, 900, 8)
        page.locator('#recEntries button').first.click()
        original = ev('Array.from(D.headers)')
        for endian in ('>', '<'):
            if endian=='<':
                load(survey('<'))
                desk()
                assert ev('recEntries.rows[1].classList.contains("chosen")')
                original = ev('Array.from(D.headers)')
            page.check('#recAgree')
            if endian=='<':
                snap('approved', 1200, 760, 0)
            page.click('#recRestore')
            assert '96 changed' in page.inner_text('#wordState')
            assert save('#wordSave') == reference(survey(endian), endian)
            page.click('#wordUndo')
            assert ev('Array.from(D.headers)')==original
            assert ev('headerJournals.get(D).size===0')
            print('Recovered and undid 104 changed bytes in 96 traces',endian,flush=True)

        # A same-name, same-size source with one different sample must fail.
        altered = bytearray(survey('>'))
        altered[-1] ^= 1
        load(bytes(altered))
        desk()
        assert page.is_disabled('#recAgree') and 'Source mismatch' in page.inner_text('#recStatus')
        page.keyboard.press('Escape')
        load(survey('>'))
        ev('D.options.shotLineByte=121')
        desk()
        assert 'Settings differ' in page.inner_text('#recStatus') and page.is_disabled('#recAgree')
        page.keyboard.press('Escape')
        ev('delete D.options.shotLineByte')
        desk()
        # A correctly checksummed file is still untrusted. Protect identity bytes.
        locked = bundle['entries'][0].copy()
        del locked['checksum']
        locked['changes'] = [[1, 1, 0, 1]]
        locked['checksum'] = digest(locked)
        imported(dict(schema=bundle['schema'],entries=[locked]), 'Protected byte')
        assert page.is_disabled('#recAgree')
        page.click('#recRemove')
        assert ev('recoveryEntries.length===2')
        page.keyboard.press('Escape')

        # Cross the 4 MiB record boundary and check the final partial block.
        data = survey('>')
        full = data[:3600]+data[3600:]*60
        load(full, 'Long.sgy')
        desk()
        page.click('#recAdd')
        wait('recEntries.rows.length===3&&!recSave.disabled')
        leaf = 3600+(4194304//752)*752
        expected = digest([len(full),752,[hashlib.sha256(b).hexdigest() for b in (full[:leaf],full[leaf:])]])
        assert page.inner_text('#recHash')==expected
        assert page.is_disabled('#recAgree')
        print('Verified two-block identity and all conflict checks', flush=True)
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    run()
