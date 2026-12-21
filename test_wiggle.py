"""Exercise dense and resolved seismic lobes at actual canvas pixel positions."""
import shutil
import sys
import tempfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/'
with tempfile.TemporaryDirectory() as directory, sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width':1280, 'height':720})
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.goto(url)
    page.wait_for_function('D.demo')
    ev = page.evaluate

    def load(name, values):
        file = Path(directory)/name
        np.save(file, values.astype('f'))
        page.set_input_files('#file', str(file))
        page.wait_for_function('s=>D.name===s&&!D.preview', arg=name)

    load('dense.npy', np.tile(np.sin(np.arange(4000)*np.pi/8), (60,1)))
    page.click('#quickWig')
    page.locator('#strength').press('End')
    for mode in (5,6):
        page.select_option('#renderStyle', str(mode))
        red, blue = ev("""()=>{
            const data=c.getImageData(200,160,300,120).data
            let red=0,blue=0
            for(let i=0;i<data.length;i+=4){
              const rgb=(data[i]<<16)+(data[i+1]<<8)+data[i+2]
              if(rgb===(style===5?0xff7869:0xc32537))red++
              if(rgb===(style===5?0x5cbaff:0x1456be))blue++
            }
            return [red,blue]
        }""")
        assert min(red,blue)>2000 and .8<red/blue<1.25,(mode,red,blue)
    page.select_option('#lobeMode','5')
    page.uncheck('#fillOutline')
    load('resolved.npy', np.tile([1.,1.,0.,-1.,-1.,np.nan,1.,1.],(5,1)))
    def sample(position):
        return ev("""z=>{
            const x=W/2+15, y=(L-135)*V*((z+.5)/8-.5)+L/2
            return [-20,20].map(dx=>{
                let [r,g,b]=c.getImageData(x+dx,y,1,1).data
                return (r<<16)+(g<<8)+b
            })
        }""",position)
    bg,red,blue = 0x0d1520,0xff7869,0x5cbaff
    assert sample(.5)==[bg,red] and sample(3.5)==[blue,bg]
    assert sample(2)==sample(5)==[bg,bg]
    page.check('#flip')
    assert sample(.5)==[blue,bg] and sample(3.5)==[bg,red]
    page.select_option('#lobeMode','3')
    assert sample(.5)==[bg,bg] and sample(3.5)==[bg,red]
    page.locator('#strength').press('Home')
    page.select_option('#renderStyle','4')
    assert sample(.5)[0]!=bg and sample(3.5)==[bg,bg]
    page.check('#overlap')
    page.reload()
    page.wait_for_function('D.demo')
    assert ev('allowOverlap&&!fillOutline')
    assert not errors,errors
    print('Dense polarity balance, crossing, gaps, reversal, fill controls and persistence passed')
    browser.close()
