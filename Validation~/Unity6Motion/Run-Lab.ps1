param(
    [Parameter(Mandatory)][string]$Editor,
    [Parameter(Mandatory)][string]$Project,
    [switch]$WithoutSdk,
    [switch]$LegacySdk
)
$ErrorActionPreference = 'Stop'
$Project = [IO.Path]::GetFullPath($Project)
if (Test-Path -LiteralPath $Project) { throw "Choose a new, empty project path: $Project" }
$repo = (Resolve-Path "$PSScriptRoot/../..").Path
$editorPath = (Resolve-Path -LiteralPath $Editor).Path
if ($WithoutSdk -and $LegacySdk) { throw 'Choose only one legacy environment' }
$version = if ($WithoutSdk -or $LegacySdk) { '2022.3.22f1' } else { '6000.0.67f1' }
if (-not (Get-Item $editorPath).VersionInfo.ProductVersion.StartsWith($version)) { throw "Expected Unity $version" }
foreach ($dir in 'Assets/Editor','Packages','ProjectSettings') {
    New-Item -ItemType Directory -Path "$Project/$dir" -Force | Out-Null
}
Copy-Item -LiteralPath "$repo/Packages/com.kibalab.tsmp.core" -Destination "$Project/Packages" -Recurse
function Add-Package([string]$id, [string]$url, [string]$sha) {
    $archive = Join-Path $Project "$id.zip"
    Invoke-WebRequest -Uri $url -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive).Hash -ne $sha) { throw "Checksum mismatch: $id" }
    $dest = New-Item -ItemType Directory -Path "$Project/Packages/$id"
    tar.exe -xf $archive -C $dest.FullName
    if ($LASTEXITCODE) { throw "Cannot extract $archive" }
}
if ($WithoutSdk -or $LegacySdk) {
    if ($LegacySdk) {
        $base = 'https://github.com/vrchat/packages/releases/download/3.10.6'
        Add-Package 'com.vrchat.base' "$base/com.vrchat.base-3.10.6.zip" 'C1F891298905E80C5B0C4BCD4F8E48303BF27EC04A0826256B7B532884C9F9C9'
        Add-Package 'com.vrchat.worlds' "$base/com.vrchat.worlds-3.10.6.zip" '2792EB597356CDF3FA7263BF3D089A1F516F04544E4244ED180C7879AE90576B'
    }
    Copy-Item -LiteralPath "$repo/Packages/manifest.json" -Destination "$Project/Packages"
    Copy-Item -LiteralPath "$repo/ProjectSettings/ProjectVersion.txt" -Destination "$Project/ProjectSettings"
    Copy-Item -LiteralPath "$PSScriptRoot/Legacy/TransformBaseline.cs" -Destination "$Project/Assets/Editor"
    $entry = 'TransformBaseline.Run'
    if ($LegacySdk) {
        Copy-Item -LiteralPath "$PSScriptRoot/Legacy/LegacySdkValidation.cs" -Destination "$Project/Assets/Editor"
        $entry = 'LegacySdkValidation.Run'
    }
} else {
    $base = 'https://github.com/vrchat/packages/releases/download/3.11.0-beta.3'
    Add-Package 'com.vrchat.base' "$base/com.vrchat.base-3.11.0-beta.3.zip" 'CEB2022C252EC011DD6D6693E77D4E17734356ECA806390E4554B6EE5DA24A00'
    Add-Package 'com.vrchat.worlds' "$base/com.vrchat.worlds-3.11.0-beta.3.zip" '7DE8B56A8C1EBB85983B458F257B10F85EAEF558AC8B7ED7C1E5D476A9BE3E9E'
    Add-Package 'com.kibalab.tsmp.codec.luma4' 'https://github.com/kibalab/TSMPCodec-Luma4/releases/download/v1.1.0/com.kibalab.tsmp.codec.luma4-1.1.0.zip' '2182D901F98CB94AE24E96767CD2B04695E736BAFFF510A4453911A262C81B3D'
    Copy-Item -LiteralPath "$PSScriptRoot/manifest.json" -Destination "$Project/Packages"
    Copy-Item -LiteralPath "$PSScriptRoot/ProjectVersion.txt" -Destination "$Project/ProjectSettings"
    New-Item -ItemType Directory -Path "$Project/Assets/MotionLab" | Out-Null
    Copy-Item -LiteralPath "$PSScriptRoot/Runtime" -Destination "$Project/Assets/MotionLab" -Recurse
    Copy-Item "$PSScriptRoot/Editor/*.cs" -Destination "$Project/Assets/Editor"
    $entry = 'MotionLabPlayValidation.Start'
}
function Invoke-Editor([string]$options, [string]$output) {
    $p = Start-Process $editorPath -ArgumentList "-batchmode $options -projectPath `"$Project`" -logFile `"$output`"" -PassThru -WindowStyle Hidden
    if (!$p.WaitForExit(900000)) {
        $p.Kill()
        throw "Editor timed out: $output"
    }
    if ($p.ExitCode -ne 0) { throw "Unity exited with code $($p.ExitCode): $output" }
}
$log = Join-Path $Project 'motion-lab.log'
if (!$WithoutSdk) {
    $firstLog = Join-Path $Project 'initial-import.log'
    $init = if ($LegacySdk) { '-quit' } else { '-quit -executeMethod MotionLabPlayValidation.ConfigureInput' }
    Invoke-Editor $init $firstLog
}
$quit = if ($WithoutSdk -or $LegacySdk) { '-quit' } else { '' }
Invoke-Editor "$quit -executeMethod $entry" $log
if (!(Select-String -LiteralPath $log -SimpleMatch '[MotionLab] PASS' -Quiet) -or
    ($LegacySdk -and !(Select-String -LiteralPath $log -SimpleMatch '[MotionLab] OK legacy SDK client compilation' -Quiet)) -or
    (!$quit -and !(Select-String -LiteralPath $log -SimpleMatch '[MotionLab] PASS moving tracker and native fade in client VM' -Quiet))) {
    throw "Validation did not pass: $log"
}
Write-Output "PASS: $log"
