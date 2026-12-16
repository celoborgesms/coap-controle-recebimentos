# COAP Controle de Recebimentos — Relatório da v2.2.2

Data: 16/12/2026. Base: ZIP da v2.2.1 enviado pelo Marcelo (12 arquivos, sem
`config.js`). Pedido dele: notificação quando alguém acrescenta nota ou
pedido; ao colocar o número do pedido, escolher em qual produto vai (nota
com vários produtos e vários pedidos); bug do pedido parcial aparecendo
zerado; unificar "Registrar nota" + "Importar XML" num botão só; melhorias
gerais, verificar bugs e melhorar a visualização.

> **Para publicar: o ZIP NÃO traz `config.js`.** Suba os arquivos por cima
> dos atuais **sem apagar nem substituir o `config.js` que já está no
> site** — é ele que mantém o modo nuvem ligado. **Nada muda no Supabase**
> (nenhuma tabela, regra ou configuração nova). Depois de publicar,
> recarregue e confira o rodapé "v2.2.2" e o aviso "Modo nuvem ativo".

## 1. Notificações (novo)

- **Como funciona sem mudar o Supabase:** com o app aberto e logado no modo
  nuvem, a cada **30 segundos** o site faz uma consulta enxuta
  (`id`, `updated_at`, `created_by` das notas) e só baixa os dados
  completos das notas que mudaram desde a última verificação. Comparando
  com a foto anterior, detecta: **nota nova**, **número de pedido
  acrescentado** (dizendo em qual produto), autorização registrada,
  descarga liberada, entrada faturada, conferência registrada e nota
  excluída — sempre quando foi **outra pessoa**.
- **Não notifica** a própria ação (a gravação própria é marcada e ignorada
  na comparação) nem tudo na abertura do app (a primeira carga é a linha
  de base). A verificação pausa com a aba oculta e retoma ao voltar
  (verifica na hora ao reabrir a aba ou quando a internet volta).
- **Sino no topo** com contador de não lidas. O painel mostra quem fez, o
  quê, NF, produto/pedido e horário; dá para **marcar todas como lidas**,
  **verificar agora** e tocar numa notificação para ir direto à nota
  (troca de área se preciso, limpa filtros, expande e destaca o cartão).
  Lidas/não lidas ficam guardadas **neste aparelho, por usuário** (últimas
  100).
- **Aviso imediato** dentro do app (fica 9 segundos e é clicável, abre o
  painel). No painel há o botão **"Ativar avisos neste aparelho"**: a
  permissão do navegador só é pedida ao tocar nele. Com a permissão, em
  segundo plano recente chega a notificação do sistema. **Com o app
  fechado de vez, push de verdade exigiria um servidor — isso não é
  prometido** e está escrito no painel.
- **Modo local:** não há sino nem painel — sem fingir que existem avisos
  de outras pessoas.
- Ao detectar mudança, a lista de notas é atualizada **sem apagar filtros,
  página ou modal em uso** (o editor aberto não é sobrescrito).
- **Custo no Supabase gratuito:** 1 consulta pequena a cada 30s por pessoa
  com o app aberto e visível (≈120/hora/pessoa, só metadados), mais os
  dados das notas que realmente mudaram. Sem mudança, nada mais é baixado.

## 2. Pedido por produto

- **Informar pedido(s)** refeito: cada linha é um pedido com **número,
  tipo (completo/parcial) e a seleção de em qual(is) produto(s) entra**
  (caixas com nome, quantidade/unidade e situação atual de cada produto),
  com **quantidade neste pedido** por produto. Botão **"+ Adicionar outro
  pedido"** e **Remover** por linha; atalhos **Todos / Só sem pedido /
  Limpar** por linha como preenchimento rápido. Um produto pode receber
  vários pedidos e um pedido pode ir para vários produtos. Colar vários
  números numa linha continua aceito (viram pedidos separados nos mesmos
  produtos).
- Os pedidos **já existentes vêm pré-carregados** agrupados por número, com
  os produtos marcados e as quantidades — ajustar não apaga os outros.
  **Remover um pedido existente só com confirmação explícita** (inclusive
  desmarcando todos os produtos dele). Número novo **sem nenhum produto
  marcado não salva**, com mensagem clara ("Marque em qual produto entra o
  pedido …"). Mesmo número em duas linhas com tipos diferentes também é
  barrado com explicação.
- Ao salvar, `orders`/`orderNumbers`/`orderNumber` de cada produto ficam
  sincronizados (compatível com notas antigas) e o **histórico registra
  pedido + produtos** ("Pedido 00601 → Produto A; Pedido 00602 → Produto
  B"). Busca, chips, Excel e PDF enxergam os números normalmente.
- O botão também aparece na área expandida da nota
  (**"Informar/ajustar pedido(s) por produto"**), para ajustar mesmo quando
  a ação principal do cartão é outra. No editor completo, cada produto já
  tinha seus pedidos; foi acrescentada a explicação de que a situação é
  calculada pela quantidade quando todas são informadas, e o histórico do
  editor passou a detalhar por produto.

## 3. Bug do pedido parcial zerado — corrigido

Causa: a situação da nota era uma só, e "Falta pedido" em qualquer produto
mandava na nota inteira. Nota com 1 produto parcial + 1 sem pedido contava
só em Falta, e o chip "Pedido parcial" mostrava 0 mesmo havendo parcial.

- Agora **contagem e filtro dos chips mostram notas que TÊM produto
  naquela situação** (as contagens podem se sobrepor; "Todas" é o total).
- O cartão de nota mista mostra **os dois selos** (ex.: Falta pedido +
  Pedido parcial) e o progresso **"1 de 2 produtos com pedido"**.
- **Situação derivada pela quantidade:** se a quantidade de **todos** os
  pedidos do produto foi informada, a soma decide — menor que a quantidade
  do produto = parcial (mesmo marcado completo); cobrindo o total =
  completo (mesmo marcado parcial). Se só alguns pedidos têm quantidade, a
  soma é piso: só conclui "completo" se já cobre; senão respeita o tipo
  marcado. Sem quantidade informada, respeita o tipo marcado.
- A mesma regra vale no filtro avançado, nos selos dos produtos, no
  Excel (aba Notas mostra "Falta pedido + Pedido parcial" e o Resumo conta
  a nota em cada situação que ela tem, com o total de notas real) e no PDF.

## 4. Botão único "+ Registrar nota"

Um botão só no topo abre a escolha: **Importar XML da NF-e** (um ou vários
arquivos, conferência um a um antes de salvar, produtos entram "Falta
pedido", pedido citado no XML só como referência) ou **Cadastrar
manualmente**. Excel/PDF continuam ao lado, sem poluir. Quem é consulta não
vê o botão. Opções grandes, tocáveis e navegáveis por teclado.

## 5. Visualização melhor (compacta)

- Cartão fechado: NF/série · empresa, data, **selos de situação** (dois se
  mista), etapa, **barra de progresso + "X de Y produtos com pedido"** e
  **próxima ação** escrita ("Próxima ação: informar o(s) pedido(s)").
- Produtos expandidos: borda colorida por situação, quantidade **com
  pedido** e **falta pedido de** quando conhecidos, e os pedidos de cada
  produto em destaque ("Pedido nº 00123 (qtd. 30)").
- Chips com contagens corretas (sobrepostas quando a nota é mista), estado
  vazio com ação ("Limpar filtros" ou "+ Registrar a primeira nota"), sino
  integrado ao topo sem quebrar o celular.
- Capturas mobile (390px) e desktop conferidas visualmente: lista, cartão
  expandido, folha Registrar nota, modal de pedidos por produto, painel de
  notificações, editor e paginação. Um defeito visual encontrado nessa
  conferência (nome do produto espremido na vertical no modal de pedidos)
  foi corrigido e reconferido.

## 6. Auditoria de bugs — achados e correções

1. **Parcial zerado** (item 3) — causa e correção acima.
2. **Filtro por data incluía nota sem data de emissão** quando havia data
   inicial/final preenchida. Agora nota sem emissão fica fora do período
   filtrado.
3. **Busca sensível a acento**: "defensivos" não achava "Defensivos" com
   acento em outros campos. Busca e filtros de texto agora ignoram acentos
   e maiúsculas.
4. **Excel — Resumo**: a contagem de notas por situação usava igualdade
   exata e o total somava as situações; com nota mista, contaria errado.
   Agora conta notas que contêm a situação e o total é o número real de
   notas; o texto explicativo do Resumo foi atualizado.
5. **Excel — aba Pedidos**: a quantidade presumida de pedido único usava o
   tipo marcado; agora usa a situação derivada (quantidade), igual à tela.
6. **Permissões reforçadas no código** (antes só a tela escondia):
   editar/excluir nota exigem papel de edição também na função; restaurar
   backup e adicionar autorizador exigem administrador também na função.
7. **Desmarcar todos os produtos de um pedido existente** caía no erro
   "marque em qual produto" em vez de remover; agora é tratado como
   remoção e passa pela confirmação explícita.
8. **Histórico de pedidos no editor** juntava os números sem dizer o
   produto; agora detalha "Pedido X → Produto".
9. Versões alinhadas: título/rodapé/README v2.2.2, cache do service worker
   renovado (v6, para o celular pegar a versão nova) e clique em
   notificação do sistema focando o app.

Preservado sem mudança de comportamento: login/papéis (admin/operador/
consulta), áreas Cooperativa/Particulares, cadastros/admin/backup, XML com
conferência e produtos sem pedido, autorização de outra pessoa sem pedido,
faturamento só com pedido, conferência paralela, copiar chave separado,
Meu DANFE, paginação de 10, Excel em 1 clique sem observação do XML, PDF
compacto, compatibilidade com notas antigas (`orderNumber` legado e
`orders` com quantidade). Arquivos alterados: `app.js`, `index.html`,
`styles.css`, `sw.js`, `README.md`; `RELATORIO-v2.2.1.md` foi substituído
por este relatório. `supabase-setup.sql`, logo, manifest e jsPDF intactos.

## 7. Testes (honesto por camada)

Suíte automatizada em Chromium headless (Playwright), viewport de celular
390×844 e desktop 1280×900, dados locais semeados + **nuvem simulada**
(Supabase falso em memória, sem tocar o Supabase real):

- **143 verificações, 0 falhas**, incluindo as regressões da v2.2.1
  (lista compacta, chips, expandir/Mais dados, Meu DANFE, copiar chave,
  XML sem pedido, Excel gerado e **reaberto** com fórmulas/cores/logo,
  PDF, editor com round-trip sem perder campos ocultos, aplicar a todos
  sem apagar, fluxo autorização → descarga → pedido → faturamento,
  paginação, consulta só vê, desktop).
- **Novos:** chips sobrepostos e nota mista com dois selos/progresso;
  situação por quantidade (completo marcado com soma menor = parcial;
  parcial marcado cobrindo = completo; quantidade parcial conhecida não
  conclui sozinha); botão único abrindo XML (pela folha, com seletor de
  arquivo) e cadastro manual; **2 pedidos atribuídos a produtos diferentes
  da mesma nota, relidos após recarregar**, com histórico pedido+produto e
  busca pelo número novo; validação sem produto; remoção só com
  confirmação; **notificações simulando outra pessoa** (nota nova + pedido
  novo geram 2 não lidas com quem fez; carga inicial não notifica; mesma
  foto não duplica; própria ação não notifica; sino/painel/marcar lidas/
  tocar e ir à nota; lidas persistem após recarregar); modo local sem
  sino; consulta sem botão Registrar nota.
- **Não testado:** aparelho físico (toque, permissão de notificação real,
  vibração), Supabase real (a nuvem foi simulada com as mesmas consultas),
  Meu DANFE real, e **push com o app fechado — não implementado nem
  prometido** (exigiria servidor).

## 8. Publicação e volta atrás

1. Suba os arquivos do ZIP por cima dos atuais do site, **sem apagar nem
   substituir o `config.js`** (ele não está no ZIP, de propósito).
2. Recarregue, confira "v2.2.2" no rodapé e "Modo nuvem ativo" com as
   notas como estavam. O sino aparece no topo.
3. Opcional, no celular: toque no sino → **Ativar avisos neste aparelho**
   e permita. Sem isso, o sino e o aviso dentro do app funcionam igual.
4. Nada a fazer no Supabase.
5. Se algo der errado, volte subindo os arquivos da v2.2.1 por cima (o
   `config.js` continua o mesmo; os dados não mudam de formato).
