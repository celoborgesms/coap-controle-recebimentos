# COAP Controle de Recebimentos — v2.2 compacta

Entrega a partir do ZIP da v2.1 publicada enviado pelo Marcelo, seguindo os
prints da versão simples e o Excel de exemplo que ele mandou.

## ⚠️ Ao publicar (passo manual)

1. Baixe o ZIP e extraia.
2. Suba **todos os arquivos do ZIP e a pasta `assets/`** para o mesmo lugar
   onde estão os arquivos atuais do site, substituindo os antigos.
3. **O ZIP não traz `config.js` de propósito: NÃO apague nem substitua o
   `config.js` que já está no site.** É ele que mantém o modo nuvem ativo
   (na v2.1 ele foi sobrescrito e a nuvem desligou).
4. Recarregue o site (no celular, feche e abra de novo) e confira o aviso
   **"Modo nuvem ativo"** e as notas como estavam. O cache foi atualizado
   (service worker `coap-recebimentos-v4`) para o celular pegar a versão nova.
5. Nada a mudar no Supabase.

## O que mudou

### Lista compacta (estilo print)
- Sem cartões de métricas e sem grade de metadados no cartão.
- Cartão fechado: **NF nº/série · empresa**, data, situação do pedido
  (Falta pedido / Pedido parcial / Pedido completo) + etapa essencial
  (aguardando autorização, aguardando pedido, pronta p/ faturar, entrada
  faturada etc.) + nº de produtos, e a linha curta
  "Autorizado a receber por … · Descarregado em …" quando houver.
- Botões: **Ver produtos (n)/Ocultar**, no máximo **uma** ação rápida
  primária (a próxima etapa: registrar autorização, liberar descarga,
  informar pedido(s) ou marcar entrada faturada), **Meu DANFE**, Editar, Excluir.
- Produtos só ao expandir: nome, código, quantidade+unidade, situação do
  pedido com nº(s) e qtd. de cada pedido, lote(s) com validade e qtd. do lote.
- O resto (chave com botão copiar, valor, destinatário, conferência,
  observações, histórico, NCM/CFOP/valores) fica dentro de **Mais dados**,
  recolhido, dentro do cartão expandido. Registrar conferência também mora ali.
- Chips **Todas (n) / Falta pedido (n) / Pedido parcial (n) /
  Pedido completo (n)** contando **notas** e filtrando de verdade. Regra da
  situação da nota: produto sem pedido manda (Falta pedido); senão parcial;
  senão completo — as contagens somam o total de notas.
- Busca visível; filtros avançados recolhidos atrás de **Mais filtros**
  (com contador), no celular e no desktop.
- Botões do topo: **Registrar nota, Importar XML, Baixar Excel, Baixar PDF**.

### Editor compacto
- Seções **Nota fiscal** (chave, NF, série, data, CNPJ, empresa, área),
  **Recebimento** (autorizado por, data da autorização, descarga liberada +
  data, entrada faturada + data, observações) e **Produtos** (produto, código,
  quantidade, unidade, lote, validade, qtd. do lote, situação do pedido,
  nº do pedido + **Qtd. neste pedido**, + Adicionar outro pedido,
  + Adicionar lote, Adicionar produto, Remover produto).
- Campos secundários (valor, natureza, destinatário/documentos/endereços,
  transportadora, conferência, valores/NCM/CFOP/CEST/EAN/recebido, fabricação,
  informações do produto, datas detalhadas) em **Mais dados** recolhido
  (`<details>`), sem apagar nenhum dado ao salvar (round-trip testado).
- **Colar/digitar a chave de 44 dígitos preenche NF, série e CNPJ**
  automaticamente a partir da própria chave.
- "Aplicar pedido(s) a todos os produtos" continua, de forma compacta, com a
  escolha de conflito (substituir / só vazios / acrescentar) sem apagar nada.
- Novo campo aditivo `item.orders = [{number, qty}]`, sincronizado com
  `orderNumbers`/`orderNumber` legados. Notas antigas sem quantidade abrem
  normalmente; nada muda no Supabase (a nota inteira já é JSON).

### Meu DANFE
- Um toque **copia a chave antes de abrir** o meudanfe.com.br: a aba abre em
  branco no clique (o bloqueador de pop-up não mata), a chave é copiada e só
  então a aba navega. Aviso: **"Chave copiada, cole no campo e clique em
  Buscar"**. Tem reserva de cópia se o navegador bloquear a área de
  transferência. Botão também no editor quando há chave de 44 dígitos.
- Não foi inventada URL de consulta direta com a chave (o site não oferece).

### Excel em 1 clique + PDF direto
- **Baixar Excel** exporta direto as **notas filtradas na tela**, sem janela
  de modelos/colunas. 4 abas, no formato do exemplo:
  - **Resumo**: título, data, área, nº de notas e filtros; situação do pedido
    com **Produtos e Notas contados separadamente e rotulados** (COUNTIF —
    sem o erro de contagem do exemplo); saldo por unidade (SUMIF) e por
    produto (SUMIFS) ligados à aba Produtos.
  - **Produtos**: 1 linha por produto/lote, 19 colunas (NF, Série, Data da NF,
    Empresa, CNPJ, Código, Produto, Lote, Validade, Quantidade, Unid.,
    Situação do pedido, Nº do(s) pedido(s), Qtd. com pedido, Qtd. sem pedido
    por fórmula, Data da descarga, Autorizado a receber por, Observações,
    Chave de acesso).
  - **Pedidos**: 1 linha por nº de pedido × produto, com Qtd. neste pedido.
  - **Notas**: 1 linha por NF, com situação da nota e etapa.
- **Sem duplicar por lote**: Quantidade e Qtd. com/sem pedido aparecem só na
  1ª linha de cada produto; lotes extras ficam em branco nessas colunas.
  Qtd. com pedido soma as quantidades informadas; pedido completo sem qtd.
  informada conta a quantidade total; parcial sem qtd. fica em branco
  (não inventa) e não entra no saldo sem pedido — está explicado no Resumo.
- Formatação verde COAP, cabeçalho congelado, filtro, impressão paisagem
  ajustada à largura, datas/números reais, chave/CNPJ/código como texto.
- **Baixar PDF** também direto, colunas essenciais (NF, data, empresa,
  produto, lote, validade, qtd., situação do pedido, autorizado/descarga).

### Preservado
Nuvem Supabase, login e papéis (admin/operador/consulta), áreas Cooperativa e
Compras Particulares, cadastros de autorizadores/usuários, backup JSON,
importação de XML com conferência antes de salvar, vários pedidos por
produto, sem pedido só libera descarga com autorização de **outra pessoa**
(autoautorização bloqueada), faturamento só com pedido, conferência paralela.
O `manifest.webmanifest` e o `sw.js`, que já estavam no ZIP mas não eram
carregados, agora são ligados (cache `coap-recebimentos-v4`, rede primeiro).

## Testes (honesto por camada)

Suíte nova `testes/teste-v2.2.mjs`: **78/78 aprovados** em navegador headless
(Chromium, viewport de celular 390px + desktop 1280px), com dados locais
semeados parecidos com o print (5 notas da cooperativa + 1 particular):

- **Lógica** (na página): orders legados/sync preservando qtd., situação da
  nota mista, qtd. com pedido (completo sem qtd. = total, parcial sem qtd. =
  branco, falta = 0), chave extraindo NF/série/CNPJ, XML `xPed` virando orders.
- **Interface**: chips contando notas (5/2/2/1) e filtrando, cartão fechado
  sem chave/valor/destinatário/conferência/produto, expandido com produtos e
  Mais dados recolhido, uma ação primária por etapa, fluxo completo
  autorização → descarga → pedido → faturamento com autoautorização
  bloqueada e persistência após recarregar, editor round-trip sem perder
  campos ocultos, chave preenchendo NF/série/CNPJ, pedidos com qtd. salvos,
  aplicar a todos com conflito, consulta só vendo.
- **Meu DANFE com mock**: ordem registrada abrir aba em branco → copiar a
  chave → navegar para o meudanfe.com.br, com o aviso certo.
- **Excel de verdade**: arquivo gerado pelo clique, reaberto com ExcelJS —
  4 abas, 19 colunas, somas sem duplicar por lote (Quantidade 235,
  Qtd. com pedido 55 no cenário semeado), fórmula de qtd. sem pedido,
  COUNTIF/SUMIF/SUMIFS do Resumo, filtro/congelamento/impressão, e exportação
  só das filtradas (chip Parcial → 2 notas).
- **PDF**: jsPDF real (arquivo local) com o plugin de tabela substituído por
  captura no teste — conferidas colunas essenciais, linhas e nome do arquivo;
  a renderização final do plugin CDN não foi exercitada aqui.
- **Visual**: capturas em 390px (lista, cartão expandido, editor topo e fim)
  e desktop inspecionadas; corrigidos chips cortando no celular, situação do
  pedido truncada e qtd. do lote sem rótulo.

**Não testado**: aparelho físico, Supabase real (a suíte roda em modo local,
com a biblioteca da nuvem substituída), o site meudanfe.com.br de verdade e a
impressão física do Excel/PDF. A suíte antiga da v2.1 não foi rerodada porque
ela testa justamente a interface/exportação substituídas; os cenários dela que
continuam valendo (fluxo, pedidos múltiplos, conflito ao aplicar, consulta)
foram adaptados para a suíte da v2.2.

## Arquivos do ZIP

`index.html`, `styles.css`, `app.js`, `assets/logo-coap.png`,
`jspdf.umd.min.js`, `manifest.webmanifest`, `sw.js`, `supabase-setup.sql`
(sem mudança; não precisa rodar de novo), `README.md`, `RELATORIO-v2.2.md`,
`.nojekyll`. **Sem `config.js`** (manter o do site).
