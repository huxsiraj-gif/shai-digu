#!/usr/bin/env python3
"""Writes version.json: the version list the apps use to update themselves.

The website and the Android app read it from https://huxsiraj-gif.github.io/shai-digu/version.json.
The Android app compares each file's SHA-256 with what it has and downloads only what changed.
Run it before every release (android/build.sh runs it), then commit version.json.

  version  - APP_VER in app.js
  apk      - versionCode of the newest Android app (android/AndroidManifest.xml)
  minApk   - the oldest Android app that can run this web version. Raise it to the new versionCode
             only when a release needs new Android code (for example a new bridge function).
"""
import hashlib, json, os, re

MIN_APK = 1

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ["index.html", "app.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "brand/card-back.jpg", "whatsnew.json"]
for d in ("lib", "fonts"):
    for name in sorted(os.listdir(os.path.join(ROOT, d))):
        if not name.startswith("LICENSE"):
            FILES.append(f"{d}/{name}")

js = open(os.path.join(ROOT, "app.js"), encoding="utf-8").read()
version = re.search(r'const APP_VER = "([\d.]+)"', js).group(1)
apk = int(re.search(r'android:versionCode="(\d+)"', open(os.path.join(ROOT, "android/AndroidManifest.xml")).read()).group(1))

files = {}
for f in FILES:
    data = open(os.path.join(ROOT, f), "rb").read()
    files[f] = {"sha256": hashlib.sha256(data).hexdigest(), "size": len(data)}

out = {"version": version, "apk": apk, "minApk": MIN_APK,
       "apkUrl": f"https://huxsiraj-gif.github.io/shai-digu/shai-digu.apk?v={apk}", "files": files}  # ?v= so phones never reopen an older download
with open(os.path.join(ROOT, "version.json"), "w") as fh:
    json.dump(out, fh, indent=1)
print(f"version.json: v{version}, apk {apk}, minApk {MIN_APK}, {len(files)} files")
