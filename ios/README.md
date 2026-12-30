# Kaadu for iPhone and iPad

A small iPhone/iPad app around the Kaadu game (Digu and Bondi). Like the Android app, it opens the game from
the website (https://huxsiraj-gif.github.io/shai-digu/), so every update reaches it by itself. It sends
`KaaduiOS/<version>` in its user agent, so the game shows "iPhone app 1.0" under the version and doesn't offer
"Install on iPhone".

Until it's on the App Store, iPhone players can use the website from the Home Screen: Safari → Share → Add to Home Screen.

## Build and put it on the App Store (on a Mac)

You need: a Mac with Xcode, and an Apple Developer Program membership (US$99 a year).

1. Install XcodeGen and make the Xcode project:
   ```
   brew install xcodegen
   cd ios
   xcodegen
   open Kaadu.xcodeproj
   ```
2. In Xcode, select the **Kaadu** target → **Signing & Capabilities** → pick your **Team**.
   The bundle id is `mv.shaidigu.app` (the same as the Android app); change it there if it's taken.
3. Try it: pick an iPhone simulator (or your own iPhone) and press ▶︎ Run.
4. In App Store Connect (https://appstoreconnect.apple.com) make a new app with the same bundle id.
5. In Xcode: **Product → Archive**, then **Distribute App → App Store Connect → Upload**.
6. In App Store Connect add the screenshots (the ones in `play-store/` can be a start, but Apple wants iPhone
   sizes), the description, the privacy policy link (https://huxsiraj-gif.github.io/shai-digu/privacy.html),
   then **Submit for Review**.

Notes:
- Apple sometimes turns down apps that are mostly a website (guideline 4.2). Kaadu has its own game, friends,
  photos and an offline screen; if Apple asks for more, the review notes can explain that the games are played
  in the app with friends and bots.
- Photos: the app asks for photo library or camera access only when a player picks a profile photo.
- Version: change `MARKETING_VERSION` (and `CURRENT_PROJECT_VERSION` for each upload) in `project.yml`.
