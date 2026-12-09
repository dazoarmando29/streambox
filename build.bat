@echo off
call "C:\Users\Dazzo\Documents\Default Project\android-tv\gradlew.bat" -p "C:\Users\Dazzo\Documents\Default Project\sb-native-ref\android-native" :app:assembleDebug --console=plain > "%~dp0build-log.txt" 2>&1
