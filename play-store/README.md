# Kaadu on Google Play

Everything needed to publish Kaadu (Digu and Bondi) on the Google Play Store. Copy the texts below into the Play Console.

- App bundle to upload: `shai-digu-play.aab`, built with `cd android && KEYSTORE=… KEYSTORE_PASS=… ./build.sh play`. It's never committed.
- **Before the first upload, build it again:** the app is now called Kaadu (version 3.3, versionCode 24). The `.aab` from December still says Digu. Build the website APK the same way (`./build.sh`) so both match.
- Package name: `mv.shaidigu.app`. It's the same app as the website APK.
- The website APK stays as it is (`./build.sh`). Both builds come from the same code.

## 1. Store listing

**App name** (30 characters max)
```
Kaadu – Maldivian Card Games
```

**Short description** (80 characters max)
```
Play Digu and Bondi, the Maldivian card games, with friends or with bots.
```

**Full description**
```
Kaadu brings the much-loved Maldivian card games Digu and Bondi to your phone.

DIGU
Ten cards each. Build your hand into groups of 3 · 3 · 4 (runs in one suit, or sets of the same number) and call Digu first! The winner scores 100 plus their cards; everyone else scores their groups plus and their cards left over minus. A Digu all in one suit is worth 1000.

BONDI
All 52 cards are dealt. Follow suit, get rid of your cards and don't be the last one holding them: the bondibui! Can't follow? Cut, and the highest card picks up the lot. Play classic or Ranga Bondi.

PLAY YOUR WAY
• With friends on their own phones: make a table, share the 6-digit code or invite friends from the app
• With bots, any time, even offline
• Table chat with its own English and Dhivehi keyboard, quick replies and emoji
• Friends list, online status and invites with notifications
• Your own record for each game, and match history round by round

DIGU SCORE SHEET
Playing with real cards? Fill in the score sheet by hand: pick the cards from each hand and it counts them with the game's rules, totals every round and shows who's on top. Earlier sheets are kept with their date and time.

ALSO
• English and ދިވެހި (Dhivehi)
• Play upright or turn the table sideways
• No ads. No email or password: your profile stays on your phone.

Made with love in the Maldives.
```

**Graphics**, in this folder:
| Play Console field | File |
|---|---|
| App icon (512 × 512) | `app-icon-512.png` |
| Feature graphic (1024 × 500) | `feature-graphic-1024x500.png` |
| Phone screenshots (1080 × 1920) | `screenshot-1-home.png` … `screenshot-5-score-sheet.png` |

**Category:** Games → Card
**Tags:** Card, Rummy, Board, Multiplayer, Offline
**Contact email:** huxsiraj@gmail.com
**Website:** https://huxsiraj-gif.github.io/shai-digu/
**Privacy policy:** https://huxsiraj-gif.github.io/shai-digu/privacy.html

## 2. App content (Policy → App content)

| Question | Answer |
|---|---|
| Privacy policy | https://huxsiraj-gif.github.io/shai-digu/privacy.html |
| Ads | No, the app does not contain ads |
| App access | All functionality is available without special access (no login) |
| Content rating | See below |
| Target audience | 13–15, 16–17, 18 and over (not under 13) |
| Appeals to children | No |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | None |
| Data safety | See below |
| Account deletion (in Data safety) | Yes. URL: https://huxsiraj-gif.github.io/shai-digu/delete-account.html |

**Content rating questionnaire (IARC)**
- Category: **Game**
- Violence, fear, sexuality, crude humour, drugs, alcohol, tobacco: **No**
- Gambling: **No**. Digu and Bondi are played for points only: no betting, no money, no prizes, no casino games.
- Users can interact or exchange content: **Yes** (table chat between players, names and pictures visible to other players)
- Shares the user's location: **No**
- Digital purchases: **No**
- Expected result: Everyone / PEGI 3, with "Users Interact"

**Data safety**
- Does the app collect or share user data? **Yes, it collects data.** Nothing is shared with third parties. Service providers that run the app (Supabase, Google Firebase) don't count as sharing.
- Is all data encrypted in transit? **Yes**
- Can users ask for their data to be deleted? **Yes** (in the app, and at the URL above)

| Data type | Collected | Optional? | Purpose |
|---|---|---|---|
| Personal info → Name | Yes | Optional (only for online play) | App functionality |
| Personal info → User IDs (friend code, profile id) | Yes | Optional | App functionality |
| Photos and videos → Photos | Yes | Optional (profile photo) | App functionality |
| Messages → Other in-app messages | Yes | Optional (table chat) | App functionality |
| App activity → Other user-generated content (match results, game stats) | Yes | Optional | App functionality |
| Device or other IDs (notification token) | Yes | Optional | App functionality (invite notifications) |

Not collected: email, phone number, location, contacts, financial info, health, web history, advertising ID.

## 3. App signing (important: read before the first upload)

The website app is signed with Kaadu's own key (`shai-digu.keystore`, certificate SHA-256 `AF:A8:4C:29…74:2D`).

**Recommended:** when the Play Console asks how to sign, choose **Use a different app signing key → Export and upload a key from Java keystore**, and upload this same key. Then:
- people who already have the website app can update to the Play version **without uninstalling**, so they keep their profile, friends and games;
- the website app and the Play app stay interchangeable.

The Play Console gives you a small encryption file (`encryption_public_key.pem`) and the PEPK tool. Send me the `.pem` file and I'll make the upload file (`output.zip`) with the key for you to upload.

If you let Google make a new key instead, the Play app can't update the website app: website users would have to uninstall first and would lose their profile.

**Keep the keystore and its password safe** (two copies, not in the repository). Without them, neither the website app nor the Play upload can be updated.

## 4. Publishing, step by step

1. Make a Google Play developer account: https://play.google.com/console/signup (one-time US$25, personal account, ID check).
2. **Create app:** name *Kaadu – Maldivian Card Games*, default language English (United States), **Game**, **Free**.
3. Fill in **App content** (section 2) and the **Store listing** (section 1).
4. **Testing → Internal testing → Create release**: choose app signing (section 3), upload `shai-digu-play.aab`, add yourself as a tester, and check it on your phone.
5. **New personal accounts must run a closed test first:** at least **12 testers** opted in for **14 days in a row** before you can apply for production. Use *Testing → Closed testing*, add your testers' Google emails (family and friends who play Kaadu), and share the opt-in link with them.
6. After the 14 days: **Apply for production**, answer the short questions about the test, then roll out to **Production**.
7. From then on, Google Play updates Kaadu on everyone's phone by itself.

## 5. Updates later

- Game changes (almost everything) still reach both apps on their own, with no new build.
- When the Android app itself changes: raise `versionCode` in `android/build.gradle`, run `./build.sh play`, and upload the new `.aab` in the Play Console (Production → Create new release).
