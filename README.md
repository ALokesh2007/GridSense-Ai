# GridSense-Ai

The supplied React frontend is at `http://127.0.0.1:5173/`; its authenticated F-12 evidence desk calls the local three-agent backend. The full signed-in GridSense workspace is at `http://127.0.0.1:5173/connected.html`.

Run `python -m pip install -r requirements.txt` and `./start-backend.ps1` from the root, then `cd frontend; npm ci; npm run dev` in another terminal. No API key is needed. The AI/RAG backend lives in `backend/`. See `frontend/README.md`, `backend/README.md`, and `docs/agent-notes/ai-rag-agents.md` for contracts, safety limits and provider setup.

For area-based complaint review, exact service mapping, customer timelines and optional local multilingual embeddings, see `docs/agent-notes/area-complaint-intelligence.md`.
