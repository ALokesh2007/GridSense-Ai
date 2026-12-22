# Area based complaint intelligence

## Data flow

The supplied synthetic ML fixture generates 10 feeders, 24 transformers, 400 sample services, hourly load history and incident records. The supplied workspace contains separate sample consumer connections. These namespaces are intentionally distinct: workspace IDs are prefixed `workspace:` when exposed to the agents. New consumer and staff complaints are saved by the canonical `/api/complaints` operations route; the supplied dashboard reads them through the workspace snapshot overlay. Existing workspace planning records remain draft data.

At complaint intake, an exact known service/connection ID resolves to its registered feeder, transformer, area and village. A consumer may name only a connection visible in that consumer's workspace. If the reported village disagrees with the connection, the complaint is retained but marked `location_conflict` and excluded from area groups. An unknown service number is retained as `service_not_found` for staff mapping. With no service number, the legacy Village A/B/C demo mapping is explicitly `area_provisional`. Masked service suffixes are never treated as unique connection identifiers.

`GET /api/complaints/area-groups?window_hours=72` is a staff-only, read-only view over canonical operational and workspace complaint evidence. It groups by feeder, transformer, district, village, issue and a 72-hour window, returning sources, counts, duplicate-adjusted estimates, unresolved mappings and advisory text similarity. It never reports a confirmed outage. The authenticated customer timeline is `GET /api/complaints/{id}/timeline`; it shows received, location check, customer follow-ups and authorised confirmations without exposing staff notes.

Customer Support's inbox now filters by district, village, feeder, transformer, category, priority and date, and displays the backend area review groups. New canonical complaints from the supplied form pass their connection ID when available, so the backend uses the same sample connection map shown to the customer. The consumer portal reads the canonical timeline for a saved complaint and labels unconfirmed outages or restoration explicitly.

## Optional local multilingual embeddings

The default no-key mode uses alias-normalized character n-gram TF-IDF and keyword retrieval. To enable local neural embeddings, install `python -m pip install -r requirements-embeddings.txt`, then set `GRID_SENSE_EMBEDDING_MODEL=sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` in `.env` and restart. The first use downloads model weights; later requests run locally without an API key. Complaint matching and RAG both use the optional model, and each response labels its retrieval or similarity method. If loading fails, the documented TF-IDF fallback remains available. Romanised Telugu spelling remains variable, so asset and area evidence is still required before linking reports. See the [model card](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) for the model's training and language limits.

## Boundaries

The current demo contains no live utility records, verified fault location, outgoing consumer messages or automatic dispatch. Area groups are review candidates. Connection lookup is exact for sample IDs; production requires a utility-authorised service registry and identity checks. The single-host SQLite workflow is suitable for the hackathon and needs stronger multi-host event infrastructure for deployment.
