# COAP Controle de Recebimentos — v2.2.1 (correções sobre a v2.2)

Correções pedidas pelo Marcelo depois de testar a v2.2 compacta ("quase
perfeito"). A lista compacta, os chips, os produtos ocultos e o editor da
v2.2 foram preservados.

## O que mudou

1. **Observação manual separada do XML**
   - Novo campo `manualNotes` ("Observações (manual)" no formulário): é o
     texto escrito pela pessoa e o **único** que sai no Excel/PDF, sempre em
     uma linha (quebras viram espaço).
   - `infCpl` do XML vai para `xmlInfo` e `infAdProd` continua como info do
     produto: visíveis só recolhidos em **Mais dados** (somente leitura,
     rotulados "Informações do XML"), **nunca** no Excel/PDF.
   - Notas já salvas (campo legado `notes`): se a nota veio de XML
     (`sourceName` preenchido) e ainda não tem `manualNotes`, o texto antigo
     é tratado como informação do XML (sai do Excel/PDF, fica em Mais dados);
     se não veio de XML, o texto antigo continua como observação manual.
     Nada é apagado — o texto só muda de campo. O campo legado `notes`
     passa a espelhar somente a observação manual.
2. **XML entra sem pedido**
   - O `xPed` (do produto ou da compra) não marca mais "Pedido completo".
     Todos os produtos importados entram como **Falta pedido**, sem número
     preenchido, para marcar manualmente o que tem pedido ou parcial.
   - O número citado fica guardado como referência (`xmlOrderRef` /
     `purchaseOrder`) e aparece só em Mais dados como
     "Pedido citado no XML (não aplicado)".
3. **Copiar chave explícito**
   - Botão **Copiar chave** no cartão da nota e no editor, separado do
     **Meu DANFE** (que abre a página e tenta copiar também, sem depender
     disso). Cópia no clique direto: Clipboard API com reserva
     textarea/execCommand; se falhar, abre a chave selecionável num modal
     para copiar manualmente (no editor, a própria chave fica selecionada).
     A chave em Mais dados é selecionável com um toque.
4. **Paginação**
   - Lista com **10 notas por página**, Anterior/Próxima e "Página X de Y",
     rolando para o topo da lista ao trocar. Buscar, trocar chip, filtro ou
     área volta para a página 1; se a página deixar de existir (excluir
     nota), ela é ajustada. Excel/PDF exportam **todas** as filtradas.
5. **Excel organizado como o exemplo**
   - Linhas coloridas por situação nas abas Produtos, Pedidos e Notas:
     tint leve na linha inteira e célula de situação forte
     (falta `FCE3D4`, parcial `FFF0BF`, completo `DDEFD8`), cabeçalho verde
     `285840`, larguras como as do exemplo.
   - Nenhuma célula com quebra de linha; quebra automática só em
     empresa/produto/observação manual, com altura de linha controlada
     (18/30/42). Observação manual só na 1ª linha da nota em Produtos.
   - **Logo da COAP** (arquivo enviado pelo Marcelo, fundo removido e
     otimizado para `assets/logo-coap.png`, 1000×373, ~45 KB) embutida no
     topo da aba Resumo; se a imagem falhar, o arquivo sai sem ela.
6. **PDF organizado**
   - Paisagem, colunas essenciais (NF, data, empresa, produto, lote,
     validade, qtd., situação/pedido, autorizado/descarga e observação
     manual curta em uma linha), linhas coloridas por situação, logo +
     título + filtros no cabeçalho de cada página, rodapé com página/data.
     Sem observação do XML.
7. **Paleta do site a partir da logo**
   - Verde escuro `285840`/`17452F`, dourado do milho `FAB900` como acento,
     fundo creme; cabeçalho claro para a logo não ficar numa caixa.
     Cores de situação (falta/parcial/completo) idênticas no site, Excel
     e PDF, com faixa lateral colorida no cartão.

Preservados: chips contando notas, cartão compacto, produtos ocultos,
editor com qtd. neste pedido, chave preenchendo NF/série/CNPJ, regras de
autorização de outra pessoa e faturamento só com pedido, nuvem/papéis/
áreas/cadastros/backup, importação XML com conferência antes de salvar.
Cache do service worker atualizado (v5) para o celular pegar a versão nova.

## Testes

Suíte `testes/teste-v2.2.1.mjs` (Chromium headless, dados locais semeados,
celular 390px + desktop): **108/108 passaram**, incluindo:

- XML com `xPed`, `infCpl` e `infAdProd`: entra sem pedido, número vazio,
  observação manual vazia, referência e infos do XML só em Mais dados;
  conferência do XML aberta pela tela real de importação.
- Nota legada com `notes` + `sourceName` não vai para o Excel; sem
  `sourceName` vai como manual.
- Excel real gerado e reaberto: logo embutida no Resumo, nenhuma célula
  com quebra de linha, cores por situação, cabeçalho `285840`, observação
  só manual em uma linha, totais sem duplicar por lote, só as filtradas.
- PDF com jsPDF real (plugin de tabela capturado): logo no cabeçalho,
  sem observação do XML, manual em uma linha.
- Copiar chave com mock e com falha forçada (modal selecionável);
  Meu DANFE copiando antes de navegar (mock).
- Paginação com 26 notas: 10 por página, Página 1 de 3, Próxima,
  troca de chip volta à página 1, Excel exporta as 26 filtradas.
- Fluxo autorização → descarga → pedido → faturamento, autoautorização
  bloqueada, editor round-trip sem perder campos ocultos, consulta só vê.
- Capturas mobile/desktop inspecionadas visualmente
  (`testes/capturas-v2.2.1/`): lista, expandida, editor, paginação, desktop.

**Não testado:** aparelho físico (a cópia no Moto/Xiaomi precisa da
confirmação do Marcelo), Supabase real, site meudanfe.com.br real,
renderização final do plugin de PDF via CDN, impressão física do
Excel/PDF.

## Como publicar

1. Extrair o ZIP e subir **todos** os arquivos, incluindo a pasta
   `assets/` (logo nova), substituindo os atuais.
2. **Não apagar nem substituir o `config.js` do site** — ele não vai no
   ZIP de propósito, para a nuvem não desligar.
3. Recarregar e confirmar **"Modo nuvem ativo"** com as notas como estavam.
   Nada a mudar no Supabase.
