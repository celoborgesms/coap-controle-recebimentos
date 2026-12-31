/* COAP — Controle de Recebimentos v2.10.0
   - Abas liberadas por pessoa, modo escuro e botão Voltar (navegacao.js),
     panfletos (panfletos.js), histórico também de alterações
   - v2.4.0:
   - Visual novo (menu lateral no PC, barra embaixo no celular), avisos
     do celular corrigidos, histórico de exclusões (historico.js)
   - v2.3.0:
   - Aba Carregamentos (carregamentos.js): lotes da planilha para o
     WhatsApp e foto do pedido, com permissão própria por usuário
   - v2.2.2 (notificações, pedido por produto)
   - Notificações na nuvem: outra pessoa acrescentou nota/pedido
     (verificação leve a cada 30s com o app aberto; sino + lista)
   - Informar pedido(s) escolhendo em qual(is) produto(s) cada
     número entra (vários pedidos × vários produtos)
   - Correção: chip "Pedido parcial" zerado em nota mista — chips
     contam notas que TÊM produto na situação (podem se sobrepor)
   - Botão único "+ Registrar nota" (XML ou manual)
   - v2.2.1 (compacta, correções)
   - Observação manual separada das informações do XML (infCpl/infAdProd):
     só a manual sai no Excel/PDF, em uma linha; XML fica em "Mais dados"
   - XML entra SEM pedido (xPed vira só referência em "Mais dados");
     a situação do pedido é marcada manualmente pela pessoa
   - Botão explícito "Copiar chave" no cartão e no editor
   - Lista paginada: 10 notas por página (exportação pega todas)
   - Excel/PDF organizados, linhas coloridas por situação, logo COAP
   - Lista enxuta estilo print: cartão fechado só com NF/empresa/data,
     situação do pedido e etapa; produtos só ao clicar em "Ver produtos";
     chave/valor/destinatário/conferência/histórico dentro de "Mais dados"
   - Chips Todas / Falta pedido / Pedido parcial / Pedido completo
     contando NOTAS; filtros avançados recolhidos em "Mais filtros"
   - Editor compacto (Nota fiscal, Recebimento, Produtos) com campos
     secundários em "Mais dados" sem apagar nada ao salvar; chave de
     44 dígitos preenche NF, série e CNPJ sozinha
   - Pedidos por produto com quantidade: item.orders=[{number,qty}]
     sincronizado com orderNumbers/orderNumber legados
   - Meu DANFE copia a chave ANTES de abrir meudanfe.com.br
   - Excel em 1 clique (notas filtradas): Resumo, Produtos, Pedidos,
     Notas; PDF direto e compacto, sem janela de opções
   - Preserva: nuvem Supabase, login/papéis, áreas, cadastros/admin/
     backup, importação XML com conferência, vários pedidos, sem pedido
     só libera descarga com autorização de outra pessoa, faturamento
     só com pedido, conferência paralela                            */
"use strict";
const $ = id => document.getElementById(id);
const CFG = window.COAP_CONFIG || {};
const CLOUD = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
const sb = CLOUD ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey) : null;

const LS = {
  notes: "coap_notas_v2",
  oldRecords: "coap_recebimentos_v1",
  people: "coap_autorizadores_v2",
  oldPeople: "coap_autorizadores_v1",
  users: "coap_usuarios_v2",
  session: "coap_sessao_v2",
  notifications: "coap_notificacoes_v1_"
};
const ADMIN_EMAIL = "celoborgesms@gmail.com";
const ADMIN_INITIAL_PASSWORD = "abc.123"; // troque no primeiro acesso (botão "Alterar senha")

let area = "cooperativa";
let notes = [];            // [{id, area, nf, serie, key, ..., items:[{..., lots:[...]}]}]
let people = [];           // nomes autorizadores (strings) — modo local
let peopleRows = [];       // [{id,name}] — nuvem
let localUsers = [];       // modo local
let cloudProfiles = [];    // nuvem
let me = null;             // {id,name,email,role,tabs}
let expanded = new Set();
let quickOrder = "";
let currentPage = 1;      // paginação da lista (10 notas por página)
const PAGE_SIZE = 10;       // chip de situação do pedido: "" | "Falta pedido" | "Pedido parcial" | "Pedido completo"
let importQueue = [];      // notas aguardando conferência

/* ---------------- utilidades ---------------- */
const uid = () => (crypto.randomUUID ? crypto.randomUUID() :
  "id-" + Date.now() + "-" + Math.random().toString(16).slice(2));
const esc = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num = v => { const n = Number(String(v ?? "").replace(",", ".")); return isNaN(n) ? 0 : n; };
const fmt = n => (n === "" || n == null) ? "" :
  Number(n).toLocaleString("pt-BR", {maximumFractionDigits: 3});
const money = n => Number(n || 0).toLocaleString("pt-BR", {style: "currency", currency: "BRL"});
function dateBR(v) {
  if (!v) return "";
  const d = new Date(String(v).slice(0, 10) + "T00:00:00");
  return isNaN(d) ? String(v) : d.toLocaleDateString("pt-BR");
}
function todayISO() { return new Date().toISOString().slice(0, 10); }
function onlyDigits(s) { return String(s || "").replace(/\D/g, ""); }
function parseAccessKey(key) {
  // chave NF-e 44 dígitos: cUF(2) AAMM(4) CNPJ(14) mod(2) série(3) nNF(9) ...
  const d = onlyDigits(key);
  if (d.length !== 44) return null;
  return {key: d, cnpj: d.slice(6, 20),
    serie: String(parseInt(d.slice(22, 25), 10)),
    nf: String(parseInt(d.slice(25, 34), 10))};
}
function formatDoc(s) {
  const d = onlyDigits(s);
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  return s || "";
}
async function sha256(text) {
  if (crypto.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  // reserva para contextos sem WebCrypto (ex.: abrir o arquivo direto do disco)
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return "fb" + (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
}
let toastTimer = null;
function toast(msg, isError, ms) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast" + (isError ? " error" : "");
  t.onclick = null;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), ms || 4200);
}
const canEdit = () => me && (me.role === "admin" || me.role === "operador");
const isAdmin = () => me && me.role === "admin";
/* Abas que cada pessoa vê. Sem lista gravada, vale a regra antiga:
   as duas de notas, mais Carregamentos para quem tinha a permissão. */
const TABS = {cooperativa: "Notas da cooperativa", particular: "Compras particulares",
  loading: "Carregamentos", flyers: "Panfletos"};
const tabsOf = p => Array.isArray(p.tabs) ? p.tabs.filter(t => TABS[t])
  : ["cooperativa", "particular", ...(p.can_loading === true ? ["loading"] : [])];
const canTab = t => !!me && (me.role === "admin" || (t !== "admin" && me.tabs.includes(t)));
const canLoading = () => canTab("loading");
const userFrom = p => ({id: p.id, name: p.name, email: p.email, role: p.role, tabs: tabsOf(p)});
const roleLabel = r => ({admin: "Administrador", operador: "Operador", consulta: "Somente consulta"}[r] || r);

/* Ícones SVG discretos (sem emojis coloridos) */
const ICONS = {
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  doc: '<path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  pencil: '<path d="M17 3.5 20.5 7 9 18.5H5.5V15Z"/><path d="m14.5 6 3.5 3.5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 1 1 .6-8.97A5.5 5.5 0 0 1 18.3 11 3.8 3.8 0 0 1 17.5 18Z"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>',
  warn: '<path d="M12 3 2.5 20h19Z"/><path d="M12 10v4M12 17.2h.01"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  download: '<path d="M12 3v11m0 0 4.5-4.5M12 14 7.5 9.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  bell: '<path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
  upload: '<path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M4 19h16"/>'
};
const icon = name => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;

/* ---------- vários números de pedido por produto ----------
   Fonte nova: item.orderNumbers (array). Compatibilidade:
   item.orderNumber continua gravado com os números juntos
   ("00123, 00124") para a versão antiga e backups antigos.
   Leitura tolerante: array, string única ou string com
   vírgulas/ponto-e-vírgula (registros antigos e xPed do XML). */
function normalizeOrderNumbers(input) {
  const parts = [];
  const push = v => {
    if (v == null) return;
    if (Array.isArray(v)) { v.forEach(push); return; }
    String(v).split(/[,;|\n]+/).forEach(x => parts.push(x.trim()));
  };
  push(input);
  const seen = new Set(), out = [];
  for (const x of parts) {
    if (!x) continue;
    const k = x.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); out.push(x);
  }
  return out;
}
function normalizeOrders(input) {
  const seen = new Map();
  for (const o of (Array.isArray(input) ? input : [])) {
    if (!o) continue;
    const number = String(o.number ?? "").trim();
    if (!number) continue;
    const qty = (o.qty === "" || o.qty == null) ? "" : num(o.qty);
    const k = number.toLowerCase();
    if (!seen.has(k) || (seen.get(k).qty === "" && qty !== ""))
      seen.set(k, {number, qty});
  }
  return [...seen.values()];
}
function itemOrders(item) {
  if (!item || item.orderType === "sem") return [];
  const fromOrders = normalizeOrders(item.orders);
  const nums = normalizeOrderNumbers(
    Array.isArray(item.orderNumbers) && item.orderNumbers.length
      ? item.orderNumbers : item.orderNumber);
  if (nums.length) {
    const qtyByNumber = new Map(fromOrders.map(o => [o.number.toLowerCase(), o.qty]));
    return nums.map(number => ({number,
      qty: qtyByNumber.has(number.toLowerCase())
        ? qtyByNumber.get(number.toLowerCase()) : ""}));
  }
  return fromOrders;
}
function itemOrderNumbers(item) { return itemOrders(item).map(o => o.number); }
const orderNumbersText = item => itemOrderNumbers(item).join(", ");
function syncItemOrders(item) {
  const orders = item.orderType === "sem" ? [] : itemOrders(item);
  item.orders = orders;
  item.orderNumbers = orders.map(o => o.number);
  item.orderNumber = item.orderNumbers.join(", ");
  return item;
}
function itemOrderSituation(item) {
  if (!item || item.orderType === "sem" || !itemOrderNumbers(item).length)
    return "Falta pedido";
  // Quantidade manda quando ela é conhecida: soma das qtds. dos
  // pedidos cobrindo o produto = completo; abaixo do total (com a
  // qtd. de TODOS os pedidos informada) = parcial, mesmo se o tipo
  // marcado disser outra coisa. Sem qtd. informada, vale o tipo.
  const orders = itemOrders(item);
  const total = num(item.qty);
  const informed = orders.filter(o => o.qty !== "" && o.qty != null);
  if (total > 0 && informed.length) {
    const sum = informed.reduce((acc, o) => acc + num(o.qty), 0);
    if (sum >= total - 1e-9) return "Pedido completo";
    if (informed.length === orders.length) return "Pedido parcial";
  }
  return item.orderType === "parcial" ? "Pedido parcial" : "Pedido completo";
}
/* Situações PRESENTES na nota (pode ser mista: 1 produto parcial +
   1 sem pedido). Chips/filtro contam notas que TÊM produto naquela
   situação — as contagens podem se sobrepor e "Todas" é o total.
   (Antes "Falta pedido" mandava na nota inteira e o chip Parcial
   mostrava 0 mesmo havendo produto parcial: bug relatado.) */
const SITUATION_ORDER = ["Falta pedido", "Pedido parcial", "Pedido completo"];
function noteSituations(n) {
  const sits = [...new Set((n.items || []).map(itemOrderSituation))];
  return SITUATION_ORDER.filter(s => sits.includes(s));
}
const noteHasSituation = (n, sit) => noteSituations(n).includes(sit);
const noteSituationText = n => noteSituations(n).join(" + ") || "Falta pedido";
/* Situação resumida da nota (cor da borda/Excel): a mais urgente. */
function noteOrderSituation(n) {
  return noteSituations(n)[0] || "Falta pedido";
}
function noteOrderProgress(n) {
  const items = n.items || [];
  const withOrder = items.filter(i =>
    itemOrderSituation(i) !== "Falta pedido").length;
  return {withOrder, total: items.length};
}
/* Qtd. com pedido: soma das qtds informadas; completo sem qtd = total;
   parcial sem qtd = null (em branco, não inventa). */
function itemQtyWithOrder(item) {
  if (itemOrderSituation(item) === "Falta pedido") return 0;
  const informed = itemOrders(item).filter(o => o.qty !== "" && o.qty != null);
  if (informed.length)
    return Math.min(informed.reduce((sum, o) => sum + num(o.qty), 0),
      num(item.qty) || Infinity);
  return itemOrderSituation(item) === "Pedido completo" ? num(item.qty) : null;
}
/* Observação: manual (da pessoa, sai no Excel/PDF) × XML (infCpl,
   só visualização em "Mais dados"). Legado note.notes: se a nota veio
   de XML (sourceName) e manualNotes não existe, o legado é do XML;
   sem sourceName, o legado é manual. Nada é apagado: o texto muda
   de campo. note.notes fica espelhando só a manual (compatibilidade). */
function normalizeNoteFields(note) {
  if (!note) return note;
  if (note.manualNotes == null) {
    if (note.sourceName) {
      if (!note.xmlInfo) note.xmlInfo = note.notes || "";
      note.manualNotes = "";
    } else {
      note.manualNotes = note.notes || "";
      if (note.xmlInfo == null) note.xmlInfo = "";
    }
  }
  if (note.xmlInfo == null) note.xmlInfo = "";
  note.notes = note.manualNotes || "";
  for (const i of (note.items || []))
    if (i.xmlOrderRef == null) i.xmlOrderRef = "";
  return note;
}
const manualNotesOf = n => String((n && n.manualNotes) || "");
const oneLine = v => String(v ?? "").replace(/\s+/g, " ").trim();
function normalizeNoteOrders(note) {
  if (!note) return note;
  normalizeNoteFields(note);
  (note.items || []).forEach(syncItemOrders);
  if (note.purchaseOrder)
    note.purchaseOrder = normalizeOrderNumbers(note.purchaseOrder).join(", ");
  // etapas do fluxo (v2.1): notas antigas não têm estes campos = etapa não feita
  for (const f of ["checkedAt","authorizationRegisteredAt","authorizationRegisteredBy",
      "dischargeReleasedAt","dischargeReleasedBy","entryBilledAt","entryBilledBy"])
    if (note[f] == null) note[f] = "";
  if (!Array.isArray(note.history)) note.history = [];
  return note;
}

/* ---------- fluxo real: autorização → descarga → pedido → faturamento ----------
   A conferência (outra pessoa) é paralela e não trava as etapas acima. */
const normName = v => String(v || "").trim().toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
const itemsSemPedido = n => (n.items || []).filter(i =>
  i.orderType === "sem" || !itemOrderNumbers(i).length);
const noteHasSemPedido = n => itemsSemPedido(n).length > 0;
function noteStage(n) {
  if (n.status === "Cancelado") return {key: "cancelado", label: "Cancelado"};
  if (n.status === "Com divergência") return {key: "divergencia", label: "Com divergência"};
  if (n.entryBilledAt) return {key: "faturada", label: "Entrada faturada"};
  if (!n.dischargeReleasedAt) {
    if (noteHasSemPedido(n) && !String(n.authorized || "").trim())
      return {key: "aguardando-autorizacao", label: "Sem pedido, sem autorização informada"};
    return {key: "pronta-descarga", label: "Pronta p/ liberar descarga"};
  }
  if (noteHasSemPedido(n))
    return {key: "aguardando-pedido", label: "Aguardando pedido p/ faturar"};
  return {key: "pronta-faturamento", label: "Pronta p/ faturamento de entrada"};
}
const STAGE_LABELS = {
  "aguardando-autorizacao": "Sem pedido, p/ descarga",
  "pronta-descarga": "Pronta p/ descarga",
  "aguardando-pedido": "Aguardando pedido",
  "pronta-faturamento": "Pronta p/ faturar",
  "faturada": "Entrada faturada",
  "divergencia": "Com divergência", "cancelado": "Cancelado"};
function stagePill(n) {
  const st = noteStage(n);
  const cls = {"aguardando-autorizacao": "bad", "pronta-descarga": "warn",
    "aguardando-pedido": "gold", "pronta-faturamento": "warn",
    "faturada": "", "divergencia": "bad", "cancelado": "bad"}[st.key] || "";
  return `<span class="pill ${cls}">${esc(st.label)}</span>`;
}
function daysWaiting(n) {
  const st = noteStage(n).key;
  if (!["aguardando-autorizacao","aguardando-pedido","pronta-descarga",
        "pronta-faturamento"].includes(st)) return "";
  const base = (n.createdAt || n.issued || "").slice(0, 10);
  if (!base) return "";
  return Math.max(0, Math.round((new Date(todayISO() + "T00:00:00") -
    new Date(base + "T00:00:00")) / 86400000));
}
function pushHistory(note, event, detail) {
  if (!Array.isArray(note.history)) note.history = [];
  note.history.push({at: new Date().toISOString(),
    by: me ? me.name : "", event, detail: detail || ""});
}
const dateTimeBR = v => {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d) ? dateBR(v) : d.toLocaleString("pt-BR",
    {day: "2-digit", month: "2-digit", year: "numeric",
     hour: "2-digit", minute: "2-digit"});
};

/* ---------------- modal da página ---------------- */
let modalOnClose = null;
function openModal(title, bodyHTML, opts = {}) {
  $("modalTitle").textContent = title;
  $("modalBody").innerHTML = bodyHTML;
  $("modalBox").classList.toggle("wide", !!opts.wide);
  $("modal").classList.remove("hidden");
  $("modalBox").scrollTop = 0;
  modalOnClose = opts.onClose || null;
  Nav.modalOpened(opts);
  const first = $("modalBody").querySelector("input,select,textarea,button.btn");
  if (first && !opts.noFocus) setTimeout(() => first.focus(), 30);
}
function closeModal() {
  $("modal").classList.add("hidden");
  $("modalBody").innerHTML = "";
  Nav.modalClosed();
  const cb = modalOnClose; modalOnClose = null;
  if (cb) cb();
}
$("closeModal").onclick = () => Nav.requestClose();
$("modal").addEventListener("click", e => { if (e.target === $("modal")) Nav.requestClose(); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("modal").classList.contains("hidden")) Nav.requestClose();
});
function confirmModal({title, message, confirmText = "Confirmar", cancelText = "Cancelar", danger = false}) {
  return new Promise(resolve => {
    openModal(title, `
      <p style="margin:4px 0 6px">${message}</p>
      <div class="modal-actions">
        <button class="btn secondary" id="cmCancel">${esc(cancelText)}</button>
        <button class="btn ${danger ? "danger" : ""}" id="cmOk">${esc(confirmText)}</button>
      </div>`, {onClose: () => resolve(false)});
    $("cmCancel").onclick = () => closeModal();
    $("cmOk").onclick = () => { modalOnClose = null; closeModal(); resolve(true); };
  });
}
function infoModal(title, message) {
  openModal(title, `<p style="margin:4px 0 6px">${message}</p>
    <div class="modal-actions"><button class="btn" onclick="closeModal()">Entendi</button></div>`);
}

/* ---------------- modelo de dados ---------------- */
function blankLot() { return {lot: "", qty: "", manufactured: "", expiry: ""}; }
function blankItem() {
  return {id: uid(), product: "", productCode: "", ean: "", qty: 0, unit: "UN",
    received: 0, unitPrice: 0, totalPrice: 0, ncm: "", cfop: "", cest: "",
    orderType: "sem", orderNumber: "", orderNumbers: [], orders: [], orderItem: "",
    xmlOrderRef: "", notes: "", lots: [blankLot()]};
}
function blankNote() {
  return {id: uid(), area, nf: "", serie: "", key: "", issued: todayISO(),
    supplier: "", supplierDoc: "", supplierIE: "", supplierAddress: "",
    recipient: "", recipientDoc: "", recipientIE: "", recipientAddress: "",
    operation: "", totalValue: 0, productsValue: 0, discount: 0, freight: 0,
    carrier: "", volumes: "", protocol: "", authorizedAt: "", purchaseOrder: "",
    receivedDate: "", checkedBy: "", checkedAt: "", authorized: "",
    authorizationRegisteredAt: "", authorizationRegisteredBy: "",
    dischargeReleasedAt: "", dischargeReleasedBy: "",
    entryBilledAt: "", entryBilledBy: "", history: [],
    status: "Aguardando recebimento",
    notes: "", manualNotes: "", xmlInfo: "", sourceName: "", items: [blankItem()],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()};
}
function noteStatus(n) {
  if (n.status === "Cancelado" || n.status === "Com divergência") return n.status;
  const items = n.items || [];
  if (!items.length) return n.status || "Aguardando recebimento";
  const anyReceived = items.some(i => num(i.received) > 0);
  const allReceived = items.every(i => num(i.received) >= num(i.qty) && num(i.qty) > 0);
  if (allReceived) return "Recebimento completo";
  if (anyReceived) return "Recebimento parcial";
  return "Aguardando recebimento";
}
const orderLabel = t => ({completo: "Pedido completo", parcial: "Pedido parcial", sem: "Sem pedido"}[t] || "Sem pedido");

/* Migração da v1 (uma linha por item) para notas agrupadas */
function migrateOld() {
  try {
    const old = JSON.parse(localStorage.getItem(LS.oldRecords) || "[]");
    if (!Array.isArray(old) || !old.length) return [];
    const map = new Map();
    for (const r of old) {
      const k = (r.area || "cooperativa") + "|" + (r.key || (r.nf + "|" + r.supplier));
      if (!map.has(k)) {
        map.set(k, {...blankNote(), id: uid(), area: r.area || "cooperativa",
          nf: r.nf || "", serie: r.serie || "", key: r.key || "", issued: r.issued || "",
          supplier: r.supplier || "", supplierDoc: r.supplierDoc || "",
          recipient: r.recipient || "", recipientDoc: r.recipientDoc || "",
          operation: r.operation || "", receivedDate: r.receivedDate || "",
          checkedBy: r.checkedBy || "", authorized: r.authorized || "",
          status: r.status || "Aguardando recebimento", notes: r.notes || "",
          sourceName: r.sourceName || "", items: []});
      }
      map.get(k).items.push({...blankItem(), product: r.product || "",
        productCode: r.productCode || "", qty: num(r.qty), unit: r.unit || "UN",
        received: num(r.received), unitPrice: num(r.unitPrice),
        totalPrice: num(r.totalPrice), ncm: r.ncm || "",
        lots: [{lot: r.lot || "", qty: "", manufactured: r.manufactured || "", expiry: r.expiry || ""}]});
    }
    return [...map.values()];
  } catch { return []; }
}

/* ---------------- persistência ---------------- */
function saveLocal() {
  localStorage.setItem(LS.notes, JSON.stringify(notes));
  localStorage.setItem(LS.people, JSON.stringify(people));
  localStorage.setItem(LS.users, JSON.stringify(localUsers));
}
async function persistNote(note) {
  normalizeNoteOrders(note);
  note.updatedAt = new Date().toISOString();
  if (CLOUD) {
    const {error} = await sb.from("notes").upsert({
      id: note.id, area: note.area, access_key: note.key || null,
      nf: note.nf || null, data: note, updated_at: note.updatedAt,
      created_by: me ? me.id : null
    });
    if (error) throw new Error(error.message);
    // marca a própria gravação: a verificação de notificações não
    // avisa a pessoa do que ela mesma acabou de fazer
    ownSaves.set(note.id, note.updatedAt);
    noteMeta.set(note.id, {updated_at: note.updatedAt,
      created_by: me ? me.id : null});
  } else saveLocal();
}
async function removeNotePersist(id) {
  if (CLOUD) {
    const {error} = await sb.from("notes").delete().eq("id", id);
    if (error) throw new Error(error.message);
    ownDeletes.add(id);
    noteMeta.delete(id);
  } else saveLocal();
}
/* O Supabase devolve no máximo 1000 linhas por consulta: sem buscar em
   partes, as notas além disso sumiriam da tela e do backup. */
async function fetchAllRows(query, size = 1000) {
  const rows = [];
  for (;;) {
    const {data, error} = await query().range(rows.length, rows.length + size - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < size) return rows;
  }
}
async function loadData() {
  if (CLOUD) {
    const [n, p] = await Promise.all([
      fetchAllRows(() => sb.from("notes")
        .select("id,updated_at,created_by,data").order("id"))
        .then(data => ({data: data.sort((a, b) =>
          String(b.updated_at).localeCompare(String(a.updated_at)))})),
      sb.from("authorized_people").select("id,name").order("name")
    ]);
    if (p.error) throw new Error(p.error.message);
    notes = (n.data || []).map(r => normalizeNoteOrders(r.data));
    if (!notifBaselineReady)
      noteMeta = new Map((n.data || []).map(r =>
        [r.id, {updated_at: r.updated_at, created_by: r.created_by}]));
    peopleRows = p.data || [];
    people = peopleRows.map(r => r.name);
  } else {
    notes = JSON.parse(localStorage.getItem(LS.notes) || "null");
    if (!notes) { notes = migrateOld(); }
    notes = (notes || []).map(normalizeNoteOrders);
    people = JSON.parse(localStorage.getItem(LS.people) || "null") ||
             JSON.parse(localStorage.getItem(LS.oldPeople) || "[]");
    saveLocal();
  }
}

/* ---------------- usuários / login ---------------- */
async function ensureLocalUsers() {
  localUsers = JSON.parse(localStorage.getItem(LS.users) || "[]");
  if (!localUsers.some(u => u.email === ADMIN_EMAIL)) {
    localUsers.unshift({id: uid(), name: "Marcelo (principal)", email: ADMIN_EMAIL,
      role: "admin", active: true,
      passwordHash: await sha256(ADMIN_EMAIL + ":" + ADMIN_INITIAL_PASSWORD)});
    saveLocal();
  }
}
async function tryLogin(email, password) {
  email = email.trim().toLowerCase();
  if (CLOUD) {
    const {data, error} = await sb.auth.signInWithPassword({email, password});
    if (error) throw new Error("E-mail ou senha incorretos.");
    const {data: prof, error: pe} = await sb.from("profiles")
      .select("*").eq("id", data.user.id).single();
    if (pe || !prof) { await sb.auth.signOut(); throw new Error("Usuário sem cadastro no sistema. Fale com o administrador."); }
    if (!prof.active) { await sb.auth.signOut(); throw new Error("Este acesso foi desativado. Fale com o administrador."); }
    return userFrom(prof);
  }
  await ensureLocalUsers();
  const u = localUsers.find(x => x.email === email);
  if (!u || u.passwordHash !== await sha256(email + ":" + password))
    throw new Error("E-mail ou senha incorretos.");
  if (!u.active) throw new Error("Este acesso foi desativado. Fale com o administrador.");
  sessionStorage.setItem(LS.session, u.id);
  return userFrom(u);
}
async function restoreSession() {
  if (CLOUD) {
    const {data} = await sb.auth.getSession();
    if (!data.session) return null;
    const {data: prof} = await sb.from("profiles")
      .select("*").eq("id", data.session.user.id).single();
    if (!prof || !prof.active) return null;
    return userFrom(prof);
  }
  await ensureLocalUsers();
  const id = sessionStorage.getItem(LS.session);
  const u = localUsers.find(x => x.id === id && x.active);
  return u ? userFrom(u) : null;
}
async function enterApp(user) {
  me = user;
  $("loginScreen").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("userName").textContent = me.name;
  $("userRole").textContent = me.email;
  document.querySelectorAll("#mainTabs .tab").forEach(b => b.classList.toggle("hidden", !canTab(b.dataset.area)));
  area = Object.keys(TABS).find(canTab) || "none";
  $("noTabs").classList.toggle("hidden", area !== "none");
  $("registerBtn").style.display = canEdit() ? "" : "none";
  $("bellBtn").classList.toggle("hidden", !CLOUD);
  const notice = $("modeNotice");
  if (CLOUD) {
    notice.className = "notice ok";
    notice.innerHTML = "<b>Modo nuvem ativo:</b> os dados são os mesmos em qualquer computador, para todas as pessoas cadastradas.";
  } else {
    notice.className = "notice";
    notice.innerHTML = "<b>Modo local:</b> login e dados estão só neste navegador/computador. " +
      "Para acessar de qualquer PC com os mesmos dados, ative a nuvem gratuita seguindo o arquivo <b>README.md</b> (Supabase) e preenchendo o <b>config.js</b>.";
  }
  notice.classList.toggle("hidden", CLOUD); // na nuvem não precisa ocupar a tela
  try { await loadData(); }
  catch (e) { toast("Erro ao carregar os dados: " + e.message, true); }
  render();
  Nav.start({area}, place => {
    area = place.area; currentPage = 1;
    if (area === "loading" && place.view) Loading.show(place.view);
    render();
  });
  if (isAdmin()) renderAdmin();
  Orders.start();
  if (CLOUD) {
    // nomes de quem fez cada coisa (para as notificações)
    try {
      const {data: profs} = await sb.from("profiles").select("id,name");
      (profs || []).forEach(pr => profileNames.set(pr.id, pr.name));
    } catch { /* sem nomes, a notificação usa o histórico da nota */ }
    loadNotifications();
    notifBaselineReady = true; // o que já existe não vira notificação
    updateBell();
    startNotificationPolling();
  }
}
function revealPassword(show) {
  $("loginPassword").type = show ? "text" : "password";
  $("showPassword").textContent = show ? "Ocultar" : "Mostrar";
}
$("showPassword").onclick = () => revealPassword($("loginPassword").type === "password");
$("loginForm").addEventListener("submit", () => revealPassword(false));
$("loginForm").onsubmit = async e => {
  e.preventDefault();
  $("loginError").classList.add("hidden");
  $("loginBtn").disabled = true; $("loginBtn").textContent = "Entrando...";
  try { await enterApp(await tryLogin($("loginEmail").value, $("loginPassword").value)); }
  catch (err) {
    $("loginError").textContent = err.message;
    $("loginError").classList.remove("hidden");
  } finally { $("loginBtn").disabled = false; $("loginBtn").textContent = "Entrar"; }
};
$("logoutBtn").onclick = async () => {
  if (CLOUD) await sb.auth.signOut();
  sessionStorage.removeItem(LS.session);
  location.reload();
};
$("accountBtn").onclick = () => {
  openModal("Minha conta", `<p class="account-name"><b>${esc(me.name)}</b><span>${esc(me.email)}</span>
      <span>${esc(roleLabel(me.role))}</span></p>
    <p class="account-label">Aparência</p>${Nav.themeHTML()}
    <div class="account-actions"><button class="btn secondary" id="accPwd">Alterar minha senha</button>
    <button class="btn secondary" id="accOut">Sair</button></div>`, {noFocus: true});
  $("accPwd").onclick = () => $("changePasswordBtn").click();
  $("accOut").onclick = () => $("logoutBtn").click();
};
$("changePasswordBtn").onclick = () => {
  openModal("Alterar minha senha", `
    <form id="pwdForm" style="display:flex;flex-direction:column;gap:12px">
      ${CLOUD ? "" : `<div class="field"><label>Senha atual</label><input id="pwdCurrent" type="password" required autocomplete="current-password"></div>`}
      <div class="field"><label>Nova senha</label><input id="pwdNew" type="password" required minlength="6" autocomplete="new-password" placeholder="Mínimo de 6 caracteres"></div>
      <div class="field"><label>Repita a nova senha</label><input id="pwdNew2" type="password" required minlength="6" autocomplete="new-password"></div>
      <div class="modal-actions">
        <button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button>
        <button class="btn" type="submit">Salvar nova senha</button>
      </div>
    </form>`);
  $("pwdForm").onsubmit = async e => {
    e.preventDefault();
    if ($("pwdNew").value !== $("pwdNew2").value) { toast("As senhas não conferem.", true); return; }
    try {
      if (CLOUD) {
        const {error} = await sb.auth.updateUser({password: $("pwdNew").value});
        if (error) throw new Error(error.message);
      } else {
        const u = localUsers.find(x => x.id === me.id);
        if (u.passwordHash !== await sha256(me.email + ":" + $("pwdCurrent").value))
          throw new Error("Senha atual incorreta.");
        u.passwordHash = await sha256(me.email + ":" + $("pwdNew").value);
        saveLocal();
      }
      closeModal(); toast("Senha alterada com sucesso.");
    } catch (err) { toast(err.message, true); }
  };
};


/* ---------------- notificações (modo nuvem) ----------------
   Sem mudar nada no Supabase: a cada 30s, com o app aberto e a aba
   visível, busca só id/updated_at/created_by das notas (consulta
   enxuta) e baixa os dados completos apenas das que mudaram.
   Compara com a foto anterior: nota nova, pedido acrescentado,
   autorização, descarga, faturamento e conferência de OUTRA pessoa
   viram notificação (sino com contador + aviso na tela). A própria
   ação não notifica, e a carga inicial é a linha de base.
   Push com o app fechado exigiria servidor: não é prometido.     */
let noteMeta = new Map();       // id -> {updated_at, created_by}
let ownSaves = new Map();       // id -> updatedAt da minha gravação
let ownDeletes = new Set();
let profileNames = new Map();   // id do usuário -> nome
let notifications = [];         // [{id,type,title,body,who,noteId,area,at,read}]
let notifTimer = null, notifChecking = false, notifBaselineReady = false;
const NOTIF_POLL_MS = 30000;
const notifStorageKey = () => LS.notifications + (me ? me.id : "anon");
function loadNotifications() {
  try {
    notifications = JSON.parse(
      localStorage.getItem(notifStorageKey()) || "[]");
    if (!Array.isArray(notifications)) notifications = [];
  } catch { notifications = []; }
}
function saveNotifications() {
  notifications = notifications.slice(0, 100);
  try { localStorage.setItem(notifStorageKey(),
    JSON.stringify(notifications)); } catch {}
}
function updateBell() {
  const unread = notifications.filter(x => !x.read).length;
  const badge = $("bellBadge");
  if (!badge) return;
  badge.textContent = unread > 99 ? "99+" : unread;
  badge.classList.toggle("hidden", !unread);
  $("bellBtn").setAttribute("aria-label",
    unread ? `Notificações, ${unread} não lida(s)` : "Notificações");
}
const whoName = (userId, fallback) =>
  (userId && profileNames.get(userId)) || fallback || "Outra pessoa";
function lastHistoryBy(note, events) {
  const h = [...(note.history || [])].reverse()
    .find(x => !events || events.includes(x.event));
  return h ? h.by : "";
}
function diffRemoteNote(oldNote, newNote, meta) {
  const events = [];
  const nf = "NF " + (newNote.nf || "—");
  if (!oldNote) {
    const who = whoName(meta && meta.created_by,
      lastHistoryBy(newNote, ["Nota registrada"]));
    const prog = noteOrderProgress(newNote);
    events.push({type: "nota-nova", who,
      title: "Nota nova acrescentada",
      body: `${nf} · ${newNote.supplier || "empresa não informada"} · ` +
        `${prog.total} produto(s), ${prog.withOrder} com pedido`});
    return events;
  }
  // pedidos acrescentados (número novo naquele produto)
  const oldItems = new Map((oldNote.items || []).map(i => [i.id, i]));
  for (const item of (newNote.items || [])) {
    const old = oldItems.get(item.id) ||
      (oldNote.items || []).find(i => i.product === item.product);
    const oldNums = new Set(old
      ? itemOrderNumbers(old).map(x => x.toLowerCase()) : []);
    const added = itemOrderNumbers(item)
      .filter(x => !oldNums.has(x.toLowerCase()));
    if (added.length) events.push({type: "pedido", who:
      whoName(null, lastHistoryBy(newNote, ["Pedido informado"])),
      title: "Pedido acrescentado",
      body: `Pedido ${added.join(", ")} em ${item.product || "produto"} (${nf})`});
  }
  if (newNote.authorized && newNote.authorized !== oldNote.authorized)
    events.push({type: "autorizacao", who:
      whoName(null, newNote.authorizationRegisteredBy),
      title: "Autorização registrada",
      body: `${nf} autorizada por ${newNote.authorized}`});
  if (newNote.dischargeReleasedAt && !oldNote.dischargeReleasedAt)
    events.push({type: "descarga", who:
      whoName(null, newNote.dischargeReleasedBy),
      title: "Descarga liberada", body: `${nf} · ${newNote.supplier || ""}`});
  if (newNote.entryBilledAt && !oldNote.entryBilledAt)
    events.push({type: "faturamento", who:
      whoName(null, newNote.entryBilledBy),
      title: "Entrada faturada", body: `${nf} · ${newNote.supplier || ""}`});
  if (newNote.checkedBy && newNote.checkedBy !== oldNote.checkedBy)
    events.push({type: "conferencia", who: whoName(null, newNote.checkedBy),
      title: "Conferência registrada",
      body: `${nf} conferida por ${newNote.checkedBy}`});
  return events;
}
/* Aplica a foto vinda da nuvem: gera notificações do que outra
   pessoa fez, atualiza a lista sem apagar filtros/página e devolve
   as notificações criadas. rows: [{id,updated_at,created_by,data}] */
function applyRemoteRows(rows) {
  const created = [];
  if (!notifBaselineReady) {
    noteMeta = new Map(rows.map(r =>
      [r.id, {updated_at: r.updated_at, created_by: r.created_by}]));
    notifBaselineReady = true;
    return created;
  }
  const seen = new Set();
  let changedList = false;
  for (const row of rows) {
    seen.add(row.id);
    const meta = noteMeta.get(row.id);
    const isNew = !meta;
    const isChanged = meta && meta.updated_at !== row.updated_at;
    if (!isNew && !isChanged) continue;
    if (!row.data) continue; // sem dados não dá para comparar
    const newNote = normalizeNoteOrders(
      JSON.parse(JSON.stringify(row.data)));
    const oldNote = notes.find(n => n.id === row.id) || null;
    const mine = (me && row.created_by === me.id && isNew) ||
      ownSaves.get(row.id) === row.updated_at;
    if (!mine) {
      for (const ev of diffRemoteNote(oldNote, newNote, row)) {
        const notif = {id: `${row.id}|${row.updated_at}|${ev.type}|${ev.body}`,
          ...ev, noteId: row.id, area: newNote.area,
          at: new Date().toISOString(), read: false};
        if (!notifications.some(x => x.id === notif.id)) {
          notifications.unshift(notif);
          created.push(notif);
        }
      }
    }
    const idx = notes.findIndex(n => n.id === row.id);
    if (idx >= 0) notes[idx] = newNote; else notes.unshift(newNote);
    noteMeta.set(row.id,
      {updated_at: row.updated_at, created_by: row.created_by});
    changedList = true;
  }
  for (const id of [...noteMeta.keys()]) {
    if (seen.has(id)) continue;
    const oldNote = notes.find(n => n.id === id);
    noteMeta.delete(id);
    notes = notes.filter(n => n.id !== id);
    expanded.delete(id);
    changedList = true;
    if (oldNote && !ownDeletes.has(id)) {
      const notif = {id: `${id}|excluida|${Date.now()}`, type: "excluida",
        who: "Outra pessoa", title: "Nota excluída",
        body: `NF ${oldNote.nf || "—"} · ${oldNote.supplier || ""}`,
        noteId: id, area: oldNote.area,
        at: new Date().toISOString(), read: false};
      notifications.unshift(notif);
      created.push(notif);
    }
    ownDeletes.delete(id);
  }
  if (changedList) render();
  if (created.length) {
    saveNotifications();
    updateBell();
    announceNotifications(created);
  }
  return created;
}
function announceNotifications(created) {
  const first = created[0];
  const msg = created.length === 1
    ? `${first.title}: ${first.body}`
    : `${created.length} novidades no COAP. Toque no sino para ver.`;
  toast(msg, false, 9000);
  const t = $("toast");
  t.style.cursor = "pointer";
  t.onclick = () => { t.classList.add("hidden"); openNotifications(); };
  if (document.hidden) showDeviceNotification("COAP: " + first.title,
    created.length === 1 ? first.body : msg).catch(() => {});
}
/* No celular, o aviso só sai pelo service worker (new Notification dá
   erro no Android). Falha com o motivo, para o teste poder explicar. */
async function showDeviceNotification(title, body) {
  if (!("Notification" in window)) throw new Error("este navegador não mostra avisos. No iPhone, adicione o site à Tela de Início e abra por lá.");
  if (Notification.permission !== "granted") throw new Error("os avisos não estão permitidos neste aparelho.");
  const opts = {body, icon: "assets/icone-192.png", badge: "assets/aviso-96.png",
    tag: "coap-notificacao", renotify: true, vibrate: [150, 80, 150]};
  if (!("serviceWorker" in navigator)) { new Notification(title, opts); return; }
  await navigator.serviceWorker.register("sw.js");
  const reg = await Promise.race([navigator.serviceWorker.ready,
    new Promise((_, no) => setTimeout(() => no(new Error("o site ainda não terminou de instalar. Atualize a página e tente de novo.")), 8000))]);
  await reg.showNotification(title, opts);
}
async function pollNotifications() {
  if (!CLOUD || !me || notifChecking) return; // minimizado também verifica
  notifChecking = true;
  try {
    const rows = await fetchAllRows(() => sb.from("notes")
      .select("id,updated_at,created_by").order("id"));
    const needData = rows.filter(r => {
      const meta = noteMeta.get(r.id);
      return !meta || meta.updated_at !== r.updated_at;
    }).map(r => r.id);
    let dataById = new Map();
    if (needData.length) {
      const {data, error: e2} = await sb.from("notes")
        .select("id,data").in("id", needData);
      if (e2) throw new Error(e2.message);
      dataById = new Map((data || []).map(r => [r.id, r.data]));
    }
    applyRemoteRows(rows.map(r => ({...r, data: dataById.get(r.id)})));
  } catch { /* rede instável: tenta de novo no próximo ciclo */ }
  finally { notifChecking = false; }
}
function startNotificationPolling() {
  if (notifTimer) clearInterval(notifTimer);
  notifTimer = setInterval(pollNotifications, NOTIF_POLL_MS);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && CLOUD && me) pollNotifications();
});
window.addEventListener("online", () => {
  if (CLOUD && me) pollNotifications();
});
window.goToNotification = notifId => {
  const notif = notifications.find(x => x.id === notifId);
  if (!notif) return;
  notif.read = true;
  saveNotifications(); updateBell();
  modalOnClose = null; closeModal();
  const note = notes.find(n => n.id === notif.noteId);
  if (!note) { toast("Esta nota não está mais na lista.", true); return; }
  if (!canTab(note.area)) { toast("Você não tem acesso à aba desta nota.", true); return; }
  area = note.area;
  quickOrder = "";
  ["q","supplierFilter","memberFilter","productFilter","authorizedFilter",
   "statusFilter","orderFilter","orderNumberFilter","stageFilter","from","to"]
    .forEach(id => { const el = $(id); if (el) el.value = ""; });
  currentPage = 1;
  // acha a página da nota na lista filtrada (sem filtros: ordem atual)
  const list = filteredNotes();
  const ix = list.findIndex(n => n.id === note.id);
  if (ix >= 0) currentPage = Math.floor(ix / PAGE_SIZE) + 1;
  expanded.add(note.id);
  highlightNoteId = note.id;
  render();
  const el = document.getElementById("note-" + note.id);
  if (el) el.scrollIntoView({behavior: "smooth", block: "center"});
  setTimeout(() => { highlightNoteId = ""; render(); }, 6000);
};
function openNotifications() {
  if (!CLOUD) return;
  const perm = "Notification" in window ? Notification.permission : "denied";
  const permText = !("Notification" in window)
    ? "Este navegador não mostra avisos. No iPhone, adicione o site à Tela de Início e abra por lá."
    : perm === "granted" ? "Avisos ligados neste aparelho. Eles chegam com o app aberto ou minimizado há pouco tempo. Com o app fechado, o celular não deixa o site verificar."
    : perm === "denied" ? "Os avisos estão bloqueados neste aparelho. Para liberar, toque no ícone ao lado do endereço do site, abra Permissões, ligue Notificações e atualize a página."
    : "Ligue para este aparelho avisar quando outra pessoa acrescentar nota ou pedido.";
  openModal("Notificações", `
    <div class="notif-perm">
      <span>${permText}</span>
      ${perm === "default" ? `<button class="btn small" id="notifEnable">Ligar avisos</button>` : ""}
      ${perm === "granted" ? `<button class="btn small" id="notifTest">Testar aviso</button>` : ""}
    </div>
    <p class="muted hidden" id="notifResult" role="status"></p>
    <div class="notif-actions">
      <button class="smallbtn" id="notifCheckNow">Verificar agora</button>
      ${notifications.some(x => !x.read)
        ? `<button class="smallbtn" id="notifReadAll">Marcar todas como lidas</button>` : ""}
    </div>
    <div class="notif-list">
      ${notifications.length ? notifications.map(x => `
        <button type="button" class="notif-item ${x.read ? "" : "unread"}"
          onclick="goToNotification('${esc(x.id)}')">
          <span class="notif-dot" aria-hidden="true"></span>
          <span class="notif-main"><b>${esc(x.title)}</b>
            <span>${esc(x.body)}</span>
            <small>${esc(x.who || "")} · ${dateTimeBR(x.at)}</small></span>
        </button>`).join("")
        : `<p class="muted">Nenhuma notificação ainda. Quando outra pessoa
           acrescentar uma nota ou um pedido, aparece aqui.</p>`}
    </div>`);
  const enable = $("notifEnable");
  if (enable) enable.onclick = async () => {
    try { await Notification.requestPermission(); } catch {}
    openNotifications();
    if ($("notifTest")) $("notifTest").click(); // já mostra um aviso para confirmar
  };
  const test = $("notifTest");
  if (test) test.onclick = async () => {
    const out = $("notifResult");
    out.classList.remove("hidden"); out.textContent = "Enviando...";
    try {
      await showDeviceNotification("COAP: teste de aviso", "Se você está vendo isto, os avisos funcionam neste aparelho.");
      out.textContent = "Aviso enviado. Se não apareceu, veja nas configurações do celular se as notificações do Chrome (ou do app COAP) estão ligadas e se o Não perturbe está desligado.";
    } catch (e) { out.textContent = "Não funcionou: " + e.message; }
  };
  $("notifCheckNow").onclick = async () => {
    await pollNotifications();
    openNotifications();
  };
  const readAll = $("notifReadAll");
  if (readAll) readAll.onclick = () => {
    notifications.forEach(x => x.read = true);
    saveNotifications(); updateBell(); openNotifications();
  };
}
window.openNotifications = openNotifications;
$("bellBtn").onclick = () => openNotifications();

/* ---------------- leitura do XML da NF-e ----------------
   Lê os campos estruturados (inclusive <rastro> com lote,
   fabricação e validade, e xPed com o nº do pedido) e, quando
   o lote/validade só vêm escritos em texto (infAdProd, xProd ou
   informações complementares), tenta extrair do texto.        */
function elsByName(root, name) {
  if (!root) return [];
  return [...root.getElementsByTagName("*")].filter(el => el.localName === name);
}
function firstByName(root, name) { return elsByName(root, name)[0] || null; }
function childText(root, name) {
  if (!root) return "";
  const direct = [...root.children].find(el => el.localName === name);
  return direct ? direct.textContent.trim() : "";
}
function deepText(root, name) {
  const el = firstByName(root, name);
  return el ? el.textContent.trim() : "";
}
function parseDateAny(s) {
  if (!s) return "";
  s = String(s).trim();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{2})[\/.\-](\d{2})[\/.\-](\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = s.match(/(\d{2})[\/.\-](\d{2})[\/.\-](\d{2})\b/);
  if (m) return `20${m[3]}-${m[2]}-${m[1]}`;
  m = s.match(/\b(\d{2})[\/.\-](\d{4})\b/); // mês/ano -> último dia do mês
  if (m) {
    const last = new Date(Number(m[2]), Number(m[1]), 0).getDate();
    return `${m[2]}-${m[1]}-${String(last).padStart(2, "0")}`;
  }
  return "";
}
function extractLotsFromText(text) {
  const lots = [];
  if (!text) return lots;
  const clean = text.replace(/\s+/g, " ");
  const lotRe = /(?:lote|lt\.?|batch)\s*(?:n[ºo°.]*)?\s*[:#\-]?\s*([A-Za-z0-9][A-Za-z0-9.\/-]{1,29})/gi;
  let m;
  while ((m = lotRe.exec(clean)) !== null) {
    const lot = m[1].replace(/[.,;]+$/, "");
    if (/^(de|do|da|validade|vencimento)$/i.test(lot)) continue;
    // procura validade/fabricação perto deste lote (até o próximo lote)
    const rest = clean.slice(m.index, m.index + 220);
    const expM = rest.match(/(?:validade|vencimento|val\.?|venc\.?|vcto\.?)\s*[:\-]?\s*(\d{2}[\/.\-]\d{2}[\/.\-]\d{2,4}|\d{2}[\/.\-]\d{4}|\d{4}-\d{2}-\d{2})/i);
    const fabM = rest.match(/(?:fabrica[cç][aã]o|fabricado|fab\.?)\s*[:\-]?\s*(\d{2}[\/.\-]\d{2}[\/.\-]\d{2,4}|\d{2}[\/.\-]\d{4}|\d{4}-\d{2}-\d{2})/i);
    lots.push({lot, qty: "",
      manufactured: fabM ? parseDateAny(fabM[1]) : "",
      expiry: expM ? parseDateAny(expM[1]) : ""});
  }
  if (!lots.length) {
    const expM = clean.match(/(?:validade|vencimento|val\.?|venc\.?)\s*[:\-]?\s*(\d{2}[\/.\-]\d{2}[\/.\-]\d{2,4}|\d{2}[\/.\-]\d{4}|\d{4}-\d{2}-\d{2})/i);
    const fabM = clean.match(/(?:fabrica[cç][aã]o|fabricado|fab\.?)\s*[:\-]?\s*(\d{2}[\/.\-]\d{2}[\/.\-]\d{2,4}|\d{2}[\/.\-]\d{4}|\d{4}-\d{2}-\d{2})/i);
    if (expM || fabM) lots.push({lot: "", qty: "",
      manufactured: fabM ? parseDateAny(fabM[1]) : "",
      expiry: expM ? parseDateAny(expM[1]) : ""});
  }
  return lots;
}
function addressOf(party) {
  const end = firstByName(party, "enderEmit") || firstByName(party, "enderDest");
  if (!end) return "";
  return [childText(end, "xLgr"), childText(end, "nro"), childText(end, "xBairro"),
    childText(end, "xMun"), childText(end, "UF"), childText(end, "CEP")]
    .filter(Boolean).join(", ");
}
function parseNFeXML(xmlText, sourceName) {
  const doc = new DOMParser().parseFromString(xmlText, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("arquivo XML inválido");
  const inf = firstByName(doc, "infNFe");
  if (!inf) throw new Error("não encontrei os dados da NF-e (infNFe). Selecione um XML de NF-e.");
  const ide = firstByName(inf, "ide");
  const emit = firstByName(inf, "emit");
  const dest = firstByName(inf, "dest");
  const total = firstByName(inf, "ICMSTot");
  const transp = firstByName(inf, "transp");
  const compra = firstByName(inf, "compra");
  const infAdic = firstByName(inf, "infAdic");
  const prot = firstByName(doc, "infProt");
  const key = (deepText(doc, "chNFe") ||
    (inf.getAttribute("Id") || "").replace(/^NFe/i, "")).replace(/\D/g, "");
  const infCpl = infAdic ? childText(infAdic, "infCpl") : "";

  const note = {...blankNote(),
    nf: childText(ide, "nNF"), serie: childText(ide, "serie"), key,
    issued: parseDateAny(childText(ide, "dhEmi") || childText(ide, "dEmi")),
    supplier: childText(emit, "xNome") || childText(emit, "xFant"),
    supplierDoc: childText(emit, "CNPJ") || childText(emit, "CPF"),
    supplierIE: childText(emit, "IE"), supplierAddress: addressOf(emit),
    recipient: childText(dest, "xNome"),
    recipientDoc: childText(dest, "CNPJ") || childText(dest, "CPF"),
    recipientIE: childText(dest, "IE"), recipientAddress: addressOf(dest),
    operation: childText(ide, "natOp"),
    totalValue: num(childText(total, "vNF")),
    productsValue: num(childText(total, "vProd")),
    discount: num(childText(total, "vDesc")),
    freight: num(childText(total, "vFrete")),
    carrier: transp ? deepText(firstByName(transp, "transporta"), "xNome") : "",
    volumes: transp ? deepText(firstByName(transp, "vol"), "qVol") : "",
    protocol: prot ? childText(prot, "nProt") : "",
    authorizedAt: prot ? parseDateAny(childText(prot, "dhRecbto")) : "",
    purchaseOrder: compra ? childText(compra, "xPed") : "",
    notes: "", manualNotes: "", xmlInfo: infCpl, sourceName, items: []};

  const dets = elsByName(inf, "det");
  if (!dets.length) throw new Error("a NF-e não possui itens (det).");

  for (const det of dets) {
    const prod = firstByName(det, "prod");
    if (!prod) continue;
    const infAdProd = childText(det, "infAdProd");
    // xPed NÃO marca pedido: vira só referência em "Mais dados".
    // A nota entra "Sem pedido" e a pessoa atualiza manualmente.
    const xmlOrderRef = normalizeOrderNumbers(
      childText(prod, "xPed") || note.purchaseOrder || "").join(", ");
    const item = {...blankItem(),
      product: childText(prod, "xProd"),
      productCode: childText(prod, "cProd"),
      ean: childText(prod, "cEAN"),
      qty: num(childText(prod, "qCom")),
      unit: (childText(prod, "uCom") || "UN").toUpperCase(),
      unitPrice: num(childText(prod, "vUnCom")),
      totalPrice: num(childText(prod, "vProd")),
      ncm: childText(prod, "NCM"), cfop: childText(prod, "CFOP"),
      cest: childText(prod, "CEST"),
      orderNumber: "", orderNumbers: [], orders: [],
      orderItem: childText(prod, "nItemPed"), xmlOrderRef,
      orderType: "sem",
      notes: infAdProd, lots: []};

    // 1) Lote estruturado no XML: <rastro><nLote><qLote><dFab><dVal>
    for (const r of elsByName(prod, "rastro")) {
      item.lots.push({lot: childText(r, "nLote"), qty: childText(r, "qLote"),
        manufactured: parseDateAny(childText(r, "dFab")),
        expiry: parseDateAny(childText(r, "dVal"))});
    }
    // 2) Medicamentos/defensivos podem trazer lote em <med>
    if (!item.lots.length) {
      for (const med of elsByName(prod, "med")) {
        const lot = childText(med, "nLote");
        if (lot) item.lots.push({lot, qty: childText(med, "qLote"),
          manufactured: "", expiry: parseDateAny(childText(med, "dVal"))});
      }
    }
    // 3) Lote/validade escritos em texto: infAdProd, nome do produto,
    //    e trecho das informações complementares que cita este produto
    if (!item.lots.length) {
      let text = [infAdProd, item.product].filter(Boolean).join(" | ");
      if (infCpl) {
        const parts = infCpl.split(/[;|\n]/).filter(p =>
          (item.productCode && p.includes(item.productCode)) ||
          (item.product && p.toLowerCase().includes(item.product.slice(0, 14).toLowerCase())));
        if (parts.length) text += " | " + parts.join(" | ");
        else if (dets.length === 1) text += " | " + infCpl;
      }
      item.lots = extractLotsFromText(text);
    }
    if (!item.lots.length) item.lots = [blankLot()];
    note.items.push(item);
  }
  if (!note.totalValue)
    note.totalValue = note.items.reduce((s, i) => s + num(i.totalPrice), 0);
  return note;
}

/* ---------------- filtros, ordem e listagem agrupada ---------------- */
const fval = id => $(id).value.trim();
const foldText = v => String(v || "").toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function noteSearchText(n) {
  return foldText([n.nf, n.serie, n.key, n.supplier, n.recipient, n.authorized,
    n.checkedBy, manualNotesOf(n), noteSituationText(n),
    noteStage(n).label, n.dischargeReleasedBy, n.entryBilledBy,
    ...(n.items || []).flatMap(i => [i.product, i.productCode, orderNumbersText(i),
      ...(i.lots || []).map(l => l.lot)])].join(" "));
}
function sortNotes(list, sortBy, dir) {
  const mul = dir === "asc" ? 1 : -1;
  const keyOf = n => {
    switch (sortBy) {
      case "nf": return num(n.nf);
      case "supplier": return (n.supplier || "").toLowerCase();
      case "recipient": return (n.recipient || "").toLowerCase();
      case "product": return ((n.items[0] || {}).product || "").toLowerCase();
      case "expiry": {
        const exps = (n.items || []).flatMap(i => (i.lots || []).map(l => l.expiry)).filter(Boolean).sort();
        return exps[0] || "9999-12-31";
      }
      case "receivedDate": return n.receivedDate || "";
      case "orderNumber": {
        const all = (n.items || []).flatMap(i => itemOrderNumbers(i));
        return all.length ? all.slice().sort((a, b) =>
          a.localeCompare(b, "pt-BR", {numeric: true}))[0] : "￿";
      }
      case "totalValue": return num(n.totalValue);
      default: return n.issued || "";
    }
  };
  return [...list].sort((a, b) => {
    const ka = keyOf(a), kb = keyOf(b);
    if (sortBy === "orderNumber") {           // sem pedido sempre por último
      const ea = ka === "￿", eb = kb === "￿";
      if (ea !== eb) return ea ? 1 : -1;
      const c = String(ka).localeCompare(String(kb), "pt-BR", {numeric: true});
      if (c) return c * mul;
      return String(b.issued || "").localeCompare(String(a.issued || ""));
    }
    if (ka < kb) return -1 * mul;
    if (ka > kb) return 1 * mul;
    return String(b.issued || "").localeCompare(String(a.issued || ""));
  });
}
const ORDER_FILTER_SITUATION = {completo: "Pedido completo",
  parcial: "Pedido parcial", sem: "Falta pedido"};
function filteredNotes() {
  const q = foldText(fval("q")), sup = foldText(fval("supplierFilter")),
    mem = foldText(fval("memberFilter")), prod = foldText(fval("productFilter")),
    auth = foldText(fval("authorizedFilter")), st = fval("statusFilter"),
    ord = fval("orderFilter"), ordNum = fval("orderNumberFilter").toLowerCase(),
    from = fval("from"), to = fval("to");
  // Reconhece documentos com ou sem máscara e chaves coladas em blocos.
  const digits = q.replace(/[.\s/-]/g, "");
  const fiscal = /^\d{4,44}$/.test(digits);
  const list = notes.filter(n => n.area === area).filter(n =>
    (!q || noteSearchText(n).includes(q) || (fiscal &&
      [n.supplierDoc, n.recipientDoc, n.key].some(value =>
        String(value || "").replace(/\D/g, "").includes(digits)))) &&
    (!sup || foldText(n.supplier).includes(sup)) &&
    (!mem || foldText(n.recipient).includes(mem)) &&
    (!prod || (n.items || []).some(i => foldText(i.product).includes(prod))) &&
    (!auth || foldText(n.authorized).includes(auth)) &&
    (!st || noteStatus(n) === st) &&
    (!ord || noteHasSituation(n, ORDER_FILTER_SITUATION[ord])) &&
    (!ordNum || (n.items || []).some(i =>
      itemOrderNumbers(i).some(x => x.toLowerCase().includes(ordNum)))) &&
    (!quickOrder || noteHasSituation(n, quickOrder)) &&
    (!fval("stageFilter") || noteStage(n).key === fval("stageFilter")) &&
    (!from || (n.issued && n.issued >= from)) &&
    (!to || (n.issued && n.issued <= to)));
  return sortNotes(list, fval("sortBy"), fval("sortDir"));
}
function expiryDays(expiry) {
  if (!expiry) return Infinity;
  return Math.round((new Date(expiry + "T00:00:00") -
    new Date(todayISO() + "T00:00:00")) / 86400000);
}
function expiryClass(expiry) {
  if (!expiry) return "";
  const days = expiryDays(expiry);
  if (days < 0) return "expired";
  if (days <= 90) return "expiring";
  return "";
}
function statusPill(s) {
  const cls = s === "Recebimento completo" ? "" :
    (s === "Com divergência" || s === "Cancelado") ? "bad" : "warn";
  return `<span class="pill ${cls}">${esc(s)}</span>`;
}
function orderPill(i) {
  const nums = itemOrderNumbers(i);
  const sit = itemOrderSituation(i);
  const label = nums.length > 1 ? "Pedidos nº " : "Pedido nº ";
  if (sit === "Pedido completo")
    return `<span class="pill">${nums.length ? label + esc(nums.join(", ")) : "Pedido completo"}</span>`;
  if (sit === "Pedido parcial")
    return `<span class="pill gold">Parcial${nums.length ? " · " + label.toLowerCase() + esc(nums.join(", ")) : ""}</span>`;
  return `<span class="pill bad">Falta pedido</span>`;
}
function orderChips(i) {
  const nums = itemOrderNumbers(i);
  const sit = itemOrderSituation(i);
  if (sit === "Falta pedido")
    return `<span class="order-chip sem">Falta pedido</span>`;
  return itemOrders(i).map(o =>
    `<span class="order-chip ${sit === "Pedido parcial" ? "parcial" : ""}">Pedido nº ${esc(o.number)}${o.qty !== "" && o.qty != null ? ` (qtd. ${fmt(o.qty)})` : ""}</span>`).join("");
}
const QUICK_CHIPS = [
  ["", "Todas"],
  ["Falta pedido", "Falta pedido"],
  ["Pedido parcial", "Pedido parcial"],
  ["Pedido completo", "Pedido completo"]];
function renderQuickChips(all) {
  $("quickChips").innerHTML = QUICK_CHIPS.map(([key, label]) => {
    const count = key ? all.filter(n => noteHasSituation(n, key)).length
      : all.length;
    const active = quickOrder === key;
    return `<button type="button" class="qchip ${key === "Falta pedido" ? "warn" : ""} ${active ? "active" : ""}"
       onclick="quickChip('${key}')" aria-pressed="${active}">${label}
       <span class="n">(${count})</span></button>`;
  }).join("");
}
window.quickChip = key => { quickOrder = key; currentPage = 1; render(); };
const ADV_FILTER_IDS = ["supplierFilter","memberFilter","productFilter","orderFilter",
  "orderNumberFilter","statusFilter","authorizedFilter","stageFilter","from","to"];
function activeFilterCount() {
  return ADV_FILTER_IDS.filter(id => fval(id)).length;
}
function updateFilterBadge() {
  const n = activeFilterCount(), badge = $("filterBadge");
  badge.textContent = n;
  badge.classList.toggle("hidden", !n);
  $("resetSearch").classList.toggle("hidden", !(n || fval("q") || quickOrder));
  const applied = $("appliedFilters");
  applied.replaceChildren();
  for (const id of ADV_FILTER_IDS) {
    const field = $(id);
    if (!fval(id)) continue;
    const value = field.selectedOptions?.[0]?.textContent ||
      (field.type === "date" ? field.value.split("-").reverse().join("/") : fval(id));
    const label = field.labels[0].textContent + ": " + value;
    const button = document.createElement("button");
    button.className = "smallbtn";
    button.textContent = label + " ×";
    button.setAttribute("aria-label", "Remover " + label);
    button.onclick = () => {
      field.value = "";
      field.dispatchEvent(new Event("input", {bubbles:true}));
      $("toggleFilters").focus({preventScroll:true});
    };
    applied.append(button);
  }
}

/* No máximo UMA ação rápida primária no cartão: a próxima etapa do fluxo. */
function primaryQuickActionHTML(n) {
  if (!canEdit() || noteStage(n).key === "cancelado") return "";
  if (!n.dischargeReleasedAt)
    return `<button class="smallbtn primary-qa" onclick="releaseDischarge('${n.id}')">Liberar descarga</button>`;
  if (noteHasSemPedido(n))
    return `<button class="smallbtn primary-qa" onclick="openInformOrders('${n.id}')">Informar pedido(s)</button>`;
  if (!n.entryBilledAt)
    return `<button class="smallbtn primary-qa" onclick="markEntryBilled('${n.id}')">Marcar entrada faturada</button>`;
  return "";
}
async function saveNoteQuick(n, msg) {
  normalizeNoteOrders(n);
  try { await persistNote(n); }
  catch (e) {
    toast("Não consegui salvar: " + e.message, true);
    await loadData(); render(); return false;
  }
  render(); toast(msg); return true;
}
function selfAuthorizationError(n) {
  if (noteHasSemPedido(n) && n.authorized && me &&
      normName(n.authorized) === normName(me.name))
    return "Sem pedido, a autorização precisa ser de outra pessoa — " +
      "você não pode autorizar a própria descarga.";
  return "";
}
/* sem pedido, o nome de quem autorizou é pedido, mas pode ficar em branco */
const releaseDetail = n => !noteHasSemPedido(n) ? "com pedido"
  : n.authorized ? "sem pedido, autorizado por " + n.authorized : "sem pedido, autorização não informada";
window.releaseDischarge = async id => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  if (noteHasSemPedido(n) && !String(n.authorized || "").trim()) { openAuthorization(id, true); return; }
  const err = selfAuthorizationError(n);
  if (err) { toast(err, true); openAuthorization(id, true); return; }
  n.dischargeReleasedAt = new Date().toISOString();
  n.dischargeReleasedBy = me.name;
  pushHistory(n, "Descarga liberada", releaseDetail(n));
  await saveNoteQuick(n, "Descarga liberada.");
};
window.openAuthorization = (id, thenRelease) => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  openModal(thenRelease ? "Liberar descarga sem pedido" : "Autorização para descarregar", `
    <p class="muted" style="margin-top:0">A NF <b>${esc(n.nf)}</b> tem produto sem pedido.
    Se souber quem autorizou, escreva o nome. Pode deixar em branco.</p>
    <div class="field"><label for="authName">Autorizado por (opcional)</label>
      <input id="authName" list="authNamesList" value="${esc(n.authorized || "")}"
        placeholder="Nome de quem autorizou">
      <datalist id="authNamesList">${people.map(p =>
        `<option value="${esc(p)}">`).join("")}</datalist></div>
    <div class="field" style="margin-top:10px"><label>Data da autorização</label>
      <input id="authDate" type="date" value="${todayISO()}"></div>
    <div class="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn" id="authSave">${thenRelease
        ? "Liberar descarga" : "Salvar autorização"}</button>
    </div>`);
  $("authSave").onclick = async () => {
    const name = $("authName").value.trim();
    if (!name && !thenRelease) { toast("Escreva quem autorizou.", true); return; }
    if (name && normName(name) === normName(me.name)) {
      toast("Quem autoriza precisa ser outra pessoa. Se não souber o nome, deixe em branco.", true);
      return;
    }
    if (name) {
      n.authorized = name;
      n.authorizationRegisteredAt = ($("authDate").value || todayISO()) +
        "T" + new Date().toTimeString().slice(0, 8);
      n.authorizationRegisteredBy = me.name;
      pushHistory(n, "Autorização registrada", "autorizado por " + name);
    }
    if (name && !people.some(p => normName(p) === normName(name)))
      await addPerson(name, true);
    if (thenRelease) {
      n.dischargeReleasedAt = new Date().toISOString();
      n.dischargeReleasedBy = me.name;
      pushHistory(n, "Descarga liberada", releaseDetail(n));
    }
    closeModal();
    await saveNoteQuick(n, thenRelease
      ? "Descarga liberada."
      : "Autorização registrada.");
  };
};
/* Agrupa os pedidos já existentes por número, com os produtos de
   cada um — é assim que a tela "Informar pedido(s)" abre, para a
   pessoa ajustar sem apagar nada sem querer. */
function groupOrdersByNumber(note) {
  const groups = new Map();
  (note.items || []).forEach((item, idx) => {
    for (const o of itemOrders(item)) {
      const k = o.number.toLowerCase();
      if (!groups.has(k)) groups.set(k, {number: o.number,
        type: item.orderType === "parcial" ? "parcial" : "completo",
        products: {}});
      const g = groups.get(k);
      if (item.orderType === "parcial") g.type = "parcial";
      g.products[idx] = o.qty;
    }
  });
  return [...groups.values()];
}
window.openInformOrders = id => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  const items = n.items || [];
  let rows = groupOrdersByNumber(n);
  if (!rows.length) {
    const sem = {};
    items.forEach((item, idx) => {
      if (itemOrderSituation(item) === "Falta pedido") sem[idx] = "";
    });
    rows = [{number: "", type: "completo", products: sem}];
  }
  const productOptionsHTML = row => items.map((item, idx) => {
    const checked = Object.prototype.hasOwnProperty.call(row.products, idx);
    const sit = itemOrderSituation(item);
    return `<div class="io-product ${checked ? "checked" : ""}">
      <label class="io-product-main">
        <input type="checkbox" class="io-check" data-item="${idx}" ${checked ? "checked" : ""}>
        <span class="io-product-name">${esc(item.product || "Produto " + (idx + 1))}</span>
        <span class="io-product-meta">${fmt(item.qty)} ${esc(item.unit || "")} · ${esc(sit)}</span>
      </label>
      <input type="number" step="any" min="0" class="io-qty" data-item="${idx}"
        value="${esc(checked ? (row.products[idx] ?? "") : "")}"
        placeholder="Qtd. neste pedido" ${checked ? "" : "disabled"}
        aria-label="Quantidade de ${esc(item.product || "produto")} neste pedido">
    </div>`;
  }).join("");
  const rowsHTML = () => rows.map((row, ri) => `
    <fieldset class="io-row" data-row="${ri}">
      <legend>Pedido ${ri + 1}</legend>
      <div class="io-row-head">
        <div class="field io-number-field"><label>Nº do pedido</label>
          <input class="io-number" value="${esc(row.number)}" placeholder="Ex.: 00123"
            aria-label="Número do pedido ${ri + 1}"></div>
        <div class="field io-type-field"><label>Tipo</label>
          <select class="io-type" aria-label="Tipo do pedido ${ri + 1}">
            <option value="completo" ${row.type === "completo" ? "selected" : ""}>Pedido completo</option>
            <option value="parcial" ${row.type === "parcial" ? "selected" : ""}>Pedido parcial</option>
          </select></div>
        ${rows.length > 1 ? `<button type="button" class="smallbtn dangertext io-remove"
          data-row="${ri}" aria-label="Remover a linha do pedido ${ri + 1}">Remover</button>` : ""}
      </div>
      <div class="io-products-label">Em qual(is) produto(s) entra este pedido?
        <span class="io-shortcuts">
          <button type="button" class="smallbtn io-shortcut" data-row="${ri}" data-act="todos">Todos</button>
          <button type="button" class="smallbtn io-shortcut" data-row="${ri}" data-act="sem">Só sem pedido</button>
          <button type="button" class="smallbtn io-shortcut" data-row="${ri}" data-act="limpar">Limpar</button>
        </span></div>
      <div class="io-products">${productOptionsHTML(row)}</div>
    </fieldset>`).join("");
  const readRows = () => [...document.querySelectorAll(".io-row")].map(rowEl => {
    const products = {};
    rowEl.querySelectorAll(".io-check:checked").forEach(chk => {
      const idx = Number(chk.dataset.item);
      const qtyEl = rowEl.querySelector(`.io-qty[data-item="${idx}"]`);
      products[idx] = qtyEl ? qtyEl.value.trim() : "";
    });
    return {number: rowEl.querySelector(".io-number").value.trim(),
      type: rowEl.querySelector(".io-type").value, products};
  });
  const renderRows = () => {
    $("informOrderRows").innerHTML = rowsHTML();
    document.querySelectorAll(".io-check").forEach(chk =>
      chk.onchange = () => {
        const wrap = chk.closest(".io-product");
        wrap.classList.toggle("checked", chk.checked);
        const qtyEl = wrap.querySelector(".io-qty");
        qtyEl.disabled = !chk.checked;
        if (!chk.checked) qtyEl.value = "";
      });
    document.querySelectorAll(".io-remove").forEach(btn =>
      btn.onclick = () => { rows = readRows(); rows.splice(Number(btn.dataset.row), 1); renderRows(); });
    document.querySelectorAll(".io-shortcut").forEach(btn =>
      btn.onclick = () => {
        rows = readRows();
        const row = rows[Number(btn.dataset.row)];
        const before = row.products;
        row.products = {};
        items.forEach((item, idx) => {
          const pick = btn.dataset.act === "todos" ||
            (btn.dataset.act === "sem" &&
              itemOrderSituation(item) === "Falta pedido");
          if (pick) row.products[idx] =
            Object.prototype.hasOwnProperty.call(before, idx) ? before[idx] : "";
        });
        renderRows();
      });
  };
  openModal("Informar pedido(s) da NF " + (n.nf || ""), `
    <p class="muted" style="margin-top:0">Cada número de pedido entra só nos
    produtos que você marcar. Nota com vários produtos pode ter um pedido
    para cada produto, o mesmo pedido em vários, ou os dois.</p>
    <div id="informOrderRows"></div>
    <button type="button" class="btn secondary small" id="informOrderAdd">
      + Adicionar outro pedido</button>
    <p class="muted">A quantidade neste pedido é opcional. Se informar a
    quantidade de todos os pedidos de um produto, a situação (parcial ou
    completo) é calculada por ela.</p>
    <div class="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn" id="informOrdersSave">Salvar pedido(s)</button>
    </div>`, {wide: true});
  renderRows();
  $("informOrderAdd").onclick = () => {
    rows = readRows();
    rows.push({number: "", type: "completo", products: {}});
    renderRows();
    const inputs = document.querySelectorAll(".io-number");
    if (inputs.length) inputs[inputs.length - 1].focus();
  };
  $("informOrdersSave").onclick = async () => {
    const filled = readRows().filter(r => r.number);
    if (!filled.length) {
      toast("Informe ao menos um número de pedido.", true); return;
    }
    const existingNumbers = new Set(items.flatMap(i =>
      itemOrderNumbers(i).map(x => x.toLowerCase())));
    for (const r of filled) {
      // aceita colar vários números na mesma linha: viram pedidos
      // separados, todos nos produtos marcados daquela linha
      r.numbers = normalizeOrderNumbers(r.number);
      if (!Object.keys(r.products).length) {
        // desmarcar todos os produtos de um pedido que já existia é
        // remoção (passa pela confirmação abaixo), não erro
        if (r.numbers.every(x => existingNumbers.has(x.toLowerCase()))) {
          r.removalOnly = true;
          continue;
        }
        toast(`Marque em qual produto entra o pedido ${r.numbers.join(", ")}.`, true);
        return;
      }
    }
    const active = filled.filter(r => !r.removalOnly);
    const typeByNumber = new Map();
    for (const r of active) for (const number of r.numbers) {
      const k = number.toLowerCase();
      if (typeByNumber.has(k) && typeByNumber.get(k) !== r.type) {
        toast(`O pedido ${number} está em duas linhas com tipos diferentes. ` +
          "Deixe um tipo só para ele.", true);
        return;
      }
      typeByNumber.set(k, r.type);
    }
    // monta os pedidos de cada produto a partir das linhas
    const perItem = items.map(() => ({orders: [], types: []}));
    for (const r of active)
      for (const [idx, qty] of Object.entries(r.products))
        for (const number of r.numbers) {
          perItem[Number(idx)].orders.push(
            {number, qty: qty === "" ? "" : num(qty)});
          perItem[Number(idx)].types.push(r.type);
        }
    // remoção de pedido existente só com confirmação explícita
    const removals = [];
    items.forEach((item, idx) => {
      const kept = new Set(perItem[idx].orders.map(o => o.number.toLowerCase()));
      for (const old of itemOrderNumbers(item))
        if (!kept.has(old.toLowerCase()))
          removals.push(`${old} (${item.product || "produto"})`);
    });
    if (removals.length) {
      const ok = await confirmModal({
        title: "Remover pedido(s) já informado(s)?",
        message: `Estes pedidos saem da nota: <b>${esc(removals.join(", "))}</b>.<br>` +
          "Se foi sem querer, cancele e marque os produtos de novo.",
        confirmText: "Sim, remover", danger: true});
      if (!ok) return;
    }
    items.forEach((item, idx) => {
      const {orders, types} = perItem[idx];
      item.orders = normalizeOrders(orders);
      item.orderType = !item.orders.length ? "sem"
        : types.includes("parcial") ? "parcial" : "completo";
      item.orderNumbers = item.orders.map(o => o.number);
      syncItemOrders(item);
    });
    const detail = active.map(r =>
      `Pedido ${r.numbers.join(", ")} → ` +
      Object.keys(r.products).map(idx =>
        items[Number(idx)].product || "produto").join(", ")).join("; ");
    pushHistory(n, "Pedido informado", detail +
      (removals.length ? ` · removido(s): ${removals.join(", ")}` : ""));
    closeModal();
    await saveNoteQuick(n, noteHasSemPedido(n)
      ? "Pedido(s) salvo(s). Ainda há produto sem pedido."
      : "Pedido(s) salvo(s). Nota pronta para o faturamento de entrada.");
  };
};
window.markEntryBilled = async id => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  if (noteHasSemPedido(n)) {
    toast("Ainda falta pedido: informe o(s) número(s) antes de faturar a entrada.", true);
    openInformOrders(id);
    return;
  }
  n.entryBilledAt = new Date().toISOString();
  n.entryBilledBy = me.name;
  pushHistory(n, "Entrada faturada", "");
  await saveNoteQuick(n, "Entrada marcada como faturada.");
};
window.openConference = id => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  openModal("Registrar conferência", `
    <p class="muted" style="margin-top:0">Conferência do produto (geralmente outra
    pessoa). Ela é paralela: não trava descarga, pedido nem faturamento.</p>
    <div class="field"><label>Conferido por</label>
      <input id="confName" placeholder="Nome de quem conferiu"></div>
    <div class="field" style="margin-top:10px"><label>Data da conferência</label>
      <input id="confDate" type="date" value="${todayISO()}"></div>
    <div class="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn" id="confSave">Salvar conferência</button>
    </div>`);
  $("confSave").onclick = async () => {
    const name = $("confName").value.trim();
    if (!name) { toast("Informe quem conferiu.", true); return; }
    n.checkedBy = name;
    n.checkedAt = ($("confDate").value || todayISO()) +
      "T" + new Date().toTimeString().slice(0, 8);
    pushHistory(n, "Conferência registrada", "conferido por " + name);
    closeModal();
    await saveNoteQuick(n, "Conferência registrada.");
  };
};

function situationPill(sit) {
  const cls = sit === "Falta pedido" ? "bad" :
    sit === "Pedido parcial" ? "gold" : "";
  return `<span class="pill ${cls}">${esc(sit)}</span>`;
}
function itemRowHTML(i) {
  const orders = itemOrders(i);
  const sit = itemOrderSituation(i);
  const qtyWith = itemQtyWithOrder(i);
  const qtyText = sit === "Falta pedido" ? ""
    : qtyWith != null
      ? ` · com pedido: <b>${fmt(qtyWith)} ${esc(i.unit || "")}</b>` +
        (qtyWith < num(i.qty)
          ? ` · falta pedido de <b>${fmt(num(i.qty) - qtyWith)} ${esc(i.unit || "")}</b>` : "")
      : " · qtd. com pedido não informada";
  const lots = (i.lots && i.lots.length ? i.lots : [blankLot()]);
  return `<div class="item-row sit-${sit === "Falta pedido" ? "falta" : sit === "Pedido parcial" ? "parcial" : "completo"}">
    <div class="item-title">${esc(i.product || "Produto sem nome")}
      ${i.productCode ? `<span class="item-code">${esc(i.productCode)}</span>` : ""}</div>
    <div class="item-line">${situationPill(sit)}
      <span><b>${fmt(i.qty)} ${esc(i.unit || "")}</b>${qtyText}</span></div>
    <div class="note-orders">${orderChips(i)}</div>
    ${lots.map(l => (l.lot || l.expiry || l.qty)
      ? `<div class="lot-line ${expiryClass(l.expiry)}">Lote <b>${esc(l.lot || "não informado")}</b>
          ${l.expiry ? `· Validade <b>${dateBR(l.expiry)}</b>` : "· Validade não informada"}
          ${l.qty ? `· Qtd. do lote: ${fmt(num(l.qty))}` : ""}</div>`
      : `<div class="lot-line">Lote/validade não informados</div>`).join("")}
  </div>`;
}
function noteMoreDataHTML(n) {
  const kv = (label, value) => value
    ? `<div><span>${label}</span>${value}</div>` : "";
  const itemExtra = (n.items || []).map(i => {
    const parts = [
      i.received ? `Recebido: ${fmt(i.received)} ${esc(i.unit || "")}` : "",
      i.unitPrice ? `Valor unit.: ${money(i.unitPrice)}` : "",
      i.totalPrice ? `Valor total: ${money(i.totalPrice)}` : "",
      i.ncm ? `NCM ${esc(i.ncm)}` : "", i.cfop ? `CFOP ${esc(i.cfop)}` : "",
      i.cest ? `CEST ${esc(i.cest)}` : "", i.ean ? `EAN ${esc(i.ean)}` : "",
      ...(i.lots || []).filter(l => l.manufactured)
        .map(l => `Fab. lote ${esc(l.lot || "")}: ${dateBR(l.manufactured)}`),
      i.xmlOrderRef ? `Pedido citado no XML (não aplicado): ${esc(i.xmlOrderRef)}` : "",
      i.notes ? `Info. do produto (XML): ${esc(i.notes)}` : ""].filter(Boolean);
    return parts.length
      ? `<div class="more-item"><b>${esc(i.product || "Produto")}</b> — ${parts.join(" · ")}</div>` : "";
  }).join("");
  return `<details class="more-data"><summary>Mais dados</summary>
    <div class="more-grid">
      ${n.key ? `<div class="more-key"><span>Chave de acesso</span>
        <code>${esc(n.key)}</code>
        <button class="smallbtn" onclick="copyKey('${n.id}')">${icon("copy")} Copiar chave</button></div>` : ""}
      ${kv("Valor da nota", n.totalValue ? money(n.totalValue) : "")}
      ${kv("Destinatário", esc(n.recipient || ""))}
      ${kv("CNPJ/CPF destinatário", esc(formatDoc(n.recipientDoc)))}
      ${kv("CNPJ/CPF fornecedor", esc(formatDoc(n.supplierDoc)))}
      ${kv("Natureza da operação", esc(n.operation || ""))}
      ${kv("Transportadora", esc(n.carrier || ""))}
      ${kv("Volumes", esc(n.volumes || ""))}
      ${kv("Descarga", n.dischargeReleasedAt
        ? "Liberada em " + dateTimeBR(n.dischargeReleasedAt) +
          (n.dischargeReleasedBy ? " por " + esc(n.dischargeReleasedBy) : "")
        : "Não liberada")}
      ${kv("Faturamento de entrada", n.entryBilledAt
        ? dateTimeBR(n.entryBilledAt) +
          (n.entryBilledBy ? " por " + esc(n.entryBilledBy) : "")
        : "Não faturada")}
      ${kv("Autorizado por", esc(n.authorized || ""))}
      ${kv("Conferência", n.checkedBy
        ? "Conferido por " + esc(n.checkedBy) +
          (n.checkedAt ? " em " + dateTimeBR(n.checkedAt) : "")
        : "Aguardando conferência")}
      ${kv("Situação do recebimento", esc(noteStatus(n)))}
      ${kv("Recebido em", n.receivedDate ? dateBR(n.receivedDate) : "")}
    </div>
    ${itemExtra}
    ${manualNotesOf(n) ? `<div class="more-notes"><b>Observações (manual):</b> ${esc(manualNotesOf(n))}</div>` : ""}
    ${n.xmlInfo ? `<div class="more-notes xml-info"><b>Informações do XML:</b><div class="xml-text">${esc(n.xmlInfo)}</div></div>` : ""}
    ${n.purchaseOrder ? `<div class="more-notes"><b>Pedido citado no XML (não aplicado):</b> ${esc(n.purchaseOrder)}</div>` : ""}
    ${canEdit() && !n.checkedBy
      ? `<button class="smallbtn" style="margin-top:10px" onclick="openConference('${n.id}')">Registrar conferência</button>` : ""}
    ${(n.history || []).length ? `<div class="history"><b>Histórico</b>
      ${[...n.history].reverse().map(h =>
        `<div>${dateTimeBR(h.at)} — ${esc(h.event)}${h.by ? " · " + esc(h.by) : ""}${h.detail ? " · " + esc(h.detail) : ""}</div>`).join("")}
    </div>` : ""}
  </details>`;
}

function nextActionText(n) {
  const st = noteStage(n).key;
  return {"aguardando-autorizacao": "Próxima ação: liberar a descarga",
    "pronta-descarga": "Próxima ação: liberar a descarga",
    "aguardando-pedido": "Próxima ação: informar o(s) pedido(s)",
    "pronta-faturamento": "Próxima ação: faturar a entrada",
    "faturada": "Entrada faturada",
    "divergencia": "Com divergência — verificar",
    "cancelado": "Nota cancelada"}[st] || "";
}
let highlightNoteId = "";
function render() {
  document.querySelectorAll("#mainTabs .tab").forEach(b =>
    b.classList.toggle("active", b.dataset.area === area));
  const inAdmin = area === "admin", inLoading = area === "loading", inFlyers = area === "flyers";
  Nav.visit({area, view: inLoading ? Loading.view() : ""});
  $("notesArea").classList.toggle("hidden", !["cooperativa", "particular"].includes(area));
  $("flyersArea").classList.toggle("hidden", !inFlyers);
  if (inFlyers) Flyers.open();
  $("adminArea").classList.toggle("hidden", !inAdmin);
  $("loadingArea").classList.toggle("hidden", !inLoading);
  if (inLoading) { Loading.open(); return; }
  if (inFlyers || area === "none") return;
  if (inAdmin) { renderAdmin(); return; }

  $("areaTitle").textContent = area === "cooperativa" ?
    "Notas da cooperativa" : "Compras particulares";
  $("areaDesc").textContent = area === "cooperativa" ?
    "Notas recebidas, lotes, validade e pedidos de compra." :
    "Notas em nome dos cooperados, para compras próprias.";

  const all = notes.filter(n => n.area === area);
  renderQuickChips(all);
  updateFilterBadge();

  const list = filteredNotes();
  $("resultCount").textContent = `${list.length} de ${all.length} notas`;
  $("empty").classList.toggle("hidden", list.length > 0);
  if (!list.length) {
    $("empty").innerHTML = all.length
      ? `Nenhuma nota encontrada. Revise a busca ou os filtros desta área.`
      : `Nenhuma nota nesta área ainda.` + (canEdit()
        ? `<br><button class="btn small" style="margin-top:10px"
             onclick="openRegisterSheet()">+ Registrar a primeira nota</button>` : "");
  }
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  const pageList = list.slice((currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE);
  const pag = $("pagination");
  if (pag) {
    pag.classList.toggle("hidden", totalPages <= 1);
    pag.innerHTML = totalPages > 1 ? `
      <button class="smallbtn" ${currentPage <= 1 ? "disabled" : ""}
        onclick="goPage(${currentPage - 1})">← Anterior</button>
      <span>Página ${currentPage} de ${totalPages}</span>
      <button class="smallbtn" ${currentPage >= totalPages ? "disabled" : ""}
        onclick="goPage(${currentPage + 1})">Próxima →</button>` : "";
  }

  $("noteList").innerHTML = pageList.map(n => {
    const open = expanded.has(n.id);
    const sit = noteOrderSituation(n);
    const stage = noteStage(n);
    const prog = noteOrderProgress(n);
    const progPct = prog.total ? Math.round(prog.withOrder / prog.total * 100) : 0;
    const authLine = [
      n.authorized ? `Autorizado a receber por ${esc(n.authorized)}` : "",
      n.dischargeReleasedAt
        ? `Descarregado em ${dateBR(String(n.dischargeReleasedAt).slice(0, 10))}` : ""
    ].filter(Boolean).join(" · ");
    return `<article class="note sit-${sit === "Falta pedido" ? "falta" : sit === "Pedido parcial" ? "parcial" : "completo"}${highlightNoteId === n.id ? " note-highlight" : ""}" id="note-${esc(n.id)}">
      <div class="note-head">
        <div class="note-main">
          <div class="note-title"><span>NF ${esc(n.nf || "—")}${n.serie ? "/" + esc(n.serie) : ""} · ${esc(n.supplier || "Empresa não informada")}</span>
            <span class="note-date">${dateBR(n.issued) || ""}</span></div>
          <div class="note-situation">${noteSituations(n).map(situationPill).join("")}
            <span>${esc(STAGE_LABELS[stage.key] || stage.label)}</span></div>
          <div class="note-progress" title="${prog.withOrder} de ${prog.total} produto(s) com pedido">
            <span class="note-progress-bar"><span style="width:${progPct}%"></span></span>
            <span>${prog.withOrder} de ${prog.total} produto${prog.total === 1 ? "" : "s"} com pedido · ${esc(nextActionText(n))}</span>
          </div>
          ${authLine ? `<div class="note-auth">${authLine}</div>` : ""}
        </div>
        <div class="note-actions">
          <button class="smallbtn" onclick="toggleNote('${n.id}')">${icon("chevron")} ${open ? "Ocultar produtos" : `Ver produtos (${n.items.length})`}</button>
          ${primaryQuickActionHTML(n)}
          <div class="note-minor">
          ${n.key ? `<button class="smallbtn" onclick="copyKey('${n.id}')">${icon("copy")} Copiar chave</button>
          <button class="smallbtn" onclick="openMeuDanfe('${n.id}')">${icon("doc")} Meu DANFE</button>` : ""}
          ${canEdit() ? `<button class="smallbtn" onclick="editNote('${n.id}')">${icon("pencil")} Editar</button>
          <button class="smallbtn dangertext" onclick="deleteNote('${n.id}')">${icon("trash")} Excluir</button>` : ""}
          </div>
        </div>
      </div>
      ${open ? `<div class="note-items">
        ${n.items.map(itemRowHTML).join("")}
        ${canEdit() && stage.key !== "cancelado" && stage.key !== "faturada"
          ? `<button class="smallbtn orders-by-product-btn" onclick="openInformOrders('${n.id}')">Informar/ajustar pedido(s) por produto</button>` : ""}
        ${noteMoreDataHTML(n)}
      </div>` : ""}
    </article>`;
  }).join("");
}
window.toggleNote = id => { expanded.has(id) ? expanded.delete(id) : expanded.add(id); render(); };
window.goPage = p => {
  currentPage = Math.max(1, p);
  render();
  const sec = document.querySelector(".notes-section");
  if (sec) sec.scrollIntoView({behavior: "smooth", block: "start"});
};
async function copyText(text) {
  // 1) Clipboard API (exige contexto seguro); 2) textarea + execCommand
  try {
    if (navigator.clipboard && window.isSecureContext !== false) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    throw new Error("sem clipboard");
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.readOnly = true;
      ta.style.position = "fixed"; ta.style.top = "0"; ta.style.left = "0";
      ta.style.opacity = "0.01";
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      try { ta.setSelectionRange(0, text.length); } catch {}
      const ok = document.execCommand("copy");
      ta.remove(); return !!ok;
    } catch { return false; }
  }
}
function showKeyForManualCopy(key) {
  openModal("Copiar chave de acesso", `
    <p class="muted" style="margin-top:0">Não consegui copiar automaticamente
    neste aparelho. Toque na chave para selecionar e copie manualmente.</p>
    <div class="field"><label>Chave de acesso</label>
      <input id="copyKeyManual" readonly value="${esc(key)}"
        onclick="this.select()" onfocus="this.select()"></div>
    <div class="modal-actions">
      <button class="btn" onclick="closeModal()">Fechar</button>
    </div>`);
  const el = $("copyKeyManual");
  if (el) setTimeout(() => { el.focus(); el.select(); }, 60);
}
window.copyKey = async id => {
  const n = notes.find(x => x.id === id);
  if (!n || !n.key) return;
  const key = onlyDigits(n.key);
  const ok = await copyText(key);
  if (ok) toast("Chave de acesso copiada.");
  else showKeyForManualCopy(key);
};
/* Um toque: abre a aba em branco no clique (popup blocker não mata),
   copia a chave e só depois navega para o Meu DANFE. */
function openDanfeWithKey(key) {
  const digits = onlyDigits(key);
  if (!digits) {
    toast("Esta nota não tem chave de acesso para copiar.", true);
    return Promise.resolve(false);
  }
  const win = window.open("about:blank", "_blank");
  if (win) { try { win.opener = null; } catch {} }
  return copyText(digits).then(ok => {
    toast(ok ? "Chave copiada, cole no campo e clique em Buscar."
      : "Não consegui copiar a chave automaticamente. Copie a chave da nota e cole no Meu DANFE.", !ok);
    if (win && !win.closed) win.location.href = "https://meudanfe.com.br/";
    else window.open("https://meudanfe.com.br/", "_blank", "noopener");
    return ok;
  });
}
window.openMeuDanfe = id => {
  const n = notes.find(x => x.id === id);
  if (n) openDanfeWithKey(n.key);
};
window.deleteNote = async id => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  const ok = await confirmModal({
    title: "Excluir nota fiscal",
    message: `Excluir a <b>NF ${esc(n.nf)}</b> de <b>${esc(n.supplier)}</b> com ${n.items.length} produto(s)?<br>${Orders.hasV24() ? "Um administrador pode recuperar por 30 dias." : "Esta ação não pode ser desfeita."}`,
    confirmText: "Sim, excluir", danger: true});
  if (!ok) return;
  try {
    notes = notes.filter(x => x.id !== id);
    await removeNotePersist(id);
    expanded.delete(id);
    render(); toast("Nota excluída.");
  } catch (e) { toast("Não consegui excluir: " + e.message, true); await loadData(); render(); }
};
document.querySelectorAll("#mainTabs .tab").forEach(b => b.onclick = () => {
  area = b.dataset.area; currentPage = 1; render(); window.scrollTo(0, 0);
});
["q","supplierFilter","memberFilter","productFilter","authorizedFilter","statusFilter",
 "orderFilter","orderNumberFilter","stageFilter","from","to","sortBy","sortDir"]
  .forEach(id => $(id).addEventListener("input", () => { currentPage = 1; render(); }));
$("clearFilters").onclick = () => {
  ["q","supplierFilter","memberFilter","productFilter","authorizedFilter","statusFilter",
   "orderFilter","orderNumberFilter","stageFilter","from","to"].forEach(id => $(id).value = "");
  $("sortBy").value = "issued"; $("sortDir").value = "desc";
  quickOrder = "";
  currentPage = 1;
  render();
};
$("resetSearch").onclick = () => $("clearFilters").click();
$("q").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing) $("q").blur();
});
function setFiltersOpen(open) {
  $("filtersLabel").textContent = open ? "Fechar filtros" : "Mais filtros";
  document.body.classList.toggle("filters-closed", !open);
  $("toggleFilters").setAttribute("aria-expanded", String(open));
}
$("toggleFilters").onclick = () =>
  setFiltersOpen(document.body.classList.contains("filters-closed"));
setFiltersOpen(false); // filtros avançados recolhidos; chips e busca visíveis

/* ---------------- editor da nota (importação, nova e edição) ----------------
   A importação NUNCA salva direto: abre esta tela de conferência,
   a pessoa preenche recebimento/pedido/autorizador e só então salva. */
let editing = null;      // nota sendo editada/conferida (cópia)
let editingMode = "";    // "import" | "new" | "edit"
const NOTE_FIELDS = ["nf","serie","key","issued","supplier","supplierDoc","supplierIE",
  "supplierAddress","recipient","recipientDoc","recipientIE","recipientAddress",
  "operation","totalValue","productsValue","discount","freight","carrier","volumes",
  "protocol","authorizedAt","purchaseOrder","receivedDate","checkedBy","authorized",
  "dischargeReleasedBy","entryBilledBy","status","manualNotes"];
const toLocalInput = v => v ? String(v).slice(0, 16) : "";
const nowLocalInput = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16);
};

function fieldHTML(label, id, value, opts = {}) {
  return `<div class="field" ${opts.style ? `style="${opts.style}"` : ""}>
    <label>${label}</label>
    <input id="${id}" value="${esc(value ?? "")}" ${opts.type ? `type="${opts.type}"` : ""}
      ${opts.step ? `step="${opts.step}"` : ""} ${opts.min != null ? `min="${opts.min}"` : ""}
      ${opts.maxlength ? `maxlength="${opts.maxlength}"` : ""}
      ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ""}
      ${opts.list ? `list="${opts.list}"` : ""} ${opts.readonly ? "readonly" : ""}></div>`;
}
function orderRowsHTML(pairs, idx) {
  const list = pairs.length ? pairs : [{number: "", qty: ""}];
  return list.map((o, oi) => `
    <div class="order-input-row">
      <input class="order-input-${idx}" value="${esc(o.number)}" inputmode="text"
        placeholder="Ex.: 00123" aria-label="Número do pedido ${oi + 1} do produto ${idx + 1}">
      <input class="order-qty-${idx}" value="${esc(o.qty ?? "")}" type="number"
        step="any" min="0" placeholder="Qtd. neste pedido"
        aria-label="Quantidade neste pedido ${oi + 1} do produto ${idx + 1}">
      ${list.length > 1 ? `<button type="button" class="smallbtn order-remove"
        onclick="removeOrderEditor(${idx},${oi})" aria-label="Remover este pedido">✕</button>` : ""}
    </div>`).join("");
}
function orderInputsHTML(item, idx) {
  return orderRowsHTML(itemOrders(item), idx);
}
function readOrderRows(idx) {
  const nums = [...document.querySelectorAll(`.order-input-${idx}`)];
  const qtys = [...document.querySelectorAll(`.order-qty-${idx}`)];
  return nums.map((el, oi) => ({number: el.value,
    qty: qtys[oi] ? qtys[oi].value.trim() : ""}));
}
function itemEditorHTML(item, idx) {
  const units = ["L","ML","KG","G","SC","UN","CX","BD","GL","Outro"];
  return `<div class="item-editor" data-item="${idx}">
    <div class="item-editor-head"><strong>Produto ${idx + 1}</strong>
      <button type="button" class="smallbtn dangertext" onclick="removeItemEditor(${idx})">Remover produto</button></div>
    <div class="formgrid">
      ${fieldHTML("Produto", `it_product_${idx}`, item.product, {style: "grid-column:span 2"})}
      ${fieldHTML("Código", `it_productCode_${idx}`, item.productCode, {placeholder: "Opcional"})}
      ${fieldHTML("Quantidade", `it_qty_${idx}`, item.qty, {type: "number", step: "any", min: 0})}
      <div class="field"><label>Unidade</label><select id="it_unit_${idx}">
        ${units.map(u => `<option ${item.unit === u ? "selected" : ""}>${u}</option>`).join("")}
        ${units.includes(item.unit) ? "" : `<option selected>${esc(item.unit)}</option>`}
      </select></div>
    </div>
    <div class="lots-editor">
      <div class="lots-head"><span>Lote</span><span>Validade</span><span>Qtd. do lote</span><span></span></div>
      <div id="lots_${idx}">${item.lots.map((l, li) => lotEditorHTML(idx, li, l)).join("")}</div>
      <button type="button" class="smallbtn" onclick="addLotEditor(${idx})">+ Adicionar lote</button>
    </div>
    <div class="formgrid" style="margin-top:10px">
      <div class="field order-type-field"><label>Situação do pedido</label>
        <select id="it_orderType_${idx}" onchange="toggleOrderNumber(${idx})">
          <option value="sem" ${item.orderType === "sem" ? "selected" : ""}>Falta pedido</option>
          <option value="parcial" ${item.orderType === "parcial" ? "selected" : ""}>Pedido parcial</option>
          <option value="completo" ${item.orderType === "completo" ? "selected" : ""}>Pedido completo</option>
        </select></div>
      <div class="orders-editor" id="ordersBox_${idx}">
        <div class="field"><label>Nº do pedido · Qtd. neste pedido</label></div>
        <div id="orderInputs_${idx}">${orderInputsHTML(item, idx)}</div>
        <button type="button" class="smallbtn add-order-btn" id="addOrderBtn_${idx}"
          onclick="addOrderEditor(${idx})">+ Adicionar outro pedido</button>
        <div class="orders-hint">Estes pedidos são só deste produto. Se
        informar a qtd. de todos, a situação é calculada por ela:
        cobriu a quantidade = completo; abaixo = parcial.</div>
      </div>
    </div>
    <details class="more-data item-more"><summary>Mais dados do produto</summary>
      <div class="formgrid">
        ${fieldHTML("Quantidade recebida", `it_received_${idx}`, item.received, {type: "number", step: "any", min: 0})}
        ${fieldHTML("Valor unitário (R$)", `it_unitPrice_${idx}`, item.unitPrice, {type: "number", step: "any", min: 0})}
        ${fieldHTML("Valor total (R$)", `it_totalPrice_${idx}`, item.totalPrice, {type: "number", step: "any", min: 0})}
        ${fieldHTML("NCM", `it_ncm_${idx}`, item.ncm)}
        ${fieldHTML("CFOP", `it_cfop_${idx}`, item.cfop)}
        ${fieldHTML("CEST", `it_cest_${idx}`, item.cest)}
        ${fieldHTML("EAN", `it_ean_${idx}`, item.ean)}
        ${fieldHTML("Item do pedido", `it_orderItem_${idx}`, item.orderItem)}
        ${item.lots.map((l, li) =>
          fieldHTML(`Fabricação do lote ${li + 1}`, `lot_manufactured_${idx}_${li}`,
            l.manufactured, {type: "date"})).join("")}
      </div>
      ${item.xmlOrderRef ? `<div class="field" style="margin-top:10px"><label>Pedido citado no XML (não aplicado)</label>
        <input readonly value="${esc(item.xmlOrderRef)}"></div>` : ""}
      <div class="field" style="margin-top:10px"><label>Informações adicionais do produto (do XML, só leitura)</label>
        <textarea id="it_notes_${idx}" readonly>${esc(item.notes || "")}</textarea></div>
    </details>
  </div>`;
}
function lotEditorHTML(idx, li, lot) {
  return `<div class="lot-editor" data-lot="${li}">
    <input id="lot_lot_${idx}_${li}" value="${esc(lot.lot || "")}"
      placeholder="Lote" aria-label="Lote">
    <input id="lot_expiry_${idx}_${li}" value="${esc(lot.expiry || "")}"
      type="date" aria-label="Validade do lote">
    <input id="lot_qty_${idx}_${li}" value="${esc(lot.qty ?? "")}" type="number"
      step="any" min="0" placeholder="Qtd. do lote (opcional)" aria-label="Quantidade do lote">
    <button type="button" class="smallbtn dangertext" onclick="removeLotEditor(${idx},${li})"
      aria-label="Remover lote">✕</button>
  </div>`;
}
function collectEditor() {
  if (!editing) return null;
  const n = JSON.parse(JSON.stringify(editing));
  for (const f of NOTE_FIELDS) {
    const el = $("nf_" + f);
    if (el) n[f] = el.value.trim();
  }
  n.key = onlyDigits(n.key);
  n.notes = n.manualNotes || ""; // legado espelha só a manual
  for (const f of ["totalValue","productsValue","discount","freight"])
    n[f] = num(n[f]);
  const stageDate = (checkId, dateId, atField, byField) => {
    const chk = $(checkId), dateEl = $(dateId);
    if (!chk) return;
    if (chk.checked) {
      const prevTime = String(n[atField] || "").slice(11, 19);
      n[atField] = dateEl && dateEl.value
        ? dateEl.value + "T" + (prevTime || "12:00:00")
        : (n[atField] || new Date().toISOString());
      if (!n[byField]) n[byField] = me ? me.name : "";
    } else { n[atField] = ""; n[byField] = ""; }
  };
  stageDate("nf_dischargeCheck", "nf_dischargeDate",
    "dischargeReleasedAt", "dischargeReleasedBy");
  stageDate("nf_billedCheck", "nf_billedDate",
    "entryBilledAt", "entryBilledBy");
  const authAt = $("nf_authorizationRegisteredAt");
  if (authAt) n.authorizationRegisteredAt = n.authorized
    ? (authAt.value ? authAt.value + "T12:00:00" : n.authorizationRegisteredAt || "")
    : "";
  const confAt = $("nf_checkedAt");
  if (confAt) n.checkedAt = n.checkedBy
    ? (confAt.value ? confAt.value + "T12:00:00" : n.checkedAt || "") : "";
  n.area = $("nf_area") ? $("nf_area").value : n.area;
  n.items = editing.items.map((old, idx) => {
    const get = name => { const el = $(`it_${name}_${idx}`); return el ? el.value.trim() : ""; };
    const lots = [];
    document.querySelectorAll(`#lots_${idx} .lot-editor`).forEach(row => {
      const li = row.dataset.lot;
      const gv = name => { const el = $(`lot_${name}_${idx}_${li}`); return el ? el.value.trim() : ""; };
      lots.push({lot: gv("lot"), qty: gv("qty"),
        manufactured: gv("manufactured"), expiry: gv("expiry")});
    });
    const orderType = get("orderType") || "sem";
    const rawOrders = [];
    for (const row of readOrderRows(idx)) {
      const nums = normalizeOrderNumbers(row.number);
      nums.forEach(number => rawOrders.push(
        {number, qty: nums.length === 1 && row.qty !== "" ? num(row.qty) : ""}));
    }
    const orders = orderType === "sem" ? [] : normalizeOrders(rawOrders);
    const orderNumbers = orders.map(o => o.number);
    return {...old, product: get("product"), productCode: get("productCode"),
      orderType, orders, orderNumbers, orderNumber: orderNumbers.join(", "),
      qty: num(get("qty")), unit: get("unit") || "UN", received: num(get("received")),
      unitPrice: num(get("unitPrice")), totalPrice: num(get("totalPrice")),
      ncm: get("ncm"), cfop: get("cfop"), cest: get("cest"), ean: get("ean"),
      orderItem: get("orderItem"), notes: get("notes"),
      lots: lots.length ? lots : [blankLot()]};
  });
  return n;
}
function refreshEditorItems(skipCollect) {
  if (!skipCollect) {
    const collected = collectEditor();
    if (collected) editing = collected;
  }
  $("itemsEditor").innerHTML = editing.items.map((it, i) => itemEditorHTML(it, i)).join("");
  editing.items.forEach((_, i) => toggleOrderNumber(i));
}
window.toggleOrderNumber = idx => {
  const type = $(`it_orderType_${idx}`);
  if (!type) return;
  const sem = type.value === "sem";
  document.querySelectorAll(`.order-input-${idx}, .order-qty-${idx}`)
    .forEach(el => { el.disabled = sem; });
  const add = $(`addOrderBtn_${idx}`);
  if (add) add.disabled = sem;
  const box = $(`ordersBox_${idx}`);
  if (box) box.style.opacity = sem ? ".55" : "";
};
window.addOrderEditor = idx => {
  const type = $(`it_orderType_${idx}`);
  if (type && type.value === "sem") type.value = "parcial";
  const pairs = readOrderRows(idx);
  pairs.push({number: "", qty: ""});
  $(`orderInputs_${idx}`).innerHTML = orderRowsHTML(pairs, idx);
  toggleOrderNumber(idx);
  const all = document.querySelectorAll(`.order-input-${idx}`);
  if (all.length) all[all.length - 1].focus();
};
window.removeOrderEditor = (idx, oi) => {
  const pairs = readOrderRows(idx);
  pairs.splice(oi, 1);
  $(`orderInputs_${idx}`).innerHTML = orderRowsHTML(pairs, idx);
  toggleOrderNumber(idx);
};
window.addLotEditor = idx => {
  const collected = collectEditor(); if (collected) editing = collected;
  editing.items[idx].lots.push(blankLot());
  refreshEditorItems();
};
window.removeLotEditor = (idx, li) => {
  const collected = collectEditor(); if (collected) editing = collected;
  editing.items[idx].lots.splice(li, 1);
  if (!editing.items[idx].lots.length) editing.items[idx].lots = [blankLot()];
  refreshEditorItems();
};
window.removeItemEditor = idx => {
  const collected = collectEditor(); if (collected) editing = collected;
  if (editing.items.length === 1) { toast("A nota precisa de pelo menos um produto.", true); return; }
  editing.items.splice(idx, 1);
  refreshEditorItems();
};
window.addItemEditor = () => {
  const collected = collectEditor(); if (collected) editing = collected;
  editing.items.push(blankItem());
  refreshEditorItems();
};

function commonOrderNumbers(note) {
  const sets = (note.items || []).map(i => itemOrderNumbers(i));
  if (!sets.length || sets.some(x => !x.length)) return "";
  const first = sets[0];
  const same = sets.every(x => x.length === first.length &&
    x.every((v, ix) => v.toLowerCase() === first[ix].toLowerCase()));
  return same ? first.join(", ") : "";
}
let pendingApplyOrders = null;
function applyNoteOrders(mode) {
  const nums = normalizeOrderNumbers($("noteOrdersInput").value);
  if (!nums.length) {
    toast("Informe ao menos um número de pedido para aplicar.", true);
    $("noteOrdersInput").focus();
    return;
  }
  const collected = collectEditor();
  if (collected) editing = collected;
  const typeChoice = $("noteOrdersType").value;
  const sameSet = (a, b) => a.length === b.length &&
    a.every((v, ix) => v.toLowerCase() === b[ix].toLowerCase());
  const conflicts = editing.items.filter(i => {
    const cur = itemOrderNumbers(i);
    return cur.length && !sameSet(cur, nums);
  });
  if (conflicts.length && !mode) {
    pendingApplyOrders = nums;
    $("applyChoice").innerHTML = `<div class="apply-choice">
      <b>${conflicts.length} produto(s) já têm outro(s) pedido(s)</b>
      (${conflicts.map(i => esc(i.product || "produto") + ": " +
        esc(orderNumbersText(i))).join("; ")}). O que fazer?
      <div class="row">
        <button type="button" class="btn small" onclick="applyNoteOrders('replace')">Substituir em todos</button>
        <button type="button" class="btn secondary small" onclick="applyNoteOrders('empty')">Só preencher vazios</button>
        <button type="button" class="btn secondary small" onclick="applyNoteOrders('add')">Acrescentar aos existentes</button>
        <button type="button" class="btn secondary small" onclick="cancelApplyOrders()">Cancelar</button>
      </div></div>`;
    $("applyChoice").scrollIntoView({block: "nearest", behavior: "smooth"});
    return;
  }
  const chosen = pendingApplyOrders && mode ? pendingApplyOrders : nums;
  pendingApplyOrders = null;
  $("applyChoice").innerHTML = "";
  for (const item of editing.items) {
    const cur = itemOrderNumbers(item);
    if (mode === "empty" && cur.length) continue;
    if (typeChoice !== "manter") item.orderType = typeChoice;
    else if (item.orderType === "sem") item.orderType = "completo";
    item.orderNumbers = mode === "add"
      ? normalizeOrderNumbers([...cur, ...chosen]) : [...chosen];
    syncItemOrders(item); // mantém a qtd. dos pedidos que já existiam
  }
  refreshEditorItems(true);   // não reler o DOM antigo (apagaria os números aplicados)
  toast(`Pedido(s) ${chosen.join(", ")} aplicado(s) aos produtos. Confira abaixo e salve a nota.`);
}
window.applyNoteOrders = applyNoteOrders;
window.cancelApplyOrders = () => {
  pendingApplyOrders = null;
  $("applyChoice").innerHTML = "";
};

function openNoteEditor(note, mode) {
  editing = JSON.parse(JSON.stringify(note));
  normalizeNoteOrders(editing);
  editingMode = mode;
  const duplicate = editing.key && notes.some(n => n.key === editing.key && n.id !== editing.id);
  const titles = {import: "Conferir nota importada antes de salvar",
    new: "Registrar nota", edit: `Editar NF ${editing.nf || ""}`};
  const queueInfo = mode === "import" && importQueue.length
    ? `<div class="infobox">Nota ${importQueue.done + 1} de ${importQueue.total} do lote de XMLs. Os produtos entram como <b>Falta pedido</b>: marque manualmente o que tem pedido ou parcial. Nada é gravado antes de <b>Salvar nota</b>.</div>` : "";
  openModal(titles[mode], `
    ${queueInfo}
    ${duplicate ? `<div class="warnbox"><b>Atenção:</b> já existe uma nota salva com esta <b>chave de acesso</b>. Se salvar, ela será atualizada com os dados desta tela (não duplica).</div>` : ""}
    <div class="section-title">Nota fiscal</div>
    <div class="formgrid">
      <div class="field" style="grid-column:span 2"><label>Chave de acesso (44 dígitos)</label>
        <div class="key-row">
          <input id="nf_key" value="${esc(editing.key || "")}" maxlength="60"
            placeholder="Cole ou digite a chave" inputmode="numeric">
          <button type="button" class="btn secondary small ${editing.key ? "" : "hidden"}"
            id="copyKeyEditorBtn">${icon("copy")} Copiar chave</button>
          <button type="button" class="btn secondary small ${editing.key ? "" : "hidden"}"
            id="danfeEditorBtn">${icon("doc")} Meu DANFE</button>
        </div>
        <span class="field-hint">Ao colar a chave, NF, série e CNPJ preenchem sozinhos.
          Use "Copiar chave" e cole no Meu DANFE.</span></div>
      ${fieldHTML("Número da NF", "nf_nf", editing.nf)}
      ${fieldHTML("Série", "nf_serie", editing.serie)}
      ${fieldHTML("Data da nota", "nf_issued", editing.issued, {type: "date"})}
      ${fieldHTML("CNPJ do emitente", "nf_supplierDoc", formatDoc(editing.supplierDoc), {placeholder: "Opcional"})}
      ${fieldHTML("Empresa emissora", "nf_supplier", editing.supplier, {style: "grid-column:span 2"})}
      <div class="field area-field"><label>Área</label><select id="nf_area">
        ${["cooperativa", "particular"].filter(t => canTab(t) || editing.area === t).map(t =>
          `<option value="${t}" ${editing.area === t ? "selected" : ""}>${TABS[t]}</option>`).join("")}
      </select></div>
    </div>
    <div class="section-title">Recebimento</div>
    <div class="formgrid">
      ${fieldHTML("Autorizado a receber por (opcional)", "nf_authorized", editing.authorized,
        {list: "authorizedNamesList", placeholder: "Quem autorizou"})}
      <datalist id="authorizedNamesList">${people.map(p => `<option value="${esc(p)}">`).join("")}</datalist>
      ${fieldHTML("Data da autorização", "nf_authorizationRegisteredAt",
        String(editing.authorizationRegisteredAt || "").slice(0, 10), {type: "date"})}
      <div class="field"><label>Descarga</label>
        <label class="checkline"><input type="checkbox" id="nf_dischargeCheck"
          ${editing.dischargeReleasedAt ? "checked" : ""}> Descarga liberada</label></div>
      ${fieldHTML("Data da descarga", "nf_dischargeDate",
        String(editing.dischargeReleasedAt || "").slice(0, 10), {type: "date"})}
      <div class="field"><label>Entrada</label>
        <label class="checkline"><input type="checkbox" id="nf_billedCheck"
          ${editing.entryBilledAt ? "checked" : ""}> Entrada faturada</label></div>
      ${fieldHTML("Data do faturamento", "nf_billedDate",
        String(editing.entryBilledAt || "").slice(0, 10), {type: "date"})}
    </div>
    <p class="muted" style="margin:6px 0 0">Com pedido, libera direto. <b>Sem pedido</b>,
      o nome de quem autorizou é opcional; faturar só com pedido.</p>
    <div class="field" style="margin-top:10px"><label>Observações (manual)</label>
      <textarea id="nf_manualNotes" placeholder="Opcional — só esta observação sai no Excel/PDF">${esc(manualNotesOf(editing))}</textarea></div>
    <div class="section-title">Produtos da nota (${editing.items.length})</div>
    <div class="note-orders-box">
      <div class="note-orders-row" style="margin-top:0">
        <div class="field"><label>Aplicar pedido(s) a todos os produtos</label>
          <input id="noteOrdersInput" value="${esc(commonOrderNumbers(editing))}"
            placeholder="Ex.: 00123 ou 00123, 00124"></div>
        <div class="field type"><label>Situação</label>
          <select id="noteOrdersType">
            <option value="completo">Pedido completo</option>
            <option value="parcial">Pedido parcial</option>
            <option value="manter">Manter a atual</option>
          </select></div>
        <button type="button" class="btn secondary" id="applyNoteOrdersBtn">Aplicar a todos</button>
      </div>
      <div id="applyChoice"></div>
    </div>
    <div id="itemsEditor">${editing.items.map((it, i) => itemEditorHTML(it, i)).join("")}</div>
    <button type="button" class="btn secondary small" onclick="addItemEditor()">Adicionar produto</button>
    <details class="more-data" style="margin-top:14px"><summary>Mais dados da nota</summary>
      <div class="formgrid">
        ${fieldHTML("Valor total da nota (R$)", "nf_totalValue", editing.totalValue, {type: "number", step: "any", min: 0})}
        ${fieldHTML("Natureza da operação", "nf_operation", editing.operation)}
        ${fieldHTML("Destinatário / Cooperado", "nf_recipient", editing.recipient, {style: "grid-column:span 2"})}
        ${fieldHTML("CNPJ/CPF destinatário", "nf_recipientDoc", formatDoc(editing.recipientDoc))}
        ${fieldHTML("IE destinatário", "nf_recipientIE", editing.recipientIE)}
        ${fieldHTML("Endereço destinatário", "nf_recipientAddress", editing.recipientAddress, {style: "grid-column:span 2"})}
        ${fieldHTML("IE fornecedor", "nf_supplierIE", editing.supplierIE)}
        ${fieldHTML("Endereço fornecedor", "nf_supplierAddress", editing.supplierAddress, {style: "grid-column:span 2"})}
        ${fieldHTML("Valor dos produtos (R$)", "nf_productsValue", editing.productsValue, {type: "number", step: "any", min: 0})}
        ${fieldHTML("Desconto (R$)", "nf_discount", editing.discount, {type: "number", step: "any", min: 0})}
        ${fieldHTML("Frete (R$)", "nf_freight", editing.freight, {type: "number", step: "any", min: 0})}
        ${fieldHTML("Transportadora", "nf_carrier", editing.carrier)}
        ${fieldHTML("Volumes", "nf_volumes", editing.volumes)}
        ${fieldHTML("Protocolo", "nf_protocol", editing.protocol)}
        ${fieldHTML("Autorização da NF-e", "nf_authorizedAt", editing.authorizedAt, {type: "date"})}
        ${fieldHTML("Pedido citado no XML (não aplicado)", "nf_purchaseOrder", editing.purchaseOrder, {readonly: true})}
        ${editing.xmlInfo ? `<div class="field" style="grid-column:span 2"><label>Informações do XML (só leitura, não sai no Excel/PDF)</label>
          <textarea readonly>${esc(editing.xmlInfo)}</textarea></div>` : ""}
        ${fieldHTML("Data efetiva de recebimento", "nf_receivedDate", editing.receivedDate, {type: "date"})}
        ${fieldHTML("Conferido por", "nf_checkedBy", editing.checkedBy)}
        ${fieldHTML("Data da conferência", "nf_checkedAt",
          String(editing.checkedAt || "").slice(0, 10), {type: "date"})}
        <div class="field"><label>Situação do recebimento</label><select id="nf_status">
          ${["Aguardando recebimento","Recebimento parcial","Recebimento completo","Com divergência","Cancelado"]
            .map(st => `<option ${editing.status === st ? "selected" : ""}>${st}</option>`).join("")}
        </select></div>
        ${fieldHTML("Descarga liberada por", "nf_dischargeReleasedBy", editing.dischargeReleasedBy,
          {placeholder: me ? me.name : ""})}
        ${fieldHTML("Faturado por", "nf_entryBilledBy", editing.entryBilledBy,
          {placeholder: me ? me.name : ""})}
      </div>
    </details>
    <div class="modal-actions">
      ${mode === "import" && importQueue.length > 1
        ? `<button class="btn secondary" id="skipImportBtn">Pular esta nota</button>` : ""}
      <button class="btn secondary" id="cancelEditorBtn">${mode === "import" ? "Cancelar importação" : "Cancelar"}</button>
      <button class="btn" id="saveEditorBtn">${mode === "import" ? "Salvar nota" : "Salvar"}</button>
    </div>`, {wide: true, noFocus: true, watch: true,
      onClose: () => { editing = null; if (mode === "import") importQueue = []; }});
  editing.items.forEach((_, i) => toggleOrderNumber(i));
  $("applyNoteOrdersBtn").onclick = () => applyNoteOrders();
  const keyInput = $("nf_key"), danfeBtn = $("danfeEditorBtn"),
    copyKeyBtn = $("copyKeyEditorBtn");
  const syncDanfeBtn = () => {
    const has = onlyDigits(keyInput.value).length === 44;
    danfeBtn.classList.toggle("hidden", !has);
    if (copyKeyBtn) copyKeyBtn.classList.toggle("hidden", !has);
  };
  keyInput.addEventListener("input", () => {
    const parsed = parseAccessKey(keyInput.value);
    if (parsed) {
      $("nf_nf").value = parsed.nf;
      $("nf_serie").value = parsed.serie;
      $("nf_supplierDoc").value = formatDoc(parsed.cnpj);
    }
    syncDanfeBtn();
  });
  syncDanfeBtn();
  danfeBtn.onclick = () => openDanfeWithKey(keyInput.value);
  if (copyKeyBtn) copyKeyBtn.onclick = async () => {
    const ok = await copyText(onlyDigits(keyInput.value));
    if (ok) toast("Chave de acesso copiada.");
    else {
      keyInput.focus(); keyInput.select();
      toast("Não consegui copiar automaticamente. A chave está selecionada: copie manualmente.", true);
    }
  };
  for (const [chk, dateId, byId] of [["nf_dischargeCheck","nf_dischargeDate","nf_dischargeReleasedBy"],
                                     ["nf_billedCheck","nf_billedDate","nf_entryBilledBy"]]) {
    $(chk).onchange = () => {
      if ($(chk).checked) {
        if (!$(dateId).value) $(dateId).value = todayISO();
        if (!$(byId).value && me) $(byId).value = me.name;
      }
    };
  }
  $("cancelEditorBtn").onclick = () => closeModal();
  const skip = $("skipImportBtn");
  if (skip) skip.onclick = () => { modalOnClose = null; closeModal(); nextImport(true); };
  $("saveEditorBtn").onclick = saveEditor;
}
async function saveEditor() {
  const n = collectEditor();
  if (!n) return;
  if (!n.nf) { toast("Informe o número da NF.", true); return; }
  if (n.key && n.key.length !== 44) { toast("A chave de acesso deve ter 44 dígitos.", true); return; }
  if (n.items.some(i => !i.product)) { toast("Todos os produtos precisam de nome.", true); return; }
  n.items.forEach(syncItemOrders);
  const missingOrder = n.items.find(i =>
    i.orderType !== "sem" && !itemOrderNumbers(i).length);
  if (missingOrder) {
    toast(`Informe ao menos um nº de pedido de "${missingOrder.product}" ou marque "Sem pedido".`, true);
    return;
  }
  const selfErr = n.dischargeReleasedAt ? selfAuthorizationError(n) : "";
  if (selfErr) { toast(selfErr, true); return; }
  if (n.entryBilledAt && noteHasSemPedido(n)) {
    toast("Ainda falta pedido: informe o(s) número(s) antes de marcar a entrada como faturada.", true);
    return;
  }
  if (n.authorized && !n.authorizationRegisteredAt)
    n.authorizationRegisteredAt = new Date().toISOString();
  if (n.authorized && !n.authorizationRegisteredBy)
    n.authorizationRegisteredBy = me ? me.name : "";
  // histórico por transição de etapa
  const before = notes.find(x => x.id === n.id) ||
    (n.key ? notes.find(x => x.key === n.key) : null);
  n.history = before && Array.isArray(before.history) ? [...before.history]
    : (Array.isArray(n.history) ? n.history : []);
  if (!before) pushHistory(n, "Nota registrada",
    editingMode === "import" ? "importada de XML" : "");
  const ordersDetail = note => (note.items || [])
    .filter(i => itemOrderNumbers(i).length)
    .map(i => `Pedido ${orderNumbersText(i)} → ${i.product || "produto"}`)
    .join("; ");
  if (ordersDetail(n) && ordersDetail(n) !== (before ? ordersDetail(before) : ""))
    pushHistory(n, "Pedido informado", ordersDetail(n));
  if (n.authorized && (!before || before.authorized !== n.authorized))
    pushHistory(n, "Autorização registrada", "autorizado por " + n.authorized);
  if (n.dischargeReleasedAt && (!before || !before.dischargeReleasedAt))
    pushHistory(n, "Descarga liberada",
      releaseDetail(n));
  if (n.checkedBy && (!before || before.checkedBy !== n.checkedBy))
    pushHistory(n, "Conferência registrada", "conferido por " + n.checkedBy);
  if (n.entryBilledAt && (!before || !before.entryBilledAt))
    pushHistory(n, "Entrada faturada", "");
  // chave já existente: atualiza a nota antiga em vez de duplicar
  const existing = n.key ? notes.find(x => x.key === n.key && x.id !== n.id) : null;
  if (existing) n.id = existing.id;
  const idx = notes.findIndex(x => x.id === n.id);
  if (idx >= 0) notes[idx] = n; else notes.unshift(n);
  try { await persistNote(n); }
  catch (e) {
    toast("Não consegui salvar: " + e.message, true);
    await loadData(); render(); return;
  }
  // nome novo de autorizador entra no cadastro automaticamente
  if (n.authorized && !people.some(p => p.toLowerCase() === n.authorized.toLowerCase()))
    await addPerson(n.authorized, true);
  area = n.area;
  expanded.add(n.id);
  const wasImport = editingMode === "import";
  modalOnClose = null; closeModal(); render();
  toast(existing ? "Nota atualizada." : "Nota salva.");
  if (wasImport) nextImport(false);
}
window.editNote = id => {
  const n = notes.find(x => x.id === id);
  if (n && canEdit()) openNoteEditor(n, "edit");
};
/* Botão único: registrar nota importando o XML ou na mão. */
window.openRegisterSheet = () => {
  if (!canEdit()) return;
  openModal("Registrar nota", `
    <div class="register-options">
      <button type="button" class="register-option" id="regXml">
        ${icon("upload")}
        <span><b>Importar XML da NF-e</b>
        <small>Um ou vários arquivos. Cada nota abre para conferência
        antes de salvar, com os produtos como "Falta pedido" para você
        marcar o que tem pedido.</small></span>
      </button>
      <button type="button" class="register-option" id="regManual">
        ${icon("pencil")}
        <span><b>Cadastrar manualmente</b>
        <small>Preencher a nota na mão, sem arquivo XML.</small></span>
      </button>
    </div>`);
  $("regXml").onclick = () => { $("xmlFiles").click(); closeModal(); };
  $("regManual").onclick = () => {
    modalOnClose = null; closeModal();
    openNoteEditor({...blankNote(), area}, "new");
  };
};
$("registerBtn").onclick = () => openRegisterSheet();

/* Importação: lê todos os XMLs e abre a conferência um a um */
$("xmlFiles").onchange = async e => {
  const files = [...e.target.files];
  e.target.value = "";
  if (!files.length) return;
  const parsed = [], errors = [];
  for (const file of files) {
    try {
      const note = parseNFeXML(await file.text(), file.name);
      note.area = area;
      // sugere a área pelo destinatário, mas quem decide é a pessoa na tela
      if (area === "cooperativa" && note.recipient &&
          canTab("particular") && !/COOPERATIVA|COAP/i.test(note.recipient)) note.area = "particular";
      parsed.push(note);
    } catch (err) { errors.push(`${file.name}: ${err.message}`); }
  }
  if (errors.length)
    infoModal("Alguns arquivos não foram lidos",
      errors.map(x => "• " + esc(x)).join("<br>") +
      (parsed.length ? "<br><br>Os demais serão abertos para conferência." : ""));
  if (!parsed.length) return;
  importQueue = parsed;
  importQueue.total = parsed.length;
  importQueue.done = 0;
  if (errors.length) {
    const prev = modalOnClose;
    modalOnClose = () => { if (prev) prev(); openNoteEditor(importQueue[0], "import"); };
  } else openNoteEditor(importQueue[0], "import");
};
function nextImport(skipped) {
  importQueue.shift();
  importQueue.done = (importQueue.done || 0) + 1;
  if (importQueue.length) openNoteEditor(importQueue[0], "import");
  else {
    importQueue = [];
    toast(skipped ? "Importação encerrada." : "Todas as notas do lote foram conferidas.");
  }
}

/* ---------------- cadastros: autorizadores e usuários ---------------- */
async function addPerson(name, silent) {
  name = name.trim();
  if (!name) return;
  if (people.some(p => p.toLowerCase() === name.toLowerCase())) {
    if (!silent) toast("Esse nome já está cadastrado.", true);
    return;
  }
  try {
    if (CLOUD) {
      const {data, error} = await sb.from("authorized_people")
        .insert({name}).select("id,name").single();
      if (error) throw new Error(error.message);
      peopleRows.push(data); peopleRows.sort((a, b) => a.name.localeCompare(b.name));
      people = peopleRows.map(r => r.name);
    } else { people.push(name); people.sort(); saveLocal(); }
    if (!silent) toast("Nome cadastrado.");
  } catch (e) { toast("Não consegui cadastrar: " + e.message, true); }
}
async function removePerson(name) {
  const ok = await confirmModal({
    title: "Excluir nome de autorizador",
    message: `Excluir <b>${esc(name)}</b> do cadastro de pessoas que autorizam?<br>As notas já salvas com esse nome não são alteradas.`,
    confirmText: "Sim, excluir", danger: true});
  if (!ok) return;
  try {
    if (CLOUD) {
      const row = peopleRows.find(r => r.name === name);
      if (row) {
        const {error} = await sb.from("authorized_people").delete().eq("id", row.id);
        if (error) throw new Error(error.message);
      }
      peopleRows = peopleRows.filter(r => r.name !== name);
      people = peopleRows.map(r => r.name);
    } else { people = people.filter(p => p !== name); saveLocal(); }
    renderAdmin(); toast("Nome excluído.");
  } catch (e) { toast("Não consegui excluir: " + e.message, true); }
}
$("addAuthorized").onclick = async () => {
  if (!isAdmin()) return;
  await addPerson($("newAuthorized").value);
  $("newAuthorized").value = "";
  renderAdmin();
};
$("newAuthorized").addEventListener("keydown", e => {
  if (e.key === "Enter") $("addAuthorized").click();
});

async function renderAdmin() {
  if (!isAdmin()) return;
  $("authorizedChips").innerHTML = people.length
    ? people.map((p, ix) => `<span class="chip">${esc(p)}
        <button title="Excluir ${esc(p)}" onclick="removePersonUI(${ix})">✕</button></span>`).join("")
    : `<span class="muted">Nenhum nome cadastrado ainda.</span>`;
  $("usersHint").innerHTML = CLOUD
    ? "Usuários cadastrados aqui conseguem entrar de <b>qualquer computador</b> e veem as mesmas notas. Informe a senha inicial para a pessoa e peça para ela trocar no primeiro acesso."
    : "Modo local: estes usuários só existem <b>neste navegador</b>. Para cada pessoa entrar do seu próprio computador com os mesmos dados, ative a nuvem (veja o README.md).";
  if (CLOUD) {
    const {data, error} = await sb.from("profiles")
      .select("*").order("name");
    if (!error) cloudProfiles = data || [];
  }
  const users = CLOUD ? cloudProfiles : localUsers;
  if (window.DeletedLog) DeletedLog.refresh();
  $("userRows").innerHTML = users.map(u => `<tr>
    <td class="u-name">${esc(u.name)}${u.email === me.email ? " (você)" : ""}</td>
    <td>${esc(u.email)}</td><td>${roleLabel(u.role)}<small class="u-tabs">${u.role === "admin" ? "Todas as abas" : esc(tabsOf(u).map(t => TABS[t]).join(", ")) || "Nenhuma aba"}</small></td>
    <td>${u.active ? '<span class="pill">Ativo</span>' : '<span class="pill bad">Desativado</span>'}</td>
    <td>
      <button class="smallbtn" onclick="editUserUI('${u.id}')">Editar</button>
      ${u.email !== me.email ? `<button class="smallbtn" onclick="toggleUserUI('${u.id}')">${u.active ? "Desativar" : "Reativar"}</button>
      <button class="smallbtn dangertext" onclick="deleteUserUI('${u.id}')">Excluir</button>` : ""}
    </td></tr>`).join("");
  syncLoadingCheck();
}
window.removePersonUI = ix => removePerson(people[ix]);
/* antes do código da v2.5 a coluna das abas não existe: só dá para mudar Carregamentos */
const tabsReady = () => !CLOUD || cloudProfiles.some(p => "tabs" in p);
const tabBoxes = () => [...document.querySelectorAll("#userTabs input")];
function syncLoadingCheck() {
  const admin = $("userFormRole").value === "admin", ready = tabsReady();
  tabBoxes().forEach(b => {
    if (admin) { if (!b.disabled) b.dataset.was = b.checked ? "1" : ""; b.checked = true; }
    else if (b.dataset.was !== undefined) { b.checked = !!b.dataset.was; delete b.dataset.was; }
    b.disabled = admin || (!ready && b.value !== "loading");
  });
  $("userLoadingHint").textContent = admin ? "Administrador vê todas as abas, inclusive Administração."
    : !ready ? "Para escolher as outras abas, rode antes o código da atualização no Supabase."
    : "A pessoa só vê as abas marcadas.";
}
function setTabs(list) { tabBoxes().forEach(b => { delete b.dataset.was; b.disabled = false; b.checked = list.includes(b.value); }); }
$("userFormRole").addEventListener("change", syncLoadingCheck);
function resetUserForm() {
  $("userForm").reset();
  setTabs(["cooperativa", "particular"]);
  $("userEditId").value = "";
  $("userFormEmail").disabled = false;
  $("userPasswordLabel").textContent = "Senha inicial";
  $("userFormPassword").required = true;
  $("userFormSubmit").textContent = "Cadastrar usuário";
  $("userFormCancel").classList.add("hidden");
  $("userFormTitle").textContent = "Cadastrar novo usuário";
  $("userFormBox").open = false;
  Nav.sync();
  syncLoadingCheck();
}
$("userFormCancel").onclick = resetUserForm;
Nav.addLayer({isOpen: () => area === "admin" && !!$("userEditId").value, close: resetUserForm});
window.editUserUI = id => {
  const users = CLOUD ? cloudProfiles : localUsers;
  const u = users.find(x => x.id === id);
  if (!u) return;
  $("userEditId").value = u.id;
  $("userFormName").value = u.name;
  $("userFormEmail").value = u.email;
  $("userFormEmail").disabled = true;
  $("userFormRole").value = u.role;
  setTabs(tabsOf(u));
  syncLoadingCheck();
  $("userFormPassword").value = "";
  $("userFormPassword").required = false;
  $("userPasswordLabel").textContent = CLOUD
    ? "Nova senha (deixe vazio para manter; na nuvem, envia e-mail de redefinição)"
    : "Nova senha (deixe vazio para manter)";
  $("userFormSubmit").textContent = "Salvar alterações";
  $("userFormCancel").classList.remove("hidden");
  $("userFormTitle").textContent = "Editar " + u.name;
  $("userFormBox").open = true;
  $("userFormBox").scrollIntoView({block: "center"});
  Nav.sync();
  $("userFormName").focus({preventScroll: true});
};
$("userForm").onsubmit = async e => {
  e.preventDefault();
  const id = $("userEditId").value;
  const name = $("userFormName").value.trim();
  const email = $("userFormEmail").value.trim().toLowerCase();
  const password = $("userFormPassword").value;
  const role = $("userFormRole").value;
  const picked = tabBoxes().filter(b => b.checked).map(b => b.value);
  if (role !== "admin" && !picked.length) { toast("Marque pelo menos uma aba para a pessoa ver.", true); return; }
  const extra = {...(!CLOUD || cloudProfiles.some(p => "can_loading" in p) ? {can_loading: picked.includes("loading")} : {}),
    ...(tabsReady() ? {tabs: picked} : {})};
  try {
    if (CLOUD) {
      if (id) {
        const {error} = await sb.from("profiles").update({name, role, ...extra}).eq("id", id);
        if (error) throw new Error(error.message);
        if (password) {
          const {error: re} = await sb.auth.resetPasswordForEmail(email);
          if (re) throw new Error(re.message);
          toast("Dados salvos. Enviei um e-mail para a pessoa redefinir a senha.");
        } else toast("Usuário atualizado.");
      } else {
        if (!password || password.length < 6)
          throw new Error("Informe uma senha inicial com pelo menos 6 caracteres.");
        // cliente secundário para não deslogar o administrador
        const tmp = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey,
          {auth: {persistSession: false, autoRefreshToken: false}});
        const {data, error} = await tmp.auth.signUp({email, password});
        if (error) throw new Error(error.message);
        if (!data.user) throw new Error("Não foi possível criar o usuário.");
        const {error: pe} = await sb.from("profiles")
          .insert({id: data.user.id, name, email, role, active: true, ...extra});
        if (pe) throw new Error("Usuário criado no login, mas falhou o cadastro: " + pe.message);
        toast("Usuário cadastrado. Ele já pode entrar de qualquer computador.");
      }
    } else {
      if (id) {
        const u = localUsers.find(x => x.id === id);
        u.name = name; u.role = role; Object.assign(u, extra);
        if (password) u.passwordHash = await sha256(u.email + ":" + password);
        toast("Usuário atualizado.");
      } else {
        if (localUsers.some(u => u.email === email))
          throw new Error("Já existe um usuário com esse e-mail.");
        if (!password) throw new Error("Informe a senha inicial.");
        localUsers.push({id: uid(), name, email, role, active: true, ...extra,
          passwordHash: await sha256(email + ":" + password)});
        toast("Usuário cadastrado neste navegador.");
      }
      saveLocal();
    }
    resetUserForm(); renderAdmin();
  } catch (err) { toast(err.message, true); }
};
window.toggleUserUI = async id => {
  const users = CLOUD ? cloudProfiles : localUsers;
  const u = users.find(x => x.id === id);
  if (!u) return;
  try {
    if (CLOUD) {
      const {error} = await sb.from("profiles").update({active: !u.active}).eq("id", id);
      if (error) throw new Error(error.message);
    } else { u.active = !u.active; saveLocal(); }
    renderAdmin();
    toast(u.active ? "Acesso reativado." : "Acesso desativado.");
  } catch (e) { toast(e.message, true); }
};
window.deleteUserUI = async id => {
  const users = CLOUD ? cloudProfiles : localUsers;
  const u = users.find(x => x.id === id);
  if (!u) return;
  const ok = await confirmModal({
    title: "Excluir usuário",
    message: `Excluir o acesso de <b>${esc(u.name)}</b> (${esc(u.email)})?<br>As notas cadastradas por essa pessoa continuam no sistema.`,
    confirmText: "Sim, excluir", danger: true});
  if (!ok) return;
  try {
    if (CLOUD) {
      const {error} = await sb.from("profiles").delete().eq("id", id);
      if (error) throw new Error(error.message);
    } else { localUsers = localUsers.filter(x => x.id !== id); saveLocal(); }
    renderAdmin(); toast("Usuário excluído.");
  } catch (e) { toast(e.message, true); }
};

/* Backup JSON */
$("backupBtn").onclick = async () => {
  let extra;
  try { extra = {...await Orders.backupData(), ...await Loading.backupData(), ...await Flyers.backupData()}; }
  catch (e) { toast("Backup não gerado, para não sair incompleto: " + e.message, true, 8000); return; }
  const blob = new Blob([JSON.stringify(
    {exportedAt: new Date().toISOString(), version: "2.10.0",
     notes: notes.map(n => normalizeNoteOrders(JSON.parse(JSON.stringify(n)))),
     people, ...extra}, null, 2)],
    {type: "application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `COAP-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  try { await Orders.markBackup(); } catch { /* só o lembrete depende disso */ }
  toast(`Backup baixado: ${notes.length} nota(s) e ${(extra.orders || []).length} pedido(s) carregado(s).`);
};
$("backupFile").onchange = async e => {
  if (!isAdmin()) { toast("Só o administrador restaura backup.", true); return; }
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.notes)) throw new Error("arquivo de backup inválido");
    const ok = await confirmModal({
      title: "Restaurar backup",
      message: `O backup tem <b>${data.notes.length} nota(s)</b> e <b>${(data.orders || []).length} pedido(s) carregado(s)</b>. Notas com a mesma chave serão atualizadas e as novas serão adicionadas. Continuar?`,
      confirmText: "Restaurar"});
    if (!ok) return;
    for (const n of data.notes) {
      normalizeNoteOrders(n);
      const idx = notes.findIndex(x => x.id === n.id || (n.key && x.key === n.key));
      if (idx >= 0) { n.id = notes[idx].id; notes[idx] = n; } else notes.unshift(n);
      await persistNote(n);
    }
    for (const p of (data.people || [])) await addPerson(p, true);
    if (data.cooperados || data.productNames)
      await Loading.restore(data.cooperados, data.productNames);
    await Orders.restore(data.orders);
    await Flyers.restore(data.flyers);
    render(); renderAdmin();
    toast("Backup restaurado.");
  } catch (err) { toast("Não consegui restaurar: " + err.message, true); }
};

/* ---------------- exportação em 1 clique (v2.2) ----------------
   Baixar Excel / Baixar PDF exportam direto as notas filtradas na
   tela, sem janela de modelos/colunas. Excel com 4 abas no formato
   do exemplo: Resumo, Produtos, Pedidos, Notas. Quantidade e
   qtd. com/sem pedido aparecem só na 1ª linha de cada produto
   (lotes extras em branco) para os totais não duplicarem.        */
function detailRows(list) {
  const rows = [];
  for (const n of list)
    (n.items || []).forEach((i, itemIx) =>
      (i.lots && i.lots.length ? i.lots : [blankLot()]).forEach((l, lotIx) =>
        rows.push({note: n, item: i, lot: l, itemIx, lotIx,
          firstOfNote: itemIx === 0 && lotIx === 0, firstOfItem: lotIx === 0})));
  return rows;
}
function filtersDescription() {
  const parts = [];
  const add = (label, id) => { const v = fval(id); if (v) parts.push(`${label}: ${v}`); };
  add("Pesquisa", "q");
  if (quickOrder) parts.push("Situação do pedido: " + quickOrder);
  add("Fornecedor", "supplierFilter");
  add("Destinatário", "memberFilter"); add("Produto", "productFilter");
  add("Pedido", "orderFilter"); add("Nº do pedido", "orderNumberFilter");
  add("Situação", "statusFilter"); add("Autorizado por", "authorizedFilter");
  if (fval("stageFilter"))
    parts.push("Etapa: " + (STAGE_LABELS[fval("stageFilter")] || fval("stageFilter")));
  if (fval("from")) parts.push("Emissão de: " + dateBR(fval("from")));
  if (fval("to")) parts.push("Emissão até: " + dateBR(fval("to")));
  return parts.length ? parts.join(" · ") : "Nenhum filtro ativo na tela";
}
const XL = {
  green: "FF285840", greenDark: "FF17452F", gold: "FFFAB900",
  band: "FFF2F7F2", amberBg: "FFFFF0BF", amberTx: "FF7A5B00",
  redBg: "FFFCE3D4", redTx: "FF7A2D12", okBg: "FFDDEFD8", okTx: "FF285840"
};
/* Cores por situação (iguais no site, Excel e PDF): tint leve na
   linha inteira + célula de situação mais forte, como o exemplo. */
const SIT_COLORS = {
  "Falta pedido": {row: "FFFDF0E8", cell: XL.redBg, tx: XL.redTx,
    pdfRow: [253, 240, 232], pdfCell: [252, 227, 212]},
  "Pedido parcial": {row: "FFFFF7DC", cell: XL.amberBg, tx: XL.amberTx,
    pdfRow: [255, 247, 220], pdfCell: [255, 240, 191]},
  "Pedido completo": {row: "FFEDF6EA", cell: XL.okBg, tx: XL.okTx,
    pdfRow: [237, 246, 234], pdfCell: [221, 239, 216]}
};
let logoDataUrlCache = null;
async function loadLogoDataUrl() {
  if (logoDataUrlCache !== null) return logoDataUrlCache;
  try {
    const res = await fetch("assets/logo-coap.png");
    if (!res.ok) throw new Error("logo");
    const blob = await res.blob();
    logoDataUrlCache = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  } catch { logoDataUrlCache = ""; }
  return logoDataUrlCache;
}
const xlFill = argb => ({type: "pattern", pattern: "solid", fgColor: {argb}});
const xlDate = v => v
  ? new Date(String(v).slice(0, 10) + "T00:00:00") : null;

/* Aba de dados: cabeçalho na linha 1 (como o exemplo), filtro,
   congelamento, impressão paisagem ajustada à largura. */
function addSheet(wb, name, columns, rows, opts = {}) {
  const ws = wb.addWorksheet(name,
    opts.tabColor ? {properties: {tabColor: opts.tabColor}} : undefined);
  const header = ws.addRow(columns.map(c => c.label));
  header.height = 32;
  columns.forEach((c, ix) => {
    const cell = header.getCell(ix + 1);
    cell.font = {bold: true, color: {argb: "FFFFFFFF"}};
    cell.fill = xlFill(XL.green);
    cell.alignment = {horizontal: "center", vertical: "middle", wrapText: true};
    cell.border = {bottom: {style: "medium", color: {argb: XL.gold}}};
    ws.getColumn(ix + 1).width = c.width || 16;
  });
  rows.forEach((rawValues, r) => {
    // nenhuma célula com quebra de linha: tudo em uma linha
    const values = rawValues.map(v =>
      typeof v === "string" ? oneLine(v) : v);
    const row = ws.addRow(values);
    const sit = opts.situations ? opts.situations[r] : "";
    const colors = SIT_COLORS[sit];
    let lines = 1;
    columns.forEach((c, ix) => {
      const cell = row.getCell(ix + 1);
      cell.alignment = {vertical: "center", wrapText: !!c.wrap,
        horizontal: c.align || "left"};
      if (colors) cell.fill = xlFill(colors.row);
      else if (r % 2 === 1) cell.fill = xlFill(XL.band);
      if (c.type === "date" && cell.value instanceof Date) cell.numFmt = "dd/mm/yyyy";
      if (c.type === "qty") cell.numFmt = "#,##0.###";
      if (c.type === "int") cell.numFmt = "#,##0";
      if (c.type === "text") cell.numFmt = "@";
      if (c.wrap && typeof values[ix] === "string" && values[ix])
        lines = Math.max(lines,
          Math.ceil(values[ix].length / Math.max(8, (c.width || 16) - 1)));
    });
    row.height = lines >= 3 ? 42 : lines === 2 ? 30 : 18;
    if (colors && opts.situationCol) {
      const ix = opts.situationCol.charCodeAt(0) - 65;
      const cell = row.getCell(ix + 1);
      cell.fill = xlFill(colors.cell);
      cell.font = {bold: true, color: {argb: colors.tx}};
      cell.alignment = {vertical: "center", horizontal: "center", wrapText: true};
    }
  });
  const last = rows.length + 1;
  if (rows.length) ws.autoFilter = {from: {row: 1, column: 1},
    to: {row: last, column: columns.length}};
  ws.views = [{state: "frozen", xSplit: 0, ySplit: 1}];
  ws.pageSetup = {orientation: "landscape", paperSize: 9,
    fitToPage: true, fitToWidth: 1, fitToHeight: 0};
  ws.printTitleRows = "1:1";
  ws.headerFooter.oddHeader = "&C&10COAP — Controle de Recebimentos";
  ws.headerFooter.oddFooter = "&C&9Página &P de &N · Gerado em &D";
  return ws;
}

function buildExcelWorkbook(list, logoDataUrl) {
  if (!window.ExcelJS) throw new Error("a biblioteca do Excel não carregou. Verifique a internet.");
  list = list.map(n => normalizeNoteOrders(JSON.parse(JSON.stringify(n))));
  const wb = new ExcelJS.Workbook();
  wb.creator = "COAP — Controle de Recebimentos";
  wb.created = new Date();
  const areaName = area === "cooperativa"
    ? "Recebimentos da Cooperativa" : "Compras Particulares";

  const wsResumo = wb.addWorksheet("Resumo",
    {properties: {tabColor: XL.gold}});

  /* ----- Produtos: 1 linha por produto/lote (19 colunas do exemplo) ----- */
  const detail = detailRows(list);
  const prodRows = detail.map(({note: n, item: i, lot: l, firstOfItem, firstOfNote}, ix) => {
    const r = ix + 2; // linha na planilha (cabeçalho na 1)
    const qtyWith = firstOfItem ? itemQtyWithOrder(i) : null;
    return [
      n.nf || null, n.serie || null, xlDate(n.issued), n.supplier || null,
      formatDoc(n.supplierDoc) || null, i.productCode || null,
      i.product || null, l.lot || null, xlDate(l.expiry),
      firstOfItem ? num(i.qty) : null, i.unit || null,
      itemOrderSituation(i), orderNumbersText(i) || null,
      qtyWith,
      firstOfItem ? {formula: `IF(N${r}="","",MAX(0,J${r}-N${r}))`} : null,
      xlDate(n.dischargeReleasedAt), n.authorized || null,
      firstOfNote ? (oneLine(manualNotesOf(n)) || null) : null,
      n.key || null];
  });
  addSheet(wb, "Produtos", [
    {label: "NF", type: "text", width: 11},
    {label: "Série", type: "text", width: 7},
    {label: "Data da NF", type: "date", width: 11},
    {label: "Empresa", width: 30, wrap: true},
    {label: "CNPJ", type: "text", width: 19},
    {label: "Código", type: "text", width: 16},
    {label: "Produto", width: 34, wrap: true},
    {label: "Lote", type: "text", width: 16},
    {label: "Validade", type: "date", width: 11},
    {label: "Quantidade", type: "qty", width: 12},
    {label: "Unid.", width: 7},
    {label: "Situação do pedido", width: 16},
    {label: "Nº do(s) pedido(s)", type: "text", width: 20},
    {label: "Qtd. com pedido", type: "qty", width: 14},
    {label: "Qtd. sem pedido", type: "qty", width: 14},
    {label: "Data da descarga", type: "date", width: 13},
    {label: "Autorizado a receber por", width: 20},
    {label: "Observações (manual)", width: 26, wrap: true},
    {label: "Chave de acesso", type: "text", width: 47}
  ], prodRows, {tabColor: XL.green, situationCol: "L",
    situations: detail.map(({item: i}) => itemOrderSituation(i))});
  const prodLast = Math.max(prodRows.length + 1, 2);

  /* ----- Pedidos: 1 linha por nº de pedido (× produto) ----- */
  const pedidoRows = [];
  for (const n of list) for (const i of (n.items || [])) {
    const orders = itemOrders(i);
    for (const o of orders) {
      const qty = (o.qty !== "" && o.qty != null) ? num(o.qty)
        : (itemOrderSituation(i) === "Pedido completo" && orders.length === 1
            ? num(i.qty) : null);
      pedidoRows.push({sortKey: o.number, values: [
        o.number, n.nf || null, xlDate(n.issued), n.supplier || null,
        i.product || null,
        (i.lots || []).map(l => l.lot).filter(Boolean).join(", ") || null,
        qty, i.unit || null, itemOrderSituation(i)]});
    }
  }
  pedidoRows.sort((a, b) =>
    a.sortKey.localeCompare(b.sortKey, "pt-BR", {numeric: true}));
  addSheet(wb, "Pedidos", [
    {label: "Nº do pedido", type: "text", width: 15},
    {label: "NF", type: "text", width: 11},
    {label: "Data da NF", type: "date", width: 12},
    {label: "Empresa", width: 30, wrap: true},
    {label: "Produto", width: 34, wrap: true},
    {label: "Lote(s)", type: "text", width: 24},
    {label: "Qtd. neste pedido", type: "qty", width: 17},
    {label: "Unid.", width: 8},
    {label: "Situação do produto", width: 19}
  ], pedidoRows.map(r => r.values), {tabColor: XL.greenDark, situationCol: "I",
    situations: pedidoRows.map(r => r.values[8])});

  /* ----- Notas: 1 linha por NF ----- */
  const notaRows = list.map(n => [
    n.nf || null, n.serie || null, xlDate(n.issued), n.supplier || null,
    formatDoc(n.supplierDoc) || null, (n.items || []).length,
    noteSituationText(n), STAGE_LABELS[noteStage(n).key] || noteStage(n).label,
    xlDate(n.dischargeReleasedAt), n.authorized || null,
    oneLine(manualNotesOf(n)) || null, n.key || null]);
  addSheet(wb, "Notas", [
    {label: "NF", type: "text", width: 11},
    {label: "Série", type: "text", width: 8},
    {label: "Data da NF", type: "date", width: 12},
    {label: "Empresa", width: 30, wrap: true},
    {label: "CNPJ", type: "text", width: 19},
    {label: "Produtos", type: "int", width: 10},
    {label: "Situação da nota", width: 17},
    {label: "Etapa", width: 20},
    {label: "Data da descarga", type: "date", width: 13},
    {label: "Autorizado a receber por", width: 20},
    {label: "Observações (manual)", width: 26, wrap: true},
    {label: "Chave de acesso", type: "text", width: 47}
  ], notaRows, {tabColor: XL.gold, situationCol: "G",
    situations: list.map(n => noteOrderSituation(n))}); // cor = mais urgente
  const notaLast = Math.max(notaRows.length + 1, 2);

  /* ----- Resumo: situação (produtos E notas) + saldos por fórmula ----- */
  const ws = wsResumo;
  [46, 16, 20, 20, 20].forEach((w, ix) => ws.getColumn(ix + 1).width = w);
  // espaço da logo no topo (imagem ancorada, sem quebrar se faltar)
  for (let r = 1; r <= 4; r++) { ws.addRow([]); ws.getRow(r).height = 24; }
  if (logoDataUrl) {
    try {
      const imgId = wb.addImage({base64: logoDataUrl, extension: "png"});
      ws.addImage(imgId, {tl: {col: 0, row: 0},
        ext: {width: 260, height: 97}});
    } catch { /* sem logo, o arquivo sai igual */ }
  }
  const title = ws.addRow(["COAP — Controle de notas fiscais e pedidos"]);
  title.font = {bold: true, size: 15, color: {argb: XL.greenDark}};
  ws.mergeCells(title.number, 1, title.number, 5);
  const sub = ws.addRow([`${areaName} · Gerado em ` +
    `${new Date().toLocaleString("pt-BR")} · ${list.length} nota(s) filtrada(s) · ` +
    filtersDescription()]);
  sub.font = {italic: true, size: 10, color: {argb: "FF6B7A6F"}};
  sub.alignment = {wrapText: true, vertical: "center"};
  ws.mergeCells(sub.number, 1, sub.number, 5);
  ws.getRow(sub.number).height = 30;
  ws.addRow([]);
  const section = t => {
    const row = ws.addRow([t]);
    row.font = {bold: true, size: 12, color: {argb: "FFFFFFFF"}};
    row.eachCell(cell => cell.fill = xlFill(XL.green));
    ws.mergeCells(row.number, 1, row.number, 5);
    return row;
  };
  const headRow = labels => {
    const row = ws.addRow(labels);
    row.font = {bold: true, color: {argb: XL.greenDark}};
    row.eachCell(cell => {
      cell.fill = xlFill("FFE6EFE7");
      cell.alignment = {horizontal: "center", wrapText: true};
    });
    return row;
  };
  const qtyFmt = cell => { cell.numFmt = "#,##0.###"; };

  section("Situação do pedido");
  headRow(["Situação", "Produtos", "Notas"]);
  const sitFirst = ws.rowCount + 1;
  for (const sit of ["Falta pedido", "Pedido parcial", "Pedido completo"]) {
    const row = ws.addRow([sit,
      {formula: `COUNTIF(Produtos!$L$2:$L$${prodLast},A${ws.rowCount + 1})`},
      // nota mista conta em cada situação que ela tem (contém o texto)
      {formula: `COUNTIF(Notas!$G$2:$G$${notaLast},"*"&A${ws.rowCount + 1}&"*")`}]);
    row.getCell(2).numFmt = "#,##0"; row.getCell(3).numFmt = "#,##0";
    const colors = SIT_COLORS[sit];
    row.eachCell(cell => cell.fill = xlFill(colors.row));
    row.getCell(1).fill = xlFill(colors.cell);
    row.getCell(1).font = {bold: true, color: {argb: colors.tx}};
  }
  const sitLast = ws.rowCount;
  const totalRow = ws.addRow(["Total",
    {formula: `SUM(B${sitFirst}:B${sitLast})`},
    list.length]); // notas: total real (mista conta em 2 situações)
  totalRow.font = {bold: true, color: {argb: XL.greenDark}};
  totalRow.getCell(2).numFmt = "#,##0"; totalRow.getCell(3).numFmt = "#,##0";
  ws.addRow([]);

  const allItems = list.flatMap(n => n.items || []);
  section("Saldo por unidade");
  headRow(["Unidade", "Quantidade", "Qtd. com pedido", "Qtd. sem pedido"]);
  const units = [...new Set(allItems.map(i => i.unit || "UN"))].sort();
  for (const unit of units) {
    const r = ws.rowCount + 1;
    const row = ws.addRow([unit,
      {formula: `SUMIF(Produtos!$K$2:$K$${prodLast},$A${r},Produtos!$J$2:$J$${prodLast})`},
      {formula: `SUMIF(Produtos!$K$2:$K$${prodLast},$A${r},Produtos!$N$2:$N$${prodLast})`},
      {formula: `SUMIF(Produtos!$K$2:$K$${prodLast},$A${r},Produtos!$O$2:$O$${prodLast})`}]);
    [2, 3, 4].forEach(c => qtyFmt(row.getCell(c)));
  }
  ws.addRow([]);

  section("Saldo por produto");
  headRow(["Produto", "Unid.", "Quantidade", "Qtd. com pedido", "Qtd. sem pedido"]);
  const byProduct = new Map();
  for (const i of allItems) {
    const key = (i.product || "") + "|" + (i.unit || "UN");
    if (!byProduct.has(key))
      byProduct.set(key, {product: i.product || "", unit: i.unit || "UN"});
  }
  const products = [...byProduct.values()].sort((a, b) =>
    a.product.localeCompare(b.product, "pt-BR"));
  for (const {product, unit} of products) {
    const r = ws.rowCount + 1;
    const crit = `Produtos!$G$2:$G$${prodLast},$A${r},Produtos!$K$2:$K$${prodLast},$B${r}`;
    const row = ws.addRow([product, unit,
      {formula: `SUMIFS(Produtos!$J$2:$J$${prodLast},${crit})`},
      {formula: `SUMIFS(Produtos!$N$2:$N$${prodLast},${crit})`},
      {formula: `SUMIFS(Produtos!$O$2:$O$${prodLast},${crit})`}]);
    [3, 4, 5].forEach(c => qtyFmt(row.getCell(c)));
  }
  ws.addRow([]);
  const notes = [
    "Como ler: Produtos tem 1 linha por produto/lote; Quantidade e Qtd. com/sem " +
      "pedido aparecem só na 1ª linha de cada produto (lotes extras em branco), " +
      "para os totais não duplicarem.",
    "Qtd. com pedido soma as quantidades informadas nos pedidos; pedido completo " +
      "sem quantidade informada conta a quantidade total; pedido parcial sem " +
      "quantidade fica em branco (não é inventado) e não entra no saldo sem pedido.",
    "Situação da nota pode ser mista (ex.: Falta pedido + Pedido parcial): " +
      "a nota conta em cada situação que ela tem, como nos chips do site. " +
      "O Total de notas é o total real. A situação de cada produto é " +
      "calculada pela quantidade quando a qtd. de todos os pedidos foi informada.",
    "Observações (manual) é só o texto escrito pela pessoa, em uma linha. " +
      "As informações do XML não entram nesta planilha."];
  for (const text of notes) {
    const row = ws.addRow([text]);
    row.font = {italic: true, size: 10, color: {argb: "FF6B7A6F"}};
    row.alignment = {wrapText: true, vertical: "center"};
    ws.mergeCells(row.number, 1, row.number, 5);
    ws.getRow(row.number).height = 30;
  }
  ws.pageSetup = {orientation: "portrait", paperSize: 9,
    fitToPage: true, fitToWidth: 1, fitToHeight: 0};
  ws.printTitleRows = "5:6";
  ws.headerFooter.oddFooter = "&C&9Página &P de &N · Gerado em &D";
  return wb;
}

async function buildExcel(list) {
  const wb = buildExcelWorkbook(list, await loadLogoDataUrl());
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer],
    {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `COAP-${area}-${todayISO()}.xlsx`;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function buildPDF(list) {
  if (!window.jspdf) throw new Error("a biblioteca do PDF não carregou. Verifique a internet.");
  const {jsPDF} = window.jspdf;
  const doc = new jsPDF({orientation: "landscape", unit: "mm", format: "a4"});
  const logo = await loadLogoDataUrl();
  const areaName = area === "cooperativa"
    ? "Recebimentos da Cooperativa" : "Compras Particulares";
  const subtitle = `${areaName} · ${list.length} nota(s) · emitido em ` +
    `${new Date().toLocaleDateString("pt-BR")} · ${filtersDescription()}`;
  const rows = detailRows(list);
  const situations = rows.map(({item: i}) => itemOrderSituation(i));
  const head = [["NF", "Data", "Empresa", "Produto", "Lote", "Validade",
    "Qtd.", "Situação do pedido", "Autorizado / descarga",
    "Observações (manual)"]];
  const body = rows.map(({note: n, item: i, lot: l, firstOfItem, firstOfNote}) => {
    const obs = firstOfNote ? oneLine(manualNotesOf(n)) : "";
    return [
      n.serie ? `${n.nf}/${n.serie}` : n.nf, dateBR(n.issued),
      oneLine(n.supplier), oneLine(i.product), oneLine(l.lot),
      dateBR(l.expiry),
      firstOfItem ? `${fmt(i.qty)} ${i.unit || ""}` : "",
      itemOrderSituation(i) + (orderNumbersText(i)
        ? ` nº ${orderNumbersText(i)}` : ""),
      [n.authorized, n.dischargeReleasedAt
        ? "descarregado " + dateBR(String(n.dischargeReleasedAt).slice(0, 10)) : ""]
        .filter(Boolean).join(" · "),
      obs.length > 70 ? obs.slice(0, 69) + "…" : obs];
  });
  doc.autoTable({startY: 32, head, body,
    styles: {fontSize: 7.5, cellPadding: 1.8, overflow: "linebreak",
      textColor: [30, 43, 35]},
    headStyles: {fillColor: [40, 88, 64], textColor: 255,
      fontStyle: "bold", halign: "center"},
    columnStyles: {0: {cellWidth: 20}, 1: {cellWidth: 19},
      2: {cellWidth: 42}, 3: {cellWidth: 48}, 4: {cellWidth: 26},
      5: {cellWidth: 19}, 6: {cellWidth: 17}, 7: {cellWidth: 34},
      8: {cellWidth: 32}, 9: {cellWidth: 30}},
    margin: {left: 10, right: 10, top: 32, bottom: 14},
    didParseCell: data => {
      if (data.section !== "body") return;
      const colors = SIT_COLORS[situations[data.row.index]];
      if (!colors) return;
      data.cell.styles.fillColor = data.column.index === 7
        ? colors.pdfCell : colors.pdfRow;
      if (data.column.index === 7) data.cell.styles.fontStyle = "bold";
    },
    didDrawPage: data => {
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      if (logo) {
        try { doc.addImage(logo, "PNG", 10, 7, 52, 19.4); } catch {}
      }
      doc.setFontSize(15); doc.setTextColor(23, 69, 47);
      doc.text("COAP - Controle de Recebimentos", logo ? 66 : 10, 15);
      doc.setFontSize(9); doc.setTextColor(90);
      doc.text(subtitle, logo ? 66 : 10, 21.5, {maxWidth: pageW - 76});
      doc.setDrawColor(250, 185, 0); doc.setLineWidth(1.1);
      doc.line(10, 28.5, pageW - 10, 28.5);
      doc.setFontSize(8); doc.setTextColor(120);
      doc.text(`Página ${data.pageNumber} · COAP · gerado em ` +
        new Date().toLocaleDateString("pt-BR"), pageW - 62, pageH - 7);
    }});
  doc.save(`COAP-${area}-${todayISO()}.pdf`);
}

$("excelBtn").onclick = async () => {
  const list = filteredNotes();
  if (!list.length) { toast("Nenhuma nota filtrada para exportar.", true); return; }
  const btn = $("excelBtn"), original = btn.innerHTML;
  btn.disabled = true; btn.textContent = "Gerando Excel...";
  try {
    await buildExcel(list);
    toast(`Excel gerado com ${list.length} nota(s) filtrada(s). Confira os downloads.`);
  } catch (e) { toast("Não consegui gerar o Excel: " + e.message, true); }
  finally { btn.disabled = false; btn.innerHTML = original; }
};
$("pdfBtn").onclick = async () => {
  const list = filteredNotes();
  if (!list.length) { toast("Nenhuma nota filtrada para exportar.", true); return; }
  try {
    await buildPDF(list);
    toast(`PDF gerado com ${list.length} nota(s) filtrada(s). Confira os downloads.`);
  } catch (e) { toast("Não consegui gerar o PDF: " + e.message, true); }
};

/* ---------------- início ---------------- */
(async function init() {
  $("loginMode").textContent = CLOUD
    ? "Nuvem ativa: entre de qualquer computador com seu e-mail e senha."
    : "Modo local: os dados ficam neste navegador. Ative a nuvem no config.js para acessar de qualquer PC.";
  resetUserForm();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http"))
    navigator.serviceWorker.register("sw.js").catch(() => {});
  const user = await restoreSession();
  if (user) await enterApp(user);
  else $("loginScreen").classList.remove("hidden");
})();

/* Superfície mínima para testes automatizados da lógica */
window.__coap = {normalizeOrderNumbers, normalizeOrders, itemOrders,
  itemOrderNumbers, orderNumbersText, syncItemOrders, normalizeNoteOrders,
  noteStage, itemOrderSituation, noteOrderSituation, noteSituations,
  noteHasSituation, noteSituationText, noteOrderProgress, itemQtyWithOrder,
  groupOrdersByNumber, diffRemoteNote, applyRemoteRows,
  getNotifications: () => notifications,
  setNotifBaseline: v => { notifBaselineReady = !!v; },
  parseAccessKey, parseNFeXML, buildExcelWorkbook, buildPDF, openDanfeWithKey,
  normalizeNoteFields, manualNotesOf, oneLine, copyText};
