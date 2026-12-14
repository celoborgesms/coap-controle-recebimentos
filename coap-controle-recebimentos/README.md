# COAP — Controle de Recebimentos

Projeto independente do MetaTreino e do repositório `coap` anterior.

## Conteúdo
- `index.html`: aplicação web.
- `assets/logo-coap.png`: logotipo fornecido.
- Importação inicial de XML NF-e, edição manual, filtros e exportação Excel/PDF.

## Importante sobre esta versão
Esta é uma primeira versão funcional de interface, sem servidor. Os dados são armazenados no `localStorage` do navegador e ficam apenas naquele navegador/dispositivo. Não existe sincronização entre computadores, usuários ou navegadores. Não utilize como base oficial compartilhada até implementar autenticação, banco de dados e backups centralizados.

As bibliotecas SheetJS e jsPDF são carregadas por CDN, portanto a exportação Excel/PDF exige conexão com a internet.

## Publicar gratuitamente no GitHub Pages
1. Crie um repositório novo chamado `coap-controle-recebimentos`.
2. Deixe-o **Public** (GitHub Pages gratuito normalmente requer repositório público em contas Free).
3. Envie `index.html` e a pasta `assets/` para a raiz do repositório.
4. No GitHub, abra **Settings → Pages**.
5. Em **Build and deployment**, selecione **Deploy from a branch**.
6. Escolha `main` e `/ (root)` e clique em **Save**.
7. Aguarde a publicação. O endereço será parecido com `https://SEU-USUARIO.github.io/coap-controle-recebimentos/`.

## Teste rápido
- Abra a página.
- Importe um XML NF-e válido.
- Confira destinatário, emitente, itens, unidades e quantidades.
- Revise lote e validade: a NF-e pode não trazer esses dados estruturados; a extração de texto complementar é apenas uma tentativa e precisa de conferência humana.
- Edite quantidade recebida, data, conferente e autorizador.
- Teste as exportações Excel e PDF.

## Próxima etapa recomendada
Antes de usar com dados reais em rotina, implementar backend com autenticação, banco de dados central, perfis de acesso, trilha de auditoria e backups. GitHub Pages é hospedagem estática e não fornece banco de dados seguro.
