/* COAP — Panfletos para a nota fiscal (v2.5.0)
   Cada panfleto ocupa 1/4 de folha A4. O desenho é feito uma vez, em
   600 pontos por polegada, e repetido quatro vezes no PDF: o que
   aparece na prévia é exatamente o que sai na impressora.          */
"use strict";
const Flyers = (() => {
  const W = 105, H = 148.5, T = "flyers", LS_DRAFT = "coap_panfleto_v1_", LS_LOCAL = "coap_panfletos_v1";
  const ICONS_F = {
    comida: {label: "Alimentos", ban: true, d: ["M3.6 10.6C3.6 7.6 6 6 8.6 6s5 1.6 5 4.6z", "M3 13.2h11.2", "M3.8 15.8h9.6c0 1.7-1.1 2.7-2.6 2.7H6.4c-1.5 0-2.6-1-2.6-2.7z", "M15.6 9.6h5.2l-.8 8.9h-3.6z", "M18.2 9.6 19 5.4h1.8"]},
    pessoa: {label: "Pessoas", ban: true, fill: true, d: ["M12 2.6a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z", "M9.6 8.2h4.8c1.2 0 2 .8 2 2v5h-1.9v6.2H9.500V15.200H7.600v-5c0-1.200.8-2 2-2z"]},
    caminhao: {label: "Caminhão", d: ["M2.500 6h11v10.500H8.600M5 16.500H2.500V6", "M13.500 9.500h4l3.800 3.600v3.400h-1.200M16.500 16.500h-3v-7", "M5 17a1.800 1.800 0 1 0 3.600 0 1.800 1.800 0 1 0-3.600 0", "M16.500 17a1.800 1.800 0 1 0 3.600 0 1.800 1.800 0 1 0-3.600 0"]},
    caixas: {label: "Carga", d: ["M8 4h8v6.500H8z", "M4 10.500h8V17H4z", "M12 10.500h8V17h-8z", "M12 4v2.300M8 10.500v2.300M16 10.500v2.300", "M3 20h18M5.500 17v3M12 17v3M18.500 17v3"]},
    documento: {label: "Documento", d: ["M6 3h8l4 4v14H6z", "M14 3v4h4", "M9 10.500h6M9 13.500h4", "m9.500 17.200 1.700 1.700 3.600-3.700"]},
    epi: {label: "Proteção", d: ["M4.500 15.500a7.500 7.500 0 0 1 15 0", "M2.800 15.500h18.400v2.600H2.800z", "M10.200 8.200V5.600h3.600v2.600", "M9 15.500v-4.300M15 15.500v-4.300"]},
    vazamento: {label: "Vazamento", d: ["M3.5 7.2 12.4 4l3.8 10.2-8.900 3.200z", "M4.800 10.700l8.900-3.200M6 14l8.900-3.200", "M19 13.200c1.200 1.700 1.900 2.700 1.900 3.700a1.900 1.900 0 0 1-3.800 0c0-1 .7-2 1.900-3.700z", "M4 21h16.500"]},
    reciclar: {label: "Reciclagem", d: ["M7 19H4.815a1.830 1.830 0 0 1-1.570-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.500", "M11 19h8.203a1.830 1.830 0 0 0 1.556-.890 1.784 1.784 0 0 0 0-1.775l-1.226-2.120", "m14 16-3 3 3 3", "M8.293 13.596 7.196 9.500 3.100 10.598", "m9.344 5.811 1.093-1.892A1.830 1.830 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843", "m13.378 9.633 4.096 1.098 1.097-4.096"]},
    telefone: {label: "Telefone", d: ["M7 3.500h2.800l1.400 4-2 1.500a12 12 0 0 0 5.800 5.800l1.500-2 4 1.400V17c0 1.700-1.300 3-3 3C10 20 4 14 4 6.500c0-1.700 1.300-3 3-3z"]},
    relogio: {label: "Horário", d: ["M12 3.500a8.500 8.500 0 1 0 .01 0z", "M12 7.500V12l3.200 2"]},
    informacao: {label: "Informação", d: ["M12 10.500v7M12 6.500v.400", "M9.800 10.500H12M9.800 17.500h4.400"]},
    folha: {label: "Folha", d: ["M5 19c-1-9 5-14 15-14 0 10-5 15-13 13", "M5 21c1-5 4-9 9-11"]}
  };
  const TRANSPORT = () => ({title: "Orientação no Transporte", wheat: false,
    items: [["comida", "Nunca misturar com alimentos", "É proibido transportar estes produtos junto a alimentos, bebidas, rações, sementes destinadas ao consumo, medicamentos ou quaisquer outros itens de uso humano ou animal."],
      ["caminhao", "Veículo adequado", "O transporte só pode ser realizado em veículos com carroceria ou baú (caminhão, carreta ou caminhonete com carroceria). É proibido transportar estes produtos em carros de passeio, no porta-malas ou na cabine de passageiros."],
      ["pessoa", "Pessoas e animais", "É proibido transportar pessoas ou animais na carroceria do veículo junto com a carga."],
      ["caixas", "Carga segura", "As embalagens devem estar íntegras, lacradas e devidamente rotuladas, posicionadas conforme as orientações do fabricante, bem amarradas e protegidas da chuva, do sol e do calor. Não empilhar além do limite permitido."],
      ["documento", "Documentos", "A nota fiscal e, quando exigido, o receituário agronômico devem acompanhar a carga durante todo o transporte."],
      ["epi", "Cuidados pessoais", "Utilize equipamentos de proteção individual (EPIs) durante o manuseio. Não fume, não coma nem beba durante essa atividade."],
      ["vazamento", "Vazamento ou acidente", "Isole imediatamente a área, afaste pessoas e animais, evite o contato com o produto e impeça que ele alcance rios, bueiros ou nascentes. Comunique imediatamente a COAP e acione o Corpo de Bombeiros (193)."],
      ["reciclar", "Embalagens vazias", "Devem ser devolvidas ao local de recebimento indicado, conforme a legislação vigente."]]
      .map(([icon, title, text]) => ({icon, title, text, on: true})),
    notice: {on: true, title: "Aviso importante", text: "A responsabilidade civil, criminal e ambiental por quaisquer danos causados a pessoas, animais, bens ou ao meio ambiente, durante o transporte ou após a saída das dependências da COAP, é exclusiva do responsável pelo transporte, ficando a COAP isenta de responsabilidade."}});
  const HERO = {mode: "image", img: "", small: "Aos nossos cooperados", title: "Boas Festas",
    text: "A COAP agradece a confiança de cada cooperado ao longo deste ano. Desejamos um período festivo de harmonia e um ano vindouro de realizações."};
  const BUILTIN = [
    {id: "b:transporte", name: "Orientação no Transporte", make: () => ({...TRANSPORT(), hero: {...HERO}})},
    {id: "b:festas", name: "Transporte com Boas Festas", make: () => ({...TRANSPORT(), hero: {...HERO, mode: "text"}})},
    {id: "b:branco", name: "Em branco", make: () => ({title: "Título do panfleto", wheat: true, hero: {...HERO},
      items: [{icon: "informacao", title: "Primeiro aviso", text: "Escreva aqui a orientação.", on: true}],
      notice: {on: false, title: "Aviso importante", text: ""}})}];
  const PHRASES = [["Boas Festas", HERO.small, HERO.title, HERO.text],
    ["Dia do Agricultor", "28 de julho", "Feliz Dia do Agricultor", "Nosso reconhecimento a quem planta, cuida e colhe todos os dias."],
    ["Boa safra", "Aos nossos cooperados", "Boa safra!", "Que o trabalho no campo renda uma ótima colheita. Conte com a COAP."],
    ["Agradecimento", "Obrigado", "Juntos no campo", "A COAP agradece a sua confiança e a parceria de sempre."]];

  let model = null, current = {id: "b:transporte", name: BUILTIN[0].name}, saved = [], ready = false, started = false;
  let images = {}, drawTimer = 0, changed = false, options = {gray: false, cut: true};

  /* ================= desenho ================= */
  const loadImage = src => images[src] || (images[src] = new Promise((ok, fail) => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete images[src]; fail(new Error("imagem não abriu")); }; i.src = src; }));
  const FONT = 'Barlow,"Segoe UI",Arial,sans-serif', NARROW = '"Barlow Semi",Barlow,"Arial Narrow",Arial,sans-serif';
  const C = {green: "#1d4b35", ink: "#17201b", gold: "#f2b200", line: "#c9d2ca"};
  async function draw(canvas, m, k) { // k = pontos por milímetro
    const ctx = canvas.getContext("2d");
    await Promise.all(["600 20px Barlow", "700 20px Barlow", '600 20px "Barlow Semi"', "500 20px Barlow"].map(f => document.fonts.load(f, "ação"))).catch(() => {});
    const logo = await loadImage("assets/logo-coap.png");
    const hero = m.hero.mode === "image" ? await loadImage(m.hero.img || "assets/panfleto-colheita.jpg").catch(() => null) : null;
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    const pt = .3528, u = v => v * k;
    const font = (size, weight, fam = FONT) => { ctx.font = `${weight} ${u(size * pt)}px ${fam}`; };
    const wrap = (text, w) => {
      const out = [];
      for (const para of String(text || "").split("\n")) {
        let line = "";
        for (const word of para.split(/\s+/).filter(Boolean)) {
          const t = line ? line + " " + word : word;
          if (line && ctx.measureText(t).width > u(w)) { out.push(line); line = word; } else line = t;
        }
        out.push(line);
      }
      return out.filter((l, i, a) => l || i < a.length - 1);
    };
    const put = (t, x, y) => ctx.fillText(t, u(x), u(y));
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.imageSmoothingQuality = "high";
    const L = 6, R = W - 6, top = 5.5, bottom = H - 5.5;
    let small = false; // algum texto ficou miúdo demais?

    // ---- topo: logo e destaque
    const logoW = m.hero.mode === "none" ? 48 : 37, logoH = logoW * logo.height / logo.width;
    const headH = 17.5;
    ctx.drawImage(logo, u(L - .6), u(top + (headH - logoH) / 2), u(logoW), u(logoH));
    if (hero) {
      const bw = 46, s = Math.min(bw / hero.width, headH / hero.height), w = hero.width * s, h = hero.height * s;
      ctx.drawImage(hero, u(R - w), u(top + (headH - h) / 2), u(w), u(h));
    } else if (m.hero.mode === "text") {
      const x = L + logoW + 5, w = R - x;
      let size = 7.4, title = 16, lines, tl;
      for (;;) {
        font(size, 500); lines = wrap(m.hero.text, w); font(title, 700); tl = wrap(m.hero.title, w);
        const h = (m.hero.small ? 3.4 : 0) + tl.length * title * pt * 1.08 + 1 + lines.length * size * pt * 1.2;
        if (h <= headH || size < 4.6) { if (h > headH + .5) small = true; break; }
        size -= .15; title -= .3;
      }
      const total = (m.hero.small ? 3.4 : 0) + tl.length * title * pt * 1.08 + 1 + lines.length * size * pt * 1.2;
      let y = top + Math.max(0, (headH - total) / 2);
      if (m.hero.small) { font(7, 600); ctx.fillStyle = C.ink; put(m.hero.small, x, y + 2.4); y += 3.4; }
      font(title, 700); ctx.fillStyle = C.green;
      for (const l of tl) { put(l, x, y + title * pt * .82); y += title * pt * 1.08; }
      y += 1; font(size, 500); ctx.fillStyle = C.ink;
      for (const l of lines) { put(l, x, y + size * pt * .85); y += size * pt * 1.2; }
      if (size < 5.6) small = true;
    }
    // ---- título
    let y = top + headH + 1.8;
    if (m.title.trim()) {
      let size = 15; font(size, 700);
      while (ctx.measureText(m.title).width > u(R - L - 8) && size > 8) font(size -= .3, 700);
      ctx.fillStyle = C.green; ctx.fillRect(u(L), u(y), u(R - L), u(7.8));
      ctx.fillStyle = C.gold; ctx.fillRect(u(L), u(y), u(1.6), u(7.8));
      ctx.fillStyle = "#fff"; put(m.title, L + 4.6, y + 3.9 + size * pt * .35); y += 7.8;
    }
    y += 2.2;
    // ---- aviso (de baixo para cima)
    let end = bottom - (m.wheat ? 6 : 0);
    const n = m.notice, nx = L + 15.5, nw = R - nx - 3;
    const noticeAt = size => { font(size, 600, NARROW); const lines = wrap(n.text, nw); return {size, lines, h: Math.max(13, 5.6 + lines.length * size * pt * 1.19 + 3)}; };
    // ---- orientações: a maior letra que couber
    const items = m.items.filter(i => i.on && (i.title.trim() || i.text.trim()));
    const tx = L + 10.2, tw = R - tx, gapMin = 1.3;
    let size = 11, fit = null, nt = null;
    for (; size >= 4.8; size -= .1) {
      nt = n.on ? noticeAt(Math.min(size, 8.6)) : null;
      font(size, 600, NARROW);
      const blocks = items.map(i => ({i, lines: i.text.trim() ? wrap(i.text, tw) : []}));
      const hs = blocks.map(b => Math.max(7.6, (b.i.title.trim() ? (size + 1.9) * pt * 1.14 : 0) + b.lines.length * size * pt * 1.14));
      const room = end - (nt ? nt.h + 2 : 0) - y, sum = hs.reduce((a, b) => a + b, 0);
      if (sum + gapMin * Math.max(0, items.length - 1) <= room) { fit = {blocks, hs, gap: items.length > 1 ? Math.min(5, (room - sum) / (items.length - 1)) : 0}; break; }
      fit = {blocks, hs, gap: gapMin, over: true};
    }
    if (size < 5.8 || fit.over) small = true;
    size = Math.max(size, 4.8);
    fit.blocks.forEach((b, ix) => {
      drawIcon(ctx, b.i.icon, u(L + 3.8), u(y + 3.8), u(3.8), k);
      let ty = y;
      if (b.i.title.trim()) { font(size + 1.9, 700); ctx.fillStyle = C.green; put(b.i.title, tx, ty + (size + 1.9) * pt * .86); ty += (size + 1.9) * pt * 1.14; }
      font(size, 600, NARROW); ctx.fillStyle = C.ink;
      for (const l of b.lines) { put(l, tx, ty + size * pt * .87); ty += size * pt * 1.14; }
      y += fit.hs[ix];
      if (ix < fit.blocks.length - 1) {
        ctx.fillStyle = C.line; ctx.fillRect(u(tx), u(y + fit.gap / 2), u(tw), Math.max(1, u(.12))); y += fit.gap;
      }
    });
    if (nt) {
      const ny = end - nt.h;
      ctx.fillStyle = "#fdf1cc"; ctx.fillRect(u(L), u(ny), u(R - L), u(nt.h));
      ctx.strokeStyle = C.ink; ctx.lineWidth = u(.35); ctx.strokeRect(u(L), u(ny), u(R - L), u(nt.h));
      const cx = L + 7.8, cy = ny + nt.h / 2;
      ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(u(cx), u(cy - 4.6)); ctx.lineTo(u(cx + 5), u(cy + 4)); ctx.lineTo(u(cx - 5), u(cy + 4)); ctx.closePath();
      ctx.fillStyle = "#ffc52e"; ctx.fill(); ctx.lineWidth = u(.9); ctx.stroke();
      ctx.fillStyle = C.ink; ctx.fillRect(u(cx - .55), u(cy - 1.9), u(1.1), u(3.2)); ctx.beginPath(); ctx.arc(u(cx), u(cy + 2.5), u(.65), 0, 7); ctx.fill();
      font(10.5, 700); put(n.title, nx, ny + 5);
      font(nt.size, 600, NARROW); nt.lines.forEach((l, i) => put(l, nx, ny + 5.6 + nt.size * pt * (.95 + i * 1.19)));
    }
    if (m.wheat) drawWheat(ctx, u, H);
    return {small, over: !!fit.over};
  }
  function drawIcon(ctx, name, cx, cy, r) {
    const ic = ICONS_F[name] || ICONS_F.informacao, s = r * (ic.ban ? 1.42 : 1.56) / 24;
    ctx.save(); ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath(); ctx.arc(cx, cy, r * (ic.ban ? .93 : 1), 0, 7);
    if (ic.ban) { ctx.fillStyle = "#fff"; ctx.fill(); } else { ctx.fillStyle = C.green; ctx.fill(); }
    ctx.save(); ctx.translate(cx - 12 * s, cy - 12 * s); ctx.scale(s, s);
    ctx.strokeStyle = ctx.fillStyle = ic.ban ? C.green : "#fff"; ctx.lineWidth = ic.ban ? 1.500 : 1.600;
    for (const d of ic.d) { const p = new Path2D(d); if (ic.fill) ctx.fill(p); else ctx.stroke(p); }
    ctx.restore();
    if (ic.ban) {
      const a = r * .93 * Math.SQRT1_2;
      for (const [c, w] of [["#fff", r * .34], [C.green, r * .16]]) {
        ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(cx - a, cy - a); ctx.lineTo(cx + a, cy + a); ctx.stroke();
      }
      ctx.lineWidth = r * .15; ctx.beginPath(); ctx.arc(cx, cy, r * .93, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
  function drawWheat(ctx, u, H) {
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    ctx.save(); ctx.lineCap = "round";
    for (let x = 1; x < W; x += 3.1) {
      const h = 5 + rnd() * 4.5, lean = (rnd() - .5) * 3.4;
      ctx.strokeStyle = "#c98f00"; ctx.lineWidth = u(.28);
      ctx.beginPath(); ctx.moveTo(u(x), u(H)); ctx.quadraticCurveTo(u(x), u(H - h * .6), u(x + lean), u(H - h)); ctx.stroke();
      ctx.fillStyle = "#f2b200";
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
        const t = i * .19, px = x + lean * (1 - t * .8), py = H - h + i * 1.05;
        ctx.save(); ctx.translate(u(px + side * .5), u(py)); ctx.rotate(side * .5 + lean * .1); ctx.beginPath(); ctx.ellipse(0, 0, u(.42), u(.85), 0, 0, 7); ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
  }
  function toGray(canvas) {
    const ctx = canvas.getContext("2d"), step = 512;
    for (let y = 0; y < canvas.height; y += step) {
      const d = ctx.getImageData(0, y, canvas.width, Math.min(step, canvas.height - y)), a = d.data;
      for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = a[i] * .299 + a[i + 1] * .587 + a[i + 2] * .114;
      ctx.putImageData(d, 0, y);
    }
  }
  async function buildPDFFile() {
    const canvas = document.createElement("canvas");
    await draw(canvas, model, 600 / 25.4);
    if (options.gray) toGray(canvas);
    const doc = new window.jspdf.jsPDF({unit: "mm", format: "a4", compress: true});
    const img = canvas.toDataURL("image/jpeg", .93);
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) doc.addImage(img, "JPEG", x, y, W, H, "panfleto", "NONE");
    if (options.cut) {
      doc.setDrawColor(130); doc.setLineWidth(.15); doc.setLineDashPattern([2, 1.6], 0);
      doc.line(W, 0, W, 2 * H); doc.line(0, H, 2 * W, H);
    }
    doc.setProperties({title: "Panfleto " + current.name});
    canvas.width = canvas.height = 1;
    return doc;
  }
  const fileName = () => "Panfleto-" + current.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") + ".pdf";

  /* ================= modelos salvos ================= */
  const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  async function loadList() {
    if (CLOUD) {
      const {data, error} = await sb.from(T).select("id,name").order("name");
      ready = !error; saved = data || [];
    } else { ready = true; saved = readLS(LS_LOCAL, []).map(({id, name}) => ({id, name})); }
  }
  async function getSaved(id) {
    if (!CLOUD) return readLS(LS_LOCAL, []).find(x => x.id === id).data;
    const {data, error} = await sb.from(T).select("data").eq("id", id).single();
    if (error) throw new Error(error.message);
    return data.data;
  }
  async function store(id, name) {
    if (!ready) throw new Error("falta rodar o código da atualização no Supabase.");
    if (CLOUD) {
      const {error} = await sb.from(T).upsert({id, name, data: model, updated_at: new Date().toISOString()});
      if (error) throw new Error(error.message);
    } else {
      const all = readLS(LS_LOCAL, []).filter(x => x.id !== id); all.push({id, name, data: model});
      if (!writeLS(LS_LOCAL, all)) throw new Error("o espaço deste navegador acabou.");
    }
  }
  const complete = m => ({...BUILTIN[2].make(), ...m, hero: {...HERO, ...(m.hero || {})}, notice: {on: false, title: "", text: "", ...(m.notice || {})},
    items: (Array.isArray(m.items) ? m.items : []).map(i => ({icon: "informacao", title: "", text: "", on: true, ...i}))});
  function keepDraft() {
    if (!writeLS(LS_DRAFT + me.id, {current, model, changed, options})) // imagem grande demais para o rascunho
      writeLS(LS_DRAFT + me.id, {current, model: {...model, hero: {...model.hero, img: ""}}, changed, options});
  }
  async function choose(id) {
    try {
      const b = BUILTIN.find(x => x.id === id), s = saved.find(x => x.id === id);
      model = complete(b ? b.make() : await getSaved(id));
      current = {id, name: (b || s).name}; changed = false; keepDraft(); renderForm();
    } catch (e) { toast("Não consegui abrir o modelo: " + e.message, true); renderModels(); }
  }
  function saveAs() {
    openModal("Salvar panfleto", `<form id="flSaveForm"><div class="field"><label for="flName">Nome do panfleto</label>
      <input id="flName" value="${esc(current.id.startsWith("b:") ? "" : current.name)}" placeholder="Ex.: Boas Festas 2026" autocomplete="off"></div>
      <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn">Salvar</button></div></form>`);
    $("flSaveForm").onsubmit = async e => {
      e.preventDefault();
      const name = $("flName").value.replace(/\s+/g, " ").trim();
      if (!name) { toast("Escreva um nome para o panfleto.", true); return; }
      const twin = [...saved, ...BUILTIN].find(x => x.name.toLowerCase() === name.toLowerCase());
      if (twin && twin.id !== current.id) { toast("Já existe um panfleto com esse nome. Escolha outro.", true); return; }
      const id = twin ? twin.id : uid();
      if (id.startsWith("b:")) { toast("Esse nome é de um modelo pronto. Escolha outro.", true); return; }
      try { await store(id, name); await loadList(); current = {id, name}; changed = false; keepDraft(); renderModels(); closeModal(); toast("Panfleto salvo."); }
      catch (err) { toast("Não consegui salvar: " + err.message, true); }
    };
  }
  async function saveNow() {
    if (current.id.startsWith("b:")) return saveAs();
    try { await store(current.id, current.name); changed = false; keepDraft(); renderModels(); toast("Panfleto salvo."); }
    catch (e) { toast("Não consegui salvar: " + e.message, true); }
  }
  async function removeModel() {
    if (!await confirmModal({title: "Excluir panfleto", message: `Excluir o panfleto <b>${esc(current.name)}</b>?`, confirmText: "Excluir", danger: true})) return;
    try {
      if (CLOUD) { const {error} = await sb.from(T).delete().eq("id", current.id); if (error) throw new Error(error.message); }
      else writeLS(LS_LOCAL, readLS(LS_LOCAL, []).filter(x => x.id !== current.id));
      await loadList(); await choose(BUILTIN[0].id); toast("Panfleto excluído.");
    } catch (e) { toast("Não consegui excluir: " + e.message, true); }
  }

  /* ================= tela ================= */
  function renderModels() {
    $("flModel").innerHTML = `<optgroup label="Modelos prontos">${BUILTIN.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}</optgroup>` +
      (saved.length ? `<optgroup label="Salvos por vocês">${saved.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</optgroup>` : "");
    $("flModel").value = current.id;
    $("flDelete").classList.toggle("hidden", current.id.startsWith("b:"));
    $("flSaveAs").classList.toggle("hidden", current.id.startsWith("b:"));
    $("flState").textContent = changed ? "Há alterações que ainda não foram salvas como modelo." : "";
  }
  function renderForm() {
    renderModels();
    document.querySelectorAll("[name=flHero]").forEach(r => { r.checked = r.value === model.hero.mode; });
    $("flImageBox").classList.toggle("hidden", model.hero.mode !== "image");
    $("flTextBox").classList.toggle("hidden", model.hero.mode !== "text");
    $("flImgReset").classList.toggle("hidden", !model.hero.img);
    $("flSmall").value = model.hero.small; $("flHeroTitle").value = model.hero.title; $("flHeroText").value = model.hero.text;
    $("flTitle").value = model.title; $("flWheat").checked = model.wheat;
    $("flNoticeOn").checked = model.notice.on; $("flNoticeTitle").value = model.notice.title; $("flNoticeText").value = model.notice.text;
    $("flNoticeBox").classList.toggle("hidden", !model.notice.on);
    $("flGray").checked = options.gray; $("flCut").checked = options.cut;
    renderItems(); paint();
  }
  function renderItems(openAt) {
    $("flItems").innerHTML = model.items.map((it, i) => `<details class="fl-item${it.on ? "" : " off"}" data-i="${i}" ${openAt === i ? "open" : ""}>
      <summary><input type="checkbox" data-f="on" ${it.on ? "checked" : ""} aria-label="Mostrar ${esc(it.title || "orientação")} no panfleto"><span>${esc(it.title || "Sem título")}</span></summary>
      <div class="fl-item-body">
        <div class="field"><label>Título</label><input data-f="title" value="${esc(it.title)}"></div>
        <div class="field"><label>Desenho</label><select data-f="icon">${Object.entries(ICONS_F).map(([k, v]) => `<option value="${k}" ${k === it.icon ? "selected" : ""}>${v.label}</option>`).join("")}</select></div>
        <div class="field fl-wide"><label>Texto</label><textarea data-f="text" rows="4">${esc(it.text)}</textarea></div>
        <div class="row fl-wide"><button type="button" class="smallbtn" data-a="up" ${i ? "" : "disabled"}>Subir</button>
          <button type="button" class="smallbtn" data-a="down" ${i < model.items.length - 1 ? "" : "disabled"}>Descer</button>
          <button type="button" class="smallbtn dangertext" data-a="del">Excluir</button></div></div></details>`).join("");
  }
  function touch() { changed = true; keepDraft(); renderModels(); paint(); }
  function paint() {
    clearTimeout(drawTimer);
    drawTimer = setTimeout(async () => {
      try {
        const r = await draw($("flCanvas"), model, 9);
        $("flCanvas").classList.toggle("gray", options.gray);
        $("flWarn").classList.toggle("hidden", !r.small);
        $("flWarn").textContent = r.over ? "Tem texto demais: parte dele não cabe na folha. Encurte algum texto ou desmarque uma orientação."
          : "A letra ficou pequena para caber tudo. Encurte algum texto ou desmarque uma orientação para ela crescer.";
      } catch (e) { toast("Não consegui desenhar a prévia: " + e.message, true); }
    }, 120);
  }
  async function pickImage(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url), max = 1200, s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      model.hero.img = c.toDataURL("image/jpeg", .87); model.hero.mode = "image"; touch(); renderForm();
      if (img.width < 500) toast("Imagem trocada. Ela é pequena e pode sair borrada na impressão.", false, 6000); else toast("Imagem trocada.");
    } catch { toast("Não consegui abrir essa imagem. Use JPG ou PNG.", true); }
    finally { URL.revokeObjectURL(url); delete images[url]; }
  }
  async function output(btn, how) {
    const label = btn.textContent; btn.disabled = true; btn.textContent = "Preparando...";
    let win = null;
    if (how === "print") win = window.open("", "_blank"); // aberta no clique para não ser bloqueada
    try {
      const doc = await buildPDFFile();
      if (how === "print" && win) { doc.autoPrint(); win.location.href = doc.output("bloburl"); }
      else { doc.save(fileName()); toast("PDF baixado. Imprima em A4, sem ajustar o tamanho (100%)."); }
    } catch (e) { if (win) win.close(); toast("Não consegui gerar o PDF: " + e.message, true); }
    finally { btn.disabled = false; btn.textContent = label; }
  }
  function bind() {
    $("flModel").onchange = async e => {
      const id = e.target.value;
      if (changed && !await confirmModal({title: "Trocar de modelo", message: "As alterações que não foram salvas vão se perder.", confirmText: "Trocar"})) { $("flModel").value = current.id; return; }
      choose(id);
    };
    $("flSave").onclick = saveNow; $("flSaveAs").onclick = saveAs; $("flDelete").onclick = removeModel;
    document.querySelectorAll("[name=flHero]").forEach(r => r.onchange = () => { model.hero.mode = r.value; touch(); renderForm(); });
    $("flPick").onclick = () => $("flFile").click();
    $("flFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; pickImage(f); };
    $("flImgReset").onclick = () => { model.hero.img = ""; touch(); renderForm(); };
    $("flPhrases").innerHTML = PHRASES.map((p, i) => `<button type="button" class="smallbtn" data-p="${i}">${esc(p[0])}</button>`).join("");
    $("flPhrases").onclick = e => { const b = e.target.closest("[data-p]"); if (!b) return; const p = PHRASES[b.dataset.p]; [, model.hero.small, model.hero.title, model.hero.text] = p; touch(); renderForm(); };
    const text = (id, set) => { $(id).oninput = e => { set(e.target.value); touch(); }; };
    text("flSmall", v => { model.hero.small = v; }); text("flHeroTitle", v => { model.hero.title = v; }); text("flHeroText", v => { model.hero.text = v; });
    text("flTitle", v => { model.title = v; }); text("flNoticeTitle", v => { model.notice.title = v; }); text("flNoticeText", v => { model.notice.text = v; });
    $("flWheat").onchange = e => { model.wheat = e.target.checked; touch(); };
    $("flNoticeOn").onchange = e => { model.notice.on = e.target.checked; touch(); $("flNoticeBox").classList.toggle("hidden", !model.notice.on); };
    $("flGray").onchange = e => { options.gray = e.target.checked; keepDraft(); paint(); };
    $("flCut").onchange = e => { options.cut = e.target.checked; keepDraft(); };
    const at = e => Number(e.target.closest(".fl-item").dataset.i);
    $("flItems").oninput = e => {
      const f = e.target.dataset.f; if (!f) return;
      const it = model.items[at(e)]; it[f] = f === "on" ? e.target.checked : e.target.value;
      if (f === "title") e.target.closest(".fl-item").querySelector("summary span").textContent = it.title || "Sem título";
      if (f === "on") e.target.closest(".fl-item").classList.toggle("off", !it.on);
      touch();
    };
    $("flItems").onclick = e => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      const i = at(e), step = b.dataset.a === "up" ? -1 : 1;
      if (b.dataset.a === "del") { model.items.splice(i, 1); renderItems(); }
      else { const [x] = model.items.splice(i, 1); model.items.splice(i + step, 0, x); renderItems(i + step); }
      touch();
    };
    $("flAdd").onclick = () => { model.items.push({icon: "informacao", title: "Nova orientação", text: "", on: true}); renderItems(model.items.length - 1); touch(); };
    $("flPdf").onclick = e => output(e.currentTarget, "save");
    $("flPrint").onclick = e => output(e.currentTarget, "print");
  }
  async function open() {
    if (started) { paint(); return; }
    started = true;
    const d = readLS(LS_DRAFT + me.id, null);
    if (d && d.model && d.current) { model = complete(d.model); current = d.current; changed = !!d.changed; options = {...options, ...(d.options || {})}; }
    else model = complete(BUILTIN[0].make());
    bind(); renderForm();
    try { await loadList(); } catch { ready = false; }
    if (!current.id.startsWith("b:") && !saved.some(s => s.id === current.id)) current = {...BUILTIN[0], make: undefined};
    renderModels();
  }
  async function backupData() {
    if (!CLOUD) return {flyers: readLS(LS_LOCAL, [])};
    const {data, error} = await sb.from(T).select("id,name,data");
    return error ? {} : {flyers: data || []};
  }
  async function restore(rows) {
    if (!Array.isArray(rows) || !rows.length) return;
    if (CLOUD) { const {error} = await sb.from(T).upsert(rows.map(({id, name, data}) => ({id, name, data}))); if (error) throw new Error(error.message); }
    else writeLS(LS_LOCAL, rows);
    if (started) { await loadList(); renderModels(); }
  }
  return {open, backupData, restore, draw, BUILTIN, complete, buildPDFFile};
})();
window.Flyers = Flyers;
