@echo off
REM Launch Brave with remote debugging enabled so brave-browser-mcp can attach to your live session.
start "" "C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe" --remote-debugging-port=9222
