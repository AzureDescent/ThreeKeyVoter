[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$gcc = Get-Command gcc -ErrorAction SilentlyContinue
if (-not $gcc) {
    throw 'Install a host C compiler (for example MinGW gcc) to run the id.cfg parser test.'
}
$output = Join-Path $repo 'build/test_id_config.exe'
New-Item -ItemType Directory -Force -Path (Split-Path $output) | Out-Null

& $gcc.Source -std=gnu11 -Wall -Wextra -Werror `
    -I (Join-Path $repo 'firmware/usb-config/main') `
    -I (Join-Path $repo 'firmware/common/include') `
    (Join-Path $PSScriptRoot 'test_id_config.c') `
    (Join-Path $repo 'firmware/usb-config/main/id_config.c') `
    -o $output
if ($LASTEXITCODE -ne 0) {
    throw "id.cfg parser test failed to compile (exit $LASTEXITCODE)."
}

& $output
if ($LASTEXITCODE -ne 0) {
    throw "id.cfg parser test failed (exit $LASTEXITCODE)."
}
