/* COAP — Controle de Recebimentos v2.1
   - Mobile redesenhado, categorias/chips rápidos, filtros recolhíveis
   - Vários nºs de pedido por produto (item.orderNumbers + orderNumber legado)
   - Excel com presets, colunas por categoria e 5 abas sem duplicar totais
   - Notas agrupadas (1 NF = 1 cartão, com vários produtos dentro)
   - Importação de XML com tela de conferência ANTES de salvar
   - Lote/validade do XML (rastro + textos complementares)
   - Pedido por produto: completo / parcial / sem pedido + nº
   - Login com usuários; nuvem Supabase opcional (config.js)
   - Modais da própria página (sem janelas do navegador)        */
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
  session: "coap_sessao_v2"
};
const ADMIN_EMAIL = "celoborgesms@gmail.com";
const ADMIN_INITIAL_PASSWORD = "abc.123"; // troque no primeiro acesso (botão "Alterar senha")

let area = "cooperativa";
let notes = [];            // [{id, area, nf, serie, key, ..., items:[{..., lots:[...]}]}]
let people = [];           // nomes autorizadores (strings) — modo local
let peopleRows = [];       // [{id,name}] — nuvem
let localUsers = [];       // modo local
let cloudProfiles = [];    // nuvem
let me = null;             // {id,name,email,role}
let expanded = new Set();
let quickExpiry = false;   // chip "Validade próxima" (≤ 90 dias, inclui vencidos)
let quickConference = false; // chip "Aguardando conferência" (etapa paralela)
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
function toast(msg, isError) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast" + (isError ? " error" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 4200);
}
const canEdit = () => me && (me.role === "admin" || me.role === "operador");
const isAdmin = () => me && me.role === "admin";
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
  chevron: '<path d="m6 9 6 6 6-6"/>'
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
function itemOrderNumbers(item) {
  if (!item || item.orderType === "sem") return [];
  if (Array.isArray(item.orderNumbers) && item.orderNumbers.length)
    return normalizeOrderNumbers(item.orderNumbers);
  return normalizeOrderNumbers(item.orderNumber);
}
const orderNumbersText = item => itemOrderNumbers(item).join(", ");
function syncItemOrders(item) {
  const nums = item.orderType === "sem" ? [] :
    normalizeOrderNumbers(Array.isArray(item.orderNumbers) && item.orderNumbers.length
      ? item.orderNumbers : item.orderNumber);
  item.orderNumbers = nums;
  item.orderNumber = nums.join(", ");
  return item;
}
function normalizeNoteOrders(note) {
  if (!note) return note;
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
      return {key: "aguardando-autorizacao", label: "Sem pedido — aguardando autorização"};
    return {key: "pronta-descarga", label: "Pronta p/ liberar descarga"};
  }
  if (noteHasSemPedido(n))
    return {key: "aguardando-pedido", label: "Aguardando pedido p/ faturar"};
  return {key: "pronta-faturamento", label: "Pronta p/ faturamento de entrada"};
}
const STAGE_LABELS = {
  "aguardando-autorizacao": "Aguardando autorização",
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
  modalOnClose = opts.onClose || null;
  const first = $("modalBody").querySelector("input,select,textarea,button.btn");
  if (first && !opts.noFocus) setTimeout(() => first.focus(), 30);
}
function closeModal() {
  $("modal").classList.add("hidden");
  $("modalBody").innerHTML = "";
  const cb = modalOnClose; modalOnClose = null;
  if (cb) cb();
}
$("closeModal").onclick = closeModal;
$("modal").addEventListener("click", e => { if (e.target === $("modal")) closeModal(); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("modal").classList.contains("hidden")) closeModal();
});
function confirmModal({title, message, confirmText = "Confirmar", danger = false}) {
  return new Promise(resolve => {
    openModal(title, `
      <p style="margin:4px 0 6px">${message}</p>
      <div class="modal-actions">
        <button class="btn secondary" id="cmCancel">Cancelar</button>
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
    orderType: "sem", orderNumber: "", orderNumbers: [], orderItem: "", notes: "", lots: [blankLot()]};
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
    notes: "", sourceName: "", items: [blankItem()],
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
  } else saveLocal();
}
async function removeNotePersist(id) {
  if (CLOUD) {
    const {error} = await sb.from("notes").delete().eq("id", id);
    if (error) throw new Error(error.message);
  } else saveLocal();
}
async function loadData() {
  if (CLOUD) {
    const [n, p] = await Promise.all([
      sb.from("notes").select("data").order("updated_at", {ascending: false}),
      sb.from("authorized_people").select("id,name").order("name")
    ]);
    if (n.error) throw new Error(n.error.message);
    if (p.error) throw new Error(p.error.message);
    notes = (n.data || []).map(r => normalizeNoteOrders(r.data));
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
      .select("id,name,email,role,active").eq("id", data.user.id).single();
    if (pe || !prof) { await sb.auth.signOut(); throw new Error("Usuário sem cadastro no sistema. Fale com o administrador."); }
    if (!prof.active) { await sb.auth.signOut(); throw new Error("Este acesso foi desativado. Fale com o administrador."); }
    return {id: prof.id, name: prof.name, email: prof.email, role: prof.role};
  }
  await ensureLocalUsers();
  const u = localUsers.find(x => x.email === email);
  if (!u || u.passwordHash !== await sha256(email + ":" + password))
    throw new Error("E-mail ou senha incorretos.");
  if (!u.active) throw new Error("Este acesso foi desativado. Fale com o administrador.");
  sessionStorage.setItem(LS.session, u.id);
  return {id: u.id, name: u.name, email: u.email, role: u.role};
}
async function restoreSession() {
  if (CLOUD) {
    const {data} = await sb.auth.getSession();
    if (!data.session) return null;
    const {data: prof} = await sb.from("profiles")
      .select("id,name,email,role,active").eq("id", data.session.user.id).single();
    if (!prof || !prof.active) return null;
    return {id: prof.id, name: prof.name, email: prof.email, role: prof.role};
  }
  await ensureLocalUsers();
  const id = sessionStorage.getItem(LS.session);
  const u = localUsers.find(x => x.id === id && x.active);
  return u ? {id: u.id, name: u.name, email: u.email, role: u.role} : null;
}
async function enterApp(user) {
  me = user;
  $("loginScreen").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("userName").textContent = me.name;
  $("userRole").textContent = me.email + " · " + roleLabel(me.role);
  $("adminTab").style.display = isAdmin() ? "" : "none";
  $("importLabel").style.display = canEdit() ? "" : "none";
  $("newBtn").style.display = canEdit() ? "" : "none";
  const notice = $("modeNotice");
  if (CLOUD) {
    notice.className = "notice ok";
    notice.innerHTML = "<b>Modo nuvem ativo:</b> os dados são os mesmos em qualquer computador, para todas as pessoas cadastradas.";
  } else {
    notice.className = "notice";
    notice.innerHTML = "<b>Modo local:</b> login e dados estão só neste navegador/computador. " +
      "Para acessar de qualquer PC com os mesmos dados, ative a nuvem gratuita seguindo o arquivo <b>README.md</b> (Supabase) e preenchendo o <b>config.js</b>.";
  }
  notice.classList.remove("hidden");
  try { await loadData(); }
  catch (e) { toast("Erro ao carregar os dados: " + e.message, true); }
  render();
  if (isAdmin()) renderAdmin();
}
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
    notes: infCpl, sourceName, items: []};

  const dets = elsByName(inf, "det");
  if (!dets.length) throw new Error("a NF-e não possui itens (det).");

  for (const det of dets) {
    const prod = firstByName(det, "prod");
    if (!prod) continue;
    const infAdProd = childText(det, "infAdProd");
    const orderNumbers = normalizeOrderNumbers(
      childText(prod, "xPed") || note.purchaseOrder || "");
    const orderNumber = orderNumbers.join(", ");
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
      orderNumber, orderNumbers, orderItem: childText(prod, "nItemPed"),
      orderType: orderNumbers.length ? "completo" : "sem",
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
function noteSearchText(n) {
  return [n.nf, n.serie, n.key, n.supplier, n.recipient, n.authorized, n.checkedBy,
    noteStage(n).label, n.dischargeReleasedBy, n.entryBilledBy,
    ...(n.items || []).flatMap(i => [i.product, i.productCode, orderNumbersText(i),
      ...(i.lots || []).map(l => l.lot)])].join(" ").toLowerCase();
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
function filteredNotes() {
  const q = fval("q").toLowerCase(), sup = fval("supplierFilter").toLowerCase(),
    mem = fval("memberFilter").toLowerCase(), prod = fval("productFilter").toLowerCase(),
    auth = fval("authorizedFilter").toLowerCase(), st = fval("statusFilter"),
    ord = fval("orderFilter"), ordNum = fval("orderNumberFilter").toLowerCase(),
    from = fval("from"), to = fval("to");
  const list = notes.filter(n => n.area === area).filter(n =>
    (!q || noteSearchText(n).includes(q)) &&
    (!sup || (n.supplier || "").toLowerCase().includes(sup)) &&
    (!mem || (n.recipient || "").toLowerCase().includes(mem)) &&
    (!prod || (n.items || []).some(i => (i.product || "").toLowerCase().includes(prod))) &&
    (!auth || (n.authorized || "").toLowerCase().includes(auth)) &&
    (!st || noteStatus(n) === st) &&
    (!ord || (n.items || []).some(i => i.orderType === ord)) &&
    (!ordNum || (n.items || []).some(i =>
      itemOrderNumbers(i).some(x => x.toLowerCase().includes(ordNum)))) &&
    (!quickExpiry || (n.items || []).some(i => (i.lots || []).some(l =>
      l.expiry && expiryDays(l.expiry) <= 90))) &&
    (!fval("stageFilter") || noteStage(n).key === fval("stageFilter")) &&
    (!quickConference || (!n.checkedBy && n.status !== "Cancelado")) &&
    (!from || !n.issued || n.issued >= from) &&
    (!to || !n.issued || n.issued <= to));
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
  const label = nums.length > 1 ? "Pedidos nº " : "Pedido nº ";
  if (i.orderType === "completo")
    return `<span class="pill">${nums.length ? label + esc(nums.join(", ")) : "Pedido completo"}</span>`;
  if (i.orderType === "parcial")
    return `<span class="pill gold">Parcial${nums.length ? " · " + label.toLowerCase() + esc(nums.join(", ")) : ""}</span>`;
  return `<span class="pill gray">Sem pedido</span>`;
}
function orderChips(i) {
  const nums = itemOrderNumbers(i);
  if (i.orderType === "sem" || !nums.length)
    return `<span class="order-chip sem">Sem pedido</span>`;
  return nums.map(x =>
    `<span class="order-chip ${i.orderType === "parcial" ? "parcial" : ""}">Pedido ${esc(x)}</span>`).join("");
}
const QUICK_CHIPS = [
  ["todas", "Todas"],
  ["aguardando-autorizacao", "Aguard. autorização"],
  ["pronta-descarga", "Pronta p/ descarga"],
  ["aguardando-pedido", "Aguard. pedido"],
  ["pronta-faturamento", "Pronta p/ faturar"],
  ["faturada", "Entrada faturada"],
  ["conferencia", "Aguard. conferência"],
  ["validade", "Validade próxima"]];
function quickChipCount(all, key) {
  if (key === "todas") return all.length;
  if (key === "conferencia")
    return all.filter(n => !n.checkedBy && n.status !== "Cancelado").length;
  if (key === "validade") return all.filter(n => (n.items || []).some(i =>
    (i.lots || []).some(l => l.expiry && expiryDays(l.expiry) <= 90))).length;
  return all.filter(n => noteStage(n).key === key).length;
}
function activeQuickChip() {
  if (quickExpiry) return "validade";
  if (quickConference) return "conferencia";
  const st = fval("stageFilter");
  return st || "todas";
}
function renderQuickChips(all) {
  const active = activeQuickChip();
  $("quickChips").innerHTML = QUICK_CHIPS.map(([key, label]) =>
    `<button type="button" class="qchip ${["validade","aguardando-autorizacao"].includes(key) ? "warn" : ""} ${active === key ? "active" : ""}"
       onclick="quickChip('${key}')" aria-pressed="${active === key}">${label}
       <span class="n">${quickChipCount(all, key)}</span></button>`).join("");
}
window.quickChip = key => {
  quickExpiry = key === "validade";
  quickConference = key === "conferencia";
  $("stageFilter").value =
    ["todas","validade","conferencia"].includes(key) ? "" : key;
  render();
};
const ADV_FILTER_IDS = ["supplierFilter","memberFilter","productFilter","orderFilter",
  "orderNumberFilter","statusFilter","authorizedFilter","stageFilter","from","to"];
function activeFilterCount() {
  return ADV_FILTER_IDS.filter(id => fval(id)).length +
    (quickExpiry ? 1 : 0) + (quickConference ? 1 : 0);
}
function updateFilterBadge() {
  const n = activeFilterCount(), badge = $("filterBadge");
  badge.textContent = n;
  badge.classList.toggle("hidden", !n);
}

function quickActionsHTML(n) {
  const st = noteStage(n).key;
  if (["cancelado"].includes(st)) return "";
  const btns = [];
  if (!n.dischargeReleasedAt && noteHasSemPedido(n) && !String(n.authorized || "").trim())
    btns.push(`<button class="smallbtn primary-qa" onclick="openAuthorization('${n.id}')">Registrar autorização</button>`);
  if (!n.dischargeReleasedAt)
    btns.push(`<button class="smallbtn primary-qa" onclick="releaseDischarge('${n.id}')">Liberar descarga</button>`);
  if (noteHasSemPedido(n))
    btns.push(`<button class="smallbtn ${n.dischargeReleasedAt ? "primary-qa" : ""}" onclick="openInformOrders('${n.id}')">Informar pedido(s)</button>`);
  if (n.dischargeReleasedAt && !noteHasSemPedido(n) && !n.entryBilledAt)
    btns.push(`<button class="smallbtn primary-qa" onclick="markEntryBilled('${n.id}')">Marcar entrada faturada</button>`);
  if (!n.checkedBy)
    btns.push(`<button class="smallbtn" onclick="openConference('${n.id}')">Registrar conferência</button>`);
  return btns.join("");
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
window.releaseDischarge = async id => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  if (noteHasSemPedido(n) && !String(n.authorized || "").trim()) {
    toast("Sem pedido, a descarga só libera com autorização de outra pessoa. " +
      "Registre quem autorizou.", true);
    openAuthorization(id, true);
    return;
  }
  const err = selfAuthorizationError(n);
  if (err) { toast(err, true); openAuthorization(id, true); return; }
  n.dischargeReleasedAt = new Date().toISOString();
  n.dischargeReleasedBy = me.name;
  pushHistory(n, "Descarga liberada",
    noteHasSemPedido(n) ? "sem pedido, autorizado por " + n.authorized : "com pedido");
  await saveNoteQuick(n, "Descarga liberada.");
};
window.openAuthorization = (id, thenRelease) => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  openModal("Autorização para descarregar sem pedido", `
    <p class="muted" style="margin-top:0">A NF <b>${esc(n.nf)}</b> tem produto(s) sem pedido.
    Quem autorizou a descarga? Precisa ser <b>outra pessoa</b>, não você
    (${esc(me.name)}).</p>
    <div class="field"><label>Autorizado por</label>
      <input id="authName" list="authNamesList" value="${esc(n.authorized || "")}"
        placeholder="Nome de quem autorizou">
      <datalist id="authNamesList">${people.map(p =>
        `<option value="${esc(p)}">`).join("")}</datalist></div>
    <div class="field" style="margin-top:10px"><label>Data da autorização</label>
      <input id="authDate" type="date" value="${todayISO()}"></div>
    <div class="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn" id="authSave">${thenRelease
        ? "Salvar autorização e liberar descarga" : "Salvar autorização"}</button>
    </div>`);
  $("authSave").onclick = async () => {
    const name = $("authName").value.trim();
    if (!name) { toast("Informe quem autorizou.", true); return; }
    if (normName(name) === normName(me.name)) {
      toast("A autorização precisa ser de outra pessoa, não sua.", true);
      return;
    }
    n.authorized = name;
    n.authorizationRegisteredAt = ($("authDate").value || todayISO()) +
      "T" + new Date().toTimeString().slice(0, 8);
    n.authorizationRegisteredBy = me.name;
    pushHistory(n, "Autorização registrada", "autorizado por " + name);
    if (name && !people.some(p => normName(p) === normName(name)))
      await addPerson(name, true);
    if (thenRelease) {
      n.dischargeReleasedAt = new Date().toISOString();
      n.dischargeReleasedBy = me.name;
      pushHistory(n, "Descarga liberada", "sem pedido, autorizado por " + name);
    }
    closeModal();
    await saveNoteQuick(n, thenRelease
      ? "Autorização registrada e descarga liberada."
      : "Autorização registrada.");
  };
};
window.openInformOrders = id => {
  const n = notes.find(x => x.id === id);
  if (!n || !canEdit()) return;
  const sem = itemsSemPedido(n);
  openModal("Informar pedido(s) da NF " + (n.nf || ""), `
    <p class="muted" style="margin-top:0">O pedido foi feito depois da entrada?
    Informe o(s) número(s) — um ou vários, separados por vírgula.
    ${sem.length ? `Produto(s) sem pedido: <b>${sem.map(i =>
      esc(i.product || "produto")).join(", ")}</b>.` : ""}</p>
    <div class="field"><label>Nº(s) do pedido</label>
      <input id="informOrdersInput" placeholder="Ex.: 00123 ou 00123, 00124"></div>
    <div class="field" style="margin-top:10px"><label>Tipo de pedido</label>
      <select id="informOrdersType">
        <option value="completo">Pedido completo</option>
        <option value="parcial">Pedido parcial</option>
      </select></div>
    <div class="field" style="margin-top:10px"><label>Aplicar em</label>
      <select id="informOrdersScope">
        <option value="sem">Só nos produtos sem pedido</option>
        <option value="todos">Todos os produtos da nota</option>
      </select></div>
    <div class="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn" id="informOrdersSave">Salvar pedido(s)</button>
    </div>`);
  $("informOrdersSave").onclick = async () => {
    const nums = normalizeOrderNumbers($("informOrdersInput").value);
    if (!nums.length) { toast("Informe ao menos um número de pedido.", true); return; }
    const scope = $("informOrdersScope").value;
    for (const i of (n.items || [])) {
      if (scope === "sem" && !(i.orderType === "sem" || !itemOrderNumbers(i).length))
        continue;
      i.orderType = $("informOrdersType").value;
      i.orderNumbers = [...nums];
      syncItemOrders(i);
    }
    pushHistory(n, "Pedido informado", nums.join(", "));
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

function render() {
  document.querySelectorAll("#mainTabs .tab").forEach(b =>
    b.classList.toggle("active", b.dataset.area === area));
  const inAdmin = area === "admin";
  $("notesArea").classList.toggle("hidden", inAdmin);
  $("adminArea").classList.toggle("hidden", !inAdmin);
  if (inAdmin) { renderAdmin(); return; }

  $("areaTitle").textContent = area === "cooperativa" ?
    "Recebimentos da Cooperativa" : "Compras Particulares dos Cooperados";
  $("areaDesc").textContent = area === "cooperativa" ?
    "Notas emitidas para a cooperativa e conferência com pedidos." :
    "Notas emitidas em nome de cooperados para compras próprias.";

  const all = notes.filter(n => n.area === area);
  const itemCount = all.reduce((s, n) => s + (n.items || []).length, 0);
  const div = all.filter(n => noteStatus(n) === "Com divergência").length;
  const stageCount = k => all.filter(n => noteStage(n).key === k).length;
  $("metrics").innerHTML = [
    ["Notas", all.length, ""],
    ["Aguard. autorização", stageCount("aguardando-autorizacao"), "gold"],
    ["Aguard. pedido", stageCount("aguardando-pedido"), "gold"],
    ["Prontas p/ faturar", stageCount("pronta-faturamento"), ""],
  ].map(([label, v, cls]) =>
    `<div class="metric ${cls}"><small>${label}</small><strong>${v}</strong></div>`).join("") +
    (div ? `<div class="metric red"><small>Divergência</small><strong>${div}</strong></div>` : "");
  renderQuickChips(all);
  updateFilterBadge();

  const list = filteredNotes();
  $("resultCount").textContent =
    `${list.length} nota(s) encontrada(s) · ${list.reduce((s, n) => s + n.items.length, 0)} produto(s) no total`;
  $("empty").classList.toggle("hidden", list.length > 0);

  $("noteList").innerHTML = list.map(n => {
    const open = expanded.has(n.id);
    const totalQty = n.items.map(i => `${fmt(i.qty)} ${esc(i.unit)}`).join(" · ");
    return `<article class="note">
      <div class="note-head">
        <div class="note-main">
          <div class="note-title">NF ${esc(n.nf || "—")}${n.serie ? " · Série " + esc(n.serie) : ""}
            ${stagePill(n)}
            <span class="pill gray">${n.items.length} produto(s)</span></div>
          <div class="note-sub"><b>${esc(n.supplier || "Fornecedor não informado")}</b>
            → ${esc(n.recipient || "Destinatário não informado")}</div>
          ${n.key ? `<div class="note-key">Chave: <code>${esc(n.key)}</code></div>` : ""}
          <div class="note-orders">${[...new Map((n.items || []).flatMap(i =>
            itemOrderNumbers(i).map(x => [x.toLowerCase(),
              `<span class="order-chip ${i.orderType === "parcial" ? "parcial" : ""}">Pedido ${esc(x)}</span>`]))).values()].join("") ||
            `<span class="order-chip sem">Sem pedido</span>`}</div>
        </div>
        <div class="note-meta">
          <div><span>Emissão</span>${dateBR(n.issued) || "—"}</div>
          <div><span>Valor</span>${money(n.totalValue)}</div>
          <div><span>Descarga</span>${n.dischargeReleasedAt
            ? "Liberada " + dateTimeBR(n.dischargeReleasedAt) +
              (n.dischargeReleasedBy ? " por " + esc(n.dischargeReleasedBy) : "")
            : "Não liberada"}</div>
          <div><span>Faturamento de entrada</span>${n.entryBilledAt
            ? dateTimeBR(n.entryBilledAt) +
              (n.entryBilledBy ? " por " + esc(n.entryBilledBy) : "")
            : "Não faturada"}</div>
          <div><span>Autorizado por</span>${esc(n.authorized || "—")}</div>
          <div><span>Conferência</span>${n.checkedBy
            ? "Conferido por " + esc(n.checkedBy) +
              (n.checkedAt ? " em " + dateTimeBR(n.checkedAt) : "")
            : "Aguardando conferência"}</div>
        </div>
        ${canEdit() ? `<div class="note-actions quick-actions">${quickActionsHTML(n)}</div>` : ""}
        <div class="note-actions">
          <button class="smallbtn" onclick="toggleNote('${n.id}')">${icon("chevron")} ${open ? "Ocultar produtos" : "Ver produtos"}</button>
          ${n.key ? `<button class="smallbtn" onclick="copyKey('${n.id}')">${icon("copy")} Copiar chave</button>
          <button class="smallbtn" onclick="openMeuDanfe('${n.id}')">${icon("doc")} Meu DANFE</button>` : ""}
          ${canEdit() ? `<button class="smallbtn" onclick="editNote('${n.id}')">${icon("pencil")} Editar</button>
          <button class="smallbtn dangertext" onclick="deleteNote('${n.id}')">${icon("trash")} Excluir</button>` : ""}
        </div>
      </div>
      ${open ? `<div class="note-items">
        <div class="muted" style="margin-top:8px">Quantidades da nota: ${totalQty}
          ${n.carrier ? " · Transportadora: " + esc(n.carrier) : ""}
          ${n.volumes ? " · Volumes: " + esc(n.volumes) : ""}
          ${n.checkedBy ? " · Conferido por: " + esc(n.checkedBy) : ""}</div>
        ${n.items.map(i => `<div class="item-row">
          <div class="item-title">${esc(i.product || "Produto sem nome")} ${orderPill(i)}</div>
          <div class="note-orders">${orderChips(i)}</div>
          <div class="item-grid">
            <div><span>Código</span>${esc(i.productCode || "—")}</div>
            <div><span>Qtd. da NF</span>${fmt(i.qty)} ${esc(i.unit)}</div>
            <div><span>Recebido</span>${fmt(i.received)} ${esc(i.unit)}</div>
            <div><span>Valor unit.</span>${money(i.unitPrice)}</div>
            <div><span>Valor total</span>${money(i.totalPrice)}</div>
            <div><span>NCM / CFOP</span>${esc(i.ncm || "—")} / ${esc(i.cfop || "—")}</div>
          </div>
          <div class="lots">${(i.lots || []).map(l => `
            <span class="lot-chip ${expiryClass(l.expiry)}">
              Lote <b>${esc(l.lot || "não informado")}</b>
              ${l.qty ? " · Qtd. lote: " + fmt(num(l.qty)) : ""}
              ${l.manufactured ? " · Fab.: " + dateBR(l.manufactured) : ""}
              ${l.expiry ? " · <b>Validade: " + dateBR(l.expiry) + "</b>" : " · Validade: não informada"}
            </span>`).join("")}</div>
          ${i.notes ? `<div class="muted" style="margin-top:7px">Info. do produto: ${esc(i.notes)}</div>` : ""}
        </div>`).join("")}
        ${n.notes ? `<div class="muted" style="margin-top:10px"><b>Informações complementares:</b> ${esc(n.notes)}</div>` : ""}
        ${(n.history || []).length ? `<div class="history"><b>Histórico</b>
          ${[...n.history].reverse().map(h =>
            `<div>${dateTimeBR(h.at)} — ${esc(h.event)}${h.by ? " · " + esc(h.by) : ""}${h.detail ? " · " + esc(h.detail) : ""}</div>`).join("")}
        </div>` : ""}
      </div>` : ""}
    </article>`;
  }).join("");
}
window.toggleNote = id => { expanded.has(id) ? expanded.delete(id) : expanded.add(id); render(); };
window.copyKey = async id => {
  const n = notes.find(x => x.id === id);
  if (!n || !n.key) return;
  try { await navigator.clipboard.writeText(n.key); toast("Chave de acesso copiada."); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = n.key; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
    toast("Chave de acesso copiada.");
  }
};
window.openMeuDanfe = async id => {
  const n = notes.find(x => x.id === id);
  if (!n || !n.key) return;
  await window.copyKey(id);
  toast("Chave copiada. Cole no campo do Meu DANFE e clique em Buscar.");
  window.open("https://meudanfe.com.br/", "_blank", "noopener");
};
window.deleteNote = async id => {
  const n = notes.find(x => x.id === id);
  if (!n) return;
  const ok = await confirmModal({
    title: "Excluir nota fiscal",
    message: `Excluir a <b>NF ${esc(n.nf)}</b> de <b>${esc(n.supplier)}</b> com ${n.items.length} produto(s)?<br>Esta ação não pode ser desfeita.`,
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
  area = b.dataset.area; render();
});
["q","supplierFilter","memberFilter","productFilter","authorizedFilter","statusFilter",
 "orderFilter","orderNumberFilter","stageFilter","from","to","sortBy","sortDir"]
  .forEach(id => $(id).addEventListener("input", render));
$("clearFilters").onclick = () => {
  ["q","supplierFilter","memberFilter","productFilter","authorizedFilter","statusFilter",
   "orderFilter","orderNumberFilter","stageFilter","from","to"].forEach(id => $(id).value = "");
  $("sortBy").value = "issued"; $("sortDir").value = "desc";
  quickExpiry = false; quickConference = false;
  render();
};
function setFiltersOpen(open) {
  document.body.classList.toggle("filters-closed", !open);
  $("toggleFilters").setAttribute("aria-expanded", String(open));
}
$("toggleFilters").onclick = () =>
  setFiltersOpen(document.body.classList.contains("filters-closed"));
setFiltersOpen(!window.matchMedia("(max-width: 700px)").matches);

/* ---------------- editor da nota (importação, nova e edição) ----------------
   A importação NUNCA salva direto: abre esta tela de conferência,
   a pessoa preenche recebimento/pedido/autorizador e só então salva. */
let editing = null;      // nota sendo editada/conferida (cópia)
let editingMode = "";    // "import" | "new" | "edit"
const NOTE_FIELDS = ["nf","serie","key","issued","supplier","supplierDoc","recipient",
  "recipientDoc","operation","totalValue","receivedDate","checkedBy","authorized",
  "dischargeReleasedBy","entryBilledBy","status","notes"];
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
      ${opts.list ? `list="${opts.list}"` : ""}></div>`;
}
function orderInputsHTML(item, idx) {
  const nums = itemOrderNumbers(item);
  const list = nums.length ? nums : [""];
  return list.map((x, oi) => `
    <div class="order-input-row">
      <input class="order-input-${idx}" value="${esc(x)}" inputmode="text"
        placeholder="${item.orderType === "sem" ? "Sem pedido" : "Ex.: 00123"}"
        aria-label="Número do pedido ${oi + 1} do produto ${idx + 1}">
      ${list.length > 1 ? `<button type="button" class="smallbtn order-remove"
        onclick="removeOrderEditor(${idx},${oi})" aria-label="Remover este pedido">✕</button>` : ""}
    </div>`).join("");
}
function itemEditorHTML(item, idx) {
  const units = ["L","ML","KG","G","SC","UN","CX","BD","GL","Outro"];
  return `<div class="item-editor" data-item="${idx}">
    <div class="item-editor-head"><strong>Produto ${idx + 1}</strong>
      <button type="button" class="smallbtn dangertext" onclick="removeItemEditor(${idx})">Remover produto</button></div>
    <div class="formgrid">
      ${fieldHTML("Produto / defensivo", `it_product_${idx}`, item.product, {style: "grid-column:span 2"})}
      ${fieldHTML("Código", `it_productCode_${idx}`, item.productCode)}
      <div class="field"><label>Pedido deste produto</label>
        <select id="it_orderType_${idx}" onchange="toggleOrderNumber(${idx})">
          <option value="completo" ${item.orderType === "completo" ? "selected" : ""}>Pedido completo</option>
          <option value="parcial" ${item.orderType === "parcial" ? "selected" : ""}>Pedido parcial</option>
          <option value="sem" ${item.orderType === "sem" ? "selected" : ""}>Sem pedido</option>
        </select></div>
      <div class="orders-editor" id="ordersBox_${idx}">
        <div class="field"><label>Nº(s) do pedido deste produto</label></div>
        <div id="orderInputs_${idx}">${orderInputsHTML(item, idx)}</div>
        <button type="button" class="smallbtn add-order-btn" id="addOrderBtn_${idx}"
          onclick="addOrderEditor(${idx})">+ Adicionar outro pedido</button>
        <div class="orders-hint">Um produto pode ter mais de um pedido. Também pode colar vários
          separados por vírgula, ex.: 00123, 00124.</div>
      </div>
      ${fieldHTML("Quantidade da NF", `it_qty_${idx}`, item.qty, {type: "number", step: "any", min: 0})}
      <div class="field"><label>Unidade</label><select id="it_unit_${idx}">
        ${units.map(u => `<option ${item.unit === u ? "selected" : ""}>${u}</option>`).join("")}
        ${units.includes(item.unit) ? "" : `<option selected>${esc(item.unit)}</option>`}
      </select></div>
      ${fieldHTML("Quantidade recebida", `it_received_${idx}`, item.received, {type: "number", step: "any", min: 0})}
      ${fieldHTML("Valor unitário (R$)", `it_unitPrice_${idx}`, item.unitPrice, {type: "number", step: "any", min: 0})}
      ${fieldHTML("Valor total (R$)", `it_totalPrice_${idx}`, item.totalPrice, {type: "number", step: "any", min: 0})}
      ${fieldHTML("NCM", `it_ncm_${idx}`, item.ncm)}
      ${fieldHTML("CFOP", `it_cfop_${idx}`, item.cfop)}
    </div>
    <div class="section-title" style="font-size:13px;margin:14px 0 8px">Lotes e validade</div>
    <div id="lots_${idx}">${item.lots.map((l, li) => lotEditorHTML(idx, li, l)).join("")}</div>
    <button type="button" class="smallbtn" onclick="addLotEditor(${idx})">+ Adicionar lote</button>
    <div class="field" style="margin-top:12px"><label>Informações adicionais do produto (do XML)</label>
      <textarea id="it_notes_${idx}">${esc(item.notes || "")}</textarea></div>
  </div>`;
}
function lotEditorHTML(idx, li, lot) {
  return `<div class="lot-editor" data-lot="${li}">
    ${fieldHTML("Lote", `lot_lot_${idx}_${li}`, lot.lot, {placeholder: "Ex.: ABC123"})}
    ${fieldHTML("Qtd. do lote", `lot_qty_${idx}_${li}`, lot.qty, {type: "number", step: "any", min: 0})}
    ${fieldHTML("Fabricação", `lot_manufactured_${idx}_${li}`, lot.manufactured, {type: "date"})}
    ${fieldHTML("Validade", `lot_expiry_${idx}_${li}`, lot.expiry, {type: "date"})}
    <button type="button" class="smallbtn dangertext" onclick="removeLotEditor(${idx},${li})">✕</button>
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
  n.totalValue = num(n.totalValue);
  const stageField = (checkId, atId, byField) => {
    const chk = $(checkId), at = $(atId);
    if (!chk) return;
    if (chk.checked) {
      n[byField.replace("By", "At")] = at && at.value
        ? new Date(at.value).toISOString() : new Date().toISOString();
      if (!n[byField]) n[byField] = me ? me.name : "";
    } else { n[byField.replace("By", "At")] = ""; n[byField] = ""; }
  };
  stageField("nf_dischargeCheck", "nf_dischargeReleasedAt", "dischargeReleasedBy");
  stageField("nf_billedCheck", "nf_entryBilledAt", "entryBilledBy");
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
    const orderNumbers = orderType === "sem" ? [] : normalizeOrderNumbers(
      [...document.querySelectorAll(`.order-input-${idx}`)].map(el => el.value));
    return {...old, product: get("product"), productCode: get("productCode"),
      orderType, orderNumbers, orderNumber: orderNumbers.join(", "),
      qty: num(get("qty")), unit: get("unit") || "UN", received: num(get("received")),
      unitPrice: num(get("unitPrice")), totalPrice: num(get("totalPrice")),
      ncm: get("ncm"), cfop: get("cfop"), notes: get("notes"),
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
  document.querySelectorAll(`.order-input-${idx}`).forEach(el => {
    el.disabled = sem;
    el.placeholder = sem ? "Sem pedido" : "Ex.: 00123";
  });
  const add = $(`addOrderBtn_${idx}`);
  if (add) add.disabled = sem;
  const box = $(`ordersBox_${idx}`);
  if (box) box.style.opacity = sem ? ".55" : "";
};
window.addOrderEditor = idx => {
  const type = $(`it_orderType_${idx}`);
  if (type && type.value === "sem") type.value = "completo";
  const values = [...document.querySelectorAll(`.order-input-${idx}`)]
    .map(el => el.value);
  values.push("");
  $(`orderInputs_${idx}`).innerHTML = values.map((x, oi) => `
    <div class="order-input-row">
      <input class="order-input-${idx}" value="${esc(x)}"
        placeholder="Ex.: 00123" aria-label="Número do pedido ${oi + 1} do produto ${idx + 1}">
      <button type="button" class="smallbtn order-remove"
        onclick="removeOrderEditor(${idx},${oi})" aria-label="Remover este pedido">✕</button>
    </div>`).join("");
  toggleOrderNumber(idx);
  const all = document.querySelectorAll(`.order-input-${idx}`);
  if (all.length) all[all.length - 1].focus();
};
window.removeOrderEditor = (idx, oi) => {
  const values = [...document.querySelectorAll(`.order-input-${idx}`)]
    .map(el => el.value);
  values.splice(oi, 1);
  if (!values.length) values.push("");
  $(`orderInputs_${idx}`).innerHTML = values.map((x, i2) => `
    <div class="order-input-row">
      <input class="order-input-${idx}" value="${esc(x)}"
        placeholder="Ex.: 00123" aria-label="Número do pedido ${i2 + 1} do produto ${idx + 1}">
      ${values.length > 1 ? `<button type="button" class="smallbtn order-remove"
        onclick="removeOrderEditor(${idx},${i2})" aria-label="Remover este pedido">✕</button>` : ""}
    </div>`).join("");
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
    item.orderNumbers = mode === "add"
      ? normalizeOrderNumbers([...cur, ...chosen]) : [...chosen];
    item.orderNumber = item.orderNumbers.join(", ");
    if (typeChoice !== "manter") item.orderType = typeChoice;
    else if (item.orderType === "sem") item.orderType = "completo";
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
  editingMode = mode;
  const duplicate = editing.key && notes.some(n => n.key === editing.key && n.id !== editing.id);
  const titles = {import: "Conferir nota importada antes de salvar",
    new: "Nova nota fiscal", edit: `Editar NF ${editing.nf || ""}`};
  const queueInfo = mode === "import" && importQueue.length
    ? `<div class="infobox">Nota ${importQueue.done + 1} de ${importQueue.total} do lote de XMLs. Confira, preencha o recebimento e o pedido de cada produto, e clique em <b>Salvar nota</b>. Nada é gravado antes disso.</div>` : "";
  openModal(titles[mode], `
    ${queueInfo}
    ${duplicate ? `<div class="warnbox"><b>Atenção:</b> já existe uma nota salva com esta <b>chave de acesso</b>. Se salvar, ela será atualizada com os dados desta tela (não duplica).</div>` : ""}
    <div class="section-title">1 · Nota e pedido(s)</div>
    <div class="formgrid">
      ${fieldHTML("Número da NF", "nf_nf", editing.nf)}
      ${fieldHTML("Série", "nf_serie", editing.serie)}
      <div class="field"><label>Área</label><select id="nf_area">
        <option value="cooperativa" ${editing.area === "cooperativa" ? "selected" : ""}>Recebimentos da Cooperativa</option>
        <option value="particular" ${editing.area === "particular" ? "selected" : ""}>Compras Particulares</option>
      </select></div>
      ${fieldHTML("Data de emissão", "nf_issued", editing.issued, {type: "date"})}
      ${fieldHTML("Chave de acesso (44 dígitos)", "nf_key", editing.key, {maxlength: 60, style: "grid-column:span 2"})}
      ${fieldHTML("Valor total da nota (R$)", "nf_totalValue", editing.totalValue, {type: "number", step: "any", min: 0})}
      ${fieldHTML("Natureza da operação", "nf_operation", editing.operation)}
      ${fieldHTML("Fornecedor", "nf_supplier", editing.supplier, {style: "grid-column:span 2"})}
      ${fieldHTML("CNPJ/CPF fornecedor", "nf_supplierDoc", formatDoc(editing.supplierDoc))}
      ${fieldHTML("Destinatário / Cooperado", "nf_recipient", editing.recipient, {style: "grid-column:span 2"})}
      ${fieldHTML("CNPJ/CPF destinatário", "nf_recipientDoc", formatDoc(editing.recipientDoc))}
    </div>
    <div class="note-orders-box">
      <h4>Pedidos desta nota</h4>
      <div class="muted">Criou o pedido? Informe o(s) número(s) uma vez e aplique a todos os
        produtos. Se for mais de um pedido, separe por vírgula. Depois você ainda pode
        ajustar produto por produto abaixo.</div>
      <div class="note-orders-row">
        <div class="field"><label>Nº(s) do pedido</label>
          <input id="noteOrdersInput" value="${esc(commonOrderNumbers(editing))}"
            placeholder="Ex.: 00123 ou 00123, 00124"></div>
        <div class="field type"><label>Tipo ao aplicar</label>
          <select id="noteOrdersType">
            <option value="completo">Pedido completo</option>
            <option value="parcial">Pedido parcial</option>
            <option value="manter">Manter o tipo atual</option>
          </select></div>
        <button type="button" class="btn" id="applyNoteOrdersBtn">Aplicar a todos os produtos</button>
      </div>
      <div id="applyChoice"></div>
    </div>
    <div class="section-title">2 · Descarga e autorização</div>
    <p class="muted" style="margin-top:-4px">Com pedido, libera direto. <b>Sem pedido</b>,
      só libera com autorização de <b>outra pessoa</b>.</p>
    <div class="formgrid">
      <div class="field"><label>Descarga</label>
        <label class="checkline"><input type="checkbox" id="nf_dischargeCheck"
          ${editing.dischargeReleasedAt ? "checked" : ""}> Descarga liberada</label></div>
      ${fieldHTML("Data/hora da liberação", "nf_dischargeReleasedAt",
        toLocalInput(editing.dischargeReleasedAt), {type: "datetime-local"})}
      ${fieldHTML("Liberado por", "nf_dischargeReleasedBy", editing.dischargeReleasedBy,
        {placeholder: me ? me.name : ""})}
      ${fieldHTML("Autorizado por (obrigatório sem pedido)", "nf_authorized", editing.authorized,
        {list: "authorizedNamesList", placeholder: "Nome de outra pessoa"})}
      <datalist id="authorizedNamesList">${people.map(p => `<option value="${esc(p)}">`).join("")}</datalist>
      ${fieldHTML("Data da autorização", "nf_authorizationRegisteredAt",
        String(editing.authorizationRegisteredAt || "").slice(0, 10), {type: "date"})}
    </div>
    <div class="section-title">3 · Faturamento de entrada</div>
    <div class="formgrid">
      <div class="field"><label>Entrada</label>
        <label class="checkline"><input type="checkbox" id="nf_billedCheck"
          ${editing.entryBilledAt ? "checked" : ""}> Entrada faturada</label></div>
      ${fieldHTML("Data/hora do faturamento", "nf_entryBilledAt",
        toLocalInput(editing.entryBilledAt), {type: "datetime-local"})}
      ${fieldHTML("Faturado por", "nf_entryBilledBy", editing.entryBilledBy,
        {placeholder: me ? me.name : ""})}
    </div>
    <div class="section-title">4 · Conferência e recebimento (outra pessoa)</div>
    <p class="muted" style="margin-top:-4px">Paralela ao seu fluxo: não trava descarga,
      pedido nem faturamento.</p>
    <div class="formgrid">
      ${fieldHTML("Data efetiva de recebimento", "nf_receivedDate", editing.receivedDate, {type: "date"})}
      ${fieldHTML("Conferido por", "nf_checkedBy", editing.checkedBy)}
      ${fieldHTML("Data da conferência", "nf_checkedAt",
        String(editing.checkedAt || "").slice(0, 10), {type: "date"})}
      <div class="field"><label>Situação do recebimento</label><select id="nf_status">
        ${["Aguardando recebimento","Recebimento parcial","Recebimento completo","Com divergência","Cancelado"]
          .map(s => `<option ${editing.status === s ? "selected" : ""}>${s}</option>`).join("")}
      </select></div>
    </div>
    <div class="section-title">5 · Produtos da nota (${editing.items.length}) — pedido é por produto</div>
    <p class="muted" style="margin-top:-4px">Cada defensivo pode ter <b>pedido completo</b>, <b>pedido parcial</b> (informe o nº) ou <b>sem pedido</b> — e mais de um número de pedido — mesmo dentro da mesma NF.</p>
    <div id="itemsEditor">${editing.items.map((it, i) => itemEditorHTML(it, i)).join("")}</div>
    <button type="button" class="btn secondary small" onclick="addItemEditor()">+ Adicionar produto</button>
    <div class="field" style="margin-top:16px"><label>Observações / informações complementares</label>
      <textarea id="nf_notes">${esc(editing.notes || "")}</textarea></div>
    <div class="modal-actions">
      ${mode === "import" && importQueue.length > 1
        ? `<button class="btn secondary" id="skipImportBtn">Pular esta nota</button>` : ""}
      <button class="btn secondary" id="cancelEditorBtn">${mode === "import" ? "Cancelar importação" : "Cancelar"}</button>
      <button class="btn" id="saveEditorBtn">${mode === "import" ? "Salvar nota" : "Salvar"}</button>
    </div>`, {wide: true, noFocus: true,
      onClose: () => { editing = null; if (mode === "import") importQueue = []; }});
  editing.items.forEach((_, i) => toggleOrderNumber(i));
  $("applyNoteOrdersBtn").onclick = () => applyNoteOrders();
  for (const [chk, at, by] of [["nf_dischargeCheck","nf_dischargeReleasedAt","nf_dischargeReleasedBy"],
                               ["nf_billedCheck","nf_entryBilledAt","nf_entryBilledBy"]]) {
    $(chk).onchange = () => {
      if ($(chk).checked) {
        if (!$(at).value) $(at).value = nowLocalInput();
        if (!$(by).value && me) $(by).value = me.name;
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
  if (n.dischargeReleasedAt && noteHasSemPedido(n) &&
      !String(n.authorized || "").trim()) {
    toast("Sem pedido, a descarga só libera com autorização de outra pessoa. " +
      'Preencha o campo Autorizado por na seção 2.', true);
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
  const beforeOrders = before ? [...new Set((before.items || [])
    .flatMap(i => itemOrderNumbers(i)))].join(", ") : "";
  const nowOrders = [...new Set(n.items.flatMap(i =>
    itemOrderNumbers(i)))].join(", ");
  if (nowOrders && nowOrders !== beforeOrders)
    pushHistory(n, "Pedido informado", nowOrders);
  if (n.authorized && (!before || before.authorized !== n.authorized))
    pushHistory(n, "Autorização registrada", "autorizado por " + n.authorized);
  if (n.dischargeReleasedAt && (!before || !before.dischargeReleasedAt))
    pushHistory(n, "Descarga liberada",
      noteHasSemPedido(n) ? "sem pedido, autorizado por " + n.authorized : "com pedido");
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
  if (n) openNoteEditor(n, "edit");
};
$("newBtn").onclick = () => openNoteEditor({...blankNote(), area}, "new");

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
          !/COOPERATIVA|COAP/i.test(note.recipient)) note.area = "particular";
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
      .select("id,name,email,role,active").order("name");
    if (!error) cloudProfiles = data || [];
  }
  const users = CLOUD ? cloudProfiles : localUsers;
  $("userRows").innerHTML = users.map(u => `<tr>
    <td>${esc(u.name)}${u.email === me.email ? " (você)" : ""}</td>
    <td>${esc(u.email)}</td><td>${roleLabel(u.role)}</td>
    <td>${u.active ? '<span class="pill">Ativo</span>' : '<span class="pill bad">Desativado</span>'}</td>
    <td>
      <button class="smallbtn" onclick="editUserUI('${u.id}')">Editar</button>
      ${u.email !== me.email ? `<button class="smallbtn" onclick="toggleUserUI('${u.id}')">${u.active ? "Desativar" : "Reativar"}</button>
      <button class="smallbtn dangertext" onclick="deleteUserUI('${u.id}')">Excluir</button>` : ""}
    </td></tr>`).join("");
}
window.removePersonUI = ix => removePerson(people[ix]);
function resetUserForm() {
  $("userForm").reset();
  $("userEditId").value = "";
  $("userFormEmail").disabled = false;
  $("userPasswordLabel").textContent = "Senha inicial";
  $("userFormPassword").required = true;
  $("userFormSubmit").textContent = "Cadastrar usuário";
  $("userFormCancel").classList.add("hidden");
}
$("userFormCancel").onclick = resetUserForm;
window.editUserUI = id => {
  const users = CLOUD ? cloudProfiles : localUsers;
  const u = users.find(x => x.id === id);
  if (!u) return;
  $("userEditId").value = u.id;
  $("userFormName").value = u.name;
  $("userFormEmail").value = u.email;
  $("userFormEmail").disabled = true;
  $("userFormRole").value = u.role;
  $("userFormPassword").value = "";
  $("userFormPassword").required = false;
  $("userPasswordLabel").textContent = CLOUD
    ? "Nova senha (deixe vazio para manter; na nuvem, envia e-mail de redefinição)"
    : "Nova senha (deixe vazio para manter)";
  $("userFormSubmit").textContent = "Salvar alterações";
  $("userFormCancel").classList.remove("hidden");
  $("userFormName").focus();
};
$("userForm").onsubmit = async e => {
  e.preventDefault();
  const id = $("userEditId").value;
  const name = $("userFormName").value.trim();
  const email = $("userFormEmail").value.trim().toLowerCase();
  const password = $("userFormPassword").value;
  const role = $("userFormRole").value;
  try {
    if (CLOUD) {
      if (id) {
        const {error} = await sb.from("profiles").update({name, role}).eq("id", id);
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
          .insert({id: data.user.id, name, email, role, active: true});
        if (pe) throw new Error("Usuário criado no login, mas falhou o cadastro: " + pe.message);
        toast("Usuário cadastrado. Ele já pode entrar de qualquer computador.");
      }
    } else {
      if (id) {
        const u = localUsers.find(x => x.id === id);
        u.name = name; u.role = role;
        if (password) u.passwordHash = await sha256(u.email + ":" + password);
        toast("Usuário atualizado.");
      } else {
        if (localUsers.some(u => u.email === email))
          throw new Error("Já existe um usuário com esse e-mail.");
        if (!password) throw new Error("Informe a senha inicial.");
        localUsers.push({id: uid(), name, email, role, active: true,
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
$("backupBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(
    {exportedAt: new Date().toISOString(), version: "2.1",
     notes: notes.map(n => normalizeNoteOrders(JSON.parse(JSON.stringify(n)))),
     people}, null, 2)],
    {type: "application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `COAP-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast("Backup baixado.");
};
$("backupFile").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.notes)) throw new Error("arquivo de backup inválido");
    const ok = await confirmModal({
      title: "Restaurar backup",
      message: `O backup tem <b>${data.notes.length} nota(s)</b>. Notas com a mesma chave serão atualizadas e as novas serão adicionadas. Continuar?`,
      confirmText: "Restaurar"});
    if (!ok) return;
    for (const n of data.notes) {
      normalizeNoteOrders(n);
      const idx = notes.findIndex(x => x.id === n.id || (n.key && x.key === n.key));
      if (idx >= 0) { n.id = notes[idx].id; notes[idx] = n; } else notes.unshift(n);
      await persistNote(n);
    }
    for (const p of (data.people || [])) await addPerson(p, true);
    render(); renderAdmin();
    toast("Backup restaurado.");
  } catch (err) { toast("Não consegui restaurar: " + err.message, true); }
};

/* ---------------- exportação (janela da própria página) ---------------- */
/* Colunas agrupadas por categoria: [chave, rótulo, categoria] */
const EXPORT_COLUMNS = [
  ["nf", "NF", "Nota"], ["serie", "Série", "Nota"], ["key", "Chave de acesso", "Nota"],
  ["issued", "Emissão", "Nota"], ["supplier", "Fornecedor", "Nota"],
  ["supplierDoc", "CNPJ fornecedor", "Nota"],
  ["recipient", "Destinatário / Cooperado", "Nota"],
  ["recipientDoc", "CPF/CNPJ destinatário", "Nota"],
  ["area", "Área", "Nota"], ["status", "Situação", "Nota"],
  ["productCode", "Código", "Produto"], ["product", "Produto", "Produto"],
  ["ncm", "NCM", "Produto"], ["cfop", "CFOP", "Produto"],
  ["orderType", "Tipo de pedido", "Pedido"],
  ["orderNumber", "Nº(s) do pedido", "Pedido"],
  ["orderCount", "Qtd. de pedidos", "Pedido"],
  ["qty", "Qtd. NF", "Recebimento"], ["unit", "Unidade", "Recebimento"],
  ["received", "Qtd. recebida", "Recebimento"],
  ["diff", "Diferença (recebido − NF)", "Recebimento"],
  ["receivedDate", "Data recebimento", "Recebimento"],
  ["checkedBy", "Conferido por", "Recebimento"],
  ["authorized", "Autorizado por", "Recebimento"],
  ["lot", "Lote", "Lotes e validade"], ["lotQty", "Qtd. do lote", "Lotes e validade"],
  ["manufactured", "Fabricação", "Lotes e validade"],
  ["expiry", "Validade", "Lotes e validade"],
  ["expiryStatus", "Situação da validade", "Lotes e validade"],
  ["unitPrice", "Valor unitário", "Valores"],
  ["totalPrice", "Valor total item", "Valores"],
  ["totalValue", "Valor da nota", "Valores"],
  ["notes", "Observações", "Nota"],
  ["stage", "Etapa atual", "Etapas do fluxo"],
  ["daysWaiting", "Dias aguardando", "Etapas do fluxo"],
  ["dischargeReleasedAt", "Descarga liberada em", "Etapas do fluxo"],
  ["dischargeReleasedBy", "Descarga liberada por", "Etapas do fluxo"],
  ["authorizationRegisteredAt", "Autorização (sem pedido) em", "Etapas do fluxo"],
  ["checkedAt", "Conferência em", "Etapas do fluxo"],
  ["entryBilledAt", "Entrada faturada em", "Etapas do fluxo"],
  ["entryBilledBy", "Entrada faturada por", "Etapas do fluxo"]
];
const EXPORT_PRESETS = {
  essencial: {label: "Essencial", desc: "O básico para conferir a nota",
    cols: ["nf","issued","supplier","recipient","product","orderType","orderNumber",
      "stage","qty","unit","received","lot","expiry","status"]},
  conferencia: {label: "Conferência de recebimento", desc: "Recebido, diferença, conferente e autorizador",
    cols: ["nf","issued","supplier","recipient","product","orderType","orderNumber",
      "stage","dischargeReleasedAt","dischargeReleasedBy","authorized",
      "authorizationRegisteredAt","qty","unit","received","diff","lot","expiry",
      "receivedDate","checkedBy","checkedAt","status"]},
  pedidos: {label: "Pedidos", desc: "Foco nos números de pedido de cada produto",
    cols: ["orderNumber","orderType","orderCount","nf","issued","supplier","recipient",
      "product","stage","daysWaiting","entryBilledAt","entryBilledBy",
      "qty","unit","received","status","authorized"]},
  lotes: {label: "Lotes e validades", desc: "Lote, fabricação, validade e situação",
    cols: ["nf","supplier","product","lot","lotQty","manufactured","expiry",
      "expiryStatus","qty","unit","received","orderNumber","status"]},
  financeiro: {label: "Financeiro", desc: "Valores unitários, do item e da nota",
    cols: ["nf","issued","supplier","recipient","product","qty","unit","unitPrice",
      "totalPrice","totalValue","orderNumber","status"]},
  completo: {label: "Completo", desc: "Todas as colunas disponíveis",
    cols: EXPORT_COLUMNS.map(c => c[0])}
};
let exportPreset = "conferencia";

function exportModal(kind) {
  const isExcel = kind === "excel";
  const groups = [...new Set(EXPORT_COLUMNS.map(c => c[2]))];
  openModal(isExcel ? "Exportar para Excel" : "Exportar para PDF", `
    <p class="muted" style="margin-top:0">${isExcel
      ? "Escolha um modelo pronto ou ajuste as colunas por categoria. O arquivo sai com 5 abas: <b>Resumo</b>, <b>Notas</b>, <b>Produtos e Lotes</b>, <b>Pedidos</b> (1 linha por número de pedido) e <b>Pendências e Validades</b>."
      : "Escolha o que entra no arquivo e a ordem das linhas. Os filtros da tela valem para a opção “notas filtradas”."}</p>
    <div class="formgrid" style="grid-template-columns:1fr 1fr">
      <div class="field"><label>Quais notas?</label><select id="expScope">
        <option value="filtered">Notas filtradas na tela (${filteredNotes().length})</option>
        <option value="area">Todas desta área (${notes.filter(n => n.area === area).length})</option>
        <option value="all">Todas as áreas (${notes.length})</option>
      </select></div>
      ${isExcel ? "" : `<div class="field"><label>Formato das linhas</label><select id="expLayout">
        <option value="detail">Detalhado — 1 linha por produto/lote</option>
        <option value="grouped">Agrupado — 1 linha por NF (produtos juntos)</option>
      </select></div>`}
      <div class="field"><label>Ordenar por</label><select id="expSort">
        <option value="issued">Data de emissão</option><option value="nf">Número da NF</option>
        <option value="supplier">Fornecedor</option><option value="recipient">Destinatário / Cooperado</option>
        <option value="product">Produto</option><option value="expiry">Validade mais próxima</option>
        <option value="receivedDate">Data de recebimento</option>
        <option value="orderNumber">Nº do pedido</option><option value="totalValue">Valor da nota</option>
      </select></div>
      <div class="field"><label>Direção</label><select id="expDir">
        <option value="asc">Crescente (antigos/menores primeiro)</option>
        <option value="desc">Decrescente (recentes/maiores primeiro)</option>
      </select></div>
    </div>
    ${isExcel ? `<div class="section-title">Modelo de planilha</div>
    <div class="preset-grid" id="presetGrid">
      ${Object.entries(EXPORT_PRESETS).map(([key, pr]) => `
        <button type="button" class="preset ${exportPreset === key ? "active" : ""}"
          data-preset="${key}"><b>${pr.label}</b><span>${pr.desc}</span></button>`).join("")}
    </div>
    <div class="section-title">Colunas da aba Produtos e Lotes</div>
    <div class="col-groups">
      ${groups.map(g => `<div class="col-group">
        <div class="col-group-head"><label>
          <input type="checkbox" class="expGroup" data-group="${esc(g)}"> ${esc(g)}</label>
          <span class="muted" data-group-count="${esc(g)}"></span></div>
        ${EXPORT_COLUMNS.filter(c => c[2] === g).map(([key, label]) => `
          <label class="checkrow"><input type="checkbox" class="expCol" value="${key}"
            data-group="${esc(g)}"> ${label}</label>`).join("")}
      </div>`).join("")}
    </div>
    <div class="export-summary" id="expSummary"></div>` : ""}
    <div class="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn gold" id="expGo">${isExcel ? "Baixar Excel" : "Baixar PDF"}</button>
    </div>`, {wide: isExcel});
  if (isExcel) {
    const applyPreset = key => {
      exportPreset = key;
      document.querySelectorAll(".preset").forEach(b =>
        b.classList.toggle("active", b.dataset.preset === key));
      const cols = EXPORT_PRESETS[key].cols;
      document.querySelectorAll(".expCol").forEach(c =>
        c.checked = cols.includes(c.value));
      refreshExportSummary();
    };
    const refreshExportSummary = () => {
      const checked = [...document.querySelectorAll(".expCol:checked")];
      document.querySelectorAll(".expGroup").forEach(g => {
        const inGroup = [...document.querySelectorAll(
          `.expCol[data-group="${g.dataset.group}"]`)];
        const on = inGroup.filter(c => c.checked).length;
        g.checked = on === inGroup.length;
        g.indeterminate = on > 0 && on < inGroup.length;
        const cnt = document.querySelector(
          `[data-group-count="${g.dataset.group}"]`);
        if (cnt) cnt.textContent = `${on}/${inGroup.length}`;
      });
      $("expSummary").innerHTML =
        `<b>${EXPORT_PRESETS[exportPreset].label}</b> · ${checked.length} coluna(s) ` +
        `na aba de detalhe · 5 abas no arquivo. ` +
        `Valores da nota e quantidades do item aparecem só na 1ª linha de cada ` +
        `produto/lote, para os totais não somarem em duplicidade.`;
    };
    document.querySelectorAll(".preset").forEach(b =>
      b.onclick = () => applyPreset(b.dataset.preset));
    document.querySelectorAll(".expCol").forEach(c =>
      c.onchange = () => {
        const checked = [...document.querySelectorAll(".expCol:checked")]
          .map(x => x.value);
        const match = Object.entries(EXPORT_PRESETS).find(([, pr]) =>
          pr.cols.length === checked.length &&
          pr.cols.every(x => checked.includes(x)));
        exportPreset = match ? match[0] : exportPreset;
        document.querySelectorAll(".preset").forEach(b =>
          b.classList.toggle("active", !!match && b.dataset.preset === match[0]));
        if (!match) $("expSummary").dataset.custom = "1";
        refreshExportSummary();
        if (!match) $("expSummary").innerHTML =
          `<b>Personalizado</b> · ${checked.length} coluna(s) na aba de detalhe · ` +
          `5 abas no arquivo, sem duplicar totais por lote.`;
      });
    document.querySelectorAll(".expGroup").forEach(g =>
      g.onchange = () => {
        document.querySelectorAll(`.expCol[data-group="${g.dataset.group}"]`)
          .forEach(c => c.checked = g.checked);
        document.querySelector(".expCol").dispatchEvent(new Event("change"));
      });
    applyPreset(exportPreset in EXPORT_PRESETS ? exportPreset : "conferencia");
  }
  $("expGo").onclick = async () => {
    const scope = $("expScope").value;
    const layout = isExcel ? "detail" : $("expLayout").value;
    const sortBy = $("expSort").value, dir = $("expDir").value;
    let list = scope === "filtered" ? filteredNotes() :
      scope === "area" ? notes.filter(n => n.area === area) : [...notes];
    list = sortNotes(list, sortBy, dir);
    if (!list.length) { toast("Nenhuma nota para exportar com essa escolha.", true); return; }
    const cols = isExcel
      ? [...document.querySelectorAll(".expCol:checked")].map(c => c.value)
      : EXPORT_COLUMNS.map(c => c[0]);
    if (isExcel && !cols.length) { toast("Escolha pelo menos uma coluna.", true); return; }
    const sortLabel = $("expSort").selectedOptions[0].textContent +
      " (" + (dir === "asc" ? "crescente" : "decrescente") + ")";
    $("expGo").disabled = true; $("expGo").textContent = "Gerando arquivo...";
    try {
      if (isExcel) await buildExcel(list, cols, {scope, sortLabel});
      else buildPDF(list, layout);
      closeModal();
      toast("Arquivo gerado. Confira a pasta de downloads.");
    } catch (e) {
      toast("Não consegui gerar: " + e.message, true);
      $("expGo").disabled = false;
      $("expGo").textContent = isExcel ? "Baixar Excel" : "Baixar PDF";
    }
  };
}
$("excelBtn").onclick = () => exportModal("excel");
$("pdfBtn").onclick = () => exportModal("pdf");

function detailRows(list) {
  const rows = [];
  for (const n of list)
    (n.items || []).forEach((i, itemIx) =>
      (i.lots && i.lots.length ? i.lots : [blankLot()]).forEach((l, lotIx) =>
        rows.push({note: n, item: i, lot: l, itemIx, lotIx,
          firstOfNote: itemIx === 0 && lotIx === 0, firstOfItem: lotIx === 0})));
  return rows;
}
function expiryStatusText(expiry) {
  if (!expiry) return "Sem validade informada";
  const d = expiryDays(expiry);
  if (d < 0) return `Vencido há ${-d} dia(s)`;
  if (d === 0) return "Vence hoje";
  if (d <= 90) return `Vence em ${d} dia(s)`;
  return "Válido";
}
function cellValue(col, n, i, l) {
  switch (col) {
    case "nf": return n.nf; case "serie": return n.serie; case "key": return n.key;
    case "issued": return n.issued; case "supplier": return n.supplier;
    case "supplierDoc": return formatDoc(n.supplierDoc);
    case "recipient": return n.recipient;
    case "recipientDoc": return formatDoc(n.recipientDoc);
    case "area": return n.area === "cooperativa" ? "Cooperativa" : "Compras Particulares";
    case "productCode": return i ? i.productCode : "";
    case "product": return i ? i.product : "";
    case "orderType": return i ? orderLabel(i.orderType) : "";
    case "orderNumber": return i ? orderNumbersText(i) : "";
    case "orderCount": return i ? itemOrderNumbers(i).length : "";
    case "qty": return i ? num(i.qty) : ""; case "unit": return i ? i.unit : "";
    case "received": return i ? num(i.received) : "";
    case "diff": return i ? num(i.received) - num(i.qty) : "";
    case "lot": return l ? l.lot : "";
    case "lotQty": return l && l.qty !== "" && l.qty != null ? num(l.qty) : "";
    case "manufactured": return l ? l.manufactured : "";
    case "expiry": return l ? l.expiry : "";
    case "expiryStatus": return l ? expiryStatusText(l.expiry) : "";
    case "receivedDate": return n.receivedDate;
    case "checkedBy": return n.checkedBy; case "authorized": return n.authorized;
    case "status": return noteStatus(n);
    case "unitPrice": return i ? num(i.unitPrice) : "";
    case "totalPrice": return i ? num(i.totalPrice) : "";
    case "totalValue": return num(n.totalValue);
    case "ncm": return i ? i.ncm : ""; case "cfop": return i ? i.cfop : "";
    case "stage": return noteStage(n).label;
    case "daysWaiting": return daysWaiting(n);
    case "dischargeReleasedAt": return n.dischargeReleasedAt;
    case "dischargeReleasedBy": return n.dischargeReleasedBy;
    case "authorizationRegisteredAt": return n.authorizationRegisteredAt;
    case "checkedAt": return n.checkedAt;
    case "entryBilledAt": return n.entryBilledAt;
    case "entryBilledBy": return n.entryBilledBy;
    case "notes": return [n.notes, i ? i.notes : ""].filter(Boolean).join(" | ");
    default: return "";
  }
}
const DATE_COLS = ["issued", "manufactured", "expiry", "receivedDate",
  "dischargeReleasedAt", "authorizationRegisteredAt", "checkedAt", "entryBilledAt"];
const MONEY_COLS = ["unitPrice", "totalPrice", "totalValue"];
const QTY_COLS = ["qty", "received", "diff", "lotQty"];
const TEXT_COLS = ["nf", "serie", "key", "orderNumber", "productCode",
  "ncm", "cfop", "supplierDoc", "recipientDoc", "lot"];
/* colunas que não podem repetir por lote (senão o total duplica) */
const ITEM_ONCE_COLS = ["qty", "received", "diff", "unitPrice", "totalPrice"];
const NOTE_ONCE_COLS = ["totalValue"];

const XL = {
  green: "FF20563D", greenDark: "FF17452F", gold: "FFF4B400",
  band: "FFF2F7F2", amberBg: "FFFFF2CF", amberTx: "FF7A5B00",
  redBg: "FFFFE9E9", redTx: "FFA22F2F", grayBg: "FFEEF0EE", grayTx: "FF5C6B61",
  okBg: "FFEDF4EF", okTx: "FF286044"
};
const xlFill = argb => ({type: "pattern", pattern: "solid", fgColor: {argb}});
const colLetter = ix => {  // 1 -> A
  let s = "";
  while (ix > 0) { const m = (ix - 1) % 26; s = String.fromCharCode(65 + m) + s; ix = (ix - m - 1) / 26; }
  return s;
};
function filtersDescription(scope) {
  if (scope !== "filtered") return scope === "area"
    ? "Sem filtros (todas as notas da área)" : "Sem filtros (todas as áreas)";
  const parts = [];
  const add = (label, id) => { const v = fval(id); if (v) parts.push(`${label}: ${v}`); };
  add("Pesquisa", "q"); add("Fornecedor", "supplierFilter");
  add("Destinatário", "memberFilter"); add("Produto", "productFilter");
  add("Pedido", "orderFilter"); add("Nº do pedido", "orderNumberFilter");
  add("Situação", "statusFilter"); add("Autorizado por", "authorizedFilter");
  if (fval("stageFilter"))
    parts.push("Etapa: " + (STAGE_LABELS[fval("stageFilter")] || fval("stageFilter")));
  if (quickConference) parts.push("Aguardando conferência");
  if (fval("from")) parts.push("Emissão de: " + dateBR(fval("from")));
  if (fval("to")) parts.push("Emissão até: " + dateBR(fval("to")));
  if (quickExpiry) parts.push("Validade próxima (≤ 90 dias)");
  return parts.length ? parts.join(" · ") : "Nenhum filtro ativo na tela";
}

/* Monta uma aba de dados com título, cabeçalho, filtros, congelamento,
   impressão, larguras limitadas, formatos e linha de totais SUBTOTAL. */
function addDataSheet(wb, {name, subtitle, columns, rows, totals = [],
    conditional = [], tabColor}) {
  const ws = wb.addWorksheet(name, tabColor ? {properties: {tabColor}} : undefined);
  const headRow = 3, firstData = 4, lastData = firstData + rows.length - 1;
  ws.mergeCells(1, 1, 1, Math.max(columns.length, 2));
  const t1 = ws.getCell(1, 1);
  t1.value = "COAP — Controle de Recebimentos · " + name;
  t1.font = {bold: true, size: 14, color: {argb: XL.greenDark}};
  ws.mergeCells(2, 1, 2, Math.max(columns.length, 2));
  const t2 = ws.getCell(2, 1);
  t2.value = subtitle;
  t2.font = {italic: true, size: 10, color: {argb: "FF6B7A6F"}};
  t2.alignment = {wrapText: true, vertical: "center"};
  ws.getRow(2).height = 28;

  const header = ws.getRow(headRow);
  columns.forEach((c, ix) => {
    const cell = header.getCell(ix + 1);
    cell.value = c.label;
    cell.font = {bold: true, color: {argb: "FFFFFFFF"}};
    cell.fill = xlFill(XL.green);
    cell.alignment = {horizontal: "center", vertical: "middle", wrapText: true};
    cell.border = {bottom: {style: "medium", color: {argb: XL.gold}}};
  });
  header.height = 32;

  rows.forEach((values, r) => {
    const row = ws.addRow(values);
    row.alignment = {vertical: "center", wrapText: true};
    if (r % 2 === 1) row.eachCell(cell => cell.fill = xlFill(XL.band));
    columns.forEach((c, ix) => {
      const cell = row.getCell(ix + 1);
      if (c.type === "date" && cell.value instanceof Date)
        cell.numFmt = /ReleasedAt|BilledAt|RegisteredAt|checkedAt/.test(c.key)
          ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy";
      if (c.type === "money") cell.numFmt = '"R$" #,##0.00';
      if (c.type === "qty") cell.numFmt = '#,##0.000';
      if (c.type === "int") cell.numFmt = '#,##0';
      if (c.type === "text") cell.numFmt = "@";
      if (c.align) cell.alignment = {...row.alignment, horizontal: c.align};
    });
  });

  if (rows.length && totals.length) {
    const totalRow = ws.addRow(columns.map(() => null));
    totalRow.getCell(1).value = "TOTAL (sem duplicar)";
    totalRow.eachCell(cell => {
      cell.fill = xlFill("FFE6EFE7");
      cell.font = {bold: true, color: {argb: XL.greenDark}};
      cell.border = {top: {style: "medium", color: {argb: XL.green}}};
    });
    for (const key of totals) {
      const ix = columns.findIndex(c => c.key === key);
      if (ix < 0) continue;
      const letter = colLetter(ix + 1);
      const cell = totalRow.getCell(ix + 1);
      cell.value = {formula: `SUBTOTAL(109,${letter}${firstData}:${letter}${lastData})`};
      cell.numFmt = columns[ix].type === "money" ? '"R$" #,##0.00' : '#,##0.000';
    }
  }

  columns.forEach((c, ix) => {
    let max = c.label.length;
    for (const values of rows) {
      const v = values[ix];
      const text = v instanceof Date ? "00/00/0000"
        : (v && typeof v === "object") ? "000000" : String(v ?? "");
      for (const line of text.split("\n")) max = Math.max(max, line.length);
    }
    ws.getColumn(ix + 1).width =
      c.width || Math.min(Math.max(max + 2, 11), 42);
  });
  if (rows.length) ws.autoFilter = {from: {row: headRow, column: 1},
    to: {row: lastData, column: columns.length}};
  ws.views = [{state: "frozen", xSplit: 0, ySplit: headRow}];
  ws.pageSetup = {orientation: "landscape", paperSize: 9,
    fitToPage: true, fitToWidth: 1, fitToHeight: 0};
  ws.printTitleRows = "1:3";
  ws.headerFooter.oddHeader = "&C&10COAP — Controle de Recebimentos";
  ws.headerFooter.oddFooter = "&C&9Página &P de &N · Gerado em &D";

  if (rows.length) for (const rule of conditional) {
    const ix = columns.findIndex(c => c.key === rule.key);
    if (ix < 0) continue;
    const letter = colLetter(ix + 1);
    const range = `${letter}${firstData}:${letter}${lastData}`;
    const formulas = rule.formulas.map(f => f.replaceAll("{cell}", `${letter}${firstData}`));
    ws.addConditionalFormatting({ref: range, rules: [{
      type: "expression", priority: rule.priority || 1, formulae: formulas,
      style: {fill: xlFill(rule.bg),
        font: {bold: true, color: {argb: rule.tx}}}
    }]});
  }
  return ws;
}
const statusConditional = key => [
  {key, priority: 1, bg: XL.redBg, tx: XL.redTx,
   formulas: ['OR(ISNUMBER(SEARCH("divergência",{cell})),ISNUMBER(SEARCH("Cancelado",{cell})))']},
  {key, priority: 2, bg: XL.amberBg, tx: XL.amberTx,
   formulas: ['OR(ISNUMBER(SEARCH("parcial",{cell})),ISNUMBER(SEARCH("Aguardando",{cell})))']},
  {key, priority: 3, bg: XL.okBg, tx: XL.okTx,
   formulas: ['ISNUMBER(SEARCH("completo",{cell}))']}
];
const orderConditional = key => [
  {key, priority: 4, bg: XL.grayBg, tx: XL.grayTx,
   formulas: ['ISNUMBER(SEARCH("Sem pedido",{cell}))']},
  {key, priority: 5, bg: XL.amberBg, tx: XL.amberTx,
   formulas: ['ISNUMBER(SEARCH("parcial",{cell}))']},
  {key, priority: 6, bg: XL.okBg, tx: XL.okTx,
   formulas: ['ISNUMBER(SEARCH("completo",{cell}))']}
];
const expiryConditional = key => [
  {key, priority: 7, bg: XL.redBg, tx: XL.redTx,
   formulas: ['AND({cell}<>"",{cell}<TODAY())']},
  {key, priority: 8, bg: XL.amberBg, tx: XL.amberTx,
   formulas: ['AND({cell}<>"",{cell}<=TODAY()+90)']}
];

function buildExcelWorkbook(list, cols, opts = {}) {
  if (!window.ExcelJS) throw new Error("a biblioteca do Excel não carregou. Verifique a internet.");
  list = list.map(n => normalizeNoteOrders(JSON.parse(JSON.stringify(n))));
  const wb = new ExcelJS.Workbook();
  wb.creator = "COAP — Controle de Recebimentos";
  wb.created = new Date();
  const labels = Object.fromEntries(EXPORT_COLUMNS.map(c => [c[0], c[1]]));
  const scope = opts.scope || "filtered";
  const areaName = scope === "all" ? "Todas as áreas"
    : area === "cooperativa" ? "Recebimentos da Cooperativa" : "Compras Particulares";
  const presetLabel = (EXPORT_PRESETS[exportPreset] || {}).label || "Personalizado";
  const subtitle = `${areaName} · ${list.length} nota(s) · modelo ${presetLabel} · ` +
    `gerado em ${new Date().toLocaleString("pt-BR")}`;
  const colType = key => DATE_COLS.includes(key) ? "date"
    : MONEY_COLS.includes(key) ? "money"
    : QTY_COLS.includes(key) ? "qty"
    : key === "orderCount" ? "int"
    : TEXT_COLS.includes(key) ? "text" : undefined;
  const toCell = (key, v) => DATE_COLS.includes(key) && v
    ? new Date(String(v).length > 10 ? v : String(v).slice(0, 10) + "T00:00:00")
    : (v === "" ? null : v);

  /* Resumo é criada primeiro (1ª aba) e preenchida no fim */
  const ws0 = wb.addWorksheet("Resumo", {properties: {tabColor: XL.gold}});

  /* ---------- aba Notas (1 linha por NF) ---------- */
  const noteColsWanted = cols.filter(c =>
    ["nf","serie","key","issued","supplier","supplierDoc","recipient",
     "recipientDoc","area","status","receivedDate","checkedBy","authorized",
     "totalValue","notes"].includes(c));
  const stageKeys = cols.filter(c => ["stage","daysWaiting",
    "dischargeReleasedAt","dischargeReleasedBy","authorizationRegisteredAt",
    "checkedAt","entryBilledAt","entryBilledBy"].includes(c));
  const noteKeys = [...new Set([...(noteColsWanted.length ? noteColsWanted
    : ["nf","issued","supplier","recipient","status","totalValue"]),
    "stage", ...stageKeys, "itemCount", "allOrders", "orderTypes"])];
  const noteLabels = {...labels, itemCount: "Nº de produtos",
    allOrders: "Pedidos da nota (todos)", orderTypes: "Tipos de pedido"};
  const noteRows = list.map(n => noteKeys.map(key => {
    if (key === "itemCount") return (n.items || []).length;
    if (key === "allOrders") return [...new Set((n.items || [])
      .flatMap(i => itemOrderNumbers(i)))].join(", ") || "Sem pedido";
    if (key === "orderTypes") return [...new Set((n.items || [])
      .map(i => orderLabel(i.orderType)))].join(" · ");
    return toCell(key, cellValue(key, n, null, null));
  }));
  addDataSheet(wb, {name: "Notas", subtitle, tabColor: XL.green,
    columns: noteKeys.map(key => ({key, label: noteLabels[key],
      type: key === "itemCount" ? "int" : colType(key)})),
    rows: noteRows, totals: ["totalValue"],
    conditional: [...statusConditional("status"), ...orderConditional("orderTypes"),
      ...statusConditional("stage")]});

  /* ---------- aba Produtos e Lotes (detalhe sem duplicar) ---------- */
  const detail = detailRows(list);
  const detailKeys = [...cols, "countsInTotals"];
  const detailRowsValues = detail.map(({note: n, item: i, lot: l,
      firstOfNote, firstOfItem}) => detailKeys.map(key => {
    if (key === "countsInTotals") return firstOfItem ? "Sim" : "Não (lote extra)";
    if (NOTE_ONCE_COLS.includes(key) && !firstOfNote) return null;
    if (ITEM_ONCE_COLS.includes(key) && !firstOfItem) return null;
    return toCell(key, cellValue(key, n, i, l));
  }));
  addDataSheet(wb, {name: "Produtos e Lotes", tabColor: XL.gold,
    subtitle: subtitle + " · Valor da nota e quantidades do item só na 1ª linha " +
      "de cada produto/lote (coluna final indica), para não duplicar os totais.",
    columns: detailKeys.map(key => ({key,
      label: key === "countsInTotals" ? "Conta nos totais?" : labels[key],
      type: colType(key)})),
    rows: detailRowsValues,
    totals: ["qty", "received", "lotQty", "totalPrice", "totalValue"],
    conditional: [...statusConditional("status"), ...statusConditional("stage"),
      ...orderConditional("orderType"), ...expiryConditional("expiry")]});

  /* ---------- aba Pedidos (1 linha por nº de pedido × produto) ---------- */
  const pedidoRows = [];
  for (const n of list) for (const i of (n.items || [])) {
    const nums = itemOrderNumbers(i);
    const listNums = nums.length ? nums : [""];
    listNums.forEach((numPed, ix) => pedidoRows.push({
      sortKey: numPed || "￿", values: [
        numPed || "(sem pedido)", orderLabel(i.orderType), n.nf, n.serie,
        toCell("issued", n.issued), n.supplier, n.recipient, i.product,
        i.productCode, ix === 0 ? num(i.qty) : null, i.unit,
        ix === 0 ? num(i.received) : null,
        ix === 0 ? num(i.totalPrice) : null,
        noteStatus(n), toCell("receivedDate", n.receivedDate), n.authorized,
        ix === 0 ? "Sim" : "Não (outro pedido do mesmo produto)"]}));
  }
  pedidoRows.sort((a, b) => a.sortKey.localeCompare(b.sortKey, "pt-BR",
    {numeric: true}));
  addDataSheet(wb, {name: "Pedidos", tabColor: XL.greenDark,
    subtitle: subtitle + " · 1 linha por número de pedido e produto. Quando um " +
      "produto tem vários pedidos, quantidade e valor contam só na 1ª linha dele.",
    columns: [
      {key: "orderNumber", label: "Nº do pedido", type: "text"},
      {key: "orderType", label: "Tipo de pedido"},
      {key: "nf", label: "NF", type: "text"}, {key: "serie", label: "Série", type: "text"},
      {key: "issued", label: "Emissão", type: "date"},
      {key: "supplier", label: "Fornecedor"}, {key: "recipient", label: "Destinatário / Cooperado"},
      {key: "product", label: "Produto"}, {key: "productCode", label: "Código", type: "text"},
      {key: "qty", label: "Qtd. NF", type: "qty"}, {key: "unit", label: "Unidade"},
      {key: "received", label: "Qtd. recebida", type: "qty"},
      {key: "totalPrice", label: "Valor total item", type: "money"},
      {key: "status", label: "Situação"},
      {key: "receivedDate", label: "Data recebimento", type: "date"},
      {key: "authorized", label: "Autorizado por"},
      {key: "countsInTotals", label: "Conta nos totais?"}],
    rows: pedidoRows.map(r => r.values),
    totals: ["qty", "received", "totalPrice"],
    conditional: [...orderConditional("orderType"), ...statusConditional("status")]});

  /* ---------- aba Pendências e Validades ---------- */
  const pendRows = [];
  const pend = (motivo, n, i, l) => pendRows.push([
    motivo, noteStage(n).label, daysWaiting(n), n.nf, n.supplier,
    i ? i.product : "",
    i ? (orderNumbersText(i) || "Sem pedido") : "",
    n.authorized || "",
    n.dischargeReleasedAt ? toCell("dischargeReleasedAt", n.dischargeReleasedAt) : null,
    n.entryBilledAt ? toCell("entryBilledAt", n.entryBilledAt) : null,
    n.checkedBy || "Aguardando conferência",
    l ? l.lot : "", l && l.expiry ? toCell("expiry", l.expiry) : null,
    l && l.expiry ? expiryDays(l.expiry) : null,
    noteStatus(n)]);
  for (const n of list) {
    const st = noteStage(n);
    if (st.key === "aguardando-autorizacao")
      pend("1 · Sem pedido — aguardando autorização", n, null, null);
    else if (st.key === "pronta-descarga")
      pend("2 · Pronta p/ liberar descarga", n, null, null);
    else if (st.key === "aguardando-pedido")
      pend("3 · Descarga liberada — aguardando pedido p/ faturar", n, null, null);
    else if (st.key === "pronta-faturamento")
      pend("4 · Pronta p/ faturamento de entrada", n, null, null);
    else if (st.key === "divergencia")
      pend("Com divergência", n, null, null);
    if (!n.checkedBy && n.status !== "Cancelado")
      pend("Aguardando conferência (outra pessoa)", n, null, null);
    for (const i of (n.items || []))
      for (const l of (i.lots || [])) {
        if (!l.expiry) continue;
        const d = expiryDays(l.expiry);
        if (d < 0) pend("Lote vencido", n, i, l);
        else if (d <= 90) pend("Lote vencendo em até 90 dias", n, i, l);
      }
  }
  pendRows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  addDataSheet(wb, {name: "Pendências e Validades", tabColor: "FFB93838",
    subtitle: subtitle + " · Organizada pelas etapas do fluxo: autorização, " +
      "descarga, pedido, faturamento, conferência e validades.",
    columns: [
      {key: "motivo", label: "Motivo / etapa"}, {key: "stage", label: "Etapa atual"},
      {key: "daysWaiting", label: "Dias aguardando", type: "int"},
      {key: "nf", label: "NF", type: "text"},
      {key: "supplier", label: "Fornecedor"}, {key: "product", label: "Produto"},
      {key: "orderNumber", label: "Nº(s) do pedido", type: "text"},
      {key: "authorized", label: "Autorizado por"},
      {key: "dischargeReleasedAt", label: "Descarga liberada em", type: "date"},
      {key: "entryBilledAt", label: "Entrada faturada em", type: "date"},
      {key: "checkedBy", label: "Conferência"},
      {key: "lot", label: "Lote", type: "text"},
      {key: "expiry", label: "Validade", type: "date"},
      {key: "days", label: "Dias p/ vencer", type: "int"},
      {key: "status", label: "Situação do recebimento"}],
    rows: pendRows,
    conditional: [
      {key: "motivo", priority: 1, bg: XL.redBg, tx: XL.redTx,
       formulas: ['OR(ISNUMBER(SEARCH("vencido",{cell})),ISNUMBER(SEARCH("divergência",{cell})))']},
      {key: "motivo", priority: 2, bg: XL.amberBg, tx: XL.amberTx,
       formulas: ['OR(ISNUMBER(SEARCH("vencendo",{cell})),ISNUMBER(SEARCH("aguardando",{cell})),ISNUMBER(SEARCH("Pronta",{cell})))']},
      {key: "motivo", priority: 3, bg: XL.grayBg, tx: XL.grayTx,
       formulas: ['ISNUMBER(SEARCH("sem pedido",{cell}))']},
      ...expiryConditional("expiry"), ...statusConditional("status")].map((r, ix) =>
        ({...r, priority: ix + 1}))});

  /* ---------- aba Resumo (primeira) ---------- */
  ws0.columns = [{width: 44}, {width: 30}, {width: 22}];
  const title = ws0.addRow(["COAP — CONTROLE DE RECEBIMENTOS"]);
  title.font = {bold: true, size: 15, color: {argb: XL.greenDark}};
  ws0.mergeCells("A1:C1");
  const sub = ws0.addRow([subtitle]);
  sub.font = {italic: true, size: 10, color: {argb: "FF6B7A6F"}};
  sub.alignment = {wrapText: true};
  ws0.mergeCells("A2:C2"); ws0.getRow(2).height = 30;
  const allItems = list.flatMap(n => n.items || []);
  const allLots = allItems.flatMap(i => i.lots || []);
  const byStatus = {}, byOrder = {completo: 0, parcial: 0, sem: 0};
  for (const n of list) {
    const st = noteStatus(n);
    byStatus[st] = byStatus[st] || {n: 0, v: 0};
    byStatus[st].n++; byStatus[st].v += num(n.totalValue);
  }
  for (const i of allItems) byOrder[i.orderType in byOrder ? i.orderType : "sem"]++;
  const distinctOrders = new Set(allItems.flatMap(i =>
    itemOrderNumbers(i).map(x => x.toLowerCase())));
  const byUnit = {};
  for (const i of allItems)
    byUnit[i.unit || "UN"] = (byUnit[i.unit || "UN"] || 0) + num(i.received);
  const section = t => {
    const row = ws0.addRow([t]);
    row.font = {bold: true, size: 12, color: {argb: "FFFFFFFF"}};
    row.eachCell(cell => cell.fill = xlFill(XL.green));
    ws0.mergeCells(row.number, 1, row.number, 3);
  };
  const kv = (a, b, fmt) => {
    const row = ws0.addRow([a, b]);
    row.getCell(1).font = {bold: true, color: {argb: XL.green}};
    row.getCell(1).alignment = {wrapText: true};
    row.getCell(2).alignment = {wrapText: true};
    if (fmt) row.getCell(2).numFmt = fmt;
    return row;
  };
  section("Identificação");
  kv("Área / escopo", areaName);
  kv("Modelo de planilha", presetLabel);
  kv("Filtros aplicados", filtersDescription(scope));
  kv("Ordenação", opts.sortLabel || "Data de emissão");
  kv("Gerado em", new Date().toLocaleString("pt-BR"));
  section("Indicadores");
  kv("Notas fiscais", list.length, '#,##0');
  kv("Produtos", allItems.length, '#,##0');
  kv("Lotes", allLots.filter(l => l.lot || l.expiry).length, '#,##0');
  kv("Valor total das notas", list.reduce((s, n) => s + num(n.totalValue), 0),
    '"R$" #,##0.00');
  kv("Pedidos distintos informados", distinctOrders.size, '#,##0');
  kv("Produtos sem pedido", byOrder.sem, '#,##0');
  kv("Lotes vencidos", allLots.filter(l => l.expiry && expiryDays(l.expiry) < 0).length, '#,##0');
  kv("Lotes vencendo em até 90 dias",
    allLots.filter(l => l.expiry && expiryDays(l.expiry) >= 0 &&
      expiryDays(l.expiry) <= 90).length, '#,##0');
  section("Notas por etapa do fluxo");
  for (const [key, label] of Object.entries(STAGE_LABELS)) {
    const c = list.filter(n => noteStage(n).key === key).length;
    if (c) kv(label, c, '#,##0');
  }
  kv("Aguardando conferência",
    list.filter(n => !n.checkedBy && n.status !== "Cancelado").length, '#,##0');
  section("Notas por situação do recebimento (quantidade · valor)");
  for (const [st, v] of Object.entries(byStatus)) {
    const row = kv(st, v.n, '#,##0');
    row.getCell(3).value = v.v;
    row.getCell(3).numFmt = '"R$" #,##0.00';
  }
  section("Produtos por tipo de pedido");
  kv("Pedido completo", byOrder.completo, '#,##0');
  kv("Pedido parcial", byOrder.parcial, '#,##0');
  kv("Sem pedido", byOrder.sem, '#,##0');
  section("Quantidade recebida por unidade");
  for (const [u, v] of Object.entries(byUnit)) kv(u, v, '#,##0.000');
  section("Como ler este arquivo");
  kv("Notas", "1 linha por NF, com todos os pedidos da nota.");
  kv("Produtos e Lotes", "Detalhe por produto/lote; valor da nota e quantidades " +
    "do item só na 1ª linha de cada grupo, para não duplicar os totais.");
  kv("Pedidos", "1 linha por número de pedido e produto; produto com vários " +
    "pedidos conta quantidade/valor só na 1ª linha dele.");
  kv("Pendências e Validades", "O que precisa de ação: recebimento pendente, " +
    "divergência, sem pedido, lote vencido ou vencendo.");
  ws0.pageSetup = {orientation: "portrait", paperSize: 9,
    fitToPage: true, fitToWidth: 1, fitToHeight: 0};
  ws0.printTitleRows = "1:2";
  ws0.headerFooter.oddFooter = "&C&9Página &P de &N · Gerado em &D";
  return wb;
}

async function buildExcel(list, cols, opts = {}) {
  const wb = buildExcelWorkbook(list, cols, opts);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer],
    {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const scopeName = opts.scope === "all" ? "todas-as-areas" : area;
  a.download = `COAP-${scopeName}-${exportPreset}-${todayISO()}.xlsx`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function buildPDF(list, layout) {
  if (!window.jspdf) throw new Error("a biblioteca do PDF não carregou. Verifique a internet.");
  const {jsPDF} = window.jspdf;
  const doc = new jsPDF({orientation: "landscape", unit: "mm", format: "a4"});
  doc.setFontSize(16); doc.setTextColor(23, 69, 47);
  doc.text("COAP - Controle de Recebimentos", 14, 15);
  doc.setFontSize(10); doc.setTextColor(90);
  doc.text((area === "cooperativa" ? "Recebimentos da Cooperativa" : "Compras Particulares") +
    ` · ${list.length} nota(s) · emitido em ${new Date().toLocaleDateString("pt-BR")}`, 14, 22);
  let head, body;
  if (layout === "grouped") {
    head = [["NF", "Emissão", "Fornecedor", "Destinatário", "Produtos", "Valor", "Etapa", "Autorizado"]];
    body = list.map(n => [n.nf, dateBR(n.issued), n.supplier, n.recipient,
      n.items.map(i => `${i.product} (${fmt(i.qty)} ${i.unit}` +
        `${i.orderType !== "sem" ? ", pedido(s) " + orderNumbersText(i) : ", sem pedido"})`).join("\n"),
      money(n.totalValue), noteStage(n).label, n.authorized]);
  } else {
    head = [["NF", "Emissão", "Fornecedor", "Produto", "Pedido", "Qtd. NF", "Recebido",
      "Lote", "Validade", "Etapa", "Autorizado"]];
    body = detailRows(list).map(({note: n, item: i, lot: l}) =>
      [n.nf, dateBR(n.issued), n.supplier, i.product,
       i.orderType === "sem" ? "Sem pedido" : `${orderLabel(i.orderType)} nº ${orderNumbersText(i)}`,
       `${fmt(i.qty)} ${i.unit}`, fmt(i.received), l.lot, dateBR(l.expiry),
       noteStage(n).label, n.authorized]);
  }
  doc.autoTable({startY: 27, head, body,
    styles: {fontSize: 7.5, cellPadding: 2, overflow: "linebreak"},
    headStyles: {fillColor: [32, 86, 61]}, alternateRowStyles: {fillColor: [242, 247, 242]},
    margin: {left: 10, right: 10}});
  doc.save(`COAP-${area}-${todayISO()}.pdf`);
}

/* ---------------- início ---------------- */
(async function init() {
  $("loginMode").textContent = CLOUD
    ? "Nuvem ativa: entre de qualquer computador com seu e-mail e senha."
    : "Modo local: os dados ficam neste navegador. Ative a nuvem no config.js para acessar de qualquer PC.";
  resetUserForm();
  const user = await restoreSession();
  if (user) await enterApp(user);
  else $("loginScreen").classList.remove("hidden");
})();

/* Superfície mínima para testes automatizados da lógica */
window.__coap = {normalizeOrderNumbers, itemOrderNumbers, orderNumbersText,
  syncItemOrders, normalizeNoteOrders, noteStage, parseNFeXML, buildExcelWorkbook,
  EXPORT_PRESETS, EXPORT_COLUMNS};
