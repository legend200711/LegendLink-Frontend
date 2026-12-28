#!/usr/bin/env bash
# Runs RingTest on the connected emulator. Used by .github/workflows/android.yml.
# Screenshots land in shots/, and small copies in the log between SHOT and END.
set -uo pipefail
P=com.legendshangout.app
adb wait-for-device
adb root && sleep 3 && adb wait-for-device
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
# The first WebView on a fresh emulator takes long enough to count as frozen, so load it once before testing.
adb shell am start -W -n $P/.MainActivity; sleep 40; adb shell am force-stop $P
adb shell rm -rf '/data/anr/*'
mkdir -p shots; ok=0
for t in declineOnLockScreen callerHangsUp answerOnLockScreen ringsWhileUsingThePhone opensTheApp; do
  echo "== $t"
  adb shell am instrument -w -e class $P.RingTest#$t $P.test/androidx.test.runner.AndroidJUnitRunner | tee result.txt
  grep -q '^OK (' result.txt || ok=1
done
adb pull /sdcard/Android/data/$P/files/. shots/ || true
adb logcat -d > shots/logcat.txt
echo "== crashes"; grep -E "AndroidRuntime|ANR in|Reason:|FATAL" shots/logcat.txt | head -40
echo "== frozen at"; adb shell 'cat /data/anr/* 2>/dev/null' | grep -A45 '^"main"' | head -60
pip install -q pillow 2>/dev/null
for f in shots/*.png; do
  echo "SHOT $(basename "$f")"
  python3 -c "import sys,io,base64;from PIL import Image;i=Image.open(sys.argv[1]).convert('RGB');i.thumbnail((400,900));b=io.BytesIO();i.save(b,'JPEG',quality=55);print(base64.b64encode(b.getvalue()).decode())" "$f"
  echo END
done
exit $ok
