#!/bin/sh
# Serves the frontend so the 3D models and sounds load from frontend/assets (no hardware or pip packages needed).
cd "$(dirname "$0")/frontend" || exit 1
(sleep 1; python3 -m webbrowser http://localhost:8000/index.html) &
python3 -m http.server 8000
