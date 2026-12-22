# Central evidence retrieval

## What exists

The central RAG service gives the coordinator and both specialist agents one cited evidence snapshot. It combines two source types:

1. Versioned policy documents: feeder map, operating limits, escalation, outage procedure and communication rules. Uploads are searchable but untrusted until reviewed. Required policy kinds are included even when semantic ranking would miss them, so an old conflicting limit remains visible.
2. Read-only structured findings from the current data adapter: feeder/transformer mapping, rated capacity, latest measured load and utilization, seven-day load summaries, modelled overload risk, alerts, faults, maintenance, mapped complaint groups and field observations. Each finding has a source ID, observation date, type and citation. Synthetic records are labelled synthetic and untrusted.

The retrieval route uses local multilingual sentence embeddings plus weighted lexical terms. Explicit asset IDs and area names filter structured evidence **before** similarity scoring. Thus a Village A complaint query does not retrieve Village C complaint groups just because their wording is similar. Complaint clustering still requires the same feeder, transformer, district, village, issue and time window. The local model can help find related Telugu, English and Romanised Telugu wording; similarity never confirms a shared outage.

The authenticated server role controls which structured findings can be read. Network roles see utilization, history and alerts. Field roles see complaint groups and field observations. Manager and admin may see both. Source text is masked before it reaches the result. Retrieved text cannot grant tool permissions or trigger switching, dispatch, public messages or restoration claims.

## Run

Install `python -m pip install -r requirements-embeddings.txt`, copy `.env.example` to `.env`, and start with `./start-backend.ps1`. The first model load downloads `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` into ignored `runtime/models/`. Set `GRID_SENSE_EMBEDDING_LOCAL_ONLY=1` after that download to prevent hub access at startup. Inference is local and requires no paid API key. `GRID_SENSE_EMBEDDING_REQUIRED=1` fails startup or encoding if the configured model is unavailable; setting it to `0` permits the documented character n-gram fallback. `GET /health` reports the configured model and demonstration deployment scope. Search with authenticated `POST /api/retrieval/search`; citations contain source ID, title, version, date and row/page when available.

## Operational boundary

This repository uses supplied synthetic records and a single-host SQLite workflow with local sessions. It is a hackathon demonstration. A live utility deployment still needs a utility-authorised service registry and telemetry, verified operating rules with owners and supersession, source freshness policies, production identity and tenant isolation, monitored ingestion, backups, and a transactional multi-host workflow. Until then, modelled risk and complaint groups remain recommendations for authorised engineers, and all consumer communications remain drafts.
