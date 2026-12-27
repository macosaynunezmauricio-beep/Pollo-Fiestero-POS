"""Genera un ensayo HTML sin red a partir de los recursos reales de Caja."""
import base64
import hashlib
import json
from pathlib import Path
import re
import sys

ASSETS = Path(__file__).resolve().parents[1] / 'app/src/main/assets'
DB = 'pollo-fiestero-ensayo-mostrador-1429'


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f'Cambió el archivo de Caja. Revisa {old}')
    return text.replace(old, new)


def digest(text):
    value = hashlib.sha256(text.encode()).digest()
    return "'sha256-" + base64.b64encode(value).decode() + "'"


def package(rush=False, training=False, notebook=False, simple=False):
    database = 'pollo-fiestero-ensayo-hora-pico-1431' if rush else DB
    if training:
        database = 'pollo-fiestero-ensayo-ayuda-1431'
    if notebook:
        database = 'pollo-fiestero-ensayo-libreta-1432'
    if simple:
        database = 'pollo-fiestero-ensayo-simple-1434'
    html = (ASSETS / 'index.html').read_text()
    css = (ASSETS / 'pos.css').read_text() + """
#demoBar{display:flex;align-items:center;justify-content:space-between;gap:6px;background:#f6dfad;
padding:0 14px;color:#4e3217;font-size:13px;font-weight:750}
#demoReset{border:0;color:inherit;background:none;text-decoration:underline;min-height:38px;font-weight:700}
@media(max-width:360px){#demoBar{font-size:12px;padding:0 7px}}
@media(max-height:520px){#demoReset{min-height:30px}}
"""
    for sheet in ('learning.css', 'simple.css'):
        css += (ASSETS / sheet).read_text()
        html = replace_once(html, f'<link rel="stylesheet" href="{sheet}">', '')
    css += """
.rushScreen #demoReset{min-height:30px}
@media(min-width:721px) {
  .catalogContent .layout .bag{height:clamp(395px,100vh - 138px,660px);height:clamp(395px,100dvh - 138px,660px)}
  #pickupUndo:not(:empty)~main .catalogContent .layout .bag{height:clamp(370px,100dvh - 184px,660px)}
}
@media(min-width:1100px) {
  .rushScreen #demoBar{position:absolute;z-index:2;left:12px;top:5px;gap:5px;border-radius:7px;font-size:12px}
  .rushScreen .brand{visibility:hidden;min-width:260px}
}
"""
    html = replace_once(html, '<link rel="stylesheet" href="pos.css">', '<style>'+css+'</style>')
    html = replace_once(html, 'El Pollo Fiestero · Caja</title>', ('Venta sencilla' if simple else 'Libreta' if notebook else 'Ayuda y relevo' if training else 'Hora pico' if rush else 'Mostrador') + ' · Caja 1.4.34' + '</title>')
    html = replace_once(html, '<body>', '''<body>
<div id="demoBar"><span>PRUEBA · Datos ficticios</span><button id="demoReset">Reiniciar prueba</button></div>''')
    photos = {p.stem: 'data:image/webp;base64,'+base64.b64encode(p.read_bytes()).decode()
              for p in sorted((ASSETS / 'img').glob('*.webp'))}
    setup = 'const demoImages='+json.dumps(photos)+';\n'+Path(__file__).with_name('horapico_demo.js' if rush else 'mostrador_demo.js').read_text()
    if training:
        setup += '\n'+Path(__file__).with_name('horapico_demo.js').read_text()
    setup += """
document.getElementById('demoReset').addEventListener('click',async()=>{
  if(saving||!ready||!confirm('¿Volver a los seis pedidos ficticios? Se borrarán los cambios de esta prueba.'))return;
  saving=true;
  try{
    const db=await new Promise((ok,fail)=>{
      const req=indexedDB.open('"""+database+"""');
      req.onsuccess=()=>ok(req.result);
      req.onerror=()=>fail(req.error);
    });
    await new Promise((ok,fail)=>{
      const tx=db.transaction(['ventas','clientes','caja'],'readwrite');
      tx.oncomplete=ok;
      tx.onabort=fail;
      for(const name of ['ventas','clientes','caja'])tx.objectStore(name).clear();
    });
    db.close();
    sessionStorage.removeItem('ensayo1429.lugares');
    location.reload();
  }catch{saving=false;notice('No se pudo reiniciar la prueba.');}
});
"""
    if rush:
        setup = setup.replace('los seis pedidos ficticios', 'la hoja inicial').replace('ensayo1429.', 'ensayo1431.')
    if training:
        setup = setup.replace('ensayo1429.', 'ayuda1431.')
    if notebook:
        setup = setup.replace("los seis pedidos ficticios", "la libreta de ejemplo").replace("ensayo1429.", "libreta1432.")
    if simple:
        setup = setup.replace('ensayo1429.', 'simple1434.')
    scripts = []

    def inline(match):
        name = match.group(1)
        code = (ASSETS / name).read_text()
        if simple:
            code = code.replace("'pf.", "'simple1434.pf.")
        if name == 'storage.js':
            code = replace_once(code, "pilotOnly()?'pollo-fiestero-piloto':'pollo-fiestero-pos'", repr(database))
        if name == 'mostrador.js':
            places = 'simple1434.lugares' if simple else 'libreta1432.lugares' if notebook else 'ayuda1431.lugares' if training else 'ensayo1431.lugares' if rush else 'ensayo1429.lugares'
            code = replace_once(code, 'mostrador.lugares', places)
        if notebook and name == 'libretaui.js':
            code = replace_once(code, "modalView('notebook','Revisar libreta'", "modalView('notebook','Prueba · Revisar libreta'")
        if name == 'pos.js':
            code = replace_once(code, 'img/${p.image}.webp', '${demoImages[p.image]}')
            seed = 'await demoHoja();' if rush else 'await demoMostrador();'
            start = 'document.querySelector("[data-rush=enter]").click();' if rush else 'Mostrador.open(46);'
            if simple:
                start = ''
            if training:
                seed += 'await demoHoja();'
                start = 'document.getElementById("navHelp").click();'
            if notebook:
                seed = ''
                start = """
    await history();
    if(!Notebook.active(await Storage.getSetting('libretas'),selectedDay).length){
      document.querySelector('[data-book=open]').click();
      document.querySelector('#bookText').value=JSON.stringify({formato:Notebook.format,fecha:selectedDay,
        productos:[{id:'dos',cantidad:1},{id:'entero',cantidad:1},{id:'cuarto',cantidad:1}],
        pagos:{efectivo:405,tarjeta:0,transferencia:200}});
      document.querySelector('[data-book=paste]').click();
    }"""
            code = replace_once(code, 'await Storage.open();', 'await Storage.open();'+seed)
            code = replace_once(code, 'ready=true;catalog();Pilot.mount();', 'ready=true;catalog();'+start)
            code = setup + '\n' + code
        if '</script' in code.lower():
            raise ValueError(f'El contenido de {name} no se puede insertar.')
        scripts.append(digest(code))
        return '<script>'+code+'</script>'

    html = re.sub(r'<script src="([a-z]+\.js)"></script>', inline, html)
    html = replace_once(html, "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self';",
                        "default-src 'none'; img-src data:; style-src "+digest(css)+"; script-src "+' '.join(scripts)+';')
    if '<script src=' in html or "'pollo-fiestero-pos'" in html or 'Pilot.mount();' in html:
        raise ValueError('La prueba debe estar aislada de la caja y funcionar sin red.')
    return html


if __name__ == '__main__':
    if (len(sys.argv) != 2 and not (len(sys.argv) == 3 and sys.argv[2] in ('--hora-pico','--ayuda','--libreta','--simple'))) or Path(sys.argv[1]).suffix != '.html':
        raise SystemExit('Indica la ruta de salida con extensión .html')
    output = package('--hora-pico' in sys.argv, '--ayuda' in sys.argv, '--libreta' in sys.argv, '--simple' in sys.argv)
    with Path(sys.argv[1]).open('x', encoding='utf-8') as f:
        f.write(output)
