# COAP — Controle de Recebimentos (v2)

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
- `assets/logo-coap.png` — logotipo.
- `config.js` — onde ligar a nuvem (Supabase).
- `supabase-setup.sql` — script que cria o banco na nuvem.

## Publicar (GitHub Pages)

1. Envie **todos os arquivos e a pasta `assets/`** para a raiz do repositório
   `coap-controle-recebimentos` (substituindo os antigos).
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
- As bibliotecas (Supabase, ExcelJS, jsPDF) vêm de CDN: exportar e usar a nuvem
  exige internet.
