"""Run from the web root with Python Playwright, Pillow and Chromium."""
import base64
import io
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import threading
import zlib
from urllib.parse import quote
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect

def fixture(n):
    cells = []
    for i in range(n):
        picture = Image.new("RGB",(640,480), (20+i%200,100+i%100,240))
        ImageDraw.Draw(picture).text((40,60),str(i),font_size=100)
        buf=io.BytesIO()
        picture.save(buf,"JPEG")
        data=base64.b64encode(buf.getvalue()).decode()
        cells.append(f'<mxCell id="{i+2}" vertex="1" parent="1" style="shape=image;image=data:image/jpeg,{data};"><mxGeometry x="{i%20*165}" y="{i//20*125}" width="160" height="120" as="geometry"/></mxCell>')
    xml='<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+''.join(cells)+'</root></mxGraphModel>'
    compressed=base64.b64encode(zlib.compress(quote(xml).encode())[2:-4]).decode()
    other=(Path(__file__).parent.parent/'flow.drawio').read_text()
    return f'<mxfile><diagram name="Foto">{compressed}</diagram><diagram name="Schema">{other}</diagram></mxfile>'.encode()

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as p:
    browser=p.webkit.launch() if os.getenv('WEBKIT') else p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
    context=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2)
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda msg: print(msg.text[:240]) if msg.type=='error' else None)
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    expect(page.locator('#status')).to_have_class('ready',timeout=20000)
    assert page.evaluate('document.documentElement.scrollWidth')==390
    n=400
    with page.expect_file_chooser() as picker:
        page.get_by_role('button', name='Importa schema').tap()
    chooser = picker.value
    assert chooser.element.get_attribute('accept') is None
    assert chooser.is_multiple()
    chooser.set_files({'name':'Foto.drawio','mimeType':'application/octet-stream','buffer':fixture(n)})
    expect(page.locator('.open')).to_have_count(4,timeout=20000)
    page.wait_for_function('!!navigator.serviceWorker.controller')
    server.shutdown()
    server.server_close()
    if not os.getenv('WEBKIT'): context.set_offline(True)
    page.reload()
    page.locator('#search').fill('Foto')
    expect(page.locator('.open')).to_have_count(1)
    page.locator('.open').click()
    expect(page.locator('#world image')).to_have_count(n,timeout=15000)
    loaded=page.locator('#world image').evaluate_all
    count=lambda:loaded("nodes=>nodes.filter(n=>n.href.baseVal.startsWith('blob:')).length")
    page.wait_for_timeout(1800)
    print('Loaded',count())
    assert count()>0
    page.locator('#zoom').click()
    page.wait_for_timeout(600)
    print('After zoom',count())
    assert 0<count()<n
    background = page.get_by_role('button', name='Sfondo nero')
    stage = page.locator('#stage')
    expect(stage).to_have_css('background-color', 'rgb(255, 255, 255)')
    transform = page.locator('#world').evaluate('el=>el.style.transform')
    background.tap()
    expect(stage).to_have_css('background-color', 'rgb(0, 0, 0)')
    expect(background).to_have_attribute('aria-pressed', 'true')
    assert page.locator('#world').evaluate('el=>el.style.transform') == transform
    shot=Image.open(io.BytesIO(page.screenshot())).convert("RGB")
    assert sum(1 for r,g,b in getattr(shot,"get_flattened_data",shot.getdata)() if b>215 and g<205 and r<225)>50000
    before=page.locator('#world').evaluate('el=>el.style.transform')
    page.mouse.move(160,400)
    page.mouse.down()
    page.mouse.move(240,450,steps=6)
    page.mouse.up()
    page.wait_for_function("old=>document.querySelector('#world').style.transform!==old",arg=before)
    page.locator('#expand').click()
    expect(page.locator('#fit')).not_to_be_visible()
    page.locator('#restore').click()
    page.set_viewport_size({'width':1024,'height':768})
    page.locator('#pages button').last.click()
    expect(page.locator('#world')).to_contain_text('Login')
    expect(stage).to_have_css('background-color', 'rgb(0, 0, 0)')
    dark_text = page.locator('#world text').first.evaluate('el=>getComputedStyle(el).fill')
    background.tap()
    expect(stage).to_have_css('background-color', 'rgb(255, 255, 255)')
    assert page.locator('#world text').first.evaluate('el=>getComputedStyle(el).fill') != dark_text
    background.tap()
    page.locator('#back').click()
    page.locator('#list').click()
    page.locator('.more').click()
    page.get_by_text('Rimuovi dalla libreria').click()
    page.get_by_role('button',name='Rimuovi',exact=True).click()
    expect(page.locator('.open')).to_have_count(0)
    page.reload()
    expect(page.locator('.open')).to_have_count(3)
    page.locator('.open').last.click()
    expect(page.locator('#world')).to_contain_text('Interviste')
    expect(stage).to_have_css('background-color', 'rgb(0, 0, 0)')
    background.tap()
    expect(stage).to_have_css('background-color', 'rgb(255, 255, 255)')
    page.locator('#back').click()
    page.locator('#files').set_input_files({'name':'test.xml','mimeType':'text/xml','buffer':b'<broken/>'})
    expect(page.locator('dialog')).to_be_visible()
    assert not errors,errors
    print('OK')
