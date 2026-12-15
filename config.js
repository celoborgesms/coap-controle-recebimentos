// ============================================================
// COAP — Controle de Recebimentos · configuração da nuvem
// ============================================================
// ATENÇÃO: este arquivo liga o site ao banco de dados (Supabase).
// NÃO sobrescreva ele ao publicar uma versão nova do sistema,
// senão a nuvem desliga e o site cai em modo local.
// Guarde uma cópia dele fora do site.
// A chave abaixo é a "publishable" (pública). Nunca coloque
// aqui a chave "secret" / "service_role".
// ============================================================
window.COAP_CONFIG = {
  supabaseUrl: "https://qhwrmodwhxxjgpvxsqzz.supabase.co",
  supabaseAnonKey: "sb_publishable_2KuQMoiVse39Ne0e1UK9dA_zizUQezU"
};
