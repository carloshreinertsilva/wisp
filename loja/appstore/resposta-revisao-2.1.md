# Resposta à Apple — Guideline 2.1 (Information Needed), 1.0 build 10

Colar no App Store Connect: (a) como resposta no Resolution Center, com o vídeo anexado,
e (b) no campo "Notes" de "App Review Information" (sem o vídeo).

---

Hello, and thank you for reviewing Wisp!

**1. Screen recording**
Attached: a recording made on a physical iPhone running the latest iOS. It starts from launching the app and shows the typical flow: playing the daily cave, crashing, the result screen, choosing a nickname and viewing the ranking, skins, statistics and help.
Wisp! has no account registration, no login, and no paid content. The only text players enter is an optional nickname for the ranking (see item 3).

**2. Purpose and target audience**
Wisp! is a casual one-touch arcade game for a general audience (rated 4+). Every day, every player gets the same procedurally generated cave. You hold the screen to make your little ghost rise and release it to fall, and try to fly as far as possible. While you play, you see the translucent "ghosts" of other players' runs of the same day, and you can compare your distance on a daily ranking. It offers a short, fair daily challenge (a few minutes a day), where everyone plays exactly the same level.

**3. How to use the app's features**
No setup, login or sample files are required. Open the app and tap "PLAY".
- **Play:** hold anywhere on the screen to rise, release to fall. Avoid the cave walls.
- **Revive (optional):** after a crash, the player may watch a rewarded video ad to continue (up to 3 times per run). This is always optional: tap "No, see result" or wait for the timer. The offer only appears when a video ad is available. Because the app is not yet published, AdMob is not yet serving ads to it, so the offer may not appear during review or in our recording. In that case the run simply ends and goes to the result screen, and the game works normally without ads.
- **Ranking:** from the menu, tap "Ranking". To appear in it, the player may choose a nickname (up to 16 characters). Nicknames are checked by a server-side filter for offensive words in Portuguese, English and Spanish, and nicknames that fail it are rejected and never shown. Players are identified only by a random anonymous ID created on the device; no personal data is collected. Any nickname reported to contato@chstech.dev.br is removed.
- **Skins:** change the ghost's color. Four skins are free. Two are shown as "coming soon" and cannot be bought or unlocked in this version.
- **Statistics and help:** available from the menu.

**4. External services**
- **Supabase** (database): stores the anonymous runs of the day (to show other players' ghosts), the optional nicknames and the daily ranking.
- **Google AdMob:** rewarded videos (optional revive) and interstitial ads. On first launch the app shows Google's consent form where the law requires it (e.g. EU) and the App Tracking Transparency prompt; the player may decline both and the game works the same.
- The app uses no authentication service, payment processor or AI service.

**5. Regional differences**
The app works the same way in all regions. It is localized in Portuguese, English and Spanish. The ranking has an "Everyone" view and a "My country" view, where the country comes from the device's language and region setting.

**6. Regulated industry or third-party material**
Not applicable. All game content, art and code are original.

**7. In-App Purchase**
None. The app has no In-App Purchases. The two skins marked "coming soon" cannot be purchased in this version.

Thank you!
