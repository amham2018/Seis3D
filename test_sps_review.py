"""Independent SPS 2.1 station, relation and SEG-Y midpoint checks."""
from collections import Counter
import json
import math
import os
from pathlib import Path
import shutil
import struct
import sys

from playwright.sync_api import sync_playwright


def fixture(defects=True):
    # Coordinates are tenths of a metre. Negative X bin edges and exact
    # positive boundaries exercise floor assignment without rounded floats.
    hdr = ['H00 SPS format version number   SPS 2.1;',
           'H20 Description of grid units   METERS;',
           'H201Factor to meter                  1.00000000']
    lines = {k:hdr.copy() for k in 'SRX'}
    sources,receivers = {},{}
    for k,points,count,line in [('S',sources,16,100),('R',receivers,12,200)]:
        for j in range(count):
            x,y = (j*300-2000,21000+j*250) if k=='S' else (j*500-2250,21250+j%3*500)
            points[j]=(x,y)
            num = 10 + j*2.5
            row = (f'{k}{line:10.2f}{num:10.2f}  1' + ('V1' if k=='S' else 'G1') +
                   ' '*20+f'{x/10:9.1f}{y/10:10.1f}  10.0'+'001120000')
            assert len(row)==80
            if defects and k=='R' and j==10:
                continue
            lines[k].append(row)
            if defects and k=='S' and j==13:
                lines[k].append(row)
    data=bytearray(b'C01 SYNTHETIC ACQUISITION'.ljust(3200)+bytes(400))
    for pos,value in [(3217,2000),(3221,64),(3225,5),(3229,5),(3255,1),(3501,256),(3503,1)]:
        struct.pack_into('>H',data,pos-1,value)
    def cell(s,g):
        return (s[0]+g[0])//500,(s[1]+g[1])//500
    plan,actual=Counter(),Counter()
    vectors={}
    for i,s in sources.items():
        ffid=1001+i
        first,last=(10,37.5) if i%2==0 else (37.5,10)
        row=(f'X{"A":>6}{ffid:8d}11{100:10.2f}{10+i*2.5:10.2f}1{1:5}{12:5}1'
             f'{200:10.2f}{first:10.2f}{last:10.2f}1')
        assert len(row)==80
        lines['X'].append(row)
        if defects and i==15:
            lines['X'].append(row)
        for ch in range(1,13):
            j=ch-1 if i%2==0 else 12-ch
            g=receivers[j]
            if not defects or (i not in (13,15) and j!=10):
                plan[cell(s,g)]+=1
                dx,dy=g[0]-s[0],g[1]-s[1]
                vectors[f'{ffid}/{ch}']=(math.hypot(dx,dy)/10,(90-math.degrees(math.atan2(dy,dx)))%360)
            if defects and (i,ch)==(1,3):
                continue
            offset=round(math.dist(s,g)/10)*(-1 if g[0]<s[0] else 1)
            units=1
            if defects:
                if (i,ch)==(0,1):
                    g=g[::-1]
                if (i,ch)==(0,2):
                    offset+=100
                if (i,ch)==(0,3):
                    units=3
                if (i,ch)==(0,4):
                    g=(g[0]+500,g[1])
            h=bytearray(240)
            for pos,value in [(9,ffid),(13,ch),(37,offset)]:
                struct.pack_into('>i',h,pos-1,value)
            struct.pack_into('>h4ih',h,70,-10,*s,*g,units)
            struct.pack_into('>HH',h,114,64,2000)
            record=h+struct.pack('>64f',*(math.sin(t/3-i/8-ch/6) for t in range(64)))
            for _ in range(2 if defects and (i,ch)==(3,5) else 1):
                data.extend(record)
                if units==1:
                    actual[cell(s,g)]+=1
    return bytes(data),{k:('\r\n'.join(v)+'\r\n').encode() for k,v in lines.items()},plan,actual,vectors


def run():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        page=browser.new_page(viewport=dict(width=1440,height=900))
        ev=page.evaluate
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(sys.argv[1].split('#')[0]+'#nordbank')
        page.wait_for_function('D.demo')
        ev('navigator.serviceWorker.ready.then(()=>true)')
        page.context.set_offline(True)
        page.reload()
        page.wait_for_function('D.demo')
        page.set_default_timeout(8000)

        def upload(node,name,data):
            page.set_input_files(node,dict(name=name,mimeType='application/octet-stream',buffer=data))

        def snap(key):
            assert ev('spsDesk.scrollWidth<=spsDesk.clientWidth+1')
            assert ev('spMapPane.hidden || spMap.clientHeight===spMap.parentNode.clientHeight')
            if os.getenv('SEIS3D_LOG_DIR'):
                page.mouse.move(1,1)
                page.screenshot(path=Path(os.environ['SEIS3D_LOG_DIR'])/(key+'.png'))

        for defects in (False,True):
            data,files,plan,actual,vectors=fixture(defects)
            name='Meridian-QC.sgy' if defects else 'Meridian.sgy'
            upload('#file',name,data)
            page.click('#skipSegy')
            page.wait_for_function('name=>D.name===name&&!D.preview',arg=name)
            page.click('#menus button:text-is("QC")')
            page.click('#popup button:has-text("SPS geometry review")')
            for k,v in files.items():
                upload('#sp'+k,'Meridian.'+k.lower()+'ps',v)
            page.click('#spRun')
            page.wait_for_selector('#spResults')
            with page.expect_download() as dl:
                page.click('#spJson')
            audit=json.loads(dl.value.path().read_text())
            c=audit['counts']
            print('Planted defects',defects,c,flush=True)
            assert c['planned']==sum(plan.values()) and c['observed']==sum(actual.values())
            assert c['changedBins']==sum(plan[k]!=actual[k] for k in plan.keys()|actual.keys())
            assert {(b['east']//25,b['north']//25):(b['plan'],b['actual']) for b in audit['fold']}=={
                k:(plan[k],actual[k]) for k in plan.keys()|actual.keys()}
            for row in audit['rows']:
                e=row['plan'].get('expected')
                if e:
                    distance,angle=vectors[row['key']]
                    assert abs(distance-e['distance'])<1e-9 and abs(angle-e['azimuth'])<1e-9
            if not defects:
                assert c['exceptions']==0
                # Keep the point ID and XY fixed while omitting the decimal points.
                implicit=files['S'].replace(b'     10.00',b'      1000',1).replace(b'   -200.0',b'    -2000',1)
                assert implicit!=files['S']
                upload('#spS','implied.sps',implicit)
                page.click('#spRun')
                page.wait_for_selector('#spResults')
                assert 'Exceptions 0 ' in page.inner_text('#spStatus')
                for old,new in [(b'SPS 2.1;',b'SPS 1.0;'),(b'METERS;',b'FEET;')]:
                    upload('#spX','wrong.xps',files['X'].replace(old,new))
                    assert page.is_disabled('#spJson')
                    page.click('#spRun')
                    page.wait_for_function('spStatus.textContent.includes("Expected")')
                first=files['X'].splitlines()[3]
                upload('#spX','components.xps',files['X'].replace(first,first[:48]+b'3'+first[49:]))
                page.click('#spRun')
                page.wait_for_function('spStatus.textContent.includes("one channel")')
                ev('closeLab()')
                continue
            flags=Counter(flag for row in audit['rows'] for flag in row['flags'])
            print(flags,flush=True)
            assert flags==Counter({'Duplicate S':12,'Missing R':15,'Duplicate X':12,'Missing trace':1,
                'Duplicate trace':2,'Offset':1,'Receiver XY':1,'Receiver XY swap?':1,'Fold bin':2,'Nonlinear or unset units':1})
            assert audit['rows'][0]['offset']<0
            assert audit['rows'][0]['azimuthError']==-180
            assert audit['rows'][0]['trace']==1 and audit['rows'][0]['receiverError']>3000
            assert audit['repeatedKeys']['S'][0]['key']=='100/42.5/1'
            assert len(audit['repeatedKeys']['X'])==12
            assert c['exceptions']==45 and c['changedBins']==30
            assert audit['rows'][-1]['key']=='1002/3' and audit['rows'][-1]['trace'] is None
            for width,height,theme in [(1440,900,0),(1200,760,8),(1440,900,8),(1200,760,0)]:
                page.set_viewport_size(dict(width=width,height=height))
                ev(f'setTheme({theme})')
                page.select_option('#spFilter',index=1)
                page.select_option('#spView',index=0)
                snap(f'review-{width}-{theme}')
                page.select_option('#spFilter',index=2)
                assert page.is_disabled('#spOpen') and '1002/3' in page.inner_text('#spKey')
                page.select_option('#spView',index=1)
                snap(f'missing-{width}-{theme}')
                page.select_option('#spFilter',index=0)
                page.select_option('#spView',index=0)
                # Independently project a known changed cell using the Python plan.
                left,bottom=map(min,zip(*plan))
                right,top=map(max,zip(*plan))
                box=page.locator('#spMap').bounding_box()
                w,h=box['width'],box['height']
                scale=min((w-16)/(right-left+1),(h-48)/(top-bottom+1))
                page.mouse.click(box['x']+w/2+(8-(left+right)/2)*scale,box['y']+h/2+((top+bottom)/2-91)*scale)
                assert page.inner_text('#spCell')=='E 200 · N 2275'
                assert page.locator('#spRows tr').count()==5
                snap(f'map-{width}-{theme}')
                page.select_option('#spView',index=2)
                page.locator('#spBins button').first.click()
                snap(f'bin-{width}-{theme}')
                page.click('#spReset')
            page.locator('#spBins button').first.click()
            assert page.inner_text('#spCell') and page.locator('#spRows tr').count()
            page.click('#spReset')
            page.locator('#spRows button').nth(3).click()
            page.click('#spOpen')
            assert ev('trace===3&&tab===5')
        assert not errors,errors
        browser.close()


if __name__=='__main__':
    run()
