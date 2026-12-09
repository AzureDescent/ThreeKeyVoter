[CmdletBinding()]
param([string]$OutputDirectory = 'dist')

$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $frontend = (Resolve-Path 'frontend').Path
    $options = @(
        '--noconfirm', '--clean', '--onefile', '--name', 'ThreeKeyVoter',
        '--paths', 'backend', '--add-data', "${frontend}:frontend",
        '--hidden-import', 'serial.tools.list_ports_windows',
        '--hidden-import', 'uvicorn.loops.asyncio',
        '--hidden-import', 'uvicorn.protocols.http.h11_impl',
        '--workpath', 'build/pyinstaller', '--distpath', $OutputDirectory, '--specpath', 'build',
        'packaging/windows_launcher.py'
    )
    python -m PyInstaller @options
    if ($LASTEXITCODE -ne 0) {
        throw 'Windows packaging failed.'
    }
} finally {
    Pop-Location
}
