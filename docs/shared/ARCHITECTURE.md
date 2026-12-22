# Architecture and ownership
Frontend React/Vite -> FastAPI services -> SQLite/SQLModel. Network ML uses scikit-learn/Pandas. Retrieval cites source documents and controlled data services. Two restricted tool-using agents and a coordinator surface conflicts and uncertainty. Optional model provider: app must function without a key.

| Branch | Owner |
|---|---|
| feature/network-ml | synthetic seed, forecast, risk, anomalies, what-if |
| feature/assistant-rag | retrieval, assistant, restricted agents, optional LLM |
| feature/operations-rbac | complaints, access, audit, field workflows |
| feature/ui-integration-deploy | UI, shared docs, integration, test matrix, deployment |

These are intended boundaries. Document actual files, data contracts and disagreements in each PR. A six-hour demo is not evidence of production readiness.
