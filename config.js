// ============================================================
// COAP — Controle de Recebimentos · configuração da nuvem
// ============================================================
// Para o sistema funcionar em QUALQUER computador, com os mesmos
// dados para todas as pessoas cadastradas, é preciso ligar o
// banco de dados gratuito do Supabase:
//
//   1. Crie um projeto grátis em https://supabase.com
//   2. No projeto, abra "SQL Editor", cole todo o conteúdo do
//      arquivo supabase-setup.sql e clique em "Run".
//   3. Em "Project Settings → API", copie a "Project URL" e a
//      chave "anon public" e cole abaixo, entre as aspas.
//   4. Suba os arquivos de novo (GitHub Pages ou onde estiver).
//
// Enquanto os campos abaixo estiverem vazios, o sistema funciona
// em MODO LOCAL: login e dados ficam só neste navegador/computador.
// NUNCA cole aqui a chave secreta ("service_role"/"sb_secret_...").
// ============================================================
window.COAP_CONFIG = {
  supabaseUrl: "https://qhwrmodwhxxjgpvxsqzz.supabase.co",
  supabaseAnonKey: "sb_publishable_2KuQMoiVse39Ne0e1UK9dA_zizUQezU"
};
