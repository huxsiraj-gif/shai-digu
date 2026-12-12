#!/usr/bin/env bash
# Builds shai-digu.apk with Gradle (the web app is packed inside).
# Needs the Android SDK (ANDROID_HOME, platform 34, build-tools 34) and Gradle 8.9+.
# Signing key: KEYSTORE=/path/shai-digu.keystore KEYSTORE_PASS=... ./build.sh
# Keep the same keystore for every update: Android only installs an update signed with the same key.
# Never put the keystore or its password in this repository.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?Set KEYSTORE to the signing keystore}"; : "${KEYSTORE_PASS:?Set KEYSTORE_PASS}"
export ANDROID_HOME=${ANDROID_HOME:-/opt/android-sdk}
python3 ../tools/make-version.py   # the version list the apps update from (commit version.json too)
gradle --quiet assembleRelease
cp build/outputs/apk/release/*-release.apk shai-digu.apk
"$ANDROID_HOME/build-tools/34.0.0/apksigner" verify --print-certs shai-digu.apk | head -3
echo "Built $(pwd)/shai-digu.apk (copy it to the repository root as shai-digu.apk to publish it)"
