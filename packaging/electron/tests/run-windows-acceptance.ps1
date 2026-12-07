param(
    [Parameter(Mandatory=$true)][string]$ElectronPath,
    [Parameter(Mandatory=$true)][string]$PythonPath,
    [switch]$CheckLlmLifecycle
)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$electron=(Resolve-Path -LiteralPath $ElectronPath).Path
$python=(Resolve-Path -LiteralPath $PythonPath).Path
if (!(Test-Path -LiteralPath (Join-Path $repo 'frontend/dist/index.html') -PathType Leaf)) {
    throw 'Build the production frontend before running this script.'
}

$testRoot=Join-Path ([IO.Path]::GetTempPath()) ('matrix-sec-win-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($testRoot)
"TEST_ROOT=$testRoot"
$env:MATRIX_SEC_TEST_ROOT=$testRoot
$env:MATERIAL_MATRIX_DEV_PYTHON=$python
$entry=Join-Path $PSScriptRoot 'windows-acceptance.js'
$moved=Join-Path $testRoot '移动后的 软件'
[void][IO.Directory]::CreateDirectory($moved)
foreach ($item in 'agents','api','deployment','experiments','game','resources','run_production.py') {
    Copy-Item -LiteralPath (Join-Path $repo $item) -Destination $moved -Recurse
}
$desktop=Join-Path $moved 'packaging/electron'
[void][IO.Directory]::CreateDirectory($desktop)
foreach ($item in 'package.json','main.js','credential-storage.js','storage-validation.js','preload.js','security.js','splash.html') {
    Copy-Item -LiteralPath (Join-Path $repo ('packaging/electron/' + $item)) -Destination $desktop
}
[void][IO.Directory]::CreateDirectory((Join-Path $moved 'frontend'))
Copy-Item -LiteralPath (Join-Path $repo 'frontend/dist') -Destination (Join-Path $moved 'frontend') -Recurse

$steps=@('write','restart','empty','studio','unavailable')
if ($CheckLlmLifecycle) { $steps+= 'llm' }
foreach ($step in $steps) {
    $env:MATRIX_SEC_TEST_PHASE=$step
    if ($step -in @('restart','empty','llm')) { $env:MATRIX_SEC_TEST_WORKTREE=$moved }
    else { Remove-Item Env:MATRIX_SEC_TEST_WORKTREE -ErrorAction SilentlyContinue }
    if ($step -eq 'llm') {
        # Modify only the isolated development copy. The shipped app entry is untouched.
        Rename-Item -LiteralPath (Join-Path $moved 'run_production.py') -NewName 'run_production_base.py'
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'offline_lifecycle_backend.py') -Destination (Join-Path $moved 'run_production.py')
    }
    $out=Join-Path $testRoot ($step + '.out')
    $err=Join-Path $testRoot ($step + '.err')
    $process=Start-Process -FilePath $electron -ArgumentList @('"' + $entry + '"') -WorkingDirectory $repo -RedirectStandardOutput $out -RedirectStandardError $err -WindowStyle Hidden -PassThru
    $process.WaitForExit()
    Get-Content -Encoding UTF8 -LiteralPath $out,$err
    if ($process.ExitCode -or !(Select-String -LiteralPath $out -Quiet -SimpleMatch ('PASS Windows native Electron 43.3.0 ' + $step))) {
        throw ('Windows test phase failed: ' + $step)
    }
}
"WINDOWS_ACCEPTANCE_ROOT=$testRoot"
