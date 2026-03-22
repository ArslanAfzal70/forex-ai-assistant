# Forex AI Assistant

This repository implements the local-only, demo-only forex trading assistant defined in [`forex_ai_production_readme.md`](/c:/dev/forex-ai-assistant/forex_ai_production_readme.md).

Architecture:
- `mt5-python-service`: FastAPI service for MT5 terminal communication only
- `backend`: Express backend for rules, risk, AI, DB, Telegram, jobs
- `database`: exact schema, views, and seed SQL
- `docs`: implementation notes aligned to the production spec

## Local Run

1. Create PostgreSQL database:

```sql
CREATE DATABASE forex_ai;
```

2. Apply SQL files in order:
- `database/schema.sql`
- `database/views.sql`
- `database/seed.sql`

3. Start MT5 service:

```bash
cd mt5-python-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

4. Start Node backend:

```bash
cd backend
npm install
copy .env.example .env
npm run dev
```

## Safety Defaults

- `OPENAI_ENABLED=false`
- `AUTO_EXECUTION_ENABLED=false`
- `DEMO_ONLY=true`

## Source Of Truth

The generated code follows the production specification in `forex_ai_production_readme.md`, including:
- rules-first execution
- AI as a secondary scoring layer only
- demo-only execution enforcement
- UTC timestamps
- exact PostgreSQL schema, views, and seed data
