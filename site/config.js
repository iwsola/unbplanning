// Configuração pública do login (Supabase).
//
// A chave "anon" (ou "publishable") é pública por design: qualquer visitante a recebe.
// Quem protege os dados são as regras de Row Level Security do banco, em
// supabase/migrations/. NUNCA coloque aqui a chave service_role/secret.
//
// Com os dois campos vazios, o site funciona só no modo local (convidado),
// sem carregar nada do Supabase.
window.GRADE_CONFIG = Object.freeze({
  supabaseUrl: '',      // ex.: 'https://abcdefghijklmnop.supabase.co'
  supabaseAnonKey: '',  // chave anon/publishable do projeto
});
