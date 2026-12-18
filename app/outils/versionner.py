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
  - empaquette et minifie pour la mise en ligne (esbuild, téléchargé par npx au besoin) :
      app/js/min/   le code, en quelques fichiers (main.js + un fichier par monde + morceaux communs aux noms hachés) ;
      app/css/app.min.css   les feuilles chargées au démarrage, en un seul fichier.
    Les fichiers d'origine restent la référence (lisibles, modifiés à la main) ; app/index.html charge les versions
    minifiées, ou les originaux avec ?src dans l'adresse (débogage). Sans esbuild, l'index charge les originaux.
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

# ---- empaquetage (esbuild) ----
import subprocess, shutil
CSS_DEMARRAGE = ['base', 'disques', 'accueil', 'lecteur', 'mondes', 'hier', 'profil', 'cle', 'desktop']
def esbuild(*args, entree=None):
    for cmd in (['esbuild'], ['/tmp/esb/node_modules/.bin/esbuild'], ['npx', '--yes', 'esbuild@0.24.2']):
        if cmd[0].startswith('/') and not pathlib.Path(cmd[0]).exists(): continue
        if len(cmd) == 1 and not cmd[0].startswith('/') and not shutil.which(cmd[0]): continue
        try:
            r = subprocess.run(cmd + list(args), input=entree, capture_output=True, text=True, cwd=APP, timeout=180)
        except Exception: continue
        if r.returncode == 0: return r
        print(r.stderr[-2000:]); return None
    return None
mini = APP / 'js' / 'min'
shutil.rmtree(mini, ignore_errors=True)
ok_js = esbuild('js/main.js', '--bundle', '--splitting', '--format=esm', '--minify', '--target=es2020', '--legal-comments=none',
                f'--outdir={mini}', '--entry-names=[name]', '--chunk-names=[name]-[hash]', '--log-level=error')
css = '\n'.join((APP / 'css' / f'{n}.css').read_text() for n in CSS_DEMARRAGE)
ok_css = esbuild('--loader=css', '--minify', '--log-level=error', entree=css)
if ok_css: (APP / 'css' / 'app.min.css').write_text(ok_css.stdout)
mini_ok = bool(ok_js and ok_css)
if not mini_ok: shutil.rmtree(mini, ignore_errors=True); print('esbuild indisponible : l’index charge les fichiers d’origine')

idx = APP / 'index.html'
s = idx.read_text()
# bloc des feuilles et du script principal : minifiés (ou originaux si l'empaquetage a échoué)
deb, fin = '<!-- sillons:charge -->', '<!-- /sillons:charge -->'
if deb in s:
    if mini_ok:
        bloc = (f'<link rel="stylesheet" href="css/app.min.css?v={v}">\n<link rel="modulepreload" href="js/min/main.js?v={v}">\n'
                f'<script type="module">import(new URLSearchParams(location.search).has(\'src\') ? \'./js/main.js?v={v}\' : \'./js/min/main.js?v={v}\');</script>')
    else:
        bloc = '\n'.join(f'<link rel="stylesheet" href="css/{n}.css?v={v}">' for n in CSS_DEMARRAGE) + f'\n<link rel="modulepreload" href="js/main.js?v={v}">\n<script type="module" src="js/main.js?v={v}"></script>'
    s = s[:s.index(deb) + len(deb)] + '\n' + bloc + '\n' + s[s.index(fin):]
s = re.sub(r'(href|src)="((?:css|js)/[^"?]+\.(?:css|js)|manifest\.webmanifest)(?:\?v=[^"]*)?"', lambda m: f'{m.group(1)}="{m.group(2)}?v={v}"', s)
idx.write_text(s)
print('Version', v)
