#!/bin/bash
set -e
cd "$(dirname "$0")/../backend"
if [ ! -f .env ]; then
    cp .env.example .env
    echo "Created backend/.env - put your PostgreSQL details in it, save it, then run this again."
    open -e .env 2>/dev/null || true
    exit 0
fi
if [ ! -d venv ]; then
    python3 -m venv venv
fi
venv/bin/python -m pip install -r requirements.txt
venv/bin/python scripts/setup_database.py
cd ../frontend
npm install
npm run build
echo
echo "Setup finished. Run ./scripts/start.sh to open QueryMind AI."
