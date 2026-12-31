/* COAP — Carregamentos (v2.9.0)
   1) Lotes para o WhatsApp: lê a planilha "Reservas" do WMS, soma por
      produto + lote e monta o texto pronto para copiar.
   2) Montar pedido: tabela do cooperado (produto, quantidade, pedido,
      data e horário do carregamento). Gera a imagem JPG e a planilha
      para importar a separação no Wemov.
   Usa as funções comuns do app.js ($, esc, toast, openModal, sb...).
   O arquivo do Excel é lido no próprio navegador; não é enviado a lugar nenhum. */
"use strict";
const Loading = (() => {
  const LS_COOP = "coap_cooperados_v1", LS_NAMES = "coap_nomes_produtos_v1";
  const draftKey = () => "coap_foto_pedido_v1_" + (me ? me.id : "anon");
  let started = false;
  let cooperados = [];          // [{id, name}]
  let productNames = new Map(); // SKU -> nome corrigido pela pessoa
  // produtos da foto do pedido: ficam na mesma tabela, com este começo no código
  const PH = "FOTO:";
  let cloudReady = false;       // tabelas da v2.3 já existem no Supabase?
  let sheet = null;             // resultado da leitura do Excel
  let load = null;              // carga escolhida
  let photo = null;             // rascunho da foto

  /* ---------- leitura da planilha ---------- */
  const fold = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase().replace(/\s+/g, " ").trim();
  function cellText(cell) {
    let v = cell ? cell.value : null;
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("result" in v) v = v.result;
      else if (v.richText) v = v.richText.map(t => t.text).join("");
      else if ("text" in v) v = v.text && v.text.richText
        ? v.text.richText.map(t => t.text).join("") : v.text;
      else v = "";
    }
    if (v instanceof Date) return v.toISOString().slice(0, 10).split("-").reverse().join("/");
    return String(v ?? "").trim();
  }
  function toNumber(text) {
    let s = String(text ?? "").trim();
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = Number(s);
    return s === "" || !Number.isFinite(n) ? null : n;
  }
  const round = n => Math.round(n * 1000) / 1000;
  const qtyText = n => String(round(n)).replace(".", ",");
  function unitText(u) {
    const k = fold(u);
    return k === "L" ? "L" : k.toLowerCase();
  }
  /* "4855/4856 - ROMULO FERRAZ (04/01 AS 08:30)" -> partes */
  function parseOrderCell(text) {
    let rest = String(text || "").trim(), day = "", time = "", orders = [];
    const when = rest.match(/\(?\s*(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\s*(?:[AÀÁ]S)?\s*(?:(\d{1,2})[:Hh](\d{2})?)?\s*\)?\s*$/i);
    if (when) {
      day = when[1].padStart(2, "0") + "/" + when[2].padStart(2, "0");
      if (when[3]) time = when[3].padStart(2, "0") + ":" + (when[4] || "00");
      rest = rest.slice(0, when.index).trim();
    }
    const nums = rest.match(/^(\d[\d\s\/,;]*?)\s*[-–]\s*/);
    if (nums) {
      orders = nums[1].split(/[^\d]+/).filter(Boolean);
      rest = rest.slice(nums[0].length);
    }
    return {name: rest.replace(/[-–\s]+$/, "").trim(), orders, day, time};
  }
  /* Títulos exatos: a planilha tem LOTE e LOTE RESERVADO, QUANTIDADE e
     ENCONTRADO, SITUAÇÃO e SITUAÇÃO PEDIDO — nunca comparar "por pedaço". */
  const COLUMNS = {order: "PEDIDO", sku: "SKU", product: "PRODUTO",
    unit: "UNIDADE DE MEDIDA", lot: "LOTE RESERVADO", lotOrder: "LOTE",
    found: "ENCONTRADO", running: "QUANTIDADE", status: "SITUACAO",
    canceled: "CANCELADO"};
  const REQUIRED = {product: "PRODUTO", unit: "UNIDADE DE MEDIDA",
    lot: "LOTE RESERVADO", found: "ENCONTRADO"};
  function findHeader(wb) {
    let best = null;
    for (const ws of wb.worksheets) {
      for (let r = 1; r <= Math.min(ws.rowCount, 15); r++) {
        const map = {};
        ws.getRow(r).eachCell((cell, c) => {
          const title = fold(cellText(cell));
          for (const k in COLUMNS)
            if (COLUMNS[k] === title && !map[k]) map[k] = c;
        });
        const missing = Object.keys(REQUIRED).filter(k => !map[k]);
        if (!missing.length) return {ws, row: r, map};
        if (map.product && (!best || missing.length < best.length)) best = missing;
      }
    }
    throw new Error(best
      ? "faltam as colunas " + best.map(k => REQUIRED[k]).join(", ") + " na planilha."
      : "não encontrei os títulos PRODUTO, LOTE RESERVADO e ENCONTRADO. É a planilha de Reservas?");
  }
  function parseWorkbook(wb) {
    const {ws, row, map} = findHeader(wb);
    const loads = new Map();
    for (let r = row + 1; r <= ws.rowCount; r++) {
      const get = k => map[k] ? cellText(ws.getRow(r).getCell(map[k])) : "";
      const name = get("product").replace(/\s+/g, " ");
      if (!name) continue;
      const rawOrder = get("order");
      if (!loads.has(rawOrder))
        loads.set(rawOrder, {raw: rawOrder, ...parseOrderCell(rawOrder),
          products: [], warnings: [], canceled: 0, rows: 0});
      const ld = loads.get(rawOrder);
      if (["SIM", "S", "TRUE"].includes(fold(get("canceled")))) { ld.canceled++; continue; }
      ld.rows++;
      const unit = unitText(get("unit"));
      const key = fold(name) + "|" + unit;
      let p = ld.products.find(x => x.key === key);
      if (!p) ld.products.push(p = {key, sku: get("sku"), original: name,
        name, unit, lots: [], total: 0, asked: 0, open: false});
      const status = fold(get("status"));
      if (status && status !== "CONCLUIDO") p.open = true;
      p.asked = Math.max(p.asked, toNumber(get("running")) || 0);
      const qty = toNumber(get("found"));
      if (!qty) { p.open = true; continue; }
      const lotName = get("lot") || get("lotOrder");
      const lot = p.lots.find(x => x.lot === lotName);
      if (lot) lot.qty = round(lot.qty + qty);
      else p.lots.push({lot: lotName, qty});
      p.total = round(p.total + qty);
    }
    const list = [...loads.values()].filter(l => l.products.length);
    if (!list.length) throw new Error("a planilha não tem nenhum produto para listar.");
    for (const ld of list) {
      if (ld.canceled) ld.warnings.push(`${ld.canceled} linha(s) cancelada(s) ficaram de fora.`);
      for (const p of ld.products) {
        // QUANTIDADE é acumulada na planilha: o maior valor é o total pedido
        if (p.asked > p.total)
          ld.warnings.push(`${p.name}: a planilha pede ${qtyText(p.asked)}${p.unit}, mas os lotes somam ${qtyText(p.total)}${p.unit}.`);
        else if (p.open)
          ld.warnings.push(`${p.name}: tem linha sem quantidade encontrada ou ainda não concluída.`);
        if (p.lots.some(l => !l.lot)) ld.warnings.push(`${p.name}: tem quantidade sem lote.`);
      }
    }
    return {loads: list};
  }
  /* "111-26-84000" e "009_26_14050" -> "111-26" / "009-26".
     Se dois lotes do produto ficarem iguais depois de encurtar, mantém completo. */
  const shortLot = lot => {
    const m = String(lot).match(/^([A-Z]*\d+)[-_](\d{2})[-_]\d{4,}$/i);
    return m ? m[1] + "-" + m[2] : lot;
  };
  function lotLabels(lots, shorten) {
    if (!shorten) return lots.map(l => l.lot);
    const short = lots.map(l => shortLot(l.lot));
    return lots.map((l, i) =>
      short.filter(s => s === short[i]).length > 1 ? l.lot : short[i]);
  }
  function buildText(products, {spaced = true, shorten = true} = {}) {
    return products.filter(p => !p.hidden).map(p => {
      const labels = lotLabels(p.lots, shorten);
      const head = (spaced ? "* " : "- ") + p.name +
        (p.lots.length !== 1 ? ` ${qtyText(p.total)}${p.unit}` : "");
      return [head, ...p.lots.map((l, i) =>
        `${qtyText(l.qty)}${p.unit} LOTE:${labels[i] || "SEM LOTE"}`)].join("\n");
    }).join(spaced ? "\n\n" : "\n");
  }

  /* ---------- cooperados e nomes de produto salvos ---------- */
  const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const sortCoops = () => cooperados.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  async function loadSaved() {
    cloudReady = false;
    let problem = "";
    if (CLOUD) {
      const [c, n] = await Promise.all([
        sb.from("cooperados").select("id,name").order("name"),
        sb.from("product_names").select("sku,name").order("sku").limit(1000)]);
      const err = c.error || n.error;
      if (!err) {
        cloudReady = true;
        cooperados = c.data || [];
        const rows = n.data || [];
        for (let more = rows.length === 1000; more;) { // o banco entrega de 1000 em 1000
          const {data} = await sb.from("product_names").select("sku,name").order("sku").range(rows.length, rows.length + 999);
          rows.push(...(data || [])); more = !!data && data.length === 1000;
        }
        productNames = new Map(rows.map(r => [r.sku, r.name]));
      } else if (!["42P01", "PGRST205"].includes(err.code)) problem = err.message;
    }
    await Orders.checkReady();
    if (!cloudReady) {
      cooperados = readLS(LS_COOP, []);
      productNames = new Map(readLS(LS_NAMES, []));
    }
    sortCoops();
    if (problem) toast("Não consegui carregar os cooperados salvos: " + problem, true);
  }
  const cleanName = v => String(v || "").replace(/\s+/g, " ").trim().toUpperCase();
  const sameName = (a, b) => fold(a) === fold(b);
  async function addCooperado(value) {
    const name = cleanName(value);
    if (!name) { toast("Escreva o nome do cooperado.", true); return; }
    if (cooperados.some(c => sameName(c.name, name))) { toast("Esse cooperado já está salvo."); return; }
    try {
      if (cloudReady) {
        const {data, error} = await sb.from("cooperados").insert({name}).select("id,name").single();
        if (error) throw new Error(error.message);
        cooperados.push(data);
      } else { cooperados.push({id: uid(), name}); writeLS(LS_COOP, cooperados); }
      sortCoops(); renderCoops(); toast("Cooperado salvo.");
    } catch (e) { toast("Não consegui salvar: " + e.message, true); }
  }
  async function removeCooperado(c) {
    if (await confirmModal({title: "Apagar nome salvo", confirmText: "Apagar", danger: true,
      message: `Tirar <b>${esc(c.name)}</b> da lista de nomes? Os pedidos já salvos continuam.`})) {
      try {
        if (cloudReady) {
          const {error} = await sb.from("cooperados").delete().eq("id", c.id);
          if (error) throw new Error(error.message);
        }
        cooperados = cooperados.filter(x => x.id !== c.id);
        if (!cloudReady) writeLS(LS_COOP, cooperados);
        renderCoops(); toast("Nome apagado.");
      } catch (e) { toast("Não consegui apagar: " + e.message, true); }
    }
    openManager();
  }
  function editCooperado(c) {
    openModal("Editar nome", `<form id="coopForm">
      <div class="field"><label for="coopName">Nome do cooperado</label><input id="coopName" value="${esc(c.name)}" autocomplete="off"></div>
      <label class="checkline"><input type="checkbox" id="coopOrders" checked> Trocar também nos pedidos já salvos</label>
      <div class="modal-actions"><button type="button" class="btn secondary" id="coopBack">Voltar</button>
      <button class="btn" type="submit" id="coopSave">Salvar</button></div></form>`, {back: openManager});
    $("coopBack").onclick = openManager;
    $("coopForm").onsubmit = async e => {
      e.preventDefault();
      const name = cleanName($("coopName").value), old = c.name;
      if (!name) { toast("Escreva o nome do cooperado.", true); return; }
      if (cooperados.some(x => x.id !== c.id && sameName(x.name, name))) { toast("Já existe um cooperado salvo com esse nome.", true); return; }
      const alsoOrders = $("coopOrders").checked;
      $("coopSave").disabled = true;
      try {
        if (cloudReady) {
          const {error} = await sb.from("cooperados").update({name}).eq("id", c.id);
          if (error) throw new Error(error.message);
        }
        c.name = name; sortCoops();
        if (!cloudReady) writeLS(LS_COOP, cooperados);
        const n = alsoOrders ? await Orders.renameCooperado(old, name) : 0;
        if (sameName(photo.name, old)) {
          photo.name = name;
          if (photo.saved && alsoOrders) photo.saved.name = fold(name);
          saveDraft(); $("phName").value = name; renderPreview();
        }
        renderCoops(); openManager();
        toast("Nome alterado" + (n ? ` e trocado em ${n} pedido${n === 1 ? "" : "s"}.` : "."));
      } catch (err) { $("coopSave").disabled = false; toast("Não consegui alterar: " + err.message, true); }
    };
  }
  function openManager() {
    openModal("Cooperados salvos", `
      <form class="coop-add" id="coopAdd"><input id="coopNew" placeholder="Novo nome" aria-label="Novo nome" autocomplete="off"><button class="btn">Salvar</button></form>
      ${cooperados.length > 8 ? `<input class="coop-search" id="coopSearch" type="search" placeholder="Procurar" aria-label="Procurar cooperado">` : ""}
      <div class="coop-list" id="coopList"></div>`, {noFocus: true});
    const draw = () => {
      const f = fold($("coopSearch") ? $("coopSearch").value : "");
      $("coopList").innerHTML = cooperados.filter(c => fold(c.name).includes(f)).map(c => `<div class="coop-row">
        <button class="coop-pick" data-pick="${esc(c.id)}">${esc(c.name)}</button>
        <button class="smallbtn" data-edit="${esc(c.id)}" aria-label="Editar ${esc(c.name)}">${icon("pencil")}<span>Editar</span></button>
        <button class="smallbtn dangertext" data-del="${esc(c.id)}" aria-label="Apagar ${esc(c.name)}">${icon("trash")}<span>Apagar</span></button></div>`).join("") ||
        `<p class="muted">${cooperados.length ? "Nenhum nome encontrado." : "Nenhum nome salvo ainda."}</p>`;
    };
    draw();
    if ($("coopSearch")) $("coopSearch").oninput = draw;
    $("coopAdd").onsubmit = async e => { e.preventDefault(); await addCooperado($("coopNew").value); openManager(); };
    $("coopList").onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      const c = cooperados.find(x => x.id === (b.dataset.pick || b.dataset.edit || b.dataset.del));
      if (b.dataset.edit) editCooperado(c);
      else if (b.dataset.del) removeCooperado(c);
      else { photo.name = $("phName").value = c.name; saveDraft(); renderCoops(); renderPreview(); closeModal(); }
    };
  }
  /* ---------- produtos da foto: lista própria, cresce sozinha ---------- */
  const WM = "WEMOV:"; // veio do cadastro do Wemov: código no "sku"; nome exato + tab + unidade no "name"
  const productOf = (key, value) => {
    const coded = key.startsWith(WM), [raw, unit = ""] = String(value).split("\t");
    return {key, raw, name: cleanProduct(raw), unit, code: coded ? key.slice(WM.length) : ""};
  };
  let catalog = null; // montado uma vez e refeito quando a lista muda
  function products() {
    if (catalog) return catalog;
    const list = [...productNames].filter(([k]) => k.startsWith(WM) || (k.startsWith(PH) && k !== PH))
      .map(([k, v]) => productOf(k, v)).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const byName = new Map(), byCode = new Map();
    for (const p of list) { if (p.code || !byName.has(fold(p.name))) byName.set(fold(p.name), p); if (p.code) byCode.set(p.code, p); }
    return catalog = {list, byName, byCode};
  }
  const productByName = v => products().byName.get(fold(v)) || products().byCode.get(String(v ?? "").trim());
  // linha com só o código do produto passa a ter o nome
  function codesToNames() {
    let n = 0;
    if (photo) for (const r of photo.rows) { const p = products().byCode.get(r.product.trim()); if (p) { r.product = p.name; n++; } }
    if (n) { saveDraft(); renderRows(); renderPreview(); }
  }
  const cleanProduct = v => String(v ?? "").replace(/\s+/g, " ").trim();
  /* guarda os que ainda não estão na lista e devolve quantos entraram */
  async function learnProducts(names, mark) {
    const fresh = new Map();
    for (const v of names) {
      const name = cleanProduct(v), key = PH + fold(name);
      if (name && !productNames.has(key) && !productByName(name)) fresh.set(key, name);
    }
    const n = fresh.size;
    if (mark) fresh.set(PH, "-"); // já aproveitou os pedidos antigos: não repete
    if (!fresh.size) return 0;
    if (cloudReady) {
      const {error} = await sb.from("product_names").upsert([...fresh].map(([sku, name]) => ({sku, name})), {onConflict: "sku", ignoreDuplicates: true});
      if (error) throw new Error(error.message);
    }
    fresh.forEach((name, key) => productNames.set(key, name));
    if (!cloudReady) writeLS(LS_NAMES, [...productNames]);
    renderProductList();
    return n;
  }
  /* na primeira vez, começa com o que já foi escrito nas fotos salvas */
  async function seedProducts() {
    if (productNames.has(PH) || (CLOUD && !(cloudReady && Orders.isReady()))) return;
    try {
      const rows = CLOUD ? await fetchAllRows(() => sb.from("loading_orders").select("id,items").eq("source", "foto").order("id"))
        : ((await Orders.backupData()).orders || []).filter(r => r.source === "foto");
      await learnProducts(rows.flatMap(r => (r.items || []).map(i => i.product)), true);
    } catch { /* tenta de novo na próxima vez */ }
  }
  function renderProductList() {
    catalog = null;
    const {list} = products();
    $("phProducts").innerHTML = list.map(p => `<option value="${esc(p.name)}"${p.code ? ` label="Código ${esc(p.code)}"` : ""}>`).join("");
    renderCodes();
    $("phProdManage").textContent = list.length ? `Produtos salvos (${list.length})` : "Produtos salvos";
  }
  async function dropProduct(key) {
    if (cloudReady) {
      const {error} = await sb.from("product_names").delete().eq("sku", key);
      if (error) throw new Error(error.message);
    }
    productNames.delete(key);
    if (!cloudReady) writeLS(LS_NAMES, [...productNames]);
    renderProductList();
  }
  function editProduct(p) {
    openModal("Editar produto", `<form id="prodForm">
      <div class="field"><label for="prodName">Nome do produto</label><input id="prodName" value="${esc(p.name)}" autocomplete="off"></div>
      <div class="field" style="margin-top:12px"><label for="prodCode">Código do produto no Wemov (SKU)</label><input id="prodCode" value="${esc(p.code)}" inputmode="numeric" autocomplete="off"></div>
      <p class="muted">Para a planilha funcionar, o nome e o código precisam estar iguais aos do Wemov. Mudar aqui não altera os pedidos já salvos.</p>
      <div class="modal-actions"><button type="button" class="btn secondary" id="prodBack">Voltar</button>
      <button class="btn" type="submit" id="prodSave">Salvar</button></div></form>`, {back: openProducts});
    $("prodBack").onclick = openProducts;
    $("prodForm").onsubmit = async e => {
      e.preventDefault();
      const name = cleanProduct($("prodName").value), code = $("prodCode").value.trim();
      const key = code ? WM + code : PH + fold(name), twin = productByName(name);
      if (!name) { toast("Escreva o nome do produto.", true); return; }
      if (key !== p.key && productNames.has(key)) { toast(code ? "Já existe um produto com esse código." : "Esse produto já está salvo.", true); return; }
      if (twin && twin.key !== p.key) { toast("Já existe um produto com esse nome.", true); return; }
      const value = (name === p.name ? p.raw : name) + (p.unit ? "\t" + p.unit : ""); // guarda os espaços do cadastro
      $("prodSave").disabled = true;
      try {
        if (cloudReady) {
          const {error} = await sb.from("product_names").upsert({sku: key, name: value, updated_at: new Date().toISOString()});
          if (error) throw new Error(error.message);
        }
        productNames.set(key, value);
        if (key !== p.key) await dropProduct(p.key);
        if (!cloudReady) writeLS(LS_NAMES, [...productNames]);
        renderProductList(); openProducts(); toast("Produto alterado.");
      } catch (err) { $("prodSave").disabled = false; toast("Não consegui alterar: " + err.message, true); }
    };
  }
  function openProducts() {
    const total = products().list.length;
    openModal("Produtos salvos", `
      <p class="muted" style="margin-top:0">Toque em um nome para colocar no pedido. Produto novo entra aqui sozinho quando você salva o pedido ou gera a foto.</p>
      <div class="prod-import"><button class="btn secondary" id="prodImport">Importar cadastro do Wemov</button>
        <span class="muted">Planilha .xlsx com código e nome. O que já está aqui não duplica.</span>
        <input id="prodFile" type="file" accept=".xlsx" hidden></div>
      <form class="coop-add" id="prodAdd"><input id="prodNew" placeholder="Novo produto" aria-label="Novo produto" autocomplete="off"><button class="btn">Salvar</button></form>
      ${total > 8 ? `<input class="coop-search" id="prodSearch" type="search" placeholder="Procurar por nome ou código" aria-label="Procurar produto">` : ""}
      <div class="coop-list" id="prodList"></div>`, {noFocus: true});
    const draw = () => {
      const words = fold($("prodSearch") ? $("prodSearch").value : "").split(" "), {list} = products();
      $("prodList").innerHTML = list.filter(p => words.every(w => (fold(p.name) + " " + p.code).includes(w))).map(p => `<div class="coop-row">
        <button class="coop-pick" data-pick="${esc(p.key)}">${esc(p.name)}<small>${p.code ? "Código " + esc(p.code) : "Sem código do Wemov"}</small></button>
        <button class="smallbtn" data-edit="${esc(p.key)}" aria-label="Editar ${esc(p.name)}">${icon("pencil")}<span>Editar</span></button>
        <button class="smallbtn dangertext" data-del="${esc(p.key)}" aria-label="Apagar ${esc(p.name)}">${icon("trash")}<span>Apagar</span></button></div>`).join("") ||
        `<p class="muted">${list.length ? "Nenhum produto encontrado." : "Nenhum produto salvo ainda."}</p>`;
    };
    draw();
    if ($("prodSearch")) $("prodSearch").oninput = draw;
    $("prodImport").onclick = () => $("prodFile").click();
    $("prodFile").onchange = e => importProducts(e.target.files[0]);
    $("prodAdd").onsubmit = async e => {
      e.preventDefault();
      const name = cleanProduct($("prodNew").value);
      if (!name) { toast("Escreva o nome do produto.", true); return; }
      try { toast(await learnProducts([name]) ? "Produto salvo." : "Esse produto já está salvo."); $("prodNew").value = ""; draw(); }
      catch (err) { toast("Não consegui salvar: " + err.message, true); }
    };
    $("prodList").onclick = async e => {
      const b = e.target.closest("button"); if (!b) return;
      const key = b.dataset.pick || b.dataset.edit || b.dataset.del, p = productOf(key, productNames.get(key));
      if (b.dataset.edit) { editProduct(p); return; }
      if (b.dataset.del) {
        try { await dropProduct(key); draw(); toast(p.name + " saiu da lista."); }
        catch (err) { toast("Não consegui apagar: " + err.message, true); }
        return;
      }
      let i = photo.rows.findIndex(r => !r.product.trim());
      if (i < 0) i = photo.rows.push(blankRow()) - 1;
      photo.rows[i].product = p.name;
      saveDraft(); renderRows(); renderPreview(); closeModal();
      document.querySelector(`#phRows [data-row="${i}"][data-field="qty"]`).focus();
    };
  }
  /* ---------- cadastro de produtos exportado do Wemov ---------- */
  const CATALOG = {code: ["CODIGO (SKU)", "SKU", "CODIGO", "CODIGO DO PRODUTO", "CODIGO DO PRODUTO (SKU)"],
    name: ["NOME", "PRODUTO", "NOME DO PRODUTO", "DESCRICAO"], unit: ["UNIDADE DE MEDIDA", "UNIDADE", "UOM"]};
  // no Wemov a unidade aparece abreviada (é assim na planilha de Reservas)
  const UOM = {LITROS: "L", LITRO: "L", KILOGRAMA: "KG", QUILOGRAMA: "KG", KILOGRAMAS: "KG", DOSE: "DS", DOSES: "DS", UNIDADE: "UN"};
  function rawText(cell) { // sem aparar: há nomes que começam com espaço no Wemov
    const v = cell.value;
    return typeof v === "string" ? v : v && v.richText ? v.richText.map(t => t.text).join("") : cellText(cell);
  }
  function parseCatalog(wb) {
    for (const ws of wb.worksheets) for (let r = 1; r <= Math.min(ws.rowCount, 15); r++) {
      const map = {};
      ws.getRow(r).eachCell((cell, c) => { const t = fold(cellText(cell)); for (const k in CATALOG) if (!map[k] && CATALOG[k].includes(t)) map[k] = c; });
      if (!map.code || !map.name) continue;
      const out = new Map(); let skipped = 0;
      for (let n = r + 1; n <= ws.rowCount; n++) {
        const row = ws.getRow(n), code = cellText(row.getCell(map.code)), raw = rawText(row.getCell(map.name)).replace(/[\t\r\n]+/g, " ");
        if (!code && !raw.trim()) continue;
        if (!code || !raw.trim() || out.has(code)) { skipped++; continue; }
        const u = map.unit ? fold(cellText(row.getCell(map.unit))) : "";
        out.set(code, {raw, unit: UOM[u] || u});
      }
      if (out.size) return {items: out, skipped};
    }
    throw new Error("não encontrei as colunas de código (SKU) e nome do produto.");
  }
  async function importProducts(file) {
    if (!file) return;
    const btn = $("prodImport"); btn.disabled = true; btn.textContent = "Lendo a planilha...";
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error("escolha um arquivo .xlsx. Se for .xls, abra no Excel e salve como .xlsx.");
      if (!window.ExcelJS) throw new Error("o leitor de Excel não carregou. Confira a internet e atualize a página.");
      const wb = new ExcelJS.Workbook();
      try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new Error("o arquivo não abriu como planilha Excel."); }
      const {items, skipped} = parseCatalog(wb);
      const fresh = [], renamed = [], replaced = [];
      let same = 0;
      for (const [code, {raw, unit}] of items) {
        const key = WM + code, value = raw + (unit ? "\t" + unit : ""), had = productNames.get(key);
        if (had === undefined) {
          fresh.push([key, value]);
          const loose = PH + fold(raw); // o mesmo nome já estava na lista, só que sem código
          if (productNames.has(loose)) replaced.push(loose);
        } else if (had.split("\t")[0] !== raw) renamed.push([key, value]);
        else same++;
      }
      let update = false;
      if (renamed.length) update = await confirmModal({title: "Nome diferente no Wemov", confirmText: "Usar o nome da planilha", cancelText: "Manter como está",
        message: `${renamed.length === 1 ? "1 produto já salvo tem" : renamed.length + " produtos já salvos têm"} o mesmo código, mas o nome mudou na planilha. Exemplo: <b>${esc(productOf(...renamed[0]).name)}</b>. Para importar no Wemov, o nome precisa estar igual ao de lá.`});
      const rows = [...fresh, ...(update ? renamed : [])];
      if (cloudReady) for (let i = 0; i < rows.length; i += 400) {
        const {error} = await sb.from("product_names").upsert(rows.slice(i, i + 400).map(([sku, name]) => ({sku, name, updated_at: new Date().toISOString()})));
        if (error) throw new Error(error.message);
      }
      rows.forEach(([k, v]) => productNames.set(k, v));
      for (const k of replaced) await dropProduct(k);
      if (!cloudReady) writeLS(LS_NAMES, [...productNames]);
      renderProductList(); codesToNames(); openProducts();
      toast([`${fresh.length} ${fresh.length === 1 ? "produto novo" : "produtos novos"}`, same + (update ? 0 : renamed.length) ? `${same + (update ? 0 : renamed.length)} já estavam salvos` : "",
        update ? `${renamed.length} com nome atualizado` : "", skipped ? `${skipped} linha(s) sem código, sem nome ou repetida(s) ficaram de fora` : ""].filter(Boolean).join(", ") + ".", false, 8000);
    } catch (e) {
      if ($("prodImport")) { btn.disabled = false; btn.textContent = "Importar cadastro do Wemov"; $("prodFile").value = ""; }
      toast("Não consegui importar: " + e.message, true, 8000);
    }
  }
  async function saveProductName(p) {
    if (!p.sku) return;
    const custom = p.name !== p.original;
    if (custom) productNames.set(p.sku, p.name); else productNames.delete(p.sku);
    if (!cloudReady) { writeLS(LS_NAMES, [...productNames]); return; }
    const t = sb.from("product_names");
    const {error} = custom
      ? await t.upsert({sku: p.sku, name: p.name, updated_at: new Date().toISOString()})
      : await t.delete().eq("sku", p.sku);
    if (error) toast("O nome mudou nesta lista, mas não ficou salvo: " + error.message, true);
  }

  /* ---------- tela: lotes ---------- */
  async function readFile(file) {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
      toast("Escolha um arquivo .xlsx. Se for .xls, abra no Excel e salve como .xlsx.", true); return;
    }
    $("ldFileName").textContent = "Lendo " + file.name + "...";
    try {
      if (!window.ExcelJS) throw new Error("o leitor de Excel não carregou. Confira a internet e atualize a página.");
      const wb = new ExcelJS.Workbook();
      try { await wb.xlsx.load(await file.arrayBuffer()); }
      catch { throw new Error("o arquivo não abriu como planilha Excel."); }
      sheet = parseWorkbook(wb);
      for (const ld of sheet.loads) for (const p of ld.products)
        if (productNames.has(p.sku)) p.name = productNames.get(p.sku);
      $("ldFileName").textContent = file.name; $("ldClear").classList.remove("hidden");
      $("ldLoad").innerHTML = sheet.loads.map((l, i) =>
        `<option value="${i}">${esc(l.raw || "Sem pedido informado")}</option>`).join("");
      $("ldLoadField").classList.toggle("hidden", sheet.loads.length < 2);
      chooseLoad(0);
      if (sheet.loads.length > 1)
        toast(`A planilha tem ${sheet.loads.length} carregamentos. Escolha qual quer copiar.`);
    } catch (e) {
      clearSheet();
      infoModal("Não consegui ler a planilha", esc(file.name + ": " + e.message));
    }
  }
  function clearSheet() {
    sheet = load = null;
    $("ldResult").classList.add("hidden"); $("ldLoadField").classList.add("hidden"); $("ldClear").classList.add("hidden");
    $("ldFileName").textContent = ""; $("ldText").value = ""; $("ldProducts").innerHTML = "";
  }
  async function askClear() {
    const edited = load && $("ldText").value !== buildText(load.products, textOptions());
    if (edited && !await confirmModal({title: "Limpar a planilha", confirmText: "Limpar", danger: true,
      message: "Você mudou o texto à mão. Limpar apaga essas mudanças."})) return;
    clearSheet(); toast("Planilha limpa. Os nomes corrigidos continuam salvos.");
  }
  function chooseLoad(i) {
    load = sheet.loads[i];
    $("ldResult").classList.remove("hidden");
    $("ldTitle").textContent = load.name || "Carregamento";
    $("ldInfo").textContent = [
      load.day && `Carregamento ${load.day}${load.time ? " às " + load.time : ""}`,
      load.orders.length && "Pedidos " + load.orders.join(", "),
      `${load.products.length} produto${load.products.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
    $("ldWarnings").innerHTML = load.warnings.map(w => `<div>${esc(w)}</div>`).join("");
    $("ldWarnings").classList.toggle("hidden", !load.warnings.length);
    renderProducts(); renderText();
  }
  const textOptions = () => ({spaced: $("ldStyle").value === "space", shorten: $("ldShort").checked});
  function renderText() {
    if (load) $("ldText").value = buildText(load.products, textOptions());
  }
  function renderProducts() {
    const {shorten} = textOptions();
    $("ldProducts").innerHTML = load.products.map((p, i) => {
      const labels = lotLabels(p.lots, shorten);
      return `<div class="ld-product${p.hidden ? " off" : ""}">
        <div class="ld-product-head">
          <input type="checkbox" data-show="${i}" ${p.hidden ? "" : "checked"} aria-label="Incluir ${esc(p.name)} no texto">
          <input class="ld-name" data-name="${i}" value="${esc(p.name)}" aria-label="Nome do produto">
          <b>${qtyText(p.total)}${esc(p.unit)}</b>
          <button class="smallbtn ld-move" data-up="${i}" ${i ? "" : "disabled"} aria-label="Subir ${esc(p.name)}">↑</button>
          <button class="smallbtn ld-move" data-down="${i}" ${i < load.products.length - 1 ? "" : "disabled"} aria-label="Descer ${esc(p.name)}">↓</button>
        </div>
        <div class="ld-lots">${p.lots.map((l, j) =>
          `<span>${qtyText(l.qty)}${esc(p.unit)} · lote ${esc(labels[j] || "SEM LOTE")}</span>`).join("")}</div>
        ${p.name !== p.original ? `<div class="ld-original">Na planilha: ${esc(p.original)}
          <button class="linkbtn" data-reset="${i}">Voltar ao nome da planilha</button></div>` : ""}
      </div>`;
    }).join("");
  }
  function moveIn(list, i, step) {
    const [x] = list.splice(i, 1);
    list.splice(i + step, 0, x);
  }
  function renameProduct(i, value) {
    const p = load.products[i];
    const name = value.replace(/\s+/g, " ").trim() || p.original;
    if (name !== p.name) { p.name = name; saveProductName(p); }
    renderProducts(); renderText();
  }
  async function copyLots() {
    const text = $("ldText").value;
    if (!text.trim()) { toast("Não há texto para copiar.", true); return; }
    if (await copyText(text)) toast("Texto copiado. É só colar no WhatsApp.");
    else { $("ldText").focus(); $("ldText").select(); toast("Não consegui copiar sozinho. O texto está selecionado: copie manualmente.", true); }
  }

  /* ---------- tela: foto do pedido ---------- */
  const blankRow = () => ({product: "", qty: "", order: ""});
  const rowFilled = r => !!(r.product || r.qty || r.order).trim();
  const blankPhoto = () => ({name: "", date: "", time: "", rows: [blankRow(), blankRow(), blankRow()]});
  const saveDraft = () => writeLS(draftKey(), photo);
  /* A planilha traz só dia/mês: usa o ano que deixa a data mais perto de hoje. */
  function dayToISO(day, today = new Date()) {
    const [d, m] = day.split("/").map(Number);
    const options = [-1, 0, 1].map(k => new Date(today.getFullYear() + k, m - 1, d))
      .filter(x => x.getDate() === d && x.getMonth() === m - 1)
      .sort((a, b) => Math.abs(a - today) - Math.abs(b - today));
    if (!options.length) return "";
    const x = options[0];
    return `${x.getFullYear()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const footerText = p => "CARREGAMENTO" +
    (p.date ? " " + p.date.slice(8, 10) + "/" + p.date.slice(5, 7) : "") +
    (p.time ? " AS " + p.time : "");
  /* Colar direto do Excel: PRODUTO | QUANTIDADE | PEDIDO. Aceita a tabela
     inteira, com o nome do cooperado em cima e o carregamento embaixo. */
  function parsePasted(text) {
    const out = {name: "", day: "", time: "", rows: []};
    const lines = text.replace(/\r/g, "").split("\n")
      .map(l => l.split("\t").map(c => c.trim())).filter(c => c.some(Boolean));
    const head = lines.findIndex(c => fold(c[0]) === "PRODUTO");
    if (head > 0) out.name = lines[head - 1].filter(Boolean).join(" ");
    for (const c of lines.slice(head + 1)) {
      if (/^CARREGAMENTO\b/.test(fold(c[0]))) {
        const w = parseOrderCell(c[0]); out.day = w.day; out.time = w.time; continue;
      }
      out.rows.push({product: c[0] || "", qty: c[1] || "", order: c[2] || ""});
    }
    return out;
  }
  function renderCoops() {
    $("phNames").innerHTML = cooperados.map(c => `<option value="${esc(c.name)}">`).join("");
    const name = cleanName(photo.name);
    $("phManage").textContent = cooperados.length ? `Nomes salvos (${cooperados.length})` : "Nomes salvos";
    $("phNameClear").classList.toggle("hidden", !name);
    $("phSave").classList.toggle("hidden", !name || cooperados.some(c => sameName(c.name, name)));
  }
  function renderPhotoForm() {
    $("phName").value = photo.name; $("phDate").value = photo.date; $("phTime").value = photo.time;
    renderCoops(); renderRows(); renderPreview();
  }
  function renderRows() {
    renderProductList();
    $("phRows").innerHTML = photo.rows.map((r, i) => `<div class="ph-row">
      <input data-row="${i}" data-field="product" list="phProducts" autocomplete="off" value="${esc(r.product)}" placeholder="Produto" aria-label="Produto da linha ${i + 1}">
      <input data-row="${i}" data-field="qty" inputmode="decimal" value="${esc(r.qty)}" placeholder="Quantidade" aria-label="Quantidade da linha ${i + 1}">
      <input data-row="${i}" data-field="order" value="${esc(r.order)}" placeholder="Pedido" aria-label="Pedido da linha ${i + 1}">
      <span class="ph-row-actions">
        <button class="smallbtn" data-rowup="${i}" ${i ? "" : "disabled"} aria-label="Subir linha ${i + 1}">↑</button>
        <button class="smallbtn" data-rowdown="${i}" ${i < photo.rows.length - 1 ? "" : "disabled"} aria-label="Descer linha ${i + 1}">↓</button>
        <button class="smallbtn dangertext" data-rowdel="${i}" aria-label="Excluir linha ${i + 1}">${icon("trash")}</button>
      </span><span class="ph-code"></span></div>`).join("");
    renderCodes();
  }
  function drawPhoto(canvas, p) {
    const S = 2, H = 29, FONT = '"Calibri","Carlito","Segoe UI",Arial,sans-serif';
    const bold = `bold 20px ${FONT}`, normal = `20px ${FONT}`;
    const rows = p.rows.filter(rowFilled);
    const title = p.name.trim() || "NOME DO COOPERADO", foot = footerText(p);
    const ctx = canvas.getContext("2d");
    const width = (t, f) => { ctx.font = f; return ctx.measureText(t).width; };
    const qtyW = Math.ceil(Math.max(width("QUANTIDADE", bold) + 12, ...rows.map(r => width(r.qty, bold) + 12)));
    const ordW = Math.ceil(Math.max(width("PEDIDO", bold) + 12, ...rows.map(r => width(r.order, bold) + 12)));
    const prodW = Math.ceil(Math.max(420, ...rows.map(r => width(r.product, normal) + 34 + 16),
      Math.max(width(title, bold), width(foot, bold)) + 24 - qtyW - ordW));
    const W = prodW + qtyW + ordW, total = (rows.length + 3) * H;
    canvas.width = (W + 2) * S; canvas.height = (total + 2) * S;
    ctx.setTransform(S, 0, 0, S, S, S);
    ctx.fillStyle = "#fff"; ctx.fillRect(-1, -1, W + 2, total + 2);
    ctx.textBaseline = "middle";
    const text = (t, x, y, font, color, align) => {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(t, x, y + H / 2 + 1);
    };
    text(title, W / 2, 0, bold, "#000", "center");
    ctx.fillStyle = "#4f6228"; ctx.fillRect(0, H, W, H);
    text("PRODUTO", 4, H, bold, "#ff0", "left");
    text("QUANTIDADE", prodW + qtyW / 2, H, bold, "#ff0", "center");
    text("PEDIDO", prodW + qtyW + ordW / 2, H, bold, "#ff0", "center");
    ctx.fillStyle = "#ebf1de"; ctx.fillRect(prodW, 2 * H, qtyW + ordW, rows.length * H);
    rows.forEach((r, i) => {
      const y = (i + 2) * H;
      text(r.product, 34, y, normal, "#000", "left");
      text(r.qty, prodW + qtyW - 4, y, bold, "#000", "right");
      text(r.order, W - 4, y, bold, "#000", "right");
    });
    text(foot, W / 2, total - H, bold, "#000", "center");
    ctx.strokeStyle = "#000"; ctx.lineWidth = 1; ctx.beginPath();
    for (let y = 0; y <= total; y += H) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    for (const x of [prodW, prodW + qtyW]) { ctx.moveTo(x, H); ctx.lineTo(x, total - H); }
    ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeRect(0, 0, W, total);
  }
  const renderPreview = () => drawPhoto($("phCanvas"), photo);
  function photoReady() {
    codesToNames();
    const rows = photo.rows.filter(rowFilled);
    const missing = !photo.name.trim() ? "o nome do cooperado"
      : !rows.length ? "pelo menos um produto"
      : rows.some(r => !r.product.trim() || !r.qty.trim() || !r.order.trim()) ? "produto, quantidade e pedido em todas as linhas"
      : !photo.date ? "a data do carregamento" : !photo.time ? "o horário do carregamento" : "";
    if (missing) toast("Falta preencher " + missing + ".", true);
    else renderPreview();
    return !missing;
  }
  const photoBlob = type => new Promise((ok, fail) =>
    $("phCanvas").toBlob(b => b ? ok(b) : fail(new Error("imagem não gerada")), type, 0.95));
  const photoFile = () => ["PEDIDO", photo.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w]+/g, "-").replace(/^-|-$/g, ""), photo.date.slice(8, 10) + "-" + photo.date.slice(5, 7)].join("-") + ".jpg";
  /* A imagem não vai para o banco: só o texto do pedido. */
  async function photoDone(message) {
    learnProducts(photo.rows.map(r => r.product)).catch(() => {}); // sem internet: entra na próxima
    try {
      await Orders.savePhoto(photo); saveDraft();
      toast(message + " Pedido guardado em Pedidos salvos.");
    } catch (e) { toast(message + " Mas o pedido não ficou salvo: " + e.message, true, 8000); }
  }
  /* ---------- planilha para importar a separação no Wemov ----------
     O Wemov cria uma separação para cada texto diferente na coluna PEDIDO.
     Por isso todas as linhas levam o mesmo texto, com todos os pedidos juntos. */
  const LS_UNIT = "coap_wemov_unidade_v1";
  const ptQty = v => { // aqui "1.500" é mil e quinhentos; "300L" vale 300
    const t = String(v ?? "").trim().replace(/\s*[A-Za-zÀ-ú]+\.?$/, "");
    return toNumber(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t);
  };
  function wemovOrder(p) {
    const orders = [];
    for (const r of p.rows.filter(rowFilled)) for (const n of r.order.split(/[^\dA-Za-z]+/)) if (n && !orders.includes(n)) orders.push(n);
    return `${orders.join("/")} - ${cleanName(p.name)} (${p.date.slice(8, 10)}/${p.date.slice(5, 7)} AS ${p.time})`;
  }
  function wemovItems(p) { // o mesmo produto em dois pedidos vira uma linha só, somada
    const map = new Map();
    for (const r of p.rows.filter(rowFilled)) {
      const prod = productByName(r.product), it = map.get(prod.code);
      if (it) { it.qty = round(it.qty + ptQty(r.qty)); it.times++; }
      else map.set(prod.code, {...prod, qty: ptQty(r.qty), times: 1});
    }
    return [...map.values()];
  }
  function wemovWorkbook(order, items, withUnit) {
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("SAÍDA", {views: [{showGridLines: false}]});
    const line = {style: "thin", color: {argb: "FF000000"}}, border = {left: line, right: line, top: line, bottom: line};
    ws.columns = [["PEDIDO", 60], ["SKU", 16.5], ["PRODUTO", 60], ["QUANTIDADE", 13], ["UNIDADE", 13.25], ["LOTE", 16.875], ["VALIDADE", 16.875],
      ["FABRICACAO", 14.875], ["AGRUPAMENTO", 16], ["IMPORTAR ITENS", 21]].map(([header, width]) => ({header, width, style: {font: {name: "Calibri", size: 12}}}));
    for (const it of items) ws.addRow([order, it.code, it.raw, it.qty, withUnit && it.unit ? it.unit : null, null, null, null, null, null]);
    ws.eachRow((row, n) => { for (let c = 1; c <= 10; c++) {
      const cell = row.getCell(c); cell.border = border;
      if (c !== 4 || n === 1) cell.numFmt = "@"; // texto, como no modelo; a quantidade vai como número
      if (n === 1) { cell.font = {name: "Calibri", size: 12, bold: true}; cell.alignment = {horizontal: "center", vertical: "middle"}; }
    } });
    return wb;
  }
  /* mais parecidos primeiro, para ligar um nome escrito à mão ao do cadastro */
  function similar(name) {
    const words = v => fold(v).split(/[^A-Z0-9]+/).filter(w => w.length > 1), mine = words(name);
    return products().list.filter(p => p.code).map(p => {
      const other = words(p.name), hit = mine.filter(w => other.includes(w)).length;
      return {p, score: hit / Math.max(1, mine.length) + hit / Math.max(1, other.length)};
    }).filter(x => x.score > .5).sort((a, b) => b.score - a.score).slice(0, 6).map(x => x.p);
  }
  function linkProducts(names) {
    openModal("Escolher o produto do Wemov", `<form id="lkForm">
      <p class="muted" style="margin-top:0">${names.length === 1 ? "Este nome não está" : "Estes nomes não estão"} no cadastro com código. Escolha o produto certo do Wemov. O nome no pedido e na foto passa a ser o do cadastro.</p>
      ${names.map((n, i) => { const s = similar(n); return `<div class="field lk-item"><label for="lk${i}">${esc(n)}</label>
        <input id="lk${i}" list="lkAll" autocomplete="off" placeholder="Escreva o nome ou o código">
        ${s.length ? `<div class="lk-tips">${s.map(p => `<button type="button" class="smallbtn" data-lk="${i}" data-name="${esc(p.name)}">${esc(p.name)}</button>`).join("")}</div>` : ""}</div>`; }).join("")}
      <datalist id="lkAll">${products().list.filter(p => p.code).map(p => `<option value="${esc(p.name)}" label="Código ${esc(p.code)}">`).join("")}</datalist>
      <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn">Continuar</button></div></form>`, {noFocus: true});
    $("lkForm").onclick = e => { const b = e.target.closest("[data-lk]"); if (b) $("lk" + b.dataset.lk).value = b.dataset.name; };
    $("lkForm").onsubmit = async e => {
      e.preventDefault();
      const picked = names.map((n, i) => { const v = $("lk" + i).value; return productByName(v); });
      const bad = picked.findIndex(p => !p || !p.code);
      if (bad >= 0) { toast("Escolha um produto do cadastro para " + names[bad] + ".", true); $("lk" + bad).focus(); return; }
      photo.rows.forEach(r => { const i = names.findIndex(n => fold(n) === fold(r.product)); if (i >= 0) r.product = picked[i].name; });
      saveDraft();
      for (const n of names) { const old = PH + fold(n); if (productNames.has(old)) try { await dropProduct(old); } catch { /* fica na lista */ } }
      renderRows(); renderPreview(); wemovFile();
    };
  }
  function wemovFile() {
    if (!photoReady()) return;
    if (!products().byCode.size) {
      confirmModal({title: "Falta o cadastro do Wemov", confirmText: "Abrir Produtos salvos",
        message: "Para montar a planilha, preciso do código de cada produto. Importe uma vez o cadastro de produtos exportado do Wemov."}).then(ok => ok && openProducts());
      return;
    }
    const rows = photo.rows.filter(rowFilled), wrong = rows.find(r => !(ptQty(r.qty) > 0));
    if (wrong) { toast(`Confira a quantidade de ${wrong.product}: "${wrong.qty}" não é um número.`, true); return; }
    const loose = [...new Map(rows.filter(r => !(productByName(r.product) || {}).code).map(r => [fold(r.product), cleanProduct(r.product)])).values()];
    if (loose.length) { linkProducts(loose); return; }
    const order = wemovOrder(photo), items = wemovItems(photo), summed = items.filter(i => i.times > 1);
    openModal("Planilha para o Wemov", `
      <p class="muted" style="margin-top:0">Vai criar uma separação só, com este nome:</p>
      <p class="wm-order">${esc(order)}</p>
      <div class="or-items"><div class="or-item or-item-head"><span>Produto</span><span>Quantidade</span><span>Código</span></div>${items.map(i =>
        `<div class="or-item"><span>${esc(i.name)}</span><b>${qtyText(i.qty)}${esc(i.unit)}</b><span>${esc(i.code)}</span></div>`).join("")}</div>
      ${summed.length ? `<p class="muted">${summed.map(i => esc(i.name)).join(", ")}: estava em mais de uma linha e foi somado.</p>` : ""}
      <p class="muted">Lote e validade vão vazios, para o Wemov escolher.</p>
      <label class="checkline"><input type="checkbox" id="wmUnit" ${readLS(LS_UNIT, false) ? "checked" : ""}> Preencher também a unidade (L, KG, DS). Marque só se o Wemov pedir.</label>
      <div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Voltar</button><button class="btn" id="wmDown">Baixar planilha</button></div>`, {noFocus: true});
    $("wmUnit").onchange = e => writeLS(LS_UNIT, e.target.checked);
    $("wmDown").onclick = async e => {
      e.currentTarget.disabled = true;
      try {
        if (!window.ExcelJS) throw new Error("o Excel não carregou. Confira a internet e atualize a página.");
        const data = await wemovWorkbook(order, items, $("wmUnit").checked).xlsx.writeBuffer();
        Orders.saveFile(new Blob([data], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}), photoFile().replace(/^PEDIDO/, "WEMOV").replace(/\.jpg$/, ".xlsx"));
        closeModal(); await photoDone("Planilha do Wemov baixada.");
      } catch (err) { if ($("wmDown")) $("wmDown").disabled = false; toast("Não consegui gerar a planilha: " + err.message, true); }
    };
  }
  /* código embaixo de cada produto, só na tela: na foto não sai */
  function renderCodes() {
    const has = products().byCode.size > 0;
    document.querySelectorAll("#phRows .ph-code").forEach((el, i) => {
      const name = photo && photo.rows[i] ? photo.rows[i].product.trim() : "", p = name && productByName(name);
      el.textContent = !has || !name ? "" : p && p.code ? "Código " + p.code : "Sem código do Wemov";
      el.classList.toggle("off", !!has && !!name && !(p && p.code));
    });
  }
  async function saveOnly() { // guardar ou corrigir sem gerar imagem
    if (!photo.name.trim() || !photo.rows.some(r => r.product.trim())) {
      toast("Preencha o cooperado e pelo menos um produto.", true); return;
    }
    await photoDone("Pronto.");
  }
  function openSaved(r) {
    photo = {id: r.id, name: r.cooperado, date: r.load_date || "", time: r.load_time || "", note: r.note || "", invoice: r.invoice || "",
      saved: {name: fold(r.cooperado), date: r.load_date || "", time: r.load_time || ""},
      rows: r.items.length ? r.items.map(i => ({...i, product: i.product || "", qty: i.qty || "", order: i.order || ""})) : [blankRow()]};
    saveDraft(); $("phHint").classList.add("hidden"); renderPhotoForm(); show("photo");
  }
  async function downloadPhoto() {
    if (!photoReady()) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await photoBlob("image/jpeg"));
    a.download = photoFile(); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    await photoDone("Foto JPG baixada.");
  }
  async function copyPhoto() {
    if (!photoReady()) return;
    try { // a área de transferência só aceita PNG
      await navigator.clipboard.write([new ClipboardItem({"image/png": photoBlob("image/png")})]);
    } catch { toast("Este navegador não deixou copiar a foto. Use Baixar JPG.", true); return; }
    await photoDone("Foto copiada.");
  }
  async function sharePhoto() {
    if (!photoReady()) return;
    try {
      const file = new File([await photoBlob("image/jpeg")], photoFile(), {type: "image/jpeg"});
      await navigator.share({files: [file]});
    } catch (e) { if (e.name !== "AbortError") toast("Não consegui compartilhar. Use Baixar JPG.", true); return; }
    await photoDone("Foto compartilhada.");
  }
  const canShareFiles = () => { try {
    return !!navigator.canShare && navigator.canShare({files: [new File(["x"], "x.jpg", {type: "image/jpeg"})]});
  } catch { return false; } };
  const askReplace = () => !photo.name && !photo.rows.some(rowFilled) ? true
    : confirmModal({title: "Começar outro pedido", message: "Os dados preenchidos no pedido atual serão trocados.", confirmText: "Continuar"});
  async function photoFromSheet() {
    if (!load || !await askReplace()) return;
    const one = load.orders.length === 1 ? load.orders[0] : "";
    photo = {name: load.name, date: load.day ? dayToISO(load.day) : "", time: load.time,
      rows: load.products.filter(p => !p.hidden).map(p => ({product: p.name, qty: qtyText(p.total), order: one}))};
    saveDraft(); renderPhotoForm(); show("photo");
    $("phHint").textContent = load.orders.length
      ? `Preencha o pedido de cada produto. A planilha traz os pedidos juntos (${load.orders.join(", ")}) e não diz qual é de qual.`
      : "Preencha o número do pedido de cada produto.";
    $("phHint").classList.toggle("hidden", !!one);
  }

  /* ---------- ligação com a página ---------- */
  let current = "photo";
  function show(view) {
    current = view;
    if (area === "loading") Nav.visit({area, view});
    $("ldLotsView").classList.toggle("hidden", view !== "lots");
    $("ldPhotoView").classList.toggle("hidden", view !== "photo");
    $("ldOrdersView").classList.toggle("hidden", view !== "orders");
    if (view === "orders") Orders.open();
    document.querySelectorAll("[data-ldview]").forEach(b => {
      b.classList.toggle("active", b.dataset.ldview === view);
      b.setAttribute("aria-pressed", String(b.dataset.ldview === view));
    });
  }
  function bind() {
    document.querySelectorAll("[data-ldview]").forEach(b => b.onclick = () => show(b.dataset.ldview));
    $("ldFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; readFile(f); };
    $("ldPick").onclick = () => $("ldFile").click();
    $("ldClear").onclick = askClear;
    const drop = $("ldDrop");
    drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); readFile(e.dataTransfer.files[0]); };
    $("ldLoad").onchange = e => chooseLoad(Number(e.target.value));
    $("ldStyle").onchange = renderText;
    $("ldShort").onchange = () => { renderProducts(); renderText(); };
    $("ldAZ").onclick = () => {
      load.products.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      renderProducts(); renderText();
    };
    $("ldCopy").onclick = copyLots;
    $("ldWhats").onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent($("ldText").value), "_blank", "noopener");
    $("ldToPhoto").onclick = photoFromSheet;
    $("ldProducts").onchange = e => {
      const d = e.target.dataset;
      if (d.name !== undefined) renameProduct(Number(d.name), e.target.value);
      if (d.show !== undefined) { load.products[d.show].hidden = !e.target.checked; renderProducts(); renderText(); }
    };
    $("ldProducts").onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.reset !== undefined) { renameProduct(Number(d.reset), load.products[d.reset].original); return; }
      moveIn(load.products, Number(d.up ?? d.down), d.up !== undefined ? -1 : 1);
      renderProducts(); renderText();
    };

    for (const [id, k] of [["phName", "name"], ["phDate", "date"], ["phTime", "time"]])
      $(id).oninput = e => { photo[k] = k === "name" ? e.target.value.toUpperCase() : e.target.value; saveDraft(); renderPreview(); if (k === "name") renderCoops(); };
    $("phSave").onclick = () => addCooperado(photo.name);
    $("phManage").onclick = openManager;
    $("phProdManage").onclick = openProducts;
    $("phNameClear").onclick = () => { photo.name = $("phName").value = ""; saveDraft(); renderCoops(); renderPreview(); $("phName").focus(); };
    $("phReorder").onclick = () => {
      const on = $("phRows").classList.toggle("reordering");
      $("phReorder").setAttribute("aria-pressed", String(on));
      $("phReorder").textContent = on ? "Pronto" : "Mudar a ordem";
    };
    $("phRows").oninput = e => {
      const d = e.target.dataset;
      photo.rows[d.row][d.field] = e.target.value; saveDraft(); renderPreview();
      if (d.field === "product") renderCodes();
    };
    $("phRows").onchange = e => { // escreveu só o código: troca pelo nome
      const d = e.target.dataset; if (d.field !== "product") return;
      const p = products().byCode.get(e.target.value.trim());
      if (p) { photo.rows[d.row].product = e.target.value = p.name; saveDraft(); renderPreview(); renderCodes(); }
    };
    $("phRows").onkeydown = e => { // Enter desce para a mesma coluna da linha de baixo
      if (e.key !== "Enter" || !e.target.dataset.field) return;
      e.preventDefault();
      const i = Number(e.target.dataset.row) + 1, f = e.target.dataset.field;
      if (i === photo.rows.length) { photo.rows.push(blankRow()); renderRows(); }
      document.querySelector(`#phRows [data-row="${i}"][data-field="${f}"]`).focus();
    };
    $("phRows").addEventListener("paste", e => {
      const text = (e.clipboardData || window.clipboardData).getData("text");
      if (!/[\t]|\n\s*\S/.test(text) || !e.target.dataset.field) return;
      e.preventDefault();
      const i = Number(e.target.dataset.row), f = e.target.dataset.field;
      const got = parsePasted(text), order = ["product", "qty", "order"].slice(["product", "qty", "order"].indexOf(f));
      got.rows.forEach((r, k) => {
        const row = photo.rows[i + k] || (photo.rows[i + k] = blankRow());
        const cells = [r.product, r.qty, r.order];
        order.forEach((col, c) => { if (cells[c]) row[col] = cells[c]; });
      });
      if (got.name) photo.name = got.name.toUpperCase();
      if (got.day) { photo.date = dayToISO(got.day); photo.time = got.time || photo.time; }
      saveDraft(); renderPhotoForm(); toast(`${got.rows.length} linha(s) coladas.`);
    });
    $("phRows").onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.rowdel !== undefined) {
        photo.rows.splice(d.rowdel, 1);
        if (!photo.rows.length) photo.rows.push(blankRow());
      } else moveIn(photo.rows, Number(d.rowup ?? d.rowdown), d.rowup !== undefined ? -1 : 1);
      saveDraft(); renderRows(); renderPreview();
    };
    $("phAdd").onclick = () => {
      photo.rows.push(blankRow()); saveDraft(); renderRows();
      document.querySelector(`#phRows [data-row="${photo.rows.length - 1}"][data-field="product"]`).focus();
    };
    $("phClear").onclick = async () => { if (await askReplace()) { photo = blankPhoto(); saveDraft(); renderPhotoForm(); $("phHint").classList.add("hidden"); } };
    $("phWemov").onclick = wemovFile;
    $("phDownload").onclick = downloadPhoto;
    $("phCopy").onclick = copyPhoto;
    $("phSaveOnly").onclick = saveOnly;
    $("phShare").onclick = sharePhoto;
    if (canShareFiles()) { $("phShare").classList.remove("hidden"); $("phDownload").classList.add("secondary"); }
  }
  /* chamado pelo app.js quando a aba abre */
  async function open() {
    if (started) return;
    started = true;
    photo = readLS(draftKey(), null);
    if (!photo || !Array.isArray(photo.rows) || !photo.rows.length) photo = blankPhoto();
    bind(); show(current); renderPhotoForm();
    try { await loadSaved(); }
    catch (e) { toast("Não consegui carregar os cooperados salvos: " + e.message, true); }
    renderCoops(); renderRows(); seedProducts();
  }
  const backupData = async () => { if (!started) await loadSaved(); return {
    cooperados: cooperados.map(c => c.name), productNames: [...productNames]}; };
  async function restore(names, products) {
    names = (names || []).filter(n => !cooperados.some(c => fold(c.name) === fold(n)));
    if (cloudReady) {
      const a = names.length ? await sb.from("cooperados").upsert(names.map(name => ({name})), {onConflict: "name", ignoreDuplicates: true}) : {};
      const b = (products || []).length ? await sb.from("product_names").upsert(products.map(([sku, name]) => ({sku, name}))) : {};
      if (a.error || b.error) throw new Error((a.error || b.error).message);
    } else {
      cooperados.push(...names.map(name => ({id: uid(), name}))); writeLS(LS_COOP, cooperados);
      (products || []).forEach(([k, v]) => productNames.set(k, v)); writeLS(LS_NAMES, [...productNames]);
    }
    await loadSaved(); renderCoops(); renderProductList();
  }
  const reload = async () => { if (started) { await loadSaved(); renderCoops(); renderProductList(); } };
  return {open, openSaved, reload, view: () => current, show: v => { if (started) show(v); }, backupData, restore, savedNames: () => cooperados.map(c => c.name), fold, toNumber, parseWorkbook, parseOrderCell, buildText, shortLot, parsePasted, dayToISO, drawPhoto, parseCatalog, wemovOrder, wemovItems};
})();
window.Loading = Loading;
