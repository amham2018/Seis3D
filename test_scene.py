"""Compare projected picks against an independent orthographic ray reference."""
import json
from pathlib import Path
import shutil
import sys
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright


def rays(width, height, yaw, pitch, zoom, dx, dy, scale, shape, indices):
    # Construct rays in physical display space before scaling to index axes.
    center = np.array([width/2+dx, height/2+dy])
    span = min(.56*width, .68*height)*zoom
    right = np.array([np.cos(yaw), -np.sin(yaw), 0])
    down = np.array([np.sin(yaw)*np.sin(pitch), np.cos(yaw)*np.sin(pitch), np.cos(pitch)])
    eye = np.cross(down, right)
    size = np.array([1., .83, .77*scale])
    planes = ((indices+.5)/shape-.5)*size
    for x in range(26, width-25, 31):
        for y in range(27, height-25, 29):
            u, v = ([x,y]-center)/span
            origin = right*u+down*v
            hits = []
            for axis in range(3):
                if abs(eye[axis]) < 1e-10:
                    continue
                dist = (planes[axis]-origin[axis])/eye[axis]
                cell = ((origin+dist*eye)/size+.5)*shape
                if np.all(cell>=0) and np.all(cell<shape):
                    hits.append((dist, axis, cell))
            if hits:
                hits.sort(reverse=True, key=lambda hit:hit[0])
                yield x,y,hits


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport=dict(width=1340,height=900),device_scale_factor=2)
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/')
    wait, ev = page.wait_for_function, page.evaluate
    wait('D.demo')
    ev('navigator.serviceWorker.ready.then(()=>true)')
    page.context.set_offline(True)
    page.reload()
    wait('D.demo')
    cube = np.arange(7*9*13,dtype='f4').reshape(7,9,13)
    path = Path(folder)/'scene.npy'
    np.save(path,cube)
    axes = Path(str(path)+'.json')
    axes.write_text(json.dumps(dict(schema='seis3d.axes.v1',shape=cube.shape,
        inline=[50,-2],crossline=[-10,3],vertical=[150,2.5,'m'])))
    page.set_input_files('#file',[axes,path])
    # Exercise single-scene projection explicitly.
    wait("D.name==='scene.npy'&&volume&&!D.preview")
    page.select_option("#mode",index=0)
    shape = np.array([9,7,13])
    indices = np.array([4,3,6])
    view = page.locator('#view')
    for i,j in [(0,0),(8,0),(0,6),(8,6)]:
        width,height=ev('B=4;A=3;Z=6;switchTab(0);yaw=0;pitch=1.52;paint();[W,L]')
        span=min(.56*width,.68*height)
        px=width/2+span*((i+.5)/9-.5)
        py=height/2+span*.83*((j+.5)/7-.5)*np.sin(1.52)
        view.click(position=dict(x=round(px),y=round(py)))
        assert ev('[B,A,Z,amp(trace,Z)]')==[i,j,6,cube[6-j,i,6]]
    total = overlaps = 0
    faces = set()
    for angle in [0.,.63,2.32,3.78,5.12]:
        width,height = ev("""angle=>{
          B=4;A=3;Z=6;switchTab(0);yaw=angle;pitch=.54;zoom=1.1;dx=19;dy=-15;
          $('vert').value=125;paint();return [W,L]
        }""",angle)
        tests = list(rays(width,height,angle,.54,1.1,19,-15,1.25,shape,indices))
        actual = ev("pts=>pts.map(([x,y])=>probe(x,y))",[[x,y] for x,y,_ in tests])
        for (_,_,hits),text in zip(tests,actual,strict=True):
            _,axis,cell = hits[0]
            x,y,z = cell.astype(int)
            record = (6-y)*9+x
            assert f'Source trace {record+1} ·' in text and f'Sample {z} ·' in text, (angle,hits,text)
            assert text.endswith(f'amplitude {int(cube[6-y,x,z])}'),text
            faces.add(axis)
            total += 1
            overlaps += len(hits)>1
        px,py,hits = next(t for t in tests if len(t[2])>=2 and
                            np.min(np.abs(t[2][0][2]-np.round(t[2][0][2])))>.25)
        x,y,z = hits[0][2].astype(int)
        view.click(position=dict(x=px,y=py))
        assert ev('[B,A,Z]')==[x,y,z]
        assert ev('[yaw,pitch,zoom,dx,dy]')==[angle,.54,1.1,19,-15]
        assert ev('[num("nB"),num("nA"),num("nZ")]')==[-10+3*x,38+2*y,150+2.5*z]
    assert faces=={0,1,2} and overlaps>50
    # A non-finite front sample reveals the next visible slice.
    ev('B=4;A=3;Z=6;paint()')
    sx,sy,layers = next(t for t in tests if len(t[2])>1 and
                         np.any(t[2][0][2].astype(int)!=t[2][1][2].astype(int)))
    front = layers[0][2].astype(int)
    back = layers[1][2].astype(int)
    text = ev('''([x,y,z,u,v])=>{
        const i=at(x,y)*D.n+z,old=D.values[i]
        D.values[i]=NaN;paint()
        const result=probe(u,v)
        D.values[i]=old;paint()
        return result
    }''',[*front.tolist(),sx,sy])
    assert f'Source trace {(6-back[1])*9+back[0]+1} ·' in text and f'Sample {back[2]} ·' in text
    before = ev('[B,A,Z]')
    box = view.bounding_box()
    cx,cy = box['x']+px,box['y']+py
    page.mouse.move(cx,cy)
    page.mouse.down()
    page.mouse.move(cx+34,cy+10)
    page.mouse.move(cx,cy)
    page.mouse.up()
    assert ev('[B,A,Z]')==before
    view.click(position=dict(x=px,y=py))
    assert ev('[B,A,Z]')!=before
    page.click('#tabs button:last-child')
    assert ev('trace')==(6-y)*9+x
    view.click(position=dict(x=91,y=height/2))
    assert ev('Z')==0
    page.click('#tabs button:first-child')
    page.select_option('#mode',index=2)
    assert 'Depth (m) 150 · Sample 0' in page.inner_text('#linkedReadout')
    assert not errors,errors
    print(total,'ray picks including',overlaps,'overlaps passed')
    browser.close()
