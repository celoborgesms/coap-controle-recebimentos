/* COAP — Pedidos salvos (v2.4.0)
   - Guarda em TEXTO cada pedido que virou foto (a imagem nunca é salva)
   - Importa o bloco de notas (.txt) antigo: separa data, cooperado e
     produtos, mostra tudo para conferência e só então salva
   - Pesquisa, Excel, bloco de notas e lembrete semanal de backup
   A busca e as páginas são feitas no banco: anos de pedidos não
   deixam a tela pesada.                                            */
"use strict";
const Orders = (() => {
  const T = "loading_orders", LS_ORDERS = "coap_pedidos_salvos_v1", LS_BACKUP = "coap_ultimo_backup_v1",
    LS_SNOOZE = "coap_lembrar_backup_v1", PAGE = 20, WEEK = 7 * 864e5;
  const NO_NAME = "SEM NOME";
  let ready = false, v24 = false, v25 = false, v28 = false, page = 1, total = 0, list = [], bound = false, seq = 0;
  let review = null; // {fileName, text, blocks, page, onlyIssues}
  const fold = v => Loading.fold(v);
  // aqui "1.500" é mil e quinhentos (escrito por gente), não um e meio
  const ptNumber = v => Loading.toNumber(/^\d{1,3}(\.\d{3})+$/.test(String(v ?? "").trim()) ? String(v).replace(/\./g, "") : v);
  const clean = v => String(v ?? "").replace(/\s+/g, " ").trim();

  /* ================= leitura do bloco de notas ================= */
  function decodeText(buffer) {
    const b = new Uint8Array(buffer);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(b);
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder("utf-16be").decode(b);
    try { return new TextDecoder("utf-8", {fatal: true}).decode(b); }
    catch { return new TextDecoder("windows-1252").decode(b); } // "ANSI" do Bloco de Notas
  }
  // SC, SG, WG, CS e EC são formulações (480 SC), não unidades
  const UNIT = "KGS?|GR?|LTS?|L|LITROS?|ML|DS|DOSES?|UND?|CX|CAIXAS?|BD|GL|TON|BAGS?|SACOS?";
  const NUM = "\\d[\\d.,]*";
  const RE = {
    bullet: /^\s*(?:[*•·▪✓✅➡>]|[-–](?=\s*\S))+\s*/,
    rule: /^[\s\-–_=*#.~+]*$/,
    pack: new RegExp(`\\d\\s*X\\s*\\d|\\d\\s*(?:${UNIT})(?![\\p{L}\\d])`, "iu"),
    lot: new RegExp(`^(.*?)(?:(?<![\\p{L}\\d.,/])(${NUM})\\s*(${UNIT})?)?[\\s\\-–(]*\\bLOTES?\\b\\s*[:.\\-]?\\s*(\\S.*)$`, "iu"),
    note: /^\s*(?:OBS|OBSERVA|MOTORISTA|PLACA|TRANSPORT|TEL|FONE|FRETE|CAMINH|CARRETA|CPF|NF|NOTA)/i,
    explicit: /^\s*(?:COOPERADO|CLIENTE|PRODUTOR|NOME)\s*[:\-–]\s*/i,
    dated: /(?<![\d\/.\-])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d\/])|(?<![\d\/.\-])(\d{1,2})[.\-](\d{1,2})[.\-](\d{4}|\d{2})(?![\d\/.\-])/,
    time: /(?<!\d)(\d{1,2})\s*(?::\s*(\d{2})|H\s*(\d{2})?)\s*(?:HORAS?|HRS?|HS?)?(?![\p{L}\d])|(?<!\p{L})[AÀÁ]S\s+(\d{1,2})(?!\s*[\d:H])/iu,
    words: /(?<!\p{L})(?:CARREGAMENTOS?|CARREGAR|CARREGAD[OA]|CARREGOU|CARGA|DATA|DIA|HOR[AÁ]RIO|HORAS?|[AÀÁ]S|ENTREGA|RETIRADA|(?:SEGUNDA|TER[CÇ]A|QUARTA|QUINTA|SEXTA)(?:[-\s]*FEIRA)?|S[AÁ]BADO|DOMINGO)(?!\p{L})/giu,
    orders: /^\s*(\d{4,6}(?:\s*[\/,;]\s*\d{3,6})*)\s*[-–]\s*/,
    orderTail: /[\s\-–,;(]*(?<!\p{L})PED(?:IDOS?)?\.?\s*(?:N[º°.]*)?\s*[:\-]?\s*(\d{2,7}(?:\s*[\/,]\s*\d{2,7})*)\s*\)?\s*$/iu
  };
  const RE_TWO = new RegExp(`^(.*\\p{L}.*?)(?:\\s+|\\s*[-–:=]\\s*)(${NUM})\\s*(${UNIT})?\\s+(\\d{4,6}(?:/\\d{3,6})*)$`, "iu");
  const RE_ONE = new RegExp(`^(.*\\p{L}.*?)(\\s+|\\s*[-–:=]\\s*)(${NUM})\\s*(${UNIT})?\\.?$`, "iu");
  const RE_LEAD = new RegExp(`^(${NUM})\\s*(?:(${UNIT})(?![\\p{L}\\d]))?\\s*(?:DE\\s+|[-–]\\s*)?(\\p{L}.*)$`, "iu");
  const RE_QTY = new RegExp(`^(${NUM})\\s*(${UNIT})?$`, "iu");
  const item = (product, qty = "", unit = "", order = "", lot = "") =>
    ({product: clean(product).replace(/\s*[-–:=]+$/, ""), qty: String(qty || "").replace(/[.,]+$/, ""), unit: (unit || "").toUpperCase(), order: String(order || "").replace(/\s/g, ""), lot});

  // "20L" ou "120DS" colado no nome é o tamanho da embalagem, não a quantidade
  const packSize = (qty, unit, before) => !!unit && !RE.pack.test(before) &&
    ([1, 2, 5, 10, 15, 20, 25].includes(Number(qty)) || (/^DS$/i.test(unit) && Number(qty) === 120));
  function parseItem(line) {
    let s = line.replace(RE.bullet, "").trim(), order = "";
    const cells = s.split(/\t+|\s*\|\s*|\s{2,}/).map(c => c.trim()).filter(Boolean);
    if (cells.length > 1) {
      const it = item(cells[0]);
      for (const c of cells.slice(1)) {
        const o = c.match(/^PED\D*(\d[\d\/,\s]*)$/i), l = c.match(/^LOTES?\s*:?\s*(.+)$/i), q = c.match(RE_QTY);
        if (o) it.order = o[1].replace(/\s/g, "");
        else if (l) it.lot = l[1];
        else if (q && !it.qty) { it.qty = q[1]; it.unit = (q[2] || "").toUpperCase(); }
        else if (/^\d[\d\/]*$/.test(c) && !it.order) it.order = c;
        else it.product += " " + c;
      }
      if (it.qty) return it;
      if (!it.order && !it.lot) s = cells.join(" "); else return it;
    }
    const tail = s.match(RE.orderTail);
    if (tail && tail.index > 0) { order = tail[1]; s = s.slice(0, tail.index).trim(); }
    let m = !order && s.match(RE_TWO);
    if (m) return packSize(m[2], m[3], m[1]) ? item(`${m[1]} ${m[2]}${m[3]}`, m[4]) : item(m[1], m[2], m[3], m[4]);
    m = s.match(RE_ONE);
    if (m) {
      if (!m[2].trim() && packSize(m[3], m[4], m[1])) return item(s, "", "", order);
      return {...item(m[1], m[3], m[4], order), ...(m[4] && !m[2].trim() ? {glued: s} : {})};
    }
    m = !/^2[.,]4\s*-?\s*D/i.test(s) && s.match(RE_LEAD);
    if (m) return item(m[3], m[1], m[2], order);
    return item(s, "", "", order);
  }
  function parseDateLine(line) {
    if (/LOTE|VALID|VENC|FABRIC/i.test(line)) return null;
    const m = line.match(RE.dated);
    if (!m) return null;
    const d = Number(m[1] || m[4]), mo = Number(m[2] || m[5]);
    let y = m[3] || m[6] || "";
    if (!d || d > 31 || !mo || mo > 12) return null;
    if (y.length === 2) y = "20" + y;
    let rest = line.slice(0, m.index) + " " + line.slice(m.index + m[0].length), time = "";
    const t = rest.match(RE.time);
    if (t) {
      const h = Number(t[1] || t[4]), mi = Number(t[2] || t[3] || 0);
      if (h < 24 && mi < 60) {
        time = String(h).padStart(2, "0") + ":" + String(mi).padStart(2, "0");
        rest = rest.slice(0, t.index) + " " + rest.slice(t.index + t[0].length);
      }
    }
    rest = rest.replace(RE.bullet, "").replace(RE.explicit, "").replace(RE.words, " ");
    let orders = "";
    const o = clean(rest).match(RE.orders) || clean(rest).match(RE.orderTail);
    if (o) { orders = o[1].replace(/\s/g, ""); rest = clean(rest).replace(o[0], " "); }
    rest = clean(rest.replace(/\(\s*\)/g, " ").replace(/\s[-–:,;|]+(?=\s|$)|^[-–:,;|\s]+/g, " "));
    if (RE.pack.test(rest) || /\d{2,}/.test(rest)) return null; // é linha de produto
    return {d, m: mo, y: Number(y) || 0, time, name: rest.replace(/^[-–:,\s]+|[-–:,\s]+$/g, ""), orders};
  }
  const isHeader = f => f === "PRODUTO" || f === "PRODUTOS" || (/^PRODUTOS?\b/.test(f) && /QUANT|QTD|QTDE/.test(f));
  /* mode: "before" (data antes dos produtos), "after" (data no final) ou "" (descobre) */
  function parseNotepad(text, {mode = "", known = [], today = new Date()} = {}) {
    const knownNames = new Set(known.map(fold));
    const rows = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n").map(raw => {
      const f = fold(raw);
      if (!f || RE.rule.test(raw)) return {raw, type: "blank"};
      if (isHeader(f)) return {raw, type: "skip"};
      const date = parseDateLine(raw);
      if (date) return {raw, type: "date", date};
      if (RE.note.test(raw)) return {raw, type: "note"};
      const lot = raw.replace(RE.bullet, "").match(RE.lot);
      if (lot) return {raw, type: "lot", lot, own: !!clean(lot[1])};
      const orders = raw.match(RE.orders), body = orders ? raw.slice(orders[0].length) : raw;
      const bullet = RE.bullet.test(raw), explicit = RE.explicit.test(raw);
      const wordy = !bullet && !/[\d|\t]/.test(body) && /\p{L}{2}/u.test(body) && clean(body).length <= 70;
      return {raw, type: "text", wordy, explicit, isKnown: knownNames.has(f) || (!!orders && wordy),
        name: clean(body.replace(RE.explicit, "")), orders: orders ? orders[1].replace(/\s/g, "") : ""};
    });
    if (!mode) {
      const firstDate = rows.findIndex(r => r.type === "date" && !r.date.name);
      const firstItem = rows.findIndex(r => r.type === "lot" || (r.type === "text" && !r.wordy && !r.explicit && !r.isKnown));
      mode = firstDate >= 0 && firstItem >= 0 && firstDate > firstItem ? "after" : "before";
    }
    const blocks = [];
    let cur = null, running = null, prevBlank = true;
    const fresh = () => ({name: "", date: null, time: "", items: [], note: [], orders: "", raw: [], closed: false});
    const flush = () => {
      if (cur && (cur.name || cur.items.length || cur.note.length)) {
        if (!cur.date && mode === "before") cur.date = running;
        blocks.push(cur);
      }
      cur = fresh();
    };
    cur = fresh();
    const nextOf = i => { for (let k = i + 1; k < rows.length; k++) if (!["blank", "skip"].includes(rows[k].type)) return rows[k]; return null; };
    rows.forEach((r, i) => {
      if (r.type === "blank") { prevBlank = true; if (cur.raw.length) cur.raw.push(""); return; }
      if (r.type === "skip") { cur.raw.push(r.raw); return; }
      if (r.type === "date") {
        const {date} = r, footer = mode === "after" && !date.name && cur.items.length && !cur.date;
        if (footer) { cur.date = date; cur.time = date.time; cur.closed = true; }
        else {
          if (cur.items.length || (date.name && cur.name)) flush();
          cur.date = date; cur.time = date.time || cur.time;
          if (date.name) cur.name = date.name; else running = date;
        }
        if (date.orders) cur.orders = date.orders;
        cur.raw.push(r.raw); prevBlank = false; return;
      }
      if (r.type === "text") {
        const next = nextOf(i), nextStarts = next && (next.type === "date" || (next.type === "text" && !next.wordy));
        const dense = r.name.split(" ").length > 1 && !/\s[-–]\s/.test(r.name) && cur.items.every(x => x.qty || RE.pack.test(x.product));
        const starts = r.explicit || r.isKnown || (r.wordy && (cur.closed || (!cur.name && !cur.items.length) ||
          (cur.items.length && nextStarts && (prevBlank || dense))));
        if (starts) {
          if (cur.items.length || cur.name) flush();
          cur.name = r.name; cur.orders = r.orders || cur.orders;
          cur.raw.push(r.raw); prevBlank = false; return;
        }
        if (r.wordy && cur.name && !cur.items.length) { cur.note.push(r.name); cur.raw.push(r.raw); prevBlank = false; return; }
      }
      if (cur.closed && r.type !== "note") flush();
      cur.raw.push(r.raw); prevBlank = false;
      if (r.type === "note") {
        const nf = r.raw.match(/^\s*(?:NF-?E?|NOTAS?(?:\s+FISCA(?:L|IS))?)\s*[:º°.\-]*\s*(\d[\d\s,.\/]*)$/i);
        if (nf) cur.invoice = clean(nf[1]); else cur.note.push(clean(r.raw));
        return;
      }
      if (r.type === "lot") {
        const [, head, qty, unit, lot] = r.lot;
        if (r.own || !cur.items.length) cur.items.push(qty ? item(head.replace(RE.bullet, "") || "PRODUTO") : parseItem(head || "PRODUTO"));
        const it = cur.items[cur.items.length - 1];
        it.lots = it.lots || [];
        it.lots.push({qty: qty || "", unit: (unit || "").toUpperCase(), lot: clean(lot)});
        return;
      }
      cur.items.push(parseItem(r.raw));
    });
    flush();
    for (const b of blocks) for (const it of b.items) {
      if (it.lots) {
        const sum = it.lots.reduce((s, l) => s + (ptNumber(l.qty) || 0), 0);
        // o "10KG" do nome só parecia quantidade: os lotes dizem outra coisa
        if (it.glued && sum && sum !== ptNumber(it.qty)) { it.product = it.glued; it.qty = ""; }
        if (!it.qty && sum) { it.qty = String(Math.round(sum * 1000) / 1000).replace(".", ","); it.unit = it.lots[0].unit; }
        it.lot = it.lots.map(l => it.lots.length > 1 && l.qty ? `${l.lot} (${l.qty}${l.unit})` : l.lot).join(", ");
        delete it.lots;
      }
      delete it.glued;
      if (!it.order && /^\d+$/.test(b.orders)) it.order = b.orders;
    }
    resolveYears(blocks, today);
    return {mode, blocks: blocks.map(b => {
      const note = [...b.note]; if (b.orders.includes("/")) note.unshift("Pedidos " + b.orders);
      const raw = b.raw.join("\n").trim();
      return {name: b.name.toUpperCase(), date: b.iso || "", time: b.time, items: b.items, note: note.join(" · "), invoice: b.invoice || "",
        raw, include: true, guessed: !!b.guessed, key: fold(raw) + "|" + (b.iso || "")};
    })};
  }
  /* Muita anotação traz só dia/mês. O ano sai da data vizinha mais próxima
     no arquivo; sem nenhum ano escrito, a ponta mais recente é a de hoje. */
  function resolveYears(blocks, today) {
    const dated = blocks.filter(b => b.date);
    const make = (y, p) => { const x = new Date(y, p.m - 1, p.d); return x.getMonth() === p.m - 1 ? x : null; };
    const nearest = (p, ref) => [-1, 0, 1].map(k => make(ref.getFullYear() + k, p)).filter(Boolean)
      .sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref))[0] || null;
    const at = dated.map(b => b.date.y ? make(b.date.y, b.date) : null);
    if (dated.length && !at.some(Boolean)) {
      let up = 0;
      for (let i = 1; i < dated.length; i++) {
        const diff = (dated[i].date.m - dated[i - 1].date.m) * 31 + dated[i].date.d - dated[i - 1].date.d;
        if (diff && Math.abs(diff) < 180) up += Math.sign(diff);
      }
      const end = up >= 0 ? dated.length - 1 : 0;
      // no máximo 45 dias à frente: carregamento já marcado
      const limit = new Date(today.getTime() + 45 * 864e5);
      let x = make(limit.getFullYear(), dated[end].date);
      if (!x || x > limit) x = make(limit.getFullYear() - 1, dated[end].date) || x;
      at[end] = x; dated[end].guessed = true;
    }
    const fill = (from, to, step) => { let ref = null;
      for (let i = from; i !== to; i += step) {
        if (at[i]) ref = at[i];
        else if (ref) { at[i] = nearest(dated[i].date, ref); if (at[i]) ref = at[i]; dated[i].guessed = true; }
      } };
    fill(0, dated.length, 1); fill(dated.length - 1, -1, -1);
    dated.forEach((b, i) => { const x = at[i];
      if (x) b.iso = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; });
  }

  /* ================= gravar e buscar ================= */
  const searchText = r => fold([r.cooperado, r.note, r.invoice, ...(r.items || []).flatMap(i => [i.product, i.order, i.lot])].join(" "));
  const readLocal = () => { try { return JSON.parse(localStorage.getItem(LS_ORDERS)) || []; } catch { return []; } };
  function writeLocal(rows) {
    try { localStorage.setItem(LS_ORDERS, JSON.stringify(rows)); }
    catch { throw new Error("o espaço deste navegador acabou. Ative a nuvem para guardar mais pedidos."); }
  }
  const NOT_READY = "falta rodar o código da atualização no Supabase.";
  function needReady() { if (CLOUD && !ready) throw new Error(NOT_READY); }
  async function checkReady() {
    if (!CLOUD) return ready = v24 = v25 = v28 = true;
    const {error} = await sb.from(T).select("id,invoice").limit(1);
    v24 = !error;
    if (v24) { const p = await sb.from("profiles").select("tabs").limit(1); v25 = !p.error; }
    if (v25) { const p = await sb.from("audit_log").select("items_count").limit(1); v28 = !p.error; }
    // 42703: a tabela existe, só falta a coluna da nota fiscal
    ready = !error || error.code === "42703";
    return ready;
  }
  async function upsertRows(rows, ignoreDuplicates) {
    needReady();
    rows.forEach(r => { r.search_text = searchText(r); r.updated_at = new Date().toISOString(); });
    if (CLOUD) {
      const {data, error} = await sb.from(T).upsert(rows,
        ignoreDuplicates ? {onConflict: "fingerprint", ignoreDuplicates: true} : {onConflict: "id"}).select("id");
      if (error) { const e = new Error(error.message); e.code = error.code; throw e; }
      return (data || []).length;
    }
    const all = readLocal(), prints = new Set(all.map(r => r.fingerprint).filter(Boolean));
    let n = 0;
    for (const r of rows) {
      const i = all.findIndex(x => x.id === r.id);
      if (i >= 0) all[i] = {...all[i], ...r};
      else if (r.fingerprint && prints.has(r.fingerprint)) continue;
      else { all.push({created_at: r.updated_at, ...r}); prints.add(r.fingerprint); }
      n++;
    }
    writeLocal(all); return n;
  }
  /* chamado pela foto do pedido, depois que a imagem saiu */
  async function savePhoto(photo) {
    needReady();
    const key = {name: fold(photo.name), date: photo.date, time: photo.time}, old = photo.saved;
    if (old && old.name !== key.name) photo.id = "";
    else if (old && (old.date !== key.date || old.time !== key.time)) {
      const fix = await confirmModal({title: "Data ou horário mudou",
        message: `O pedido de <b>${esc(photo.name)}</b> já estava salvo com outra data ou horário. É uma correção ou um carregamento novo?`,
        confirmText: "Corrigir o salvo", cancelText: "Salvar como novo"});
      if (!fix) photo.id = "";
    }
    if (!photo.id) { photo.id = uid(); photo.isNew = true; }
    const row = {id: photo.id, cooperado: clean(photo.name), load_date: photo.date || null, load_time: photo.time || "",
      note: photo.note || "", ...(v24 ? {invoice: photo.invoice || ""} : {}), items: photo.rows.filter(r => clean(r.product)).map(r => ({product: clean(r.product),
        qty: clean(r.qty), unit: r.unit || "", order: clean(r.order), lot: r.lot || ""}))};
    if (photo.isNew) { row.source = "foto"; if (CLOUD) row.created_by = me.id; }
    await upsertRows([row]);
    delete photo.isNew; photo.saved = key;
  }
  const filters = () => ({words: fold($("orQ").value).split(" ").filter(Boolean), from: $("orFrom").value, to: $("orTo").value, nf: v24 ? $("orNf").value : ""});
  const hasFilter = f => f.words.length || f.from || f.to || f.nf;
  const byDate = (a, b) => (b.load_date || "").localeCompare(a.load_date || "") ||
    (b.load_time || "").localeCompare(a.load_time || "") || String(a.id).localeCompare(String(b.id));
  function cloudQuery(f, count) {
    let q = sb.from(T).select("id,cooperado,load_date,load_time,items,note,raw,source,fingerprint,created_at,updated_at" + (v24 ? ",invoice" : ""), count ? {count: "exact"} : undefined);
    for (const w of f.words) q = q.ilike("search_text", "%" + w.replace(/[\\%_]/g, "\\$&") + "%");
    if (f.from) q = q.gte("load_date", f.from);
    if (f.to) q = q.lte("load_date", f.to);
    if (f.nf) q = f.nf === "sem" ? q.eq("invoice", "") : q.neq("invoice", "");
    return q.order("load_date", {ascending: false, nullsFirst: false}).order("load_time", {ascending: false}).order("id");
  }
  const localRows = f => readLocal().filter(r => f.words.every(w => (r.search_text || "").includes(w)) &&
    (!f.from || (r.load_date && r.load_date >= f.from)) && (!f.to || (r.load_date && r.load_date <= f.to)) && (!f.nf || (f.nf === "com") === !!r.invoice)).sort(byDate);
  async function allRows(f = {words: []}) {
    needReady();
    return CLOUD ? fetchAllRows(() => cloudQuery(f)) : localRows(f);
  }

  /* ================= tela: pedidos salvos ================= */
  async function refresh() {
    const mine = ++seq, f = filters();
    if (CLOUD && !ready) {
      $("orCount").textContent = ""; $("orPages").classList.add("hidden");
      $("orList").innerHTML = `<div class="empty">Os pedidos salvos aparecem aqui depois que o administrador rodar o código da atualização no Supabase.</div>`;
      return;
    }
    try {
      let rows, count;
      if (CLOUD) {
        const res = await cloudQuery(f, true).range((page - 1) * PAGE, page * PAGE - 1);
        if (res.error && res.error.code !== "PGRST103") throw new Error(res.error.message);
        rows = res.data || []; count = res.count || 0;
      } else { const all = localRows(f); count = all.length; rows = all.slice((page - 1) * PAGE, page * PAGE); }
      if (mine !== seq) return; // já existe uma busca mais nova
      if (!rows.length && page > 1) { page--; return refresh(); }
      list = rows; total = count; renderList(hasFilter(f));
    } catch (e) { if (mine === seq) toast("Não consegui buscar os pedidos: " + e.message, true); }
  }
  const itemsTable = items => `<div class="or-items"><div class="or-item or-item-head"><span>Produto</span><span>Quantidade</span><span>Pedido</span></div>${items.map(i =>
    `<div class="or-item"><span>${esc(i.product)}${i.lot ? `<small>Lote ${esc(i.lot)}</small>` : ""}</span><b>${esc(i.qty)}${esc(i.unit || "")}</b><span>${esc(i.order)}</span></div>`).join("")}</div>`;
  const whenText = r => (r.load_date ? dateBR(r.load_date) : "Sem data") + (r.load_time ? " às " + r.load_time : "");
  const plural = (n, one, many) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
  function renderList(filtered) {
    $("orCount").textContent = plural(total, "pedido", "pedidos") + (filtered ? " com esses filtros" : total === 1 ? " salvo" : " salvos");
    $("orList").innerHTML = list.map((r, i) => `<details class="or-card"><summary>
        <span class="or-name">${esc(r.cooperado)}</span><span class="or-when">${esc(whenText(r))}</span>
        <span class="muted">${plural(r.items.length, "produto", "produtos")}</span>
        ${v24 ? r.invoice ? `<span class="pill">NF ${esc(r.invoice)}</span>` : `<span class="pill gray">Sem NF</span>` : ""}</summary>
        ${itemsTable(r.items)}
        ${r.note ? `<p class="muted">${esc(r.note)}</p>` : ""}
        ${r.raw ? `<details class="or-raw"><summary>Texto original do bloco de notas</summary><div class="xml-text">${esc(r.raw)}</div></details>` : ""}
        <div class="row or-actions">${v24 ? `<button class="smallbtn primary-qa" data-edit="${i}">${r.invoice ? "Editar" : "Informar nota fiscal"}</button>` : ""}<button class="smallbtn" data-photo="${i}">Abrir em Montar pedido</button>
          <button class="smallbtn" data-copy="${i}">Copiar texto</button>
          <button class="smallbtn dangertext" data-del="${i}">Excluir</button></div></details>`).join("") ||
      `<div class="empty">${filtered ? "Nenhum pedido com esses filtros." : "Nenhum pedido salvo ainda. Ao gerar a foto ou a planilha em Montar pedido, ele fica salvo aqui."}</div>`;
    const pages = Math.max(1, Math.ceil(total / PAGE));
    $("orPages").classList.toggle("hidden", pages < 2);
    $("orPage").textContent = `Página ${page} de ${pages}`;
    $("orPrev").disabled = page <= 1; $("orNext").disabled = page >= pages;
  }
  /* o mesmo formato volta pelo Importar bloco de notas */
  const orderToText = r => [r.cooperado, "CARREGAMENTO" + (r.load_date ? " " + dateBR(r.load_date) : "") + (r.load_time ? " AS " + r.load_time : ""),
    ...(r.items || []).map(i => [i.product, i.qty && i.qty + (i.unit || ""), i.order && "Pedido " + i.order, i.lot && "Lote " + i.lot].filter(Boolean).join(" | ")),
    ...(r.invoice ? ["NF: " + r.invoice] : []), ...(r.note ? [/^OBS/i.test(r.note) ? r.note : "OBS: " + r.note] : [])].join("\r\n");
  function saveFile(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function ordersWorkbook(rows) {
    if (!window.ExcelJS) throw new Error("a biblioteca do Excel não carregou. Verifique a internet.");
    const wb = new ExcelJS.Workbook(), origin = r => r.source === "importado" ? "Bloco de notas" : "Montar pedido";
    addSheet(wb, "Produtos", [{label: "Data", type: "date", width: 13}, {label: "Horário", width: 10}, {label: "Cooperado", width: 36},
      {label: "Produto", width: 54}, {label: "Quantidade", type: "qty", align: "right", width: 14}, {label: "Unidade", width: 11},
      {label: "Pedido", type: "text", width: 16}, {label: "Lote", type: "text", width: 30}, {label: "Nota fiscal", type: "text", width: 16}, {label: "Observação", width: 34}, {label: "Origem", width: 17}],
      rows.flatMap(r => (r.items.length ? r.items : [{}]).map(i => { const n = ptNumber(i.qty);
        return [xlDate(r.load_date), r.load_time || null, r.cooperado, i.product || null, n === null ? i.qty || null : n,
          i.unit || null, i.order || null, i.lot || null, r.invoice || null, r.note || null, origin(r)]; })));
    addSheet(wb, "Pedidos", [{label: "Data", type: "date", width: 13}, {label: "Horário", width: 10}, {label: "Cooperado", width: 40},
      {label: "Nº de produtos", type: "int", align: "right", width: 15}, {label: "Pedidos", type: "text", width: 34}, {label: "Nota fiscal", type: "text", width: 16}, {label: "Observação", width: 40}, {label: "Origem", width: 17}],
      rows.map(r => [xlDate(r.load_date), r.load_time || null, r.cooperado, r.items.length,
        [...new Set(r.items.map(i => i.order).filter(Boolean))].join(", ") || null, r.invoice || null, r.note || null, origin(r)]));
    return wb;
  }
  async function exportRows(btn, kind) {
    btn.disabled = true;
    try {
      const rows = await allRows(filters());
      if (!rows.length) { toast("Nenhum pedido para baixar com esses filtros.", true); return; }
      const name = `COAP-pedidos-carregados-${todayISO()}`;
      if (kind === "xlsx") saveFile(new Blob([await ordersWorkbook(rows).xlsx.writeBuffer()],
        {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}), name + ".xlsx");
      else saveFile(new Blob(["\uFEFF" + rows.map(orderToText).join("\r\n\r\n") + "\r\n"], {type: "text/plain;charset=utf-8"}), name + ".txt");
      toast(`${plural(rows.length, "pedido baixado", "pedidos baixados")}.`);
    } catch (e) { toast("Não consegui baixar: " + e.message, true); }
    finally { btn.disabled = false; }
  }
  async function removeOrder(r) {
    if (!await confirmModal({title: "Excluir pedido salvo", confirmText: "Sim, excluir", danger: true,
      message: `Excluir o pedido de <b>${esc(r.cooperado)}</b> (${esc(whenText(r))})? ${CLOUD && v24 ? "Um administrador pode recuperar por 30 dias." : "Não dá para desfazer."}`})) return;
    try {
      if (CLOUD) {
        const {error} = await sb.from(T).delete().eq("id", r.id);
        if (error) throw new Error(error.message);
      } else writeLocal(readLocal().filter(x => x.id !== r.id));
      toast("Pedido excluído."); refresh();
    } catch (e) { toast("Não consegui excluir: " + e.message, true); }
  }

  /* apaga de uma vez só o que veio do bloco de notas; os feitos pela foto ficam */
  async function removeImported() {
    if (!v28) { toast(isAdmin() ? "Falta rodar o código novo no Supabase. O aviso com o botão Copiar código está no topo da página." : "Peça ao administrador para rodar o código novo no Supabase.", true, 7000); return; }
    const btn = $("orWipe"); btn.disabled = true;
    try {
      let n, nf;
      if (CLOUD) {
        const imported = () => sb.from(T).select("id", {count: "exact", head: true}).eq("source", "importado");
        const [a, b] = await Promise.all([imported(), imported().neq("invoice", "")]);
        if (a.error || b.error) throw new Error((a.error || b.error).message || "sem resposta do banco.");
        n = a.count; nf = b.count;
      } else { const all = readLocal().filter(r => r.source === "importado"); n = all.length; nf = all.filter(r => r.invoice).length; }
      if (!n) { toast("Não há pedido importado do bloco de notas."); return; }
      if (!await confirmModal({title: "Apagar os importados", confirmText: `Sim, apagar ${n.toLocaleString("pt-BR")}`, danger: true,
        message: `Apagar <b>${plural(n, "pedido importado", "pedidos importados")}</b> do bloco de notas?` +
          (nf ? ` ${plural(nf, "deles já tem", "deles já têm")} nota fiscal informada.` : "") +
          ` A busca e os filtros da tela não contam aqui: vão todos. Os pedidos feitos em Montar pedido continuam. ${CLOUD ? "Um administrador pode recuperar por 30 dias, no Histórico." : "Não dá para desfazer."}`})) return;
      if (CLOUD) {
        const {data, error} = await sb.rpc("delete_imported_orders");
        if (error) throw new Error(error.message);
        n = data;
      } else writeLocal(readLocal().filter(r => r.source !== "importado"));
      page = 1; await refresh(); toast(`${plural(n, "pedido importado apagado", "pedidos importados apagados")}.`);
    } catch (e) { toast("Não consegui apagar: " + e.message, true); }
    finally { btn.disabled = false; }
  }

  function editOrder(r) {
    openModal("Editar pedido salvo", `<form id="oeForm" class="oe-form">
      <div class="field oe-wide"><label for="oeNf">Número da nota fiscal</label><input id="oeNf" value="${esc(r.invoice || "")}" autocomplete="off" placeholder="Se tiver mais de uma, separe por vírgula"></div>
      <div class="field oe-wide"><label for="oeName">Cooperado</label><input id="oeName" value="${esc(r.cooperado)}" autocomplete="off"></div>
      <div class="field"><label for="oeDate">Data</label><input id="oeDate" type="date" value="${esc(r.load_date || "")}"></div>
      <div class="field"><label for="oeTime">Horário</label><input id="oeTime" type="time" value="${esc(r.load_time || "")}"></div>
      <p class="muted oe-wide">Para mudar os produtos, use Abrir em Montar pedido.</p>
      <div class="modal-actions oe-wide"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn" id="oeSave">Salvar</button></div></form>`, {watch: true});
    $("oeForm").onsubmit = async e => {
      e.preventDefault();
      const name = clean($("oeName").value).toUpperCase();
      if (!name) { toast("Escreva o nome do cooperado.", true); return; }
      $("oeSave").disabled = true;
      try {
        await upsertRows([{id: r.id, cooperado: name, load_date: $("oeDate").value || null, load_time: $("oeTime").value,
          invoice: clean($("oeNf").value), items: r.items, note: r.note || ""}]);
        closeModal(); toast("Pedido atualizado."); refresh();
      } catch (err) { $("oeSave").disabled = false; toast("Não consegui salvar: " + err.message, true); }
    };
  }
  /* nome corrigido em Nomes salvos: troca nos pedidos com o nome antigo */
  async function renameCooperado(from, to) {
    if (CLOUD && !ready) return 0;
    const all = CLOUD ? await fetchAllRows(() => sb.from(T).select("id,cooperado,items,note" + (v24 ? ",invoice" : ""))
      .ilike("cooperado", from.replace(/[\\%_]/g, "\\$&")).order("id")) : readLocal().filter(r => fold(r.cooperado) === fold(from));
    const rows = all.map(r => ({id: r.id, cooperado: to, items: r.items, note: r.note || "", ...(v24 ? {invoice: r.invoice || ""} : {})}));
    for (let i = 0; i < rows.length; i += 200) await upsertRows(rows.slice(i, i + 200));
    return rows.length;
  }

  /* ================= tela: conferência da importação ================= */
  const issuesOf = b => [!b.name && "sem nome", !b.date && "sem data", !b.items.length && "sem produto"].filter(Boolean);
  async function openFile(file) {
    if (!file) return;
    if (CLOUD && !ready) { toast("Antes de importar, " + NOT_READY, true); return; }
    try {
      const text = decodeText(await file.arrayBuffer());
      if (text.includes("\0")) throw new Error("não parece um arquivo de texto (.txt).");
      review = {fileName: file.name, text, page: 1, onlyIssues: false};
      parseReview("");
    } catch (e) { infoModal("Não consegui ler o bloco de notas", esc(file.name + ": " + e.message)); }
  }
  function parseReview(mode) {
    const got = parseNotepad(review.text, {mode, known: Loading.savedNames()});
    if (!got.blocks.length) { review = null; infoModal("Nenhum pedido encontrado", "O arquivo não tem nomes nem produtos que eu consiga separar."); return; }
    Object.assign(review, got, {page: 1});
    $("orMain").classList.add("hidden"); $("orReview").classList.remove("hidden");
    $("imMode").value = got.mode; renderReview();
    $("orReview").scrollIntoView({block: "start"});
    Nav.sync();
  }
  function closeReview() {
    review = null;
    $("orReview").classList.add("hidden"); $("orMain").classList.remove("hidden");
    Nav.sync();
  }
  function reviewSummary() {
    const on = review.blocks.filter(b => b.include), dates = on.map(b => b.date).filter(Boolean).sort();
    const issues = on.filter(b => issuesOf(b).length).length, guessed = on.filter(b => b.guessed).length;
    $("imSummary").innerHTML = `<b>${esc(review.fileName)}</b>: ${plural(on.length, "pedido", "pedidos")}` +
      (dates.length ? `, de ${dateBR(dates[0])} a ${dateBR(dates[dates.length - 1])}` : "") +
      `, ${plural(new Set(on.map(b => fold(b.name)).filter(Boolean)).size, "cooperado", "cooperados")}.` +
      (issues ? `<br>${plural(issues, "pedido precisa", "pedidos precisam")} de conferência (falta nome, data ou produto).` : "") +
      (guessed ? `<br>${plural(guessed, "data estava", "datas estavam")} sem o ano. Usei as datas vizinhas para descobrir.` : "");
    $("imSave").textContent = `Salvar ${plural(on.length, "pedido", "pedidos")}`;
    $("imSave").disabled = !on.length;
  }
  function renderReview() {
    reviewSummary();
    const shown = review.blocks.map((b, i) => [b, i]).filter(([b]) => !review.onlyIssues || issuesOf(b).length);
    const pages = Math.max(1, Math.ceil(shown.length / PAGE));
    review.page = Math.min(review.page, pages);
    $("imList").innerHTML = shown.slice((review.page - 1) * PAGE, review.page * PAGE).map(([b, i]) => {
      const issues = issuesOf(b);
      return `<div class="or-card im-card${b.include ? "" : " off"}"><div class="im-head">
        <input type="checkbox" data-i="${i}" data-f="include" ${b.include ? "checked" : ""} aria-label="Importar este pedido">
        <input data-i="${i}" data-f="name" value="${esc(b.name)}" placeholder="Nome do cooperado" aria-label="Cooperado">
        <input data-i="${i}" data-f="date" type="date" value="${esc(b.date)}" aria-label="Data">
        <input data-i="${i}" data-f="time" type="time" value="${esc(b.time)}" aria-label="Horário"></div>
        ${issues.length ? `<span class="pill warn">Conferir: ${issues.join(", ")}</span>` : ""}
        ${b.items.length ? itemsTable(b.items) : ""}${b.note ? `<p class="muted">${esc(b.note)}</p>` : ""}
        <details class="or-raw"><summary>Como está no bloco de notas</summary><div class="xml-text">${esc(b.raw)}</div></details></div>`;
    }).join("") || `<div class="empty">Nenhum pedido precisa de conferência.</div>`;
    $("imPages").classList.toggle("hidden", pages < 2);
    $("imPage").textContent = `Página ${review.page} de ${pages}`;
    $("imPrev").disabled = review.page <= 1; $("imNext").disabled = review.page >= pages;
  }
  async function saveReview() {
    const on = review.blocks.filter(b => b.include), btn = $("imSave");
    const missing = on.filter(b => issuesOf(b).length).length;
    if (missing && !await confirmModal({title: "Salvar com pendências",
      message: `${plural(missing, "pedido está", "pedidos estão")} sem nome, data ou produto. O texto original fica guardado junto e continua pesquisável pelo que foi reconhecido.`,
      confirmText: "Salvar mesmo assim"})) return;
    btn.disabled = true;
    let saved = 0;
    try {
      const rows = new Map();
      for (const b of on) {
        const fingerprint = await sha256(b.key);
        rows.set(fingerprint, {id: uid(), cooperado: clean(b.name) || NO_NAME, load_date: b.date || null, load_time: b.time || "",
          items: b.items, note: b.note, ...(v24 ? {invoice: b.invoice} : {}), raw: b.raw, source: "importado", fingerprint, ...(CLOUD ? {created_by: me.id} : {})});
      }
      const all = [...rows.values()];
      for (let i = 0; i < all.length; i += 200) {
        btn.textContent = `Salvando ${i} de ${all.length}...`;
        saved += await upsertRows(all.slice(i, i + 200), true);
      }
      const repeated = on.length - saved;
      closeReview(); page = 1; await refresh(); remind();
      toast(`${plural(saved, "pedido importado", "pedidos importados")}.` +
        (repeated ? ` ${plural(repeated, "repetido ficou", "repetidos ficaram")} de fora.` : ""), false, 7000);
    } catch (e) {
      btn.disabled = false; reviewSummary();
      toast(`Parou depois de ${saved} pedidos: ${e.message} Pode tentar de novo: o que já entrou não duplica.`, true, 9000);
    }
  }

  /* ================= backup ================= */
  async function lastBackup() {
    if (!CLOUD) return Number(localStorage.getItem(LS_BACKUP)) || 0;
    const {data, error} = await sb.from("backup_log").select("created_at").order("created_at", {ascending: false}).limit(1);
    if (error) throw new Error(error.message);
    return data && data[0] ? new Date(data[0].created_at).getTime() : 0;
  }
  async function markBackup() {
    localStorage.setItem(LS_BACKUP, String(Date.now()));
    if (CLOUD && ready) await sb.from("backup_log").insert({created_by: me.id});
    $("backupReminder").classList.add("hidden");
  }
  /* uma vez por semana, para o administrador (o backup é de todos: um faz, vale para os outros) */
  async function remind() {
    const box = $("backupReminder");
    box.classList.add("hidden");
    if (!isAdmin() || Number(localStorage.getItem(LS_SNOOZE)) > Date.now()) return;
    try {
      if (!ready) return;
      const last = await lastBackup();
      if (Date.now() - last < WEEK) return;
      $("backupReminderText").textContent = last
        ? `O último backup foi baixado em ${new Date(last).toLocaleDateString("pt-BR")}. Baixe um novo e guarde fora deste computador.`
        : "Ainda não há backup registrado. Baixe um e guarde fora deste computador.";
      box.classList.remove("hidden");
    } catch { /* sem internet: lembra na próxima vez */ }
  }
  async function backupData() {
    if (CLOUD && !ready && !await checkReady()) return {};
    return {orders: await allRows()};
  }
  async function restore(rows) {
    if (!Array.isArray(rows) || !rows.length) return 0;
    let n = 0;
    const ok = rows.filter(r => r && r.id && r.cooperado && Array.isArray(r.items))
      .map(({invoice, ...r}) => v24 ? {...r, invoice: invoice || ""} : r);
    for (let i = 0; i < ok.length; i += 200) {
      const part = ok.slice(i, i + 200);
      try { n += await upsertRows(part); }
      catch (e) {
        if (e.code !== "23505") throw e;
        for (const r of part) { // o mesmo texto já foi importado de novo com outro número
          try { n += await upsertRows([r]); } catch (x) { if (x.code !== "23505") throw x; }
        }
      }
    }
    return n;
  }

  /* ================= ligação com a página ================= */
  function bind() {
    if (bound) return; bound = true;
    $("orMore").open = innerWidth > 1000; // no celular a lista vem primeiro
    let timer;
    const search = () => { clearTimeout(timer); timer = setTimeout(() => { page = 1; refresh(); }, 300); };
    ["orQ", "orFrom", "orTo", "orNf"].forEach(id => $(id).oninput = search);
    $("orNfField").classList.toggle("hidden", !v24);
    $("orClear").onclick = () => { ["orQ", "orFrom", "orTo", "orNf"].forEach(id => $(id).value = ""); page = 1; refresh(); };
    $("orPrev").onclick = () => { page--; refresh(); };
    $("orNext").onclick = () => { page++; refresh(); };
    $("orExcel").onclick = e => exportRows(e.currentTarget, "xlsx");
    $("orTxt").onclick = e => exportRows(e.currentTarget, "txt");
    $("orWipe").onclick = removeImported;
    $("orImport").onclick = () => $("orFile").click();
    $("orFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; openFile(f); };
    $("orList").onclick = async e => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset, r = list[d.edit ?? d.photo ?? d.copy ?? d.del];
      if (d.edit !== undefined) editOrder(r);
      if (d.photo !== undefined) Loading.openSaved(r);
      if (d.copy !== undefined) toast(await copyText(orderToText(r)) ? "Texto do pedido copiado." : "Não consegui copiar.", false);
      if (d.del !== undefined) removeOrder(r);
    };
    $("imMode").onchange = e => parseReview(e.target.value);
    $("imIssues").onchange = e => { review.onlyIssues = e.target.checked; review.page = 1; renderReview(); };
    $("imPrev").onclick = () => { review.page--; renderReview(); };
    $("imNext").onclick = () => { review.page++; renderReview(); };
    $("imCancel").onclick = closeReview;
    $("imSave").onclick = saveReview;
    $("imList").onchange = e => {
      const {i, f} = e.target.dataset; if (i === undefined) return;
      const b = review.blocks[i];
      b[f] = f === "include" ? e.target.checked : f === "name" ? e.target.value.toUpperCase() : e.target.value;
      if (f === "date") b.guessed = false;
      if (f === "include") e.target.closest(".im-card").classList.toggle("off", !b.include);
      reviewSummary();
    };
  }
  async function start() { // depois do login
    try { await checkReady(); } catch { ready = false; }
    $("ldSetup").classList.toggle("hidden", !(CLOUD && isAdmin() && !(ready && v24 && v25 && v28)));
    $("ldSetupCopy").onclick = async () => {
      try {
        const res = await fetch("supabase-atualizacao.sql");
        if (!res.ok) throw new Error();
        if (!await copyText(await res.text())) throw new Error();
        toast("Código copiado. Cole no SQL Editor do Supabase e clique em Run.");
      } catch { toast("Não consegui copiar. Abra o arquivo supabase-atualizacao.sql no GitHub.", true); }
    };
    if (!canLoading()) return;
    $("backupNow").onclick = () => $("backupBtn").click();
    $("backupLater").onclick = () => {
      localStorage.setItem(LS_SNOOZE, String(Date.now() + 864e5));
      $("backupReminder").classList.add("hidden");
    };
    remind();
  }
  Nav.addLayer({isOpen: () => !!review && area === "loading" && !$("ldOrdersView").classList.contains("hidden"), close: closeReview, dirty: () => true});
  function open() { bind(); refresh(); }
  return {start, open, saveFile, hasV24: () => v24, hasV28: () => v28, upToDate: () => v24 && v25, renameCooperado, savePhoto, markBackup, backupData, restore, checkReady, isReady: () => ready,
    parseNotepad, parseItem, orderToText, decodeText};
})();
window.Orders = Orders;
