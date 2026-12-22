$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force runtime | Out-Null
$env:GRID_SENSE_DATA_SERVICE = 'ml'
$env:GRID_SENSE_OPERATIONS_DB = Join-Path $PSScriptRoot 'runtime/operations.sqlite'
$env:GRID_SENSE_SESSION_DB = Join-Path $PSScriptRoot 'runtime/sessions.sqlite'
$env:GRID_SENSE_RAG_DB = Join-Path $PSScriptRoot 'runtime/rag.sqlite'
$env:OPENBLAS_NUM_THREADS = '1'
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8002
