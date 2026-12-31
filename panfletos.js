/* COAP — Panfletos para a nota fiscal (v2.7.0)
   Cada panfleto ocupa 1/4 de folha A4. O desenho é feito uma vez, em
   600 pontos por polegada, e repetido quatro vezes no PDF: o que
   aparece na prévia é exatamente o que sai na impressora.          */
"use strict";
const Flyers = (() => {
  const W = 105, H = 148.5, HERO_W = 46, HERO_H = 19.5, T = "flyers", LS_DRAFT = "coap_panfleto_v1_", LS_LOCAL = "coap_panfletos_v1";
  /* Todos os desenhos são brancos sobre círculo escuro cheio, para saírem
     fortes também em preto e branco. Caixa de 100 x 100. Cada traço:
     w = branco cheio, d = escuro cheio, wl/dl = linha branca/escura. */
  const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  const ICONS_F = {
    comida: {label: "Alimentos (proibido)", ban: [35, 17, 67, 85], art: [
      ["w", "M19 47c0-9 6.500-14 14.500-14S48 38 48 47z"], ["wl", "M20 53c4-3 6 2 10 0s6-2 9 0 5 1 8-.500", 4], ["w", "M19 59h29v2.500c0 4-3 6.500-6.500 6.500h-16c-3.500 0-6.500-2.500-6.500-6.500z"],
      ["w", "M56 39h25v5.500H56z"], ["w", "M58.500 47.500h20L75.500 71h-14z"], ["wl", "M69.500 38l-2-9-5-2.500", 3.600]]},
    pessoa: {label: "Pessoas (proibido)", ban: [21, 21, 79, 79], art: [
      ["w", disc(50, 27, 9)], ["w", "M41 39h18c4.500 0 7.500 3 7.500 7.500V63H61v22H39V63h-5.500V46.500c0-4.500 3-7.500 7.500-7.500z"]]},
    caminhao: {label: "Caminhão", art: [
      ["w", "M11 30h48v34H11z"], ["w", "M62.500 37h14L89 51v13H62.500z"], ["d", "M67 42h7.500l7 8.500H67z"], ["w", "M9 64h82v5H9z"],
      ["d", disc(27, 69, 10.500)], ["w", disc(27, 69, 7.500)], ["d", disc(27, 69, 2.800)], ["d", disc(73, 69, 10.500)], ["w", disc(73, 69, 7.500)], ["d", disc(73, 69, 2.800)]]},
    caixas: {label: "Carga", art: [
      ["w", "M36 17h28v24H36z"], ["w", "M20 44h28v24H20z"], ["w", "M52 44h28v24H52z"],
      ["d", "M46 17h8v8h-8z"], ["d", "M30 44h8v8h-8z"], ["d", "M62 44h8v8h-8z"], ["dl", "M41 35h7M25 62h7M57 62h7", 2.600],
      ["w", "M15 71h70v5.500H15z"], ["w", "M20 76.500h11V83H20z"], ["w", "M44.500 76.500h11V83h-11z"], ["w", "M69 76.500h11V83H69z"]]},
    documento: {label: "Documento", art: [
      ["w", "M27 15h31l15 15v53H27z"], ["d", "M56 15v17h17l-3-3H59V18z"], ["dl", "M35 41h30M35 50h30M35 59h16M35 68h12", 3.800],
      ["d", disc(67, 70, 17)], ["w", disc(67, 70, 13.500)], ["dl", "M60 70.500l5 5 9-10.500", 4.400]]},
    epi: {label: "Proteção (EPI)", art: [
      ["w", "M29 38a21 21 0 0 1 42 0z"], ["w", "M23 40h54v6.500H23z"], ["dl", "M50 19v14M40 22v10M60 22v10", 3],
      ["w", "M32 49h36c0 13-7.500 21-18 21s-18-8-18-21z"], ["d", "M34 51.500h32v5c0 3-2 5-5 5h-6l-3-3h-4l-3 3h-6c-3 0-5-2-5-5z"],
      ["w", "M19 86c1.500-9.500 9-14.500 19-15.500l12 8 12-8c10 1 17.500 6 19 15.500C73 92 62 95 50 95s-23-3-31-9z"]]},
    vazamento: {label: "Vazamento", art: [
      ["w", "M40 17h39c5 0 8.500 7.500 8.500 17S84 51 79 51H40z"], ["dl", "M57 17c4.500 6 4.500 28 0 34M71 17c4.500 6 4.500 28 0 34", 3.600],
      ["d", "M40 13c7 0 12 9 12 21s-5 21-12 21-12-9-12-21 5-21 12-21z"], ["w", "M40 17c5 0 9 7.500 9 17s-4 17-9 17-9-7.500-9-17 4-17 9-17z"], ["d", "M40 22.500c3 0 5.500 5 5.500 11.500S43 45.500 40 45.500 34.500 40.500 34.500 34 37 22.500 40 22.500z"],
      ["w", "M32 53c3 5 11 6 15 2 1 5 1 8 5 11 16 .500 31 3.500 31 10.500S69 88 50 88s-34-4-34-11.500c0-5 6-8.500 14-10 2-4 2-8 2-13.500z"]]},
    reciclar: {label: "Reciclagem", lucide: 6.4, art: ["M7 19H4.815a1.830 1.830 0 0 1-1.570-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.500", "M11 19h8.203a1.830 1.830 0 0 0 1.556-.890 1.784 1.784 0 0 0 0-1.775l-1.226-2.120", "m14 16-3 3 3 3", "M8.293 13.596 7.196 9.500 3.100 10.598", "m9.344 5.811 1.093-1.892A1.830 1.830 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843", "m13.378 9.633 4.096 1.098 1.097-4.096"]},
    telefone: {label: "Telefone", lucide: 6, art: ["M7 3.500h2.800l1.400 4-2 1.500a12 12 0 0 0 5.800 5.800l1.500-2 4 1.400V17c0 1.700-1.300 3-3 3C10 20 4 14 4 6.500c0-1.700 1.300-3 3-3z"]},
    relogio: {label: "Horário", lucide: 6, art: ["M12 3.500a8.500 8.500 0 1 0 .01 0z", "M12 7.500V12l3.200 2"]},
    informacao: {label: "Informação", art: [["w", disc(50, 27, 7)], ["w", "M39 42h17v29h6v8H38v-8h6V50h-5z"]]},
    folha: {label: "Folha", lucide: 6, art: ["M5 19c-1-9 5-14 15-14 0 10-5 15-13 13", "M5 21c1-5 4-9 9-11"]}
  };
  const TRANSPORT = () => ({title: "Orientação no Transporte",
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
  const HERO = {mode: "image", img: "a:soja", caption: "", fit: "contain", small: "Aos nossos cooperados", title: "Boas Festas",
    text: "A COAP agradece a confiança de cada cooperado ao longo deste ano. Desejamos um período festivo de harmonia e um ano vindouro de realizações."};
  /* Imagens prontas em assets/panfletos. A frase aparece embaixo da imagem. */
  const ARTS = {soja: ["Soja", "Da semente ao grão, cuidado em cada viagem."],
    pragas: ["Pragas da soja", "Lavoura protegida começa no transporte certo."],
    milho: ["Milho", "Quem cuida da carga colhe tranquilidade."],
    algodao: ["Algodão", "Do campo à estrada, cuidado em cada carga."],
    feijao: ["Feijão", "Carga bem cuidada, campo bem cuidado."],
    aviao: ["Avião agrícola", "Na lavoura, voo certo. Na estrada, carga segura."],
    trator: ["Plantio", "O cuidado começa antes da primeira semente.", true],
    silos: ["Silos", "Da lavoura ao armazém, cada etapa conta.", true],
    caminhao: ["Caminhão", "Boa viagem e bom retorno ao campo!", true]};
  // As novas artes usam o mesmo arquivo na galeria e na impressão.
  const sharedArt = key => ARTS[key]?.[2];
  const artOf = img => img && img.startsWith("data:") ? "" : ARTS[(img || "").slice(2)] ? img.slice(2) : "soja";
  /* cada gravura tem a versão colorida e a de traço preto puro, feita para impressora preto e branco */
  const heroFile = (img, mono) => artOf(img) ? `assets/panfletos/${artOf(img)}${mono && !sharedArt(artOf(img)) ? "-pb.png" : ".jpg"}` : img;
  /* mesmas regras em menos palavras, para a letra sair maior */
  const SHORT = {comida: "Não transporte junto com alimentos, bebidas, rações, sementes para consumo, medicamentos ou outros itens de uso humano ou animal.",
    caminhao: "Só em veículo com carroceria ou baú. Proibido em carro de passeio, no porta-malas ou na cabine de passageiros.",
    pessoa: "Proibido levar pessoas ou animais na carroceria junto com a carga.",
    caixas: "Embalagens íntegras, lacradas e rotuladas, na posição indicada pelo fabricante, bem amarradas e protegidas da chuva, do sol e do calor. Respeite o limite de empilhamento.",
    documento: "Leve a nota fiscal e, quando exigido, o receituário agronômico durante todo o transporte.",
    epi: "Use EPIs ao manusear. Não fume, não coma e não beba durante essa atividade.",
    vazamento: "Isole a área na hora, afaste pessoas e animais, não toque no produto e não deixe chegar a rios, bueiros ou nascentes. Avise a COAP e os Bombeiros (193).",
    reciclar: "Devolva no local de recebimento indicado, conforme a legislação."};
  const BIG = () => { const t = TRANSPORT(); t.items.forEach(i => { i.text = SHORT[i.icon]; }); return t; };
  const withArt = (base, art) => () => ({...base(), hero: {...HERO, img: "a:" + art, caption: ARTS[art][1]}});
  const BUILTIN = [
    ...Object.keys(ARTS).map(k => ({id: k === "soja" ? "b:transporte" : "b:" + k, name: "Transporte: " + ARTS[k][0].toLowerCase(), make: withArt(TRANSPORT, k)})),
    {id: "b:grande", name: "Transporte: letra maior, texto curto", make: withArt(BIG, "soja")},
    {id: "b:festas", name: "Transporte: Boas Festas, só frase", make: () => ({...TRANSPORT(), hero: {...HERO, mode: "text"}})},
    {id: "b:safra", name: "Transporte: Boa safra, só frase", make: () => ({...TRANSPORT(), hero: {...HERO, mode: "text", small: "Aos nossos cooperados", title: "Boa safra!", text: "Que o trabalho no campo renda uma ótima colheita. Conte com a COAP."}})},
    {id: "b:branco", name: "Em branco", make: () => ({title: "Título do panfleto", hero: {...HERO},
      items: [{icon: "informacao", title: "Primeiro aviso", text: "Escreva aqui a orientação.", on: true}],
      notice: {on: false, title: "Aviso importante", text: ""}})}];
  const PHRASES = [["Boas Festas", HERO.small, HERO.title, HERO.text],
    ["Boa safra", "Aos nossos cooperados", "Boa safra!", "Que o trabalho no campo renda uma ótima colheita. Conte com a COAP."],
    ["Soja", "Safra de soja", "Do plantio à colheita", "Cada saca começa com um bom manejo e chega longe com cuidado na estrada."],
    ["Milho", "Safra de milho", "Milho forte, manejo certo", "Escolha, transporte e aplique com segurança. A COAP está ao seu lado."],
    ["Feijão", "Safra de feijão", "Cuidado em cada grão", "Bom manejo na lavoura e carga segura no caminho fazem a diferença."],
    ["Algodão", "Safra de algodão", "Pluma boa pede cuidado", "Manejo certo na lavoura e transporte seguro do começo ao fim."],
    ["Controle de pragas", "Soja e milho protegidos", "Praga se vence com cuidado", "Produto certo, na dose da receita e transportado com segurança."],
    ["Dia do Agricultor", "28 de julho", "Feliz Dia do Agricultor", "Nosso reconhecimento a quem planta, cuida e colhe todos os dias."],
    ["Agradecimento", "Obrigado", "Juntos no campo", "A COAP agradece a sua confiança e a parceria de sempre."]];

  let model = null, current = {id: "b:transporte", name: BUILTIN[0].name}, saved = [], ready = false, started = false;
  let images = {}, drawTimer = 0, changed = false, options = {mono: false, cut: true, per: 4};

  /* ================= desenho ================= */
  const loadImage = src => images[src] || (images[src] = new Promise((ok, fail) => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete images[src]; fail(new Error("imagem não abriu")); }; i.src = src; }));
  const FONT = 'Barlow,"Segoe UI",Arial,sans-serif', NARROW = '"Barlow Semi",Barlow,"Arial Narrow",Arial,sans-serif';
  /* Letra sempre preta: a impressora não precisa misturar pontinhos para
     formar a cor, e o texto pequeno sai nítido. No modo preto e branco o
     verde também vira preto cheio e o quadro de aviso fica sem fundo. */
  const COLOR = {green: "#14412c", ink: "#000", gold: "#f2b200", line: "#b9c4bc", notice: "#fdf1cc", sign: "#ffc52e"};
  const MONO = {green: "#000", ink: "#000", gold: "#8a8a8a", line: "#8a8a8a", notice: "#fff", sign: "#fff"};
  let C = COLOR;
  /* fotos e logo em cinza com mais contraste: claro fica claro, escuro fica preto */
  const grays = new Map();
  function gray(img, dark, span, gamma) {
    if (grays.has(img)) return grays.get(img);
    const c = document.createElement("canvas"), s = Math.min(1, 2400 / img.width);
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    const x = c.getContext("2d"); x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), a = d.data;
    for (let i = 0; i < a.length; i += 4) {
      const v = (a[i] * .299 + a[i + 1] * .587 + a[i + 2] * .114) / 255;
      a[i] = a[i + 1] = a[i + 2] = 255 * Math.min(1, Math.max(0, (v - dark) / span)) ** gamma;
    }
    x.putImageData(d, 0, 0); grays.set(img, c); return c;
  }
  async function draw(canvas, m, k, mono) { // k = pontos por milímetro
    const ctx = canvas.getContext("2d");
    await Promise.all(["600 20px Barlow", "700 20px Barlow", '600 20px "Barlow Semi"', "500 20px Barlow"].map(f => document.fonts.load(f, "ação"))).catch(() => {});
    const look = (i, dark = .08, span = .84, gamma = .72) => i && mono ? gray(i, dark, span, gamma) : i;
    const logo = look(await loadImage("assets/logo-coap.png"), .26, .68, .92);
    const hero = m.hero.mode === "image" ? await loadImage(heroFile(m.hero.img, mono)).then(i => artOf(m.hero.img) && !sharedArt(artOf(m.hero.img)) ? i : look(i)) : null;
    C = mono ? MONO : COLOR; // daqui para baixo nada espera: a cor não se mistura entre dois desenhos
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
    const headH = HERO_H;
    ctx.drawImage(logo, u(L - .6), u(top + (headH - logoH) / 2), u(logoW), u(logoH));
    if (hero) {
      const caption = String(m.hero.caption || "").trim();
      let cs = 7.6, cl = [];
      if (caption) { // até duas linhas, na maior letra que couber
        for (;; cs -= .2) { font(cs, 700, NARROW); cl = wrap(caption, HERO_W); if (cl.length < 2 || cs < 6.8) break; }
        if (cl.length > 1) { cs = 7.4; font(cs, 700, NARROW); cl = wrap(caption, HERO_W).slice(0, 2); }
        ctx.fillStyle = C.green; ctx.textAlign = "right";
        cl.forEach((l, i) => put(l, R, top + headH - (cl.length - 1 - i) * cs * pt * 1.1 - .3));
        ctx.textAlign = "left";
      }
      const bw = HERO_W, bh = headH - (caption ? cl.length * cs * pt * 1.1 + .7 : 0);
      if (m.hero.fit === "cover") { // preenche o espaço todo e corta a sobra por igual
        const z = Math.max(bw / hero.width, bh / hero.height), sw = bw / z, sh = bh / z;
        ctx.drawImage(hero, (hero.width - sw) / 2, (hero.height - sh) / 2, sw, sh, u(R - bw), u(top), u(bw), u(bh));
      } else {
        const z = Math.min(bw / hero.width, bh / hero.height), w = hero.width * z, h = hero.height * z;
        ctx.drawImage(hero, u(R - w), u(top + (bh - h) / 2), u(w), u(h));
      }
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
    let end = bottom;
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
      ctx.fillStyle = C.notice; ctx.fillRect(u(L), u(ny), u(R - L), u(nt.h));
      ctx.strokeStyle = C.ink; ctx.lineWidth = u(.45); ctx.strokeRect(u(L), u(ny), u(R - L), u(nt.h));
      const cx = L + 7.8, cy = ny + nt.h / 2;
      ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(u(cx), u(cy - 4.6)); ctx.lineTo(u(cx + 5), u(cy + 4)); ctx.lineTo(u(cx - 5), u(cy + 4)); ctx.closePath();
      ctx.fillStyle = C.sign; ctx.fill(); ctx.lineWidth = u(.9); ctx.stroke();
      ctx.fillStyle = C.ink; ctx.fillRect(u(cx - .55), u(cy - 1.9), u(1.1), u(3.2)); ctx.beginPath(); ctx.arc(u(cx), u(cy + 2.5), u(.65), 0, 7); ctx.fill();
      font(10.5, 700); put(n.title, nx, ny + 5);
      font(nt.size, 600, NARROW); nt.lines.forEach((l, i) => put(l, nx, ny + 5.6 + nt.size * pt * (.95 + i * 1.19)));
    }
    return {small, over: !!fit.over};
  }
  function drawIcon(ctx, name, cx, cy, r) {
    const ic = ICONS_F[name] || ICONS_F.informacao, k = r / 50;
    ctx.save(); ctx.translate(cx - r, cy - r); ctx.scale(k, k); ctx.lineCap = ctx.lineJoin = "round";
    const fill = (d, c) => { ctx.fillStyle = c; ctx.fill(new Path2D(d)); };
    const line = (d, c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(new Path2D(d)); };
    fill(disc(50, 50, 50), C.green);
    if (ic.ban) { // proibido: anel, filete branco e faixa por cima do desenho
      line(disc(50, 50, 44), "#fff", 3.400);
      ctx.translate(50, 50); ctx.scale(.8, .8); ctx.translate(-50, -50);
    } else if (!ic.lucide) { ctx.translate(50, 50); ctx.scale(.88, .88); ctx.translate(-50, -50); }
    if (ic.lucide) {
      ctx.translate(50, 50); ctx.scale(2.850, 2.850); ctx.translate(-12, -12.500);
      for (const d of ic.art) line(d, "#fff", ic.lucide / 2.500);
    } else for (const [t, d, w] of ic.art) {
      if (t.length === 1) fill(d, t === "w" ? "#fff" : C.green); else line(d, t === "wl" ? "#fff" : C.green, w);
    }
    if (ic.ban) {
      const [x1, y1, x2, y2] = ic.ban, d = `M${x1} ${y1}L${x2} ${y2}`;
      ctx.lineCap = "butt"; line(d, C.green, 15); line(d, "#fff", 7.500);
    }
    ctx.restore();
  }
  function outputName() {
    if (!current.id.startsWith("b:") || current.id === "b:branco") return current.name;
    const art = model.hero.mode === "image" && artOf(model.hero.img);
    return art ? "Transporte: " + ARTS[art][0] : model.title;
  }
  async function buildPDFFile() {
    const canvas = document.createElement("canvas");
    const result = await draw(canvas, model, 600 / 25.4, options.mono);
    if (result.over) throw new Error("O texto não cabe na folha. Encurte uma orientação antes de imprimir.");
    const per = options.per, land = per === 2, w = per === 4 ? 105 : land ? 148.5 : 210, h = per === 4 ? 148.5 : land ? 210 : 297;
    const doc = new window.jspdf.jsPDF({unit: "mm", format: "a4", orientation: land ? "landscape" : "portrait", compress: true});
    const img = canvas.toDataURL("image/jpeg", .95);
    for (const [x, y] of per === 4 ? [[0, 0], [w, 0], [0, h], [w, h]] : land ? [[0, 0], [w, 0]] : [[0, 0]]) doc.addImage(img, "JPEG", x, y, w, h, "panfleto", "NONE");
    if (options.cut && per > 1) {
      doc.setDrawColor(130); doc.setLineWidth(.15); doc.setLineDashPattern([2, 1.6], 0);
      doc.line(w, 0, w, land ? h : 2 * h); if (!land) doc.line(0, h, 2 * w, h);
    }
    doc.setProperties({title: "Panfleto " + outputName()});
    canvas.width = canvas.height = 1;
    return doc;
  }
  const fileName = () => "Panfleto-" + outputName().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") + ".pdf";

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
  const complete = m => ({...BUILTIN[BUILTIN.length - 1].make(), ...m, hero: {...HERO, ...(m.hero || {})}, notice: {on: false, title: "", text: "", ...(m.notice || {})},
    items: (Array.isArray(m.items) ? m.items : []).map(i => ({icon: "informacao", title: "", text: "", on: true, ...i}))});
  function keepDraft() {
    if (!writeLS(LS_DRAFT + me.id, {v: 6, current, model, changed, options})) // imagem grande demais para o rascunho
      writeLS(LS_DRAFT + me.id, {v: 6, current, model: {...model, hero: {...model.hero, img: ""}}, changed, options});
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
    const art = artOf(model.hero.img);
    $("flArts").innerHTML = Object.entries(ARTS).map(([k, v]) => `<button type="button" data-art="${k}" aria-pressed="${k === art}"><img src="assets/panfletos/${k}${sharedArt(k) ? "" : "-mini"}.jpg" alt="" loading="lazy">${esc(v[0])}</button>`).join("");
    $("flCaption").value = model.hero.caption || "";
    $("flPer").value = String(options.per); showPer();
    imageAdvice();
    $("flSmall").value = model.hero.small; $("flHeroTitle").value = model.hero.title; $("flHeroText").value = model.hero.text;
    $("flTitle").value = model.title;
    $("flNoticeOn").checked = model.notice.on; $("flNoticeTitle").value = model.notice.title; $("flNoticeText").value = model.notice.text;
    $("flNoticeBox").classList.toggle("hidden", !model.notice.on);
    document.querySelectorAll("[name=flColor]").forEach(r => { r.checked = (r.value === "pb") === options.mono; }); $("flCut").checked = options.cut;
    renderItems(); paint();
  }
  const PER = {4: "10,5 × 14,85 cm", 2: "14,85 × 21 cm", 1: "21 × 29,7 cm"};
  function showPer() { $("flSize").textContent = "Tamanho de cada panfleto: " + PER[options.per]; }
  /* 46 x 19,5 mm a 600 pontos por polegada pede perto de 1090 x 460 */
  function imageAdvice() {
    const box = $("flImgInfo"), own = !artOf(model.hero.img), size = own && model.hero.size;
    box.classList.toggle("hidden", !size);
    $("flFitBox").classList.toggle("hidden", !own);
    $("flFit").value = model.hero.fit;
    if (!size) return;
    const [w, h] = size, r = w / h, ideal = HERO_W / HERO_H, tips = [];
    if (w < 700 || h < 260) tips.push("Ela é pequena e pode sair borrada. Procure uma versão maior.");
    if (r < ideal * .7) tips.push("Ela é alta demais para o espaço: vai aparecer pequena. Prefira uma imagem deitada ou escolha Preencher o espaço.");
    else if (r > ideal * 1.5) tips.push("Ela é comprida demais e vai aparecer baixinha. Escolha Preencher o espaço ou corte as laterais.");
    box.className = tips.length ? "warnbox" : "infobox";
    box.textContent = `Sua imagem tem ${w} × ${h} pixels. ` + (tips.length ? tips.join(" ") : "O tamanho está bom para imprimir.");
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
  let revision = 0;
  function paint() {
    const frame = ++revision;
    clearTimeout(drawTimer);
    drawTimer = setTimeout(async () => {
      try {
        const buffer = document.createElement("canvas");
        const r = await draw(buffer, model, 9, options.mono);
        if (frame !== revision) return;
        const canvas = $("flCanvas");
        canvas.width = buffer.width;
        canvas.height = buffer.height;
        canvas.getContext("2d").drawImage(buffer, 0, 0);
        $("flWarn").classList.toggle("hidden", !r.small);
        $("flWarn").textContent = r.over ? "Tem texto demais: parte dele não cabe na folha. Encurte algum texto ou desmarque uma orientação."
          : "A letra ficou pequena para caber tudo. Encurte algum texto ou desmarque uma orientação para ela crescer.";
      } catch (e) { if (frame === revision) toast("Não consegui desenhar a prévia: " + e.message, true); }
    }, 120);
  }
  async function pickImage(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url), max = 1600, s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      model.hero.img = c.toDataURL("image/jpeg", .87); model.hero.mode = "image"; touch();
      model.hero.size = [img.width, img.height]; keepDraft(); renderForm(); toast("Imagem trocada. Veja abaixo do botão se o tamanho está bom.");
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
    const nav = document.querySelector(".fl-nav");
    const positions = {};
    nav.querySelectorAll("button").forEach(btn => btn.onclick = () => {
      const old = nav.querySelector('[aria-pressed="true"]');
      if (old === btn) return;
      const start = window.scrollY;
      positions[old.getAttribute("aria-controls")] = start;
      old.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-pressed", "true");
      const target = btn.getAttribute("aria-controls");
      $("flyersArea").classList.toggle("previewing", target === "flPreview");
      window.scrollTo(0, positions[target] ?? Math.max(0, $("flyersArea").getBoundingClientRect().top + window.scrollY - document.querySelector(".top").offsetHeight));
    });
    $("flModel").onchange = async e => {
      const id = e.target.value;
      if (changed && !await confirmModal({title: "Trocar de modelo", message: "As alterações que não foram salvas vão se perder.", confirmText: "Trocar"})) { $("flModel").value = current.id; return; }
      choose(id);
    };
    $("flSave").onclick = saveNow; $("flSaveAs").onclick = saveAs; $("flDelete").onclick = removeModel;
    document.querySelectorAll("[name=flHero]").forEach(r => r.onchange = () => { model.hero.mode = r.value; touch(); renderForm(); });
    $("flPick").onclick = () => $("flFile").click();
    $("flFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; pickImage(f); };
$("flArts").onclick = e => {
      const b = e.target.closest("[data-art]"); if (!b) return;
      // troca também a frase, a não ser que a pessoa tenha escrito a dela
      const mine = model.hero.caption && !Object.values(ARTS).some(v => v[1] === model.hero.caption);
      Object.assign(model.hero, {img: "a:" + b.dataset.art, size: null, fit: "contain"});
      if (!mine) model.hero.caption = ARTS[b.dataset.art][1];
      touch(); renderForm();
    };
    $("flPer").onchange = e => { options.per = Number(e.target.value); showPer(); keepDraft(); };
    $("flFit").onchange = e => { model.hero.fit = e.target.value; touch(); };
    $("flPhrases").innerHTML = PHRASES.map((p, i) => `<button type="button" class="smallbtn" data-p="${i}">${esc(p[0])}</button>`).join("");
    $("flPhrases").onclick = e => { const b = e.target.closest("[data-p]"); if (!b) return; const p = PHRASES[b.dataset.p]; [, model.hero.small, model.hero.title, model.hero.text] = p; touch(); renderForm(); };
    const text = (id, set) => { $(id).oninput = e => { set(e.target.value); touch(); }; };
    text("flCaption", v => { model.hero.caption = v; }); text("flSmall", v => { model.hero.small = v; }); text("flHeroTitle", v => { model.hero.title = v; }); text("flHeroText", v => { model.hero.text = v; });
    text("flTitle", v => { model.title = v; }); text("flNoticeTitle", v => { model.notice.title = v; }); text("flNoticeText", v => { model.notice.text = v; });
    $("flNoticeOn").onchange = e => { model.notice.on = e.target.checked; touch(); $("flNoticeBox").classList.toggle("hidden", !model.notice.on); };
    document.querySelectorAll("[name=flColor]").forEach(r => r.onchange = () => { options.mono = r.value === "pb"; keepDraft(); paint(); });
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
    if (d && d.model && d.current && d.v === 6) { model = complete(d.model); current = d.current; changed = !!d.changed; options = {...options, ...(d.options || {})}; }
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
