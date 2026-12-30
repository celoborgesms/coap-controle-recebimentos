/* COAP — Histórico de 30 dias (v2.5.0), só para administradores.
   O próprio banco grava o que foi apagado e o que foi alterado
   (gatilhos), então vale para qualquer aparelho.                 */
"use strict";
const DeletedLog = (() => {
  const KINDS = {notes: "Nota fiscal", loading_orders: "Pedido carregado", cooperados: "Cooperado",
    authorized_people: "Autorizador", profiles: "Usuário", flyers: "Panfleto"};
  const STEP = 30;
  let rows = [], shown = STEP;

  /* ---- o que mudou, em palavras ---- */
  const NOTE = {nf: "Número", serie: "Série", issued: "Data da nota", supplier: "Empresa", supplierDoc: "CNPJ", key: "Chave de acesso",
    area: "Área", recipient: "Destinatário", authorized: "Autorizado por", dischargeReleasedAt: "Descarga liberada", dischargeReleasedBy: "Descarga liberada por",
    entryBilledAt: "Entrada faturada", entryBilledBy: "Faturado por", checkedBy: "Conferido por", checkedAt: "Data da conferência",
    receivedDate: "Recebimento", status: "Situação", manualNotes: "Observações", carrier: "Transportadora", volumes: "Volumes", totalValue: "Valor"};
  const ORDER = {cooperado: "Cooperado", load_date: "Data", load_time: "Horário", invoice: "Nota fiscal", note: "Observação"};
  const PROFILE = {name: "Nome", role: "Permissão", active: "Acesso"};
  const show = v => v === null || v === undefined || v === "" ? "vazio" : v === true ? "ativo" : v === false ? "desativado"
    : /^\d{4}-\d\d-\d\d$/.test(v) ? dateBR(v) : /^\d{4}-\d\d-\d\dT/.test(v) ? dateTimeBR(v) : String(v);
  // campo que não existia e ganhou o valor padrão ao salvar não é mudança
  const blank = v => v === undefined || v === null || v === "" || v === 0 || v === "Aguardando recebimento";
  const same = (a, b) => (blank(a) && blank(b)) || (a ?? "") === (b ?? "") || JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
  function fields(map, a, b) {
    return Object.keys(map).filter(k => !same(a[k], b[k])).map(k => ({what: map[k], from: show(a[k]), to: show(b[k])}));
  }
  const itemText = i => [`${i.qty ?? ""}${i.unit || ""}`.trim(), itemOrderNumbers(i).length ? "pedido " + orderNumbersText(i) : i.order ? "pedido " + i.order : "",
    (i.lots || []).filter(l => l.lot).map(l => "lote " + l.lot + (l.qty ? ` (${l.qty})` : "") + (l.expiry ? " val. " + dateBR(l.expiry) : "")).join(", ") || (i.lot ? "lote " + i.lot : "")].filter(Boolean).join(", ") || "sem dados";
  function items(a, b) {
    const out = [], rest = [...(b || [])];
    for (const x of a || []) {
      let k = x.id ? rest.findIndex(y => y.id === x.id) : -1;
      if (k < 0) k = rest.findIndex(y => y.product === x.product);
      if (k < 0) { out.push({what: x.product || "Produto", from: itemText(x), to: "retirado"}); continue; }
      const [y] = rest.splice(k, 1);
      if (!same(x.product, y.product)) out.push({what: "Produto", from: show(x.product), to: show(y.product)});
      if (itemText(x) !== itemText(y)) out.push({what: y.product || "Produto", from: itemText(x), to: itemText(y)});
    }
    rest.forEach(y => out.push({what: y.product || "Produto", from: "não tinha", to: itemText(y)}));
    return out;
  }
  function changes(entity, a, b) {
    if (entity === "notes") return [...fields(NOTE, a.data || {}, b.data || {}), ...items((a.data || {}).items, (b.data || {}).items)];
    if (entity === "loading_orders") return [...fields(ORDER, a, b), ...items(a.items, b.items)];
    if (entity === "profiles") {
      const tabs = p => p.role === "admin" ? "todas" : tabsOf(p).map(t => TABS[t]).join(", ") || "nenhuma";
      const role = p => ({...p, role: roleLabel(p.role)});
      return [...fields(PROFILE, role(a), role(b)), ...(tabs(a) !== tabs(b) ? [{what: "Abas", from: tabs(a), to: tabs(b)}] : [])];
    }
    return fields({name: "Nome"}, a, b);
  }

  /* ---- lista ---- */
  async function refresh(keep) {
    if (keep !== true) shown = STEP;
    const box = $("histList");
    if (!isAdmin()) return;
    if (!CLOUD) { box.innerHTML = `<p class="muted">O histórico funciona só com a nuvem ativa.</p>`; return; }
    const kind = $("histKind").value, action = $("histAction").value;
    const build = cols => {
      let q = sb.from("audit_log").select(cols).order("at", {ascending: false}).range(0, shown);
      if (kind) q = q.eq("entity", kind);
      return q;
    };
    let q = build("id,at,user_name,entity,label,action,restored_at,restored_by");
    if (action) q = q.eq("action", action);
    let {data, error} = await q;
    if (error && error.code === "42703") ({data, error} = await build("id,at,user_name,entity,label,restored_at,restored_by")); // banco ainda na 2.4
    if (error) {
      box.innerHTML = `<p class="muted">${["42P01", "PGRST205"].includes(error.code)
        ? "O histórico começa a gravar depois que você rodar o código da atualização no Supabase."
        : "Não consegui carregar o histórico: " + esc(error.message)}</p>`;
      return;
    }
    const more = data.length > shown; rows = data.slice(0, shown);
    box.innerHTML = (rows.map(r => { const del = (r.action || "delete") === "delete"; return `<details class="hist-row" data-id="${esc(r.id)}"${del ? ' data-del="1"' : ""}>
        <summary><span class="pill ${del ? "bad" : "warn"}">${del ? "Apagado" : "Alterado"}</span>
          <span class="hist-main"><b>${esc(r.label)}</b><span>${esc(KINDS[r.entity] || r.entity)}, por ${esc(r.user_name)} em ${dateTimeBR(r.at)}</span></span>
          ${r.restored_at ? `<span class="pill">${del ? "Recuperado" : "Desfeito"}</span>` : ""}</summary>
        <div class="hist-body"></div></details>`; }).join("") ||
      `<p class="muted">Nada foi apagado ou alterado nos últimos 30 dias${kind || action ? " com esse filtro" : ""}.</p>`) +
      (more ? `<button class="btn secondary hist-more" id="histMore">Ver mais</button>` : "");
    if (more) $("histMore").onclick = () => { shown += STEP; refresh(true); };
    box.querySelectorAll(".hist-row").forEach(el => el.addEventListener("toggle", () => el.open && detail(el)));
  }
  async function detail(el) {
    const body = el.querySelector(".hist-body"), r = rows.find(x => x.id === el.dataset.id), del = !!el.dataset.del;
    if (body.dataset.ok) return;
    body.innerHTML = `<p class="muted">Carregando...</p>`;
    const {data, error} = await sb.from("audit_log").select(del ? "data" : "data,new_data").eq("id", r.id).single();
    if (error) { body.innerHTML = `<p class="muted">Não consegui carregar: ${esc(error.message)}</p>`; return; }
    body.dataset.ok = "1";
    const list = del ? [] : changes(r.entity, data.data, data.new_data);
    const gone = del ? (r.entity === "notes" ? (data.data.data || {}).items : data.data.items) || [] : [];
    const canUndo = !r.restored_at && (del || ["notes", "loading_orders"].includes(r.entity));
    body.innerHTML = (del ? gone.map(i => `<p><b>${esc(i.product)}</b> ${esc(itemText(i))}</p>`).join("")
        : list.map(c => `<p><b>${esc(c.what)}</b> <span class="was">${esc(c.from)}</span> <span class="hist-to">mudou para</span> ${esc(c.to)}</p>`).join("") || `<p class="muted">Mudança interna, sem diferença nos dados da tela.</p>`) +
      (r.restored_at ? `<p class="muted">${del ? "Recuperado" : "Desfeito"} por ${esc(r.restored_by || "administrador")} em ${dateTimeBR(r.restored_at)}.</p>` : "") +
      (canUndo ? `<button class="smallbtn" data-restore="${esc(r.id)}">${del ? "Recuperar" : "Voltar como estava antes"}</button>` : "");
  }
  async function restore(id) {
    const r = rows.find(x => x.id === id), del = (r.action || "delete") === "delete";
    if (!await confirmModal(del ? {title: "Recuperar", message: `Trazer de volta <b>${esc(r.label)}</b>?`, confirmText: "Recuperar"}
      : {title: "Desfazer alteração", message: `<b>${esc(r.label)}</b> volta como estava antes de ${dateTimeBR(r.at)}. O que foi mudado depois disso também é desfeito.`, confirmText: "Desfazer"})) return;
    const {error} = await sb.rpc("restore_deleted", {log_id: id});
    if (error) { toast("Não consegui: " + error.message, true); return; }
    try { await loadData(); await Loading.reload(); } catch { /* aparece ao atualizar a página */ }
    renderAdmin(); toast(del ? "Recuperado." : "Alteração desfeita.");
  }
  $("histKind").onchange = $("histAction").onchange = refresh;
  $("histList").addEventListener("click", e => { const b = e.target.closest("[data-restore]"); if (b) restore(b.dataset.restore); });
  return {refresh, changes};
})();
window.DeletedLog = DeletedLog;
