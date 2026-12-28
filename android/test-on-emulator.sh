#!/usr/bin/env bash
# Runs RingTest on the connected emulator and collects its screenshots in shots/. Used by .github/workflows/android.yml.
set -uo pipefail
P=com.legendshangout.app
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w $P.test/androidx.test.runner.AndroidJUnitRunner | tee result.txt
mkdir -p shots && adb pull /sdcard/Android/data/$P/files/. shots/ || true
adb logcat -d > shots/logcat.txt
grep -q '^OK (' result.txt
