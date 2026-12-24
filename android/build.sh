#!/usr/bin/env bash
# Builds shai-digu.apk with Gradle (the web app is packed inside).
# Needs the Android SDK (ANDROID_HOME, platform 36, build-tools 36) and Gradle 8.13+.
# ./build.sh       the website APK (shai-digu.apk)
# ./build.sh play  the Google Play app bundle (shai-digu-play.aab)
# Signing key: KEYSTORE=/path/shai-digu.keystore KEYSTORE_PASS=... ./build.sh
# Keep the same keystore for every update: Android only installs an update signed with the same key.
# Never put the keystore or its password in this repository.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to the signing keystore}"; : "${KEYSTORE_PASS:?Set KEYSTORE_PASS}"
export ANDROID_HOME=${ANDROID_HOME:-/opt/android-sdk}
python3 ../tools/make-version.py   # the version list the apps update from (commit version.json too)
if [ "${1:-site}" = "play" ]; then
  # The Google Play version: an app bundle, signed with the same key (Play's upload key)
  gradle --quiet bundlePlayRelease
  cp build/outputs/bundle/playRelease/*-play-release.aab shai-digu-play.aab
  echo "Built $(pwd)/shai-digu-play.aab for the Google Play Console (never commit it)"
else
  gradle --quiet assembleSiteRelease
  cp build/outputs/apk/site/release/*-site-release.apk shai-digu.apk
  "$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs shai-digu.apk | head -3
  echo "Built $(pwd)/shai-digu.apk (copy it to the repository root as shai-digu.apk to publish it)"
fi
