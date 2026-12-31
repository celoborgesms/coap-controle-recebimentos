# COAP — Controle de Recebimentos (v2.9.1)

Novidades da v2.9.1: Carregamentos abre em Montar pedido e segue a ordem do trabalho;
"Cadastros e usuários" virou "Administração"; tema escuro em grafite azulado, com o
verde da COAP nos botões e no menu. Nada muda no Supabase.

Novidades da v2.9.0: "Foto do pedido" virou "Montar pedido". Importa o cadastro de
produtos do Wemov (código e nome) e baixa a planilha de importação da separação, no
modelo do Wemov. Todas as linhas levam o mesmo texto em PEDIDO, com todos os pedidos,
para criar uma separação só. O cadastro fica em product_names com o código começando
por WEMOV: e a unidade depois de um tab no nome. Nada muda no Supabase.

Novidades da v2.8.1: a foto do pedido tem lista própria de produtos (não usa mais os
das notas), que cresce sozinha ao salvar, baixar ou enviar a foto. Dá para editar em
Produtos salvos. Fica na tabela product_names com o código começando por FOTO:.
Nada muda no Supabase.

Novidades da v2.8.0: apagar de uma vez os pedidos importados do bloco de notas (uma
linha só no histórico, recuperável por 30 dias); limpar a planilha em Lotes para o
WhatsApp; histórico com 10 itens por página e botão de limpar, só para administrador.
**Precisa rodar uma vez no Supabase:** `supabase-atualizacao.sql`.

Novidades da v2.7.0 (panfletos): as fotos viraram gravuras a traço, com versão
colorida e versão em preto puro para impressora preto e branco. Entraram algodão e
pragas da soja; saíram a colheitadeira e o produtor. Nada muda no Supabase.
Origem das gravuras: soja, milho e feijão, imagens geradas por IA no Canva. As demais
partem de imagens de uso livre do Wikimedia Commons: lagarta-da-soja (USGS, domínio
público), percevejo-verde (Nezara viridula, 13121625294, CC0), algodão (Mature Cotton
Boll, CC0, com folhas da prancha 84 Gossypium barbadense, de 1818) e avião agrícola
(William M. Ciesla, USDA Forest Service, domínio público).

Novidades da v2.6.0 (panfletos): seis imagens realistas prontas com frase, modelos
novos (incluindo letra maior com texto curto), 4, 2 ou 1 panfleto por folha e escolha
entre colorido e preto e branco. O trigo do rodapé saiu. Nada muda no Supabase.
Imagens: avião agrícola, foto em domínio público do USDA Forest Service (William M.
Ciesla, 1988), recortada; as demais foram geradas por IA no Canva.

Novidades da v2.5.1: panfleto com ilustração e trigo novos, ícones cheios, modo
para impressora preto e branco e orientação do tamanho da imagem. Nada muda no Supabase.

Novidades da v2.5.0:

- **Panfletos** (`panfletos.js`): cria o panfleto da nota fiscal, 4 por folha A4,
  com imagem ou frase ao lado da logo, orientações editáveis, linhas de corte e PDF.
- **Abas por pessoa**: em Cadastros e usuários, o administrador marca quais abas
  cada pessoa vê. O banco também bloqueia as notas das abas não liberadas.
- **Modo escuro**: claro, escuro ou igual ao aparelho (`navegacao.js`).
- **Botão Voltar no celular**: volta uma tela por vez e só sai do app no segundo
  toque. Pergunta antes de perder alterações não salvas.
- **Histórico de 30 dias**: agora mostra também o que foi alterado, com antes e
  depois, e permite desfazer.
- **Descarga sem pedido**: o nome de quem autorizou é opcional.

**Precisa rodar uma vez no Supabase:** `supabase-atualizacao.sql`.

## Histórico da v2.4.0

Novidades da v2.4.0:

- **Visual novo**: menu lateral no computador e barra de navegação embaixo no
  celular; formulários, usuários e notas reorganizados.
- **Cooperados salvos**: apagar e editar nome, com opção de trocar também nos
  pedidos já salvos.
- **Nota fiscal nos pedidos salvos**: informar, buscar, filtrar os que faltam e
  exportar.
- **Histórico de exclusões**: administradores veem quem excluiu nota, pedido,
  cooperado, autorizador ou usuário nos últimos 30 dias e podem recuperar.
- **Avisos no celular**: corrigidos (o site não verificava novidades minimizado)
  e com botão de teste.

**Precisa rodar uma vez no Supabase:** `supabase-atualizacao.sql` (inclui também
o que era da v2.3.0).

## Histórico da v2.3.0

Novidades da v2.3.0 — aba **Carregamentos**:

- **Lotes para o WhatsApp**: escolha a planilha de Reservas (.xlsx) e o site
  soma as quantidades por produto e lote e monta o texto para copiar. São
  usadas só as colunas PEDIDO, SKU, PRODUTO, UNIDADE DE MEDIDA, LOTE RESERVADO
  e ENCONTRADO. A coluna QUANTIDADE é acumulada (vai somando linha a linha) e
  serve só para conferir se falta produto. Linhas canceladas ficam de fora.
  A planilha é lida no navegador e não é enviada a nenhum servidor.
- **Foto do pedido**: cooperado (com nomes salvos), produtos, quantidade,
  pedido, data e horário viram uma imagem JPG. Aceita colar as linhas do Excel
  ou aproveitar os produtos da planilha de Reservas.
- **Pedidos salvos**: ao baixar, copiar ou compartilhar a foto, o pedido fica
  salvo em texto (a imagem não). Dá para pesquisar por cooperado, produto, lote,
  pedido e data, e baixar em Excel ou bloco de notas.
- **Importar bloco de notas**: lê o .txt antigo, separa data, cooperado e
  produtos e mostra tudo para conferência antes de salvar. Importar o mesmo
  arquivo de novo não duplica os pedidos.
- **Backup**: o JSON agora leva também pedidos, cooperados e nomes de produto, e
  o site lembra o administrador uma vez por semana.
- **Correção**: com mais de 1000 notas, o site carregava só as primeiras 1000 (e
  o backup também). Agora busca todas.
- **Permissão Carregamentos**: caixa em **Cadastros e usuários** que se soma à
  permissão da pessoa. Administrador sempre tem.

**Precisa rodar uma vez no Supabase:** cole `supabase-atualizacao.sql` no SQL Editor e
clique em Run. Sem isso o site continua funcionando, mas só administradores veem
a aba, os pedidos não são salvos e os cooperados ficam só no navegador.

## Histórico da v2.2.2


Novidades da v2.2.2:

- **Notificações (modo nuvem)**: sino no topo com contador. Quando **outra
  pessoa** acrescenta uma nota ou um número de pedido (também autorização,
  descarga, faturamento e conferência), aparece aviso na tela e fica guardado
  no painel do sino, com quem fez, NF, produto/pedido e horário. Tocar na
  notificação leva à nota. A verificação é a cada 30 segundos com o app
  aberto (consulta enxuta: só id/data de alteração; os dados completos só das
  notas que mudaram). Nada muda no Supabase. A própria ação não notifica e a
  abertura do app não notifica o que já existia. No painel dá para **ativar
  os avisos deste aparelho** (notificação do sistema com o app aberto ou em
  segundo plano recente). Com o app fechado de vez, aviso de verdade exigiria
  um servidor de push — isso não é prometido. Lidas/não lidas ficam neste
  aparelho, por usuário. No modo local não há sino.
- **Pedido por produto**: em **Informar pedido(s)**, cada número de pedido tem
  a seleção de em qual(is) produto(s) entra, com quantidade neste pedido e
  tipo completo/parcial. Dá para adicionar vários pedidos, um produto pode
  receber vários e um pedido pode ir para vários produtos. Os pedidos que já
  existem vêm marcados; remover um existente pede confirmação.
- **Correção do parcial zerado**: nota com um produto parcial e outro sem
  pedido agora conta nos dois chips (Falta pedido **e** Pedido parcial) e o
  cartão mostra os dois selos e o progresso "1 de 2 produtos com pedido".
  A situação do produto também é calculada pela quantidade: se a soma das
  quantidades de todos os pedidos é menor que a do produto, é parcial; se
  cobre, é completo.
- **Botão único "+ Registrar nota"**: abre a escolha **Importar XML da NF-e**
  (um ou vários, conferência um a um, produtos sem pedido) ou **Cadastrar
  manualmente**.
- **Leitura melhor**: progresso de produtos com pedido, próxima ação no
  cartão, produtos expandidos com quantidade com/sem pedido e os pedidos de
  cada produto em destaque.

**Ao publicar a v2.2.2: o ZIP NÃO traz `config.js`** — mantenha o `config.js`
atual do site, sem apagar nem substituir, senão a nuvem desliga. Nada muda
no Supabase.

## Histórico da v2.2.1

Correções da v2.2.1 (sobre a v2.2 compacta aprovada):

- **Observação manual separada do XML**: o campo **Observações (manual)** é o
  texto escrito pela pessoa e é o único que sai no Excel/PDF, em uma linha.
  As informações complementares do XML (`infCpl`) e do produto (`infAdProd`)
  ficam só para visualização em **Mais dados** (somente leitura) e nunca vão
  para Excel/PDF. Notas antigas: se vieram de XML, a observação antiga é
  tratada como informação do XML; se foram cadastradas manualmente, continua
  como observação manual. Nada é apagado.
- **XML entra sem pedido**: o `xPed` do XML não marca mais pedido
  automaticamente. Todos os produtos entram como **Falta pedido** e a pessoa
  marca manualmente o que tem pedido/parcial. O número citado no XML fica
  visível em Mais dados como "Pedido citado no XML (não aplicado)".
- **Copiar chave** explícito no cartão e no editor, separado do Meu DANFE;
  se a cópia automática falhar no aparelho, a chave abre selecionável para
  copiar manualmente.
- **Paginação**: 10 notas por página (Anterior/Próxima, "Página X de Y").
  Excel/PDF continuam exportando todas as notas filtradas.
- **Excel/PDF organizados**: linhas coloridas por situação (falta, parcial,
  completo) como no exemplo, nenhuma célula com quebra de linha, logo da
  COAP no Resumo do Excel e no cabeçalho do PDF.
- **Paleta da logo** no site: verde 285840/17452F, dourado do milho e fundo
  creme; cores de situação iguais no site, Excel e PDF.

Base da v2.2 (compacta, no estilo do print de referência):

- **Lista enxuta**: sem cartões de métricas e sem grade de metadados. O cartão
  fechado mostra só NF/série · empresa, data, situação do pedido
  (Falta pedido / Pedido parcial / Pedido completo), etapa, nº de produtos e a
  linha autorizado/descarregado. Os produtos ficam ocultos e abrem no botão
  **Ver produtos (n)**; chave, valor, destinatário, conferência, observações,
  histórico e NCM/CFOP ficam dentro de **Mais dados**, recolhido.
- **Chips rápidos** Todas / Falta pedido / Pedido parcial / Pedido completo
  contando **notas** (nota com produto sem pedido conta em Falta pedido).
  Busca visível; filtros avançados recolhidos atrás de **Mais filtros**.
- **Editor compacto**: Nota fiscal, Recebimento e Produtos, com campos
  secundários em **Mais dados** (nada é apagado ao salvar). Colar a chave de
  44 dígitos preenche NF, série e CNPJ sozinha.
- **Pedido com quantidade**: cada nº de pedido pode ter a "Qtd. neste pedido"
  (`item.orders`), sincronizado com os campos antigos — notas antigas abrem
  normalmente e nada muda no Supabase.
- **Meu DANFE em um toque**: copia a chave **antes** de abrir o
  meudanfe.com.br; é só colar no campo e clicar em Buscar. Botão também no editor.
- **Excel em 1 clique**, das notas filtradas na tela, sem janela de opções:
  abas **Resumo, Produtos, Pedidos, Notas** no formato do exemplo. Quantidade
  e qtd. com/sem pedido só na 1ª linha de cada produto (lotes extras em
  branco), para os totais não duplicarem. **PDF** também direto e compacto.
- Preserva nuvem, login/papéis, áreas, cadastros/admin/backup, importação de
  XML com conferência, vários pedidos por produto, autorização de outra
  pessoa sem pedido, faturamento só com pedido e conferência paralela.


## Histórico da v2.1

Novidades da v2.1:

- **Fluxo real da entrada**: cada nota anda pelas etapas *aguardando autorização
  (sem pedido) → pronta p/ liberar descarga → aguardando pedido p/ faturar →
  pronta p/ faturamento de entrada → entrada faturada*. A conferência do
  produto é paralela (geralmente outra pessoa) e não trava as outras etapas.
- **Sem pedido só libera a descarga com autorização de outra pessoa**
  (o sistema bloqueia se o autorizador for você mesmo). Botões rápidos no
  cartão da nota: *Registrar autorização*, *Liberar descarga*,
  *Informar pedido(s)*, *Marcar entrada faturada* e *Registrar conferência*,
  conforme a etapa. Cada nota guarda um histórico simples dessas etapas.
- **Mais de um número de pedido por produto**: botão "+ Adicionar outro
  pedido", colar vários separados por vírgula e a caixa **"Pedidos desta
  nota"** no editor para aplicar o(s) número(s) a todos os produtos de uma
  vez (com escolha quando já existe outro pedido). O pedido pode ser
  informado depois da entrada, direto no cartão, sem abrir o editor inteiro.
- **Mobile redesenhado**: cabeçalho compacto, abas iguais e tocáveis, busca
  sempre visível, filtros recolhíveis com contador, chips de etapa com
  quantidades, métricas compactas e editor em tela cheia com Salvar fixo.
- **Excel novo**: modelos prontos (Essencial, Conferência de recebimento,
  Pedidos, Lotes e validades, Financeiro, Completo), colunas personalizáveis
  por categoria e 5 abas — Resumo, Notas, Produtos e Lotes, Pedidos
  (1 linha por número de pedido) e Pendências e Validades (por etapa) —
  sem somar valor/quantidade em duplicidade por lote ou por pedido.
- Compatível com os dados atuais: notas antigas abrem normalmente (etapas
  novas começam como "não feitas") e **não é preciso mexer no Supabase**
  (a nota inteira já fica gravada em JSON na coluna `data`).

## Histórico da v2

Correções desta versão:

- Visual reorganizado, com a logo da COAP em destaque no topo e na tela de login.
- Importação de XML **não salva direto**: abre a tela de conferência para preencher
  recebimento, conferente, autorizador e o pedido de cada produto antes de salvar.
  Vários XMLs são conferidos um a um.
- Lote, fabricação e validade lidos do XML estruturado (`<rastro>`) e, quando só vêm
  escritos em texto (informações adicionais do produto/complementares), extraídos do texto.
- Nota com vários produtos aparece **uma única vez** na lista; os produtos abrem dentro dela.
- Botões **Copiar chave** e **Meu DANFE** (copia a chave e abre o meudanfe.com.br para colar e buscar).
- Pedido **por produto**: completo, parcial (com nº do pedido) ou sem pedido — pode misturar na mesma NF.
  Se o XML trouxer o nº do pedido (`xPed`), ele já vem preenchido.
- Login com usuários e permissões (administrador, operador, somente consulta),
  cadastro/exclusão de pessoas autorizadoras, troca de senha e backup em JSON.
- Exportação em janela da própria página (sem janelas do navegador): escolha das notas,
  formato detalhado ou agrupado por NF, ordem das linhas e colunas do Excel.
  Excel formatado, com larguras conforme o conteúdo, filtros, congelamento do cabeçalho,
  datas/valores formatados e aba de resumo.
- Excluir/editar nota também em janelas da própria página.

## Acesso principal

- E-mail: `celoborgesms@gmail.com`
- Senha inicial: `abc.123` — **troque no primeiro acesso** pelo botão "Alterar senha".
  Essa senha é fraca e conhecida; não deixe o sistema assim em uso real.

## Arquivos

- `index.html`, `styles.css`, `app.js` — o sistema.
- `carregamentos.js`, `pedidos.js` — aba Carregamentos e pedidos salvos.
- `historico.js` — histórico de exclusões.
- `fonts/` — fonte Barlow (licença OFL).
- `supabase-atualizacao.sql` — atualização do banco para a versão atual (rodar uma vez).
- `assets/logo-coap.png` — logotipo.
- `jspdf.umd.min.js` — biblioteca do PDF (local).
- `manifest.webmanifest`, `sw.js` — instalação/cache no celular.
- `config.js` — onde ligar a nuvem (Supabase). **Não vai no ZIP da v2.2.2**:
  mantenha o arquivo atual do site.
- `supabase-setup.sql` — script que cria o banco na nuvem (não precisa rodar de novo).

## Publicar (GitHub Pages)

1. Envie **todos os arquivos do ZIP e a pasta `assets/`** para a raiz do
   repositório `coap-controle-recebimentos` (substituindo os antigos),
   **sem apagar nem substituir o `config.js` que já está no site**.
2. Em **Settings → Pages**, confirme `main` e `/ (root)`.
3. Abra o endereço publicado e entre com o e-mail/senha acima.
   Os dados da versão anterior (neste navegador) são migrados automaticamente.

## Para acessar de qualquer computador (nuvem gratuita)

Sem nuvem, login e dados ficam só no navegador onde você abriu. Para todas as
pessoas cadastradas verem as mesmas notas de qualquer PC:

1. Crie um projeto grátis em https://supabase.com (guarde a senha do banco).
2. No projeto, abra **SQL Editor**, cole todo o conteúdo de `supabase-setup.sql`
   e clique em **Run**. Isso cria as tabelas e o usuário principal
   (`celoborgesms@gmail.com` / `abc.123`).
3. Em **Authentication → Sign In / Providers → Email**, desative
   **"Confirm email"** (para os usuários que você cadastrar já entrarem direto).
4. Em **Project Settings → API**, copie a **Project URL** e a chave **anon public**
   e cole nos campos de `config.js`. Nunca use a chave `service_role` no site.
5. Suba os arquivos de novo. A tela de login mostrará "Nuvem ativa".
6. Entre como principal, troque a senha e cadastre as outras pessoas em
   **Cadastros e usuários** (nome, e-mail, senha inicial e permissão).

Observações:

- A chave `anon public` pode ficar no site: quem protege os dados são as regras
  de segurança criadas pelo SQL (só usuário cadastrado e ativo lê/grava).
- Se você já tinha notas no modo local, baixe o backup (Cadastros e usuários →
  Backup) antes de ligar a nuvem e restaure depois de entrar na nuvem.
- Supabase e ExcelJS vêm de CDN e o plugin de tabela do PDF também: usar a
  nuvem e exportar exige internet. O jsPDF principal é local (`jspdf.umd.min.js`).
