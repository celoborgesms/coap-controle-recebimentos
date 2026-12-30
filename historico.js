/* COAP — Histórico de exclusões (v2.4.0), só para administradores.
   Quem grava é o próprio banco (gatilho), então vale para qualquer
   aparelho e não dá para pular. Guarda 30 dias.                     */
"use strict";
const DeletedLog = (() => {
  const KINDS = {notes: "Nota fiscal", loading_orders: "Pedido carregado", cooperados: "Cooperado",
    authorized_people: "Autorizador", profiles: "Usuário"};
  let rows = [];
  async function refresh() {
    const box = $("histList");
    if (!isAdmin()) return;
    if (!CLOUD) { box.innerHTML = `<p class="muted">O histórico funciona só com a nuvem ativa.</p>`; return; }
    let q = sb.from("audit_log").select("id,at,user_name,entity,label,restored_at,restored_by").order("at", {ascending: false}).limit(200);
    if ($("histKind").value) q = q.eq("entity", $("histKind").value);
    const {data, error} = await q;
    if (error) {
      box.innerHTML = `<p class="muted">${["42P01", "PGRST205"].includes(error.code)
        ? "O histórico começa a gravar depois que você rodar o código da atualização no Supabase. O botão para copiar está na aba Carregamentos."
        : "Não consegui carregar o histórico: " + esc(error.message)}</p>`;
      return;
    }
    rows = data || [];
    box.innerHTML = rows.map(r => `<div class="hist-row">
      <div><b>${esc(r.label)}</b><span>${esc(KINDS[r.entity] || r.entity)}, apagado por ${esc(r.user_name)} em ${dateTimeBR(r.at)}</span></div>
      ${r.restored_at ? `<span class="pill">Recuperado por ${esc(r.restored_by || "administrador")}</span>`
        : `<button class="smallbtn" data-restore="${esc(r.id)}">Recuperar</button>`}</div>`).join("") ||
      `<p class="muted">Nada foi excluído nos últimos 30 dias.</p>`;
  }
  async function restore(id) {
    const r = rows.find(x => x.id === id);
    if (!r || !await confirmModal({title: "Recuperar", message: `Trazer de volta <b>${esc(r.label)}</b>?`, confirmText: "Recuperar"})) return;
    const {error} = await sb.rpc("restore_deleted", {log_id: id});
    if (error) { toast("Não consegui recuperar: " + error.message, true); return; }
    try { await loadData(); await Loading.reload(); } catch { /* aparece ao atualizar a página */ }
    renderAdmin(); toast("Recuperado.");
  }
  $("histKind").onchange = refresh;
  $("histList").onclick = e => { const b = e.target.closest("[data-restore]"); if (b) restore(b.dataset.restore); };
  return {refresh};
})();
window.DeletedLog = DeletedLog;
