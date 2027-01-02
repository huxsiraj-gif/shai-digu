#!/usr/bin/env python3
"""Writes version.json: the version list the apps use to update themselves.

The website and the Android app read it from https://huxsiraj-gif.github.io/shai-digu/version.json.
The Android app compares each file's SHA-256 with what it has and downloads only what changed.
Run it before every release (android/build.sh runs it), then commit version.json.

  version  - APP_VER in app.js
  apk      - versionCode of the newest Android app (android/build.gradle)
  minApk   - the oldest Android app that can run this web version. Raise it to the new versionCode
             only when a release needs new Android code (for example a new bridge function).
"""
import hashlib, json, os, re

MIN_APK = 1

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ["index.html", "app.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "whatsnew.json"]
for d in ("lib", "fonts"):
    for name in sorted(os.listdir(os.path.join(ROOT, d))):
        if not name.startswith("LICENSE"):
            FILES.append(f"{d}/{name}")

js = open(os.path.join(ROOT, "app.js"), encoding="utf-8").read()
version = re.search(r'const APP_VER = "([\d.]+)"', js).group(1)
# 12.2: the versionCode of the APK actually published (shai-digu.apk), not build.gradle's: a build.gradle raised ahead of a new
# APK made every phone offer the same old APK again and again
def published_apk_code(path):
    import struct, zipfile
    d = zipfile.ZipFile(path).read("AndroidManifest.xml")
    ids, off = [], 8
    while off < len(d):
        typ, hsize, size = struct.unpack_from("<HHI", d, off)
        if typ == 0x0180: ids = list(struct.unpack_from("<%dI" % ((size - 8) // 4), d, off + 8))
        if typ == 0x0102 and ids:  # a start tag: look for android:versionCode (0x0101021b)
            count = struct.unpack_from("<H", d, off + 28)[0]
            for k in range(count):
                _ns, name, _raw, _sz, _r0, vtype, data = struct.unpack_from("<IIIHBBI", d, off + 36 + 20 * k)
                if name < len(ids) and ids[name] == 0x0101021B and vtype == 0x10: return data
        off += size
    raise SystemExit("no versionCode in " + path)
apk = published_apk_code(os.path.join(ROOT, "shai-digu.apk"))

files = {}
for f in FILES:
    data = open(os.path.join(ROOT, f), "rb").read()
    files[f] = {"sha256": hashlib.sha256(data).hexdigest(), "size": len(data)}

# 12.5: "apk" tells phones with an older Android app to download the new one. Older apps asked again with every web release
# (so players downloaded the same file again and again), and web releases never need a new APK (minApk stays 1): so it is 0,
# and no phone is asked. Set OFFER_APK = True for a release whose Android code really changed (and raise MIN_APK then too).
OFFER_APK = False
out = {"version": version, "apk": apk if OFFER_APK else 0, "minApk": MIN_APK,
       "apkUrl": f"https://huxsiraj-gif.github.io/shai-digu/shai-digu.apk?v={apk}", "files": files}  # ?v= so phones never reopen an older download
with open(os.path.join(ROOT, "version.json"), "w") as fh:
    json.dump(out, fh, indent=1)
print(f"version.json: v{version}, apk {apk}, minApk {MIN_APK}, {len(files)} files")
