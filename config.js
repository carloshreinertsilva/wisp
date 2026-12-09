// Configuração pública do jogo.
// Deixe supabaseUrl vazio para rodar no "modo demo" (fantasmas simulados por bots + suas próprias corridas).
export const CONFIG = {
  supabaseUrl: 'https://ykkigsqjflrgdxjundqg.supabase.co',
  supabaseAnonKey: 'sb_publishable_0nIhgqQdRnmgAiEgNIV2uw_5Kh_V0rL', // chave publishable (pública por design)
  ghostLimit: 300,          // quantos fantasmas aparecem por partida
  botFill: 150,             // com Supabase ligado: completa com bots até este número (bots nunca entram no ranking)
  shareUrl: 'https://wispgame.vercel.app', // link que vai no texto de compartilhar (o app não tem endereço próprio)
  // Firebase Analytics (estatística do jogo). No app a configuração vem de google-services.json / GoogleService-Info.plist.
  firebase: { measurementId: 'G-SQWRJS08BF' },
  adsDemo: false,           // true = telas simuladas de anúncio no site (só para testar o fluxo; no app entram os do AdMob)
  // AdMob (só no app). Com testing: true usa os blocos de teste do Google, mesmo com os ids abaixo preenchidos.
  admob: {
    testing: false,  // true = blocos de teste do Google (para desenvolvimento)
    android: { rewarded: 'ca-app-pub-2477171262502738/8667915664', interstitial: 'ca-app-pub-2477171262502738/2131920764' },
    ios: { rewarded: 'ca-app-pub-2477171262502738/4808561706', interstitial: 'ca-app-pub-2477171262502738/2593461905' },
  },
};
