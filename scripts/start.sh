#!/bin/bash
cd "$(dirname "$0")/../backend"
(sleep 4 && open http://127.0.0.1:8000) &
venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
