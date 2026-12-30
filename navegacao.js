/* COAP — botão Voltar do celular, alterações não salvas e tema (v2.5.0)
   Cada tela aberta vira um passo no histórico do navegador. O Voltar
   desfaz um passo por vez: fecha a janela, sai da conferência, volta à
   aba anterior. Na primeira tela, só sai no segundo toque.           */
"use strict";
const Nav = (() => {
  const $ = id => document.getElementById(id); // carrega antes do app.js
  const guard = matchMedia("(pointer: coarse)").matches ? 1 : 0; // trava de saída só no toque
  const layers = [];   // telas internas que não são janela nem aba: {isOpen, close, dirty}
  let trail = [], here = null, restore = null, active = false;
  let real = 0, moving = false, timer = 0, exitTimer = 0, exiting = false;
  let restoring = false, back = null, dirty = false, watch = false;

  const modalOpen = () => !$("modal").classList.contains("hidden");
  const openLayers = () => layers.filter(l => l.isOpen());
  const wanted = () => guard + trail.length + openLayers().length + (modalOpen() ? (back ? 2 : 1) : 0);
  /* iguala o histórico do navegador ao que está aberto; junta mudanças
     seguidas (fechar uma janela e abrir outra) numa só */
  function sync() { clearTimeout(timer); timer = setTimeout(apply, 0); }
  function apply() {
    if (!active || moving || exiting) return;
    const want = wanted();
    while (real < want) history.pushState({coap: ++real}, "");
    if (real > want) { moving = true; history.go(want - real); }
  }
  function undoOne() {
    if (modalOpen()) { if (back) { const b = back; back = null; b(); } else closeModal(); return; }
    const open = openLayers();
    if (open.length) { open[open.length - 1].close(); return; }
    if (trail.length) { here = trail.pop(); restoring = true; try { restore(here); } finally { restoring = false; } }
  }
  const unsaved = () => (modalOpen() && watch && dirty) || openLayers().some(l => l.dirty && l.dirty());
  addEventListener("popstate", e => {
    if (!active) return;
    real = (e.state && e.state.coap) || 0;
    if (moving) { moving = false; exiting = false; clearTimeout(exitTimer); apply(); return; }
    if (exiting) { if (real >= guard) { exiting = false; apply(); } return; }
    if (!$("leaveBox").classList.contains("hidden")) { hideLeave(); sync(); return; }
    if (real < wanted() && unsaved()) { askLeave(undoOne); sync(); return; }
    let limit = 20;
    while (wanted() > Math.max(real, guard) && limit--) undoOne();
    if (guard && real < guard) {
      exiting = true;
      toast("Toque em voltar de novo para sair.", false, 2200);
      exitTimer = setTimeout(() => { if (exiting) history.forward(); }, 2300);
      return;
    }
    sync();
  });
  /* aba ou parte da aba em que a pessoa está */
  function visit(place) {
    const same = (a, b) => a && b && a.area === b.area && (a.view || "") === (b.view || "");
    if (restoring) return;
    if (!active || same(place, here)) { here = place; return; }
    const seen = trail.findIndex(p => same(p, place));
    if (seen >= 0) trail = trail.slice(0, seen); else if (here) trail.push(here);
    here = place; sync();
  }
  function start(place, onRestore) {
    restore = onRestore; here = place; trail = [];
    real = (history.state && history.state.coap) || 0;
    active = true;
    if (real > 0) { moving = true; history.go(-real); return; } // sobras de antes de atualizar a página
    // o navegador só respeita passos criados depois de um toque
    if (guard) addEventListener("click", sync, {once: true, capture: true});
    else sync();
  }

  /* ---- alterações não salvas ---- */
  let onLeave = null;
  function askLeave(go) { onLeave = go; $("leaveBox").classList.remove("hidden"); $("leaveStay").focus(); }
  function hideLeave() { $("leaveBox").classList.add("hidden"); onLeave = null; }
  $("leaveStay").onclick = hideLeave;
  $("leaveGo").onclick = () => { const go = onLeave; hideLeave(); dirty = false; if (go) go(); sync(); };
  function modalOpened(opts) { back = opts.back || null; watch = !!opts.watch; dirty = false; sync(); }
  function modalClosed() { back = null; watch = dirty = false; sync(); }
  function requestClose() { if (unsaved()) askLeave(closeModal); else closeModal(); }
  ["input", "change"].forEach(ev => $("modalBody").addEventListener(ev, () => { dirty = true; }));

  /* ---- modo claro, escuro ou igual ao aparelho ---- */
  const KEY = "coap_tema_v1", system = matchMedia("(prefers-color-scheme: dark)");
  const saved = () => { try { return localStorage.getItem(KEY) || "auto"; } catch { return "auto"; } };
  function paint() {
    const t = saved(), dark = t === "dark" || (t === "auto" && system.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelectorAll("[data-theme-set]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.themeSet === t)));
  }
  system.addEventListener("change", paint);
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-theme-set]"); if (!b) return;
    try { localStorage.setItem(KEY, b.dataset.themeSet); } catch {}
    paint();
  });
  const themeHTML = () => `<div class="theme-pick" role="group" aria-label="Aparência">
    ${[["light", "Claro"], ["dark", "Escuro"], ["auto", "Automático"]].map(([k, l]) =>
      `<button type="button" data-theme-set="${k}" aria-pressed="${saved() === k}">${l}</button>`).join("")}</div>`;
  $("sideTheme").innerHTML = themeHTML();
  paint();
  return {start, visit, sync, addLayer: l => layers.push(l), modalOpened, modalClosed, requestClose, themeHTML,
    markDirty: () => { dirty = true; }, state: () => ({real, want: wanted(), trail: trail.length, exiting})};
})();
