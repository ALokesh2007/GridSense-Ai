$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:GRID_SENSE_DEMO_ACCOUNTS = '1'
$env:GRID_SENSE_ALLOW_REGISTRATION = '1'
# The cached embedding model stays offline during the presentation.
$env:HF_HUB_OFFLINE = '1'
$env:TRANSFORMERS_OFFLINE = '1'
$env:GRID_SENSE_EMBEDDING_LOCAL_ONLY = '1'
& "$PSScriptRoot/start-backend.ps1"
