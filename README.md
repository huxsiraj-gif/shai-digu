# Digu

The Maldivian rummy card game. Play against three computer players, or with friends at an online table.

- Website: https://huxsiraj-gif.github.io/shai-digu/
- Android app: https://huxsiraj-gif.github.io/shai-digu/shai-digu.apk
- iPhone: Safari → Share → Add to Home Screen; the App Store app is in `ios/` (see ios/README.md)

## Files
- `index.html`, `app.js`: the page and a small host around the game.
- `lib/digu.js`: the game. Its `build` number must match `GAME.build` in app.js.
- `supabase/functions/digu/index.ts`: the server for friend tables (Supabase edge function `digu`).
- `android/`: the Android app (`build.sh` builds it without Gradle). The signing keystore is never kept here.
- `tools/make-version.py`: writes version.json, which the apps update from. Run it before each release.

Fonts: Outfit and Barlow (SIL Open Font License, see `fonts/`). The card back is the owner's own photo, used with permission.
