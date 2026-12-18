// Écran provisoire d'un monde (étape 1) : aux couleurs du monde, avec son disque, ce qui arrive, et la musique qui continue.
import { esc, ic } from '../util.js?v=2026.12.18-36';
import { MONDE } from './index.js?v=2026.12.18-36';
import { header } from '../ui/header.js?v=2026.12.18-36';
import { t as _t } from '../i18n.js?v=2026.12.18-36';

export function renderMonde(view, k) {
  const m = MONDE[k];
  view.className = ("" + "view monde" + " ") + m.theme;
  view.innerHTML = `
    ${header({ titre: m.nom, monde: k })}
    <div class="mo-bg mo-bg-${k}" aria-hidden="true"></div>
    <section class="mo-body" aria-labelledby="mo-t">
      <p class="mo-k">${esc(m.ligne)}</p>
      <h1 id="mo-t" class="mo-t">${esc(m.nom)}</h1>
      <div class="mo-disc"><i class="dk ${m.dk}"></i><span class="mo-stamp">${_t("Bientôt")}</span></div>
      <ul class="mo-list">${m.bientot.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <p class="mo-note">${_t("Ce monde se construit. En attendant, Surprends-moi continue de jouer.")}</p>
      <div class="mo-act">
        <a class="mo-btn" href="#/">${ic('back')}<span>${_t("Retour au bac")}</span></a>
        <button class="mo-btn pri" type="button" data-act="surprise">${ic('play')}<span>${_t("Surprends-moi")}</span></button>
      </div>
    </section>`;
}
