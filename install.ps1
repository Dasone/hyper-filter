# Installs hyper-filter as a LOCAL Hyper plugin.
#   .\install.ps1          -> links the plugin dir to this repo (edits here apply after Hyper reload)
#   .\install.ps1 -Copy    -> copies the files instead of linking
param([switch]$Copy)

$plugins = Join-Path $env:APPDATA 'Hyper\.hyper_plugins\local'
$dest = Join-Path $plugins 'hyper-filter'
New-Item -ItemType Directory -Force $plugins | Out-Null
if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }

if ($Copy) {
  New-Item -ItemType Directory -Force $dest | Out-Null
  Copy-Item "$PSScriptRoot\index.js", "$PSScriptRoot\core.js", "$PSScriptRoot\package.json" $dest -Force
  Write-Host "Copied to $dest"
} else {
  New-Item -ItemType Junction -Path $dest -Target $PSScriptRoot | Out-Null  # no admin needed
  Write-Host "Linked $dest -> $PSScriptRoot"
}
Write-Host "Make sure localPlugins: ['hyper-filter'] is in $env:APPDATA\Hyper\.hyper.js, then restart Hyper."
