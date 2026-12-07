// Configuração pública do jogo.
// Deixe supabaseUrl vazio para rodar no "modo demo" (fantasmas simulados por bots + suas próprias corridas).
export const CONFIG = {
  supabaseUrl: 'https://ykkigsqjflrgdxjundqg.supabase.co',
  supabaseAnonKey: 'sb_publishable_0nIhgqQdRnmgAiEgNIV2uw_5Kh_V0rL', // chave publishable (pública por design)
  ghostLimit: 300,          // quantos fantasmas aparecem por partida
  botFill: 150,             // com Supabase ligado: completa com bots até este número (bots nunca entram no ranking)
  shareUrl: 'https://fase-do-dia.vercel.app', // link que vai no texto de compartilhar (o app não tem endereço próprio)
  adsDemo: true,            // no site: telas simuladas de anúncio (no app entram os anúncios do AdMob)
  interstitialEvery: 3,     // anúncio entre partidas a cada N partidas
  // AdMob (só no app). Com testing: true usa os blocos de teste do Google, mesmo com os ids abaixo preenchidos.
  admob: {
    testing: true,
    android: { rewarded: '', interstitial: '' },
    ios: { rewarded: '', interstitial: '' },
  },
};
