# configuration

Environment templates and deployment configuration live here conceptually:

- `.env.example` at the repository root (shared reference)
- `frontend/.env.example`
- `backend/.env.example`
- `frontend/tailwind.config.js` — design tokens
- `backend/app/core/config.py` — runtime settings

Google Cloud access uses Application Default Credentials. No credentials or
service-account keys are committed to this repository.
