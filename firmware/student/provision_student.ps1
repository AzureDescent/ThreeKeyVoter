[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^COM\d+$')][string]$Port,
    [Parameter(Mandatory)][ValidateRange(1, 8)][int]$NodeId
)

$ErrorActionPreference = 'Stop'
if (-not $env:IDF_PATH) {
    throw 'Activate ESP-IDF before provisioning.'
}
$files = New-Item -ItemType Directory -Force -Path "$PSScriptRoot/build/provision"
$csv = Join-Path $files.FullName "node-$NodeId.csv"
$bin = Join-Path $files.FullName "node-$NodeId.bin"
@('key,type,encoding,value', 'student,namespace,,', "node_id,data,u8,$NodeId") |
    Set-Content -LiteralPath $csv -Encoding ascii

python "$env:IDF_PATH/components/nvs_flash/nvs_partition_generator/nvs_partition_gen.py" generate $csv $bin 0x3000
if ($LASTEXITCODE -ne 0) {
    throw "Could not generate node $NodeId configuration."
}

python "$env:IDF_PATH/components/partition_table/parttool.py" --port $Port write_partition --partition-name student_cfg --input $bin
if ($LASTEXITCODE -ne 0) {
    throw "Could not provision $Port. Flash the student firmware first."
}
Write-Host "Provisioned $Port as student $NodeId."
