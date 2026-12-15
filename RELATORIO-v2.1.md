# COAP Controle de Recebimentos — Relatório da v2.1

Data: 15/12/2026 · Base: v2.0 enviada (9 arquivos) · Nenhum arquivo removido.

## O que mudou

### 1. Fluxo real da entrada (categorias/etapas)
O sistema agora acompanha o trabalho de quem dá entrada na nota, em etapas
independentes da conferência do produto (que é de outra pessoa e ficou como
informação paralela: "Aguardando conferência / Conferido por X"):

1. **Sem pedido — aguardando autorização**: produto sem pedido e sem autorizador.
2. **Pronta p/ liberar descarga**: tem pedido, ou tem autorização de outra pessoa.
3. **Aguardando pedido p/ faturar**: descarga liberada, ainda falta o pedido.
4. **Pronta p/ faturamento de entrada**: descarga liberada e pedido(s) informado(s).
5. **Entrada faturada**.
(+ Com divergência / Cancelado, como antes.)

- Com pedido, a descarga libera direto. **Sem pedido, só libera com
  autorização de outra pessoa**: o botão "Liberar descarga" pede quem
  autorizou (com data) e **bloqueia se o autorizador for a própria pessoa
  logada** (comparação de nome sem acento/caixa). Vale no cartão e no editor.
- Botões rápidos no cartão da nota, conforme a etapa e a permissão
  (operador/admin; consulta só vê): **Registrar autorização**,
  **Liberar descarga**, **Informar pedido(s)** (o pedido feito depois da
  entrada, sem abrir o editor inteiro), **Marcar entrada faturada** e
  **Registrar conferência**. Faturar sem pedido é bloqueado com aviso.
- Chips de etapa com quantidades no topo da lista, métricas do fluxo
  (Notas · Aguard. autorização · Aguard. pedido · Prontas p/ faturar),
  filtro "Etapa do fluxo" e busca enxergando etapa e pessoas das etapas.
- Histórico simples por nota (registrada, autorização, descarga, pedido
  informado, conferência, entrada faturada — com data/hora e quem fez),
  visível ao abrir "Ver produtos".
- Editor reorganizado na ordem do fluxo: 1) Nota e pedido(s) ·
  2) Descarga e autorização · 3) Faturamento de entrada ·
  4) Conferência e recebimento (outra pessoa) · 5) Produtos e lotes.

### 2. Vários números de pedido (operador/admin)
- Por produto: vários campos de nº de pedido, botão **"+ Adicionar outro
  pedido"**, remover individual e colar vários separados por vírgula ou
  ponto-e-vírgula. Zeros à esquerda preservados (texto).
- Caixa **"Pedidos desta nota"** no topo do editor: informa o(s) número(s)
  uma vez e aplica a todos os produtos (completo/parcial/manter tipo). Se
  algum produto já tem outro pedido, o sistema pergunta: substituir em
  todos, só preencher vazios ou acrescentar aos existentes — nunca apaga
  sem escolha.
- XML: `xPed` com vários números (ex.: "00401, 00402") já entra como vários
  pedidos na tela de conferência.
- Dados: novo `item.orderNumbers` (lista) e o antigo `item.orderNumber`
  continua gravado com os números juntos ("00123, 00124"), para a versão
  antiga e backups antigos continuarem lendo. Registros antigos (só
  `orderNumber`, inclusive com vírgulas) são lidos e normalizados
  (sem duplicados/vazios) ao abrir, salvar, importar e restaurar backup.
  "Sem pedido" não grava números; completo/parcial exige ao menos um.
- Busca, filtro por nº, ordenação, cartão, detalhe, PDF e Excel enxergam
  todos os números (inclusive o segundo em diante).

### 3. Mobile e visual
- Cabeçalho compacto (logo menor, título ao lado, alterar senha vira ícone),
  abas Cooperativa/Particulares/Cadastros iguais e tocáveis, sem corte.
- Ações em grade 2×2 com **Nova nota** em destaque; métricas compactas.
- Busca sempre visível + botão **Filtros** recolhível (fechado no celular,
  aberto no computador) com contador de filtros ativos e "Limpar filtros".
- Chips rápidos de etapa sincronizados com os filtros.
- Cartões de nota legíveis no celular (etapa, pedidos, descarga,
  faturamento, autorização e conferência), alvos de toque ≥ 44px, campos
  com fonte de 16px (sem zoom automático), editor/modal em tela cheia com
  **Salvar sempre visível** na barra inferior, sem rolagem horizontal,
  respeito à área segura do aparelho. Ícones agora são SVG discretos
  (sem emojis coloridos). Cores de etapa/situação iguais na tela e no Excel.

### 4. Excel (e PDF)
- Modelos prontos: **Essencial, Conferência de recebimento, Pedidos, Lotes
  e validades, Financeiro, Completo** + colunas personalizáveis agrupadas
  por categoria (Nota, Produto, Pedido, Recebimento, Lotes e validade,
  Valores, Etapas do fluxo), em janela boa no celular. Escopo
  (filtradas/área/todas) e ordenação respeitados.
- **5 abas**: **Resumo** (identificação, filtros aplicados, indicadores,
  notas por etapa e por situação, produtos por tipo de pedido, vencidos/
  vencendo, recebido por unidade), **Notas** (1 linha por NF, com todos os
  pedidos e a etapa), **Produtos e Lotes** (detalhe), **Pedidos**
  (1 linha por número de pedido × produto, incluindo "(sem pedido)") e
  **Pendências e Validades** (organizada pelas etapas: autorização,
  descarga, pedido, faturamento, conferência, divergência, lote vencido/
  vencendo em 90 dias, com dias aguardando).
- **Sem duplicidade**: valor da nota e quantidades/valores do item aparecem
  só na 1ª linha de cada produto/lote (coluna "Conta nos totais?" indica) e,
  na aba Pedidos, só na 1ª linha de cada produto com vários pedidos.
  Totais por fórmula **SUBTOTAL** (respeitam o filtro da planilha).
- Formatação: cabeçalho verde com faixa dourada, filtros, painéis
  congelados, títulos de impressão repetidos, cabeçalho/rodapé com página,
  larguras limitadas, quebra de texto, datas/moeda/quantidade formatadas,
  chave e nº de pedido como texto (zeros à esquerda), cores condicionais
  para etapa/situação/pedido/validade. Nome do arquivo com área, modelo e
  data (ex.: `COAP-cooperativa-pedidos-2026-12-15.xlsx`).
- PDF passou a mostrar a etapa e todos os números de pedido.

## Compatibilidade e Supabase
- `config.js` preservado exatamente como veio no ZIP; login, permissões
  (admin/operador/consulta), áreas, importação XML com conferência, backup
  JSON, cadastros e PDF mantidos.
- Campos novos são aditivos dentro da nota (`orderNumbers`,
  `dischargeReleasedAt/By`, `authorizationRegisteredAt/By`,
  `entryBilledAt/By`, `checkedAt`, `history`). Como a nota inteira já é
  gravada em JSON na coluna `notes.data` (jsonb), **não é preciso mexer no
  Supabase**: nenhum SQL novo, nenhuma regra nova. Notas antigas sem os
  campos novos abrem e são classificadas normalmente (etapas = não feitas).
- Atenção: o `config.js` dentro deste ZIP está vazio (modo local), igual ao
  ZIP recebido. Se o site publicado usa um `config.js` preenchido com a
  nuvem, **mantenha o arquivo publicado** ao atualizar (não sobrescreva com
  o do ZIP), ou preencha URL/chave anon de novo depois.

## Como publicar (GitHub Pages)
1. (Opcional, recomendado) Baixe um backup antes: Cadastros e usuários → Backup.
2. Substitua no repositório: `index.html`, `styles.css`, `app.js` e
   `README.md` pelos deste ZIP. Mantenha `assets/logo-coap.png`,
   `supabase-setup.sql`, `.nojekyll` e **o seu `config.js` atual**.
3. Aguarde o GitHub Pages atualizar e recarregue a página (se o celular
   mostrar a versão antiga, feche e abra de novo / limpe o cache do site).
4. Confira: entre, veja os chips de etapa, abra uma nota sem pedido e teste
   liberar a descarga (deve pedir autorização de outra pessoa).

## Rollback
Republique os arquivos da v2.0 (`index.html`, `styles.css`, `app.js`).
Os dados gravados pela v2.1 continuam legíveis pela v2.0 (o nº de pedido
segue gravado também no formato antigo); apenas as etapas novas deixam de
aparecer. Backup JSON da v2.1 também restaura na v2.0.

## Testes (honesto, por camada)
- **Lógica + navegador headless (Chromium) com dados semeados em modo
  local/simulado: 44 verificações, todas passaram.** Cobrem: normalização
  de pedidos (vírgula/ponto-e-vírgula/duplicados), leitura legada, XML com
  `xPed` múltiplo, nota antiga sem campos novos, busca pelo 2º pedido,
  fluxo completo sem pedido → autoautorização bloqueada → autorização de
  outra pessoa libera → informar 2 pedidos muda a categoria → faturar →
  persiste após recarregar → histórico; nova nota aplicando pedidos a
  todos; conflito ao aplicar sem apagar; consulta sem ações de edição;
  filtros recolhidos no mobile/abertos no desktop; sem rolagem horizontal.
- **Excel real gerado e reaberto** (ExcelJS): 5 abas na ordem, resumo por
  etapa/filtros, pedidos explodidos 1 linha por número (inclui sem pedido),
  valor não duplicado por lote, fórmulas SUBTOTAL, painéis congelados,
  filtros, pendências por etapa e lote vencido, nome do arquivo.
  No ambiente de teste o CDN estava inacessível, então a biblioteca
  ExcelJS 4.4.0 (mesma versão do CDN) foi servida de cópia local.
- **Inspeção visual real** de capturas 390×844 (topo, filtros abertos,
  editor, fim do editor, modal do Excel, fim da rolagem) e desktop
  1280×900; regressões vistas foram corrigidas (cabeçalho, botão de lote).
- **Não testado**: aparelho físico (Moto Edge/Xiaomi), Supabase real/nuvem
  (nenhum acesso foi feito), PDF gerado de ponta a ponta (só o código foi
  ajustado para etapa/pedidos) e importação de XML real de fornecedor
  (usado XML sintético no teste de lógica).

## Passo manual que sobra
Publicar os arquivos no GitHub Pages mantendo o `config.js` atual (item
acima) e conferir no celular. Nada a fazer no Supabase.
