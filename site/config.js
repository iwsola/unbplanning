// Configuração pública do login (Supabase).
//
// A chave "anon" (ou "publishable") é pública por design: qualquer visitante a recebe.
// Quem protege os dados são as regras de Row Level Security do banco, em
// supabase/migrations/. NUNCA coloque aqui a chave service_role/secret.
//
// Com os dois campos vazios, o site funciona só no modo local (convidado),
// sem carregar nada do Supabase.
window.GRADE_CONFIG = Object.freeze({
  supabaseUrl: 'https://eravexniqqcauldlsclv.supabase.co',
  supabaseAnonKey: 'sb_publishable_8I1oSF6L0kI1XpAXMfWiMg_C-g0tbjn', // publishable: pública por design
  // ID do cliente OAuth do Google (público). Vazio = login por redirecionamento.
  googleClientId: '186302896369-fr3q8qr57n7c287gopq3abbp8k1d6pqv.apps.googleusercontent.com',
});
