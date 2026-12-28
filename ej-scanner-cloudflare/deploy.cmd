@echo off
rem Klik dua kali fail ini untuk deploy EJ Scanner ke Cloudflare.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
pause
