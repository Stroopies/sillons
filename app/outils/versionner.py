#!/usr/bin/env python3
"""Numérote une version de l'appli (à lancer avant chaque mise en ligne).

    python3 app/outils/versionner.py            # version = date du jour + compteur (ex. 2026.12.14-2)
    python3 app/outils/versionner.py 2026.12.20-1

Ce que ça fait :
  - écrit la version dans app/version.json (lu au démarrage par l'appli pour proposer « Recharger ») et app/js/version.js ;
  - ajoute ?v=<version> à toutes les feuilles CSS, au script principal et au manifeste dans app/index.html ;
  - ajoute ?v=<version> à TOUS les imports entre modules (app/js/**/*.js). Tous les fichiers reçoivent la même
    version : un module a donc partout la même adresse (une seule instance), et aucun vieux fichier gardé en cache
    par le navigateur ou par GitHub Pages (≈ 10 min) ne peut se mélanger aux nouveaux.
"""
import json, re, sys, datetime, pathlib

APP = pathlib.Path(__file__).resolve().parent.parent
vj = APP / 'version.json'
if len(sys.argv) > 1:
    v = sys.argv[1]
else:
    today = datetime.date.today().strftime('%Y.%m.%d')
    old = json.loads(vj.read_text()).get('version', '') if vj.exists() else ''
    n = int(old.split('-')[1]) + 1 if old.startswith(today + '-') else 1
    v = f'{today}-{n}'
vj.write_text(json.dumps({'version': v}, ensure_ascii=False) + '\n')
(APP / 'js' / 'version.js').write_text(f"// Version de l'appli : écrite par app/outils/versionner.py (ne pas modifier à la main).\nexport const VERSION = '{v}';\n")

imp = re.compile(r"""((?:import|export)\s[^'";]*?from\s*|import\s*\(?\s*)(['"])(\.{1,2}/[^'"?]+\.js)(?:\?v=[^'"]*)?\2""")
for f in (APP / 'js').rglob('*.js'):
    s = f.read_text()
    t = imp.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}?v={v}{m.group(2)}", s)
    if t != s: f.write_text(t)

idx = APP / 'index.html'
s = idx.read_text()
s = re.sub(r'(href|src)="((?:css|js)/[^"?]+\.(?:css|js)|manifest\.webmanifest)(?:\?v=[^"]*)?"', lambda m: f'{m.group(1)}="{m.group(2)}?v={v}"', s)
idx.write_text(s)
print('Version', v)
