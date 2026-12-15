/* COAP — Controle de Recebimentos v2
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
    orderType: "sem", orderNumber: "", orderItem: "", notes: "", lots: [blankLot()]};
}
function blankNote() {
  return {id: uid(), area, nf: "", serie: "", key: "", issued: todayISO(),
    supplier: "", supplierDoc: "", supplierIE: "", supplierAddress: "",
    recipient: "", recipientDoc: "", recipientIE: "", recipientAddress: "",
    operation: "", totalValue: 0, productsValue: 0, discount: 0, freight: 0,
    carrier: "", volumes: "", protocol: "", authorizedAt: "", purchaseOrder: "",
    receivedDate: "", checkedBy: "", authorized: "", status: "Aguardando recebimento",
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
    notes = (n.data || []).map(r => r.data);
    peopleRows = p.data || [];
    people = peopleRows.map(r => r.name);
  } else {
    notes = JSON.parse(localStorage.getItem(LS.notes) || "null");
    if (!notes) { notes = migrateOld(); }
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
    notice.innerHTML = "☁️ <b>Modo nuvem ativo:</b> os dados são os mesmos em qualquer computador, para todas as pessoas cadastradas.";
  } else {
    notice.className = "notice";
    notice.innerHTML = "💻 <b>Modo local:</b> login e dados estão só neste navegador/computador. " +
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
    const orderNumber = childText(prod, "xPed") || note.purchaseOrder || "";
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
      orderNumber, orderItem: childText(prod, "nItemPed"),
      orderType: orderNumber ? "completo" : "sem",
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
    ...(n.items || []).flatMap(i => [i.product, i.productCode, i.orderNumber,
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
      case "orderNumber": return ((n.items.find(i => i.orderNumber) || {}).orderNumber || "");
      case "totalValue": return num(n.totalValue);
      default: return n.issued || "";
    }
  };
  return [...list].sort((a, b) => {
    const ka = keyOf(a), kb = keyOf(b);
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
    (!ordNum || (n.items || []).some(i => (i.orderNumber || "").toLowerCase().includes(ordNum))) &&
    (!from || !n.issued || n.issued >= from) &&
    (!to || !n.issued || n.issued <= to));
  return sortNotes(list, fval("sortBy"), fval("sortDir"));
}
function expiryClass(expiry) {
  if (!expiry) return "";
  const days = (new Date(expiry + "T00:00:00") - new Date(todayISO() + "T00:00:00")) / 86400000;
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
  if (i.orderType === "completo")
    return `<span class="pill">Pedido completo${i.orderNumber ? " nº " + esc(i.orderNumber) : ""}</span>`;
  if (i.orderType === "parcial")
    return `<span class="pill gold">Pedido parcial${i.orderNumber ? " nº " + esc(i.orderNumber) : ""}</span>`;
  return `<span class="pill gray">Sem pedido</span>`;
}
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
  const pending = all.filter(n => ["Aguardando recebimento", "Recebimento parcial"].includes(noteStatus(n))).length;
  const done = all.filter(n => noteStatus(n) === "Recebimento completo").length;
  const div = all.filter(n => noteStatus(n) === "Com divergência").length;
  $("metrics").innerHTML = [
    ["Notas fiscais", all.length, ""], ["Produtos nas notas", itemCount, "gold"],
    ["Pendentes / parciais", pending, "gold"], ["Concluídas", done, ""],
  ].map(([label, v, cls]) =>
    `<div class="metric ${cls}"><small>${label}</small><strong>${v}</strong></div>`).join("") +
    (div ? `<div class="metric red"><small>Com divergência</small><strong>${div}</strong></div>` : "");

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
            ${statusPill(noteStatus(n))}
            <span class="pill gray">${n.items.length} produto(s)</span></div>
          <div class="note-sub"><b>${esc(n.supplier || "Fornecedor não informado")}</b>
            → ${esc(n.recipient || "Destinatário não informado")}</div>
          ${n.key ? `<div class="note-key">Chave: <code>${esc(n.key)}</code></div>` : ""}
        </div>
        <div class="note-meta">
          <div><span>Emissão</span>${dateBR(n.issued) || "—"}</div>
          <div><span>Valor</span>${money(n.totalValue)}</div>
          <div><span>Recebimento</span>${dateBR(n.receivedDate) || "—"}</div>
          <div><span>Autorizado por</span>${esc(n.authorized || "—")}</div>
        </div>
        <div class="note-actions">
          <button class="smallbtn" onclick="toggleNote('${n.id}')">${open ? "▲ Ocultar produtos" : "▼ Ver produtos"}</button>
          ${n.key ? `<button class="smallbtn" onclick="copyKey('${n.id}')">📋 Copiar chave</button>
          <button class="smallbtn" onclick="openMeuDanfe('${n.id}')">🧾 Meu DANFE</button>` : ""}
          ${canEdit() ? `<button class="smallbtn" onclick="editNote('${n.id}')">✏️ Editar</button>
          <button class="smallbtn dangertext" onclick="deleteNote('${n.id}')">🗑 Excluir</button>` : ""}
        </div>
      </div>
      ${open ? `<div class="note-items">
        <div class="muted" style="margin-top:8px">Quantidades da nota: ${totalQty}
          ${n.carrier ? " · Transportadora: " + esc(n.carrier) : ""}
          ${n.volumes ? " · Volumes: " + esc(n.volumes) : ""}
          ${n.checkedBy ? " · Conferido por: " + esc(n.checkedBy) : ""}</div>
        ${n.items.map(i => `<div class="item-row">
          <div class="item-title">${esc(i.product || "Produto sem nome")} ${orderPill(i)}</div>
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
 "orderFilter","orderNumberFilter","from","to","sortBy","sortDir"]
  .forEach(id => $(id).addEventListener("input", render));
$("clearFilters").onclick = () => {
  ["q","supplierFilter","memberFilter","productFilter","authorizedFilter","statusFilter",
   "orderFilter","orderNumberFilter","from","to"].forEach(id => $(id).value = "");
  $("sortBy").value = "issued"; $("sortDir").value = "desc";
  render();
};

/* ---------------- editor da nota (importação, nova e edição) ----------------
   A importação NUNCA salva direto: abre esta tela de conferência,
   a pessoa preenche recebimento/pedido/autorizador e só então salva. */
let editing = null;      // nota sendo editada/conferida (cópia)
let editingMode = "";    // "import" | "new" | "edit"
const NOTE_FIELDS = ["nf","serie","key","issued","supplier","supplierDoc","recipient",
  "recipientDoc","operation","totalValue","receivedDate","checkedBy","authorized","status","notes"];

function fieldHTML(label, id, value, opts = {}) {
  return `<div class="field" ${opts.style ? `style="${opts.style}"` : ""}>
    <label>${label}</label>
    <input id="${id}" value="${esc(value ?? "")}" ${opts.type ? `type="${opts.type}"` : ""}
      ${opts.step ? `step="${opts.step}"` : ""} ${opts.min != null ? `min="${opts.min}"` : ""}
      ${opts.maxlength ? `maxlength="${opts.maxlength}"` : ""}
      ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ""}
      ${opts.list ? `list="${opts.list}"` : ""}></div>`;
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
      ${fieldHTML("Nº do pedido", `it_orderNumber_${idx}`, item.orderNumber,
        {placeholder: item.orderType === "sem" ? "Sem pedido" : "Ex.: 12345"})}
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
    return {...old, product: get("product"), productCode: get("productCode"),
      orderType: get("orderType") || "sem",
      orderNumber: get("orderType") === "sem" ? "" : get("orderNumber"),
      qty: num(get("qty")), unit: get("unit") || "UN", received: num(get("received")),
      unitPrice: num(get("unitPrice")), totalPrice: num(get("totalPrice")),
      ncm: get("ncm"), cfop: get("cfop"), notes: get("notes"),
      lots: lots.length ? lots : [blankLot()]};
  });
  return n;
}
function refreshEditorItems() {
  const collected = collectEditor();
  if (collected) editing = collected;
  $("itemsEditor").innerHTML = editing.items.map((it, i) => itemEditorHTML(it, i)).join("");
  editing.items.forEach((_, i) => toggleOrderNumber(i));
}
window.toggleOrderNumber = idx => {
  const type = $(`it_orderType_${idx}`), number = $(`it_orderNumber_${idx}`);
  if (!type || !number) return;
  number.disabled = type.value === "sem";
  number.placeholder = type.value === "sem" ? "Sem pedido" : "Ex.: 12345";
  if (type.value === "sem") number.value = "";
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

function openNoteEditor(note, mode) {
  editing = JSON.parse(JSON.stringify(note));
  editingMode = mode;
  const duplicate = editing.key && notes.some(n => n.key === editing.key && n.id !== editing.id);
  const titles = {import: "Conferir nota importada antes de salvar",
    new: "Nova nota fiscal", edit: `Editar NF ${editing.nf || ""}`};
  const queueInfo = mode === "import" && importQueue.length
    ? `<div class="infobox">📥 Nota ${importQueue.done + 1} de ${importQueue.total} do lote de XMLs. Confira, preencha o recebimento e o pedido de cada produto, e clique em <b>Salvar nota</b>. Nada é gravado antes disso.</div>` : "";
  openModal(titles[mode], `
    ${queueInfo}
    ${duplicate ? `<div class="warnbox">⚠️ Já existe uma nota salva com esta <b>chave de acesso</b>. Se salvar, ela será atualizada com os dados desta tela (não duplica).</div>` : ""}
    <div class="section-title">Dados da nota</div>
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
    <div class="section-title">Recebimento</div>
    <div class="formgrid">
      ${fieldHTML("Data efetiva de recebimento", "nf_receivedDate", editing.receivedDate, {type: "date"})}
      ${fieldHTML("Conferido por", "nf_checkedBy", editing.checkedBy)}
      ${fieldHTML("Autorizado por", "nf_authorized", editing.authorized,
        {list: "authorizedNamesList", placeholder: "Escolha ou digite o nome"})}
      <datalist id="authorizedNamesList">${people.map(p => `<option value="${esc(p)}">`).join("")}</datalist>
      <div class="field"><label>Situação</label><select id="nf_status">
        ${["Aguardando recebimento","Recebimento parcial","Recebimento completo","Com divergência","Cancelado"]
          .map(s => `<option ${editing.status === s ? "selected" : ""}>${s}</option>`).join("")}
      </select></div>
    </div>
    <div class="section-title">Produtos da nota (${editing.items.length}) — pedido é por produto</div>
    <p class="muted" style="margin-top:-4px">Cada defensivo pode ter <b>pedido completo</b>, <b>pedido parcial</b> (informe o nº) ou <b>sem pedido</b>, mesmo dentro da mesma NF.</p>
    <div id="itemsEditor">${editing.items.map((it, i) => itemEditorHTML(it, i)).join("")}</div>
    <button type="button" class="btn secondary small" onclick="addItemEditor()">+ Adicionar produto</button>
    <div class="field" style="margin-top:16px"><label>Observações / informações complementares</label>
      <textarea id="nf_notes">${esc(editing.notes || "")}</textarea></div>
    <div class="modal-actions">
      ${mode === "import" && importQueue.length > 1
        ? `<button class="btn secondary" id="skipImportBtn">Pular esta nota</button>` : ""}
      <button class="btn secondary" id="cancelEditorBtn">${mode === "import" ? "Cancelar importação" : "Cancelar"}</button>
      <button class="btn" id="saveEditorBtn">${mode === "import" ? "✓ Salvar nota" : "Salvar"}</button>
    </div>`, {wide: true, noFocus: true,
      onClose: () => { editing = null; if (mode === "import") importQueue = []; }});
  editing.items.forEach((_, i) => toggleOrderNumber(i));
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
  const missingOrder = n.items.find(i => i.orderType !== "sem" && !i.orderNumber);
  if (missingOrder) {
    toast(`Informe o nº do pedido de "${missingOrder.product}" ou marque "Sem pedido".`, true);
    return;
  }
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
    ? "☁️ Usuários cadastrados aqui conseguem entrar de <b>qualquer computador</b> e veem as mesmas notas. Informe a senha inicial para a pessoa e peça para ela trocar no primeiro acesso."
    : "💻 Modo local: estes usuários só existem <b>neste navegador</b>. Para cada pessoa entrar do seu próprio computador com os mesmos dados, ative a nuvem (veja o README.md).";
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
    {exportedAt: new Date().toISOString(), notes, people}, null, 2)],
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
const EXPORT_COLUMNS = [
  ["nf", "NF"], ["serie", "Série"], ["key", "Chave de acesso"], ["issued", "Emissão"],
  ["supplier", "Fornecedor"], ["supplierDoc", "CNPJ fornecedor"],
  ["recipient", "Destinatário / Cooperado"], ["recipientDoc", "CPF/CNPJ destinatário"],
  ["productCode", "Código"], ["product", "Produto"],
  ["orderType", "Pedido"], ["orderNumber", "Nº do pedido"],
  ["qty", "Qtd. NF"], ["unit", "Unidade"], ["received", "Qtd. recebida"],
  ["lot", "Lote"], ["manufactured", "Fabricação"], ["expiry", "Validade"],
  ["receivedDate", "Data recebimento"], ["checkedBy", "Conferido por"],
  ["authorized", "Autorizado por"], ["status", "Situação"],
  ["unitPrice", "Valor unitário"], ["totalPrice", "Valor total item"],
  ["totalValue", "Valor da nota"], ["ncm", "NCM"], ["cfop", "CFOP"], ["notes", "Observações"]
];
function exportModal(kind) {
  const isExcel = kind === "excel";
  openModal(isExcel ? "Exportar para Excel" : "Exportar para PDF", `
    <p class="muted" style="margin-top:0">Escolha o que entra no arquivo e a ordem das linhas. Os filtros da tela valem para a opção “notas filtradas”.</p>
    <div class="formgrid" style="grid-template-columns:1fr 1fr">
      <div class="field"><label>Quais notas?</label><select id="expScope">
        <option value="filtered">Notas filtradas na tela (${filteredNotes().length})</option>
        <option value="area">Todas desta área (${notes.filter(n => n.area === area).length})</option>
        <option value="all">Todas as áreas (${notes.length})</option>
      </select></div>
      <div class="field"><label>Formato das linhas</label><select id="expLayout">
        <option value="detail">Detalhado — 1 linha por produto/lote</option>
        <option value="grouped">Agrupado — 1 linha por NF (produtos juntos)</option>
      </select></div>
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
    ${isExcel ? `<div class="section-title">Colunas do Excel</div>
    <div class="columns-grid">
      ${EXPORT_COLUMNS.map(([key, label]) => `
        <label class="checkrow"><input type="checkbox" class="expCol" value="${key}" checked> ${label}</label>`).join("")}
    </div>
    <div class="row" style="margin-top:8px">
      <button type="button" class="smallbtn" id="expAllCols">Marcar todas</button>
      <button type="button" class="smallbtn" id="expFewCols">Só o essencial</button>
    </div>` : ""}
    <div class="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn gold" id="expGo">${isExcel ? "📊 Baixar Excel" : "Baixar PDF"}</button>
    </div>`, {wide: isExcel});
  if (isExcel) {
    $("expAllCols").onclick = () =>
      document.querySelectorAll(".expCol").forEach(c => c.checked = true);
    $("expFewCols").onclick = () => {
      const few = ["nf","issued","supplier","recipient","product","orderType","orderNumber",
        "qty","unit","received","lot","expiry","receivedDate","authorized","status"];
      document.querySelectorAll(".expCol").forEach(c => c.checked = few.includes(c.value));
    };
  }
  $("expGo").onclick = async () => {
    const scope = $("expScope").value, layout = $("expLayout").value;
    const sortBy = $("expSort").value, dir = $("expDir").value;
    let list = scope === "filtered" ? filteredNotes() :
      scope === "area" ? notes.filter(n => n.area === area) : [...notes];
    list = sortNotes(list, sortBy, dir);
    if (!list.length) { toast("Nenhuma nota para exportar com essa escolha.", true); return; }
    const cols = isExcel
      ? [...document.querySelectorAll(".expCol:checked")].map(c => c.value)
      : EXPORT_COLUMNS.map(c => c[0]);
    if (isExcel && !cols.length) { toast("Escolha pelo menos uma coluna.", true); return; }
    $("expGo").disabled = true; $("expGo").textContent = "Gerando arquivo...";
    try {
      if (isExcel) await buildExcel(list, layout, cols);
      else buildPDF(list, layout);
      closeModal();
      toast("Arquivo gerado. Confira a pasta de downloads.");
    } catch (e) {
      toast("Não consegui gerar: " + e.message, true);
      $("expGo").disabled = false;
      $("expGo").textContent = isExcel ? "📊 Baixar Excel" : "Baixar PDF";
    }
  };
}
$("excelBtn").onclick = () => exportModal("excel");
$("pdfBtn").onclick = () => exportModal("pdf");

function detailRows(list) {
  const rows = [];
  for (const n of list)
    for (const i of n.items)
      for (const l of (i.lots.length ? i.lots : [blankLot()]))
        rows.push({note: n, item: i, lot: l});
  return rows;
}
function cellValue(col, n, i, l) {
  switch (col) {
    case "nf": return n.nf; case "serie": return n.serie; case "key": return n.key;
    case "issued": return n.issued; case "supplier": return n.supplier;
    case "supplierDoc": return formatDoc(n.supplierDoc);
    case "recipient": return n.recipient;
    case "recipientDoc": return formatDoc(n.recipientDoc);
    case "productCode": return i ? i.productCode : "";
    case "product": return i ? i.product : "";
    case "orderType": return i ? orderLabel(i.orderType) : "";
    case "orderNumber": return i ? i.orderNumber : "";
    case "qty": return i ? num(i.qty) : ""; case "unit": return i ? i.unit : "";
    case "received": return i ? num(i.received) : "";
    case "lot": return l ? l.lot : "";
    case "manufactured": return l ? l.manufactured : "";
    case "expiry": return l ? l.expiry : "";
    case "receivedDate": return n.receivedDate;
    case "checkedBy": return n.checkedBy; case "authorized": return n.authorized;
    case "status": return noteStatus(n);
    case "unitPrice": return i ? num(i.unitPrice) : "";
    case "totalPrice": return i ? num(i.totalPrice) : "";
    case "totalValue": return num(n.totalValue);
    case "ncm": return i ? i.ncm : ""; case "cfop": return i ? i.cfop : "";
    case "notes": return [n.notes, i ? i.notes : ""].filter(Boolean).join(" | ");
    default: return "";
  }
}
const DATE_COLS = ["issued", "manufactured", "expiry", "receivedDate"];
const MONEY_COLS = ["unitPrice", "totalPrice", "totalValue"];
const QTY_COLS = ["qty", "received"];

async function buildExcel(list, layout, cols) {
  if (!window.ExcelJS) throw new Error("a biblioteca do Excel não carregou. Verifique a internet.");
  const wb = new ExcelJS.Workbook();
  wb.creator = "COAP — Controle de Recebimentos";
  const labels = Object.fromEntries(EXPORT_COLUMNS);
  const areaName = area === "cooperativa" ? "Recebimentos da Cooperativa" : "Compras Particulares";

  /* Aba Resumo */
  const ws0 = wb.addWorksheet("Resumo");
  ws0.columns = [{width: 38}, {width: 26}];
  const title = ws0.addRow(["COAP — CONTROLE DE RECEBIMENTOS"]);
  title.font = {bold: true, size: 15, color: {argb: "FF17452F"}};
  ws0.mergeCells("A1:B1");
  const items = list.reduce((s, n) => s + n.items.length, 0);
  const byUnit = {};
  for (const n of list) for (const i of n.items)
    byUnit[i.unit || "UN"] = (byUnit[i.unit || "UN"] || 0) + num(i.received);
  [["Área", areaName], ["Gerado em", new Date().toLocaleString("pt-BR")],
   ["Notas fiscais", list.length], ["Produtos", items],
   ["Valor total das notas", list.reduce((s, n) => s + num(n.totalValue), 0)],
   ["", ""], ["Quantidade recebida por unidade", ""],
   ...Object.entries(byUnit).map(([u, v]) => [u, v])]
    .forEach(([a, b], ix) => {
      const row = ws0.addRow([a, b]);
      if (ix === 4) row.getCell(2).numFmt = '"R$" #,##0.00';
      if (a && b !== "") row.getCell(1).font = {bold: true, color: {argb: "FF20563D"}};
    });

  /* Aba principal */
  const ws = wb.addWorksheet(layout === "grouped" ? "Notas" : "Produtos e Lotes");
  const headRow = 3;
  ws.mergeCells(1, 1, 1, cols.length);
  const t1 = ws.getCell(1, 1);
  t1.value = "COAP — Controle de Recebimentos · " + areaName;
  t1.font = {bold: true, size: 14, color: {argb: "FF17452F"}};
  ws.mergeCells(2, 1, 2, cols.length);
  const t2 = ws.getCell(2, 1);
  t2.value = `${list.length} nota(s) · gerado em ${new Date().toLocaleString("pt-BR")}`;
  t2.font = {italic: true, size: 10, color: {argb: "FF6B7A6F"}};

  const header = ws.getRow(headRow);
  cols.forEach((c, ix) => {
    const cell = header.getCell(ix + 1);
    cell.value = labels[c];
    cell.font = {bold: true, color: {argb: "FFFFFFFF"}};
    cell.fill = {type: "pattern", pattern: "solid", fgColor: {argb: "FF20563D"}};
    cell.alignment = {horizontal: "center", vertical: "middle", wrapText: true};
  });
  header.height = 30;

  const dataRows = [];
  if (layout === "grouped") {
    for (const n of list) {
      const row = cols.map(c => {
        if (["product","productCode","orderType","orderNumber","qty","received","lot","expiry","unitPrice","totalPrice","ncm","cfop"].includes(c)) {
          return n.items.map(i => {
            if (c === "lot") return i.lots.map(l => l.lot).filter(Boolean).join(", ");
            if (c === "expiry") return i.lots.map(l => dateBR(l.expiry)).filter(Boolean).join(", ");
            const v = cellValue(c, n, i, null);
            return (c === "qty" || c === "received") ? `${fmt(v)} ${i.unit}` : v;
          }).join("\n");
        }
        const v = cellValue(c, n, null, null);
        return DATE_COLS.includes(c) && v ? new Date(v + "T00:00:00") : v;
      });
      dataRows.push(row);
    }
  } else {
    for (const {note: n, item: i, lot: l} of detailRows(list)) {
      dataRows.push(cols.map(c => {
        const v = cellValue(c, n, i, l);
        return DATE_COLS.includes(c) && v ? new Date(v + "T00:00:00") : v;
      }));
    }
  }
  dataRows.forEach((values, r) => {
    const row = ws.addRow(values);
    row.alignment = {vertical: "center", wrapText: layout === "grouped"};
    if (r % 2 === 1)
      row.eachCell(cell => cell.fill =
        {type: "pattern", pattern: "solid", fgColor: {argb: "FFF2F7F2"}});
    cols.forEach((c, ix) => {
      const cell = row.getCell(ix + 1);
      if (DATE_COLS.includes(c) && layout !== "grouped") cell.numFmt = "dd/mm/yyyy";
      if (MONEY_COLS.includes(c) && layout !== "grouped") cell.numFmt = '"R$" #,##0.00';
      if (QTY_COLS.includes(c) && layout !== "grouped") cell.numFmt = '#,##0.000';
      if (c === "key") cell.numFmt = "@";
    });
  });

  /* Largura de cada coluna conforme o conteúdo */
  cols.forEach((c, ix) => {
    let max = labels[c].length;
    for (const values of dataRows) {
      const v = values[ix];
      const text = v instanceof Date ? "00/00/0000" : String(v ?? "");
      for (const line of text.split("\n")) max = Math.max(max, line.length);
    }
    ws.getColumn(ix + 1).width = Math.min(Math.max(max + 2, 11), 46);
  });
  ws.autoFilter = {from: {row: headRow, column: 1},
    to: {row: headRow + dataRows.length, column: cols.length}};
  ws.freezePanes = {rowSplit: headRow, columnSplit: 0};
  ws.pageSetup = {orientation: "landscape", paperSize: 9,
    fitToPage: true, fitToWidth: 1, fitToHeight: 0};
  ws.printTitleRows = `${headRow}:${headRow}`;

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer],
    {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `COAP-${area}-${todayISO()}.xlsx`;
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
    head = [["NF", "Emissão", "Fornecedor", "Destinatário", "Produtos", "Valor", "Situação", "Autorizado"]];
    body = list.map(n => [n.nf, dateBR(n.issued), n.supplier, n.recipient,
      n.items.map(i => `${i.product} (${fmt(i.qty)} ${i.unit}` +
        `${i.orderType !== "sem" ? ", pedido " + i.orderNumber : ", sem pedido"})`).join("\n"),
      money(n.totalValue), noteStatus(n), n.authorized]);
  } else {
    head = [["NF", "Emissão", "Fornecedor", "Produto", "Pedido", "Qtd. NF", "Recebido",
      "Lote", "Validade", "Situação", "Autorizado"]];
    body = detailRows(list).map(({note: n, item: i, lot: l}) =>
      [n.nf, dateBR(n.issued), n.supplier, i.product,
       i.orderType === "sem" ? "Sem pedido" : `${orderLabel(i.orderType)} ${i.orderNumber}`,
       `${fmt(i.qty)} ${i.unit}`, fmt(i.received), l.lot, dateBR(l.expiry),
       noteStatus(n), n.authorized]);
  }
  doc.autoTable({startY: 27, head, body,
    styles: {fontSize: 7.5, cellPadding: 2, overflow: "linebreak"},
    headStyles: {fillColor: [32, 86, 61]}, alternateRowStyles: {fillColor: [242, 247, 242]},
    margin: {left: 10, right: 10}});
  doc.save(`COAP-${area}-${todayISO()}.pdf`);
}

/* Instalar na tela inicial do celular (PWA) */
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("sw.js").catch(() => {}));
}

/* ---------------- início ---------------- */
(async function init() {
  $("loginMode").textContent = CLOUD
    ? "☁️ Nuvem ativa: entre de qualquer computador com seu e-mail e senha."
    : "💻 Modo local: os dados ficam neste navegador. Ative a nuvem no config.js para acessar de qualquer PC.";
  resetUserForm();
  const user = await restoreSession();
  if (user) await enterApp(user);
  else $("loginScreen").classList.remove("hidden");
})();
