# Kaadu on the Apple App Store

Everything needed to publish Kaadu on the App Store. Copy the texts below into App Store Connect
(https://appstoreconnect.apple.com → My Apps → + New App). How to build and upload the app: see `../README.md`.

## New app

| Field | Value |
|---|---|
| Platform | iOS |
| Name (30 max) | `Kaadu – Maldivian Card Games` |
| Primary language | English (U.S.) |
| Bundle ID | `mv.shaidigu.app` |
| SKU | `kaadu-ios` |
| User access | Full access |

## App information

| Field | Value |
|---|---|
| Subtitle (30 max) | `Digu & Bondi with friends` |
| Category | Games → Card (secondary: Games → Board) |
| Content rights | Does not contain third-party content |
| Age rating | Answer **None** to everything; **Unrestricted web access: No**; **Contests: No**; **Gambling: No** (played for points only, no money or prizes). Result: **4+** |
| Privacy policy URL | https://huxsiraj-gif.github.io/shai-digu/privacy.html |
| Support URL | https://huxsiraj-gif.github.io/shai-digu/ |
| Marketing URL | https://huxsiraj-gif.github.io/shai-digu/ |
| Copyright | `2026 Hussain Siraj` |
| Price | Free |

## Version page

**Promotional text** (170 max)
```
Digu and Bondi, the Maldivian card games, with friends on their own phones or with bots. In English and ދިވެހި.
```

**Keywords** (100 max, commas, no spaces)
```
digu,bondi,cards,card game,maldives,dhivehi,rummy,multiplayer,friends,offline,score sheet
```

**Description**
```
Kaadu brings the much-loved Maldivian card games Digu and Bondi to your phone.

DIGU
Ten cards each. Build your hand into groups of 3 · 3 · 4 (runs in one suit, or sets of the same number) and call Digu first! The winner scores 100 plus their cards; everyone else scores their groups plus and their cards left over minus. A Digu all in one suit is worth 1000.

BONDI
All 52 cards are dealt. Follow suit, get rid of your cards and don't be the last one holding them: the bondibui! Can't follow? Cut, and the highest card picks up the lot. Play classic or Ranga Bondi.

PLAY YOUR WAY
• With friends on their own phones: make a table, share the 6-digit code or invite friends from the app
• With bots, any time
• Table chat with its own English and Dhivehi keyboard, quick replies and emoji
• Friends list, online status and invites
• Your own record for each game, and match history round by round

DIGU SCORE SHEET
Playing with real cards? Fill in the score sheet by hand: pick the cards from each hand and it counts them with the game's rules, totals every round and shows who's on top. Earlier sheets are kept with their date and time.

ALSO
• English and ދިވެހި (Dhivehi)
• Play upright or turn the table sideways
• No ads. No email or password: your profile stays on your phone.

Made with love in the Maldives.
```

**Screenshots**, in this folder (upload both sets):
| App Store size | Files |
|---|---|
| iPhone 6.7" (1290 × 2796) | `iphone-6.7-1-home.png` … `iphone-6.7-5-score-sheet.png` |
| iPhone 6.5" (1242 × 2688) | `iphone-6.5-1-home.png` … `iphone-6.5-5-score-sheet.png` |

The app icon comes from the app itself (`../Kaadu/Assets.xcassets/AppIcon.appiconset/icon-1024.png`).

**App Review information**
- Sign-in required: **No** (no accounts; a name is enough to play online)
- Contact: Hussain Siraj, huxsiraj@gmail.com
- Notes for the reviewer:
```
Kaadu is a card game app with two Maldivian card games, Digu and Bondi. Tap "With bots" under Digu or Bondi to play straight away. To try playing with friends, tap "With friends", type a name and create a table: it gets a 6-digit code that a second phone can join with "Have a table code?". Empty seats can be filled with bots. No login, no purchases, no ads.
```

## App privacy (Privacy → Data types)

Data is used only to run the game (App functionality), is linked to the player's profile, and is **not** used for tracking.

| Data type | Collected | Why |
|---|---|---|
| Contact info → Name | Yes (only for playing with friends) | App functionality |
| Identifiers → User ID (friend code, profile id) | Yes | App functionality |
| User content → Photos | Yes (optional profile photo) | App functionality |
| User content → Other user content (table chat, match results) | Yes | App functionality |

Not collected: email, phone, location, contacts, purchases, browsing, advertising data.
Players can delete their profile in the app (Profile → Delete my profile) or at https://huxsiraj-gif.github.io/shai-digu/delete-account.html

## Updates later

Game changes reach the iPhone app by themselves (it opens the game from the website). Only changes to the
app itself (icon, name, the code in `../Kaadu/`) need a new build: raise `MARKETING_VERSION` /
`CURRENT_PROJECT_VERSION` in `../project.yml`, Archive and upload again.
