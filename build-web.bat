@echo off
call "C:\Users\Dazzo\Documents\Default Project\android-tv\gradlew.bat" -p "C:\Users\Dazzo\Documents\Default Project\cinesrc-website\android" :app:assembleDebug --console=plain > "%~dp0build-log.txt" 2>&1
