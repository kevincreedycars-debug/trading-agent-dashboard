[CmdletBinding()]
param(
  [switch]$FredOnly,
  [switch]$SupabaseOnly
)

# Creates the two n8n credentials the DGS2 first-slice workflow needs, and prints their ids.
#
# The values come from the encrypted local CLIXML credential store and are sent straight to n8n's
# credential API through a temporary body file that is deleted in a finally block. Nothing is
# printed, nothing is written to the repository; only the credential ids are reported, and an id is
# safe to commit.
#
# Research tooling only: it creates two read/write credentials for a research slice. It does not
# activate a workflow, place an order or touch a live trading path.
#
# Re-running creates a second credential of the same name, because n8n's public API cannot list
# credentials. Pass the ids back in through the environment (DATA_GATHERER_FRED_CREDENTIAL_ID /
# DATA_GATHERER_SUPABASE_CREDENTIAL_ID) and the builder records them without creating another.

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "local-credentials\credential-common.ps1")

$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root "config\credential-manifest.json"
$storePath = Join-Path $HOME ".trading-agent-dashboard\secrets\credentials.clixml"
$paths = Get-CredentialPaths -ManifestPath $manifestPath -StorePath $storePath
$store = Import-CredentialStore -StorePath $paths.StorePath

function Get-StoredPlainText([string]$Name) {
  $entry = Get-CredentialEntry -Store $store -Name $Name
  if ($null -eq $entry) { throw "credential $Name is not present in the local store" }
  return ConvertFrom-SecureStringPlainText -SecureValue $entry.value
}

# The secret travels in a temp file, never on the command line and never in the output.
function New-N8nCredential([string]$Name, [string]$Type, $Data) {
  $body = [pscustomobject]@{ name = $Name; type = $Type; data = $Data }
  $bodyFile = Join-Path ([System.IO.Path]::GetTempPath()) ("dgs2-credential-" + [guid]::NewGuid().ToString("N") + ".json")
  try {
    $body | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $bodyFile -Encoding UTF8
    $responseText = & (Join-Path $PSScriptRoot "n8n_api_call.ps1") -Action CreateCredential -BodyFile $bodyFile -Full
    $response = $responseText | ConvertFrom-Json
  } finally {
    if (Test-Path -LiteralPath $bodyFile) { Remove-Item -LiteralPath $bodyFile -Force }
  }
  if (-not $response.id) { throw "n8n did not return a credential id for $Name" }
  return [pscustomobject]@{ id = $response.id; name = $response.name; type = $response.type }
}

$result = [ordered]@{ ok = $true; action = "created" }

if (-not $SupabaseOnly) {
  $existing = $env:DATA_GATHERER_FRED_CREDENTIAL_ID
  if ($existing) {
    $result.fred = [pscustomobject]@{ id = $existing; name = "FRED ALFRED api key"; type = "httpQueryAuth"; action = "reused" }
  } else {
    # FRED authenticates with a query parameter, so the credential field name is the parameter name.
    $result.fred = New-N8nCredential -Name "FRED ALFRED api key" -Type "httpQueryAuth" -Data ([pscustomobject]@{
        name = "api_key"
        value = Get-StoredPlainText "FRED_API_KEY"
      })
  }
}

if (-not $FredOnly) {
  $existing = $env:DATA_GATHERER_SUPABASE_CREDENTIAL_ID
  if ($existing) {
    $result.supabase = [pscustomobject]@{ id = $existing; name = "Supabase service role (data gatherer)"; type = "supabaseApi"; action = "reused" }
  } else {
    $result.supabase = New-N8nCredential -Name "Supabase service role (data gatherer)" -Type "supabaseApi" -Data ([pscustomobject]@{
        host = (Get-StoredPlainText "SUPABASE_URL").TrimEnd("/")
        serviceRole = Get-StoredPlainText "SUPABASE_SERVICE_ROLE_KEY"
      })
  }
}

$result.next = "rebuild with DATA_GATHERER_FRED_CREDENTIAL_ID=$($result.fred.id) and DATA_GATHERER_SUPABASE_CREDENTIAL_ID=$($result.supabase.id), then import the workflow"
Write-Output ([pscustomobject]$result | ConvertTo-Json -Depth 5)
