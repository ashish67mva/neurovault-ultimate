@echo off
rem Serves the frontend so the 3D models and sounds load from frontend\assets.
cd /d "%~dp0frontend"
start "" http://localhost:8000/index.html
python -m http.server 8000
