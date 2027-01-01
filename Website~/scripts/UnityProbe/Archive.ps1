#requires -Version 7.0
# Native tags     ./Archive.ps1 -Headless -Stage
# SDK-only tags   ./Archive.ps1 -Headless -WithSdk -Stage
# Pass -Versions '1.1.0' to restrict the run to one version.
# Re-export historic TSMP Inspectors from local Git tags. Use a dedicated, reusable
# Unity project, keep the caller's checkouts and validation projects untouched.
[CmdletBinding()]
param(
    [string[]]$Versions,
    [switch]$WithSdk,
    [string]$SdkRoot,
    [switch]$Headless,
    [string]$InspectorRoot = "$PSScriptRoot\..\..\..\..\..\UnityWebInspector",
    [string]$CoreRoot = "$PSScriptRoot\..\..\..",
    [string]$CodecRoot,
    [string]$EditorRoot = "$env:ProgramFiles\Unity\Hub\Editor",
    [string]$NewtonsoftRoot = "$env:LOCALAPPDATA\Unity\cache\packages\packages.unity.com\com.unity.nuget.newtonsoft-json@3.2.1",
    [switch]$Stage
)
$ErrorActionPreference = 'Stop'
$unity = '2022.3.22f1'
$editor = "$EditorRoot\$unity\Editor"
$InspectorRoot = (Resolve-Path -LiteralPath $InspectorRoot).Path
$CoreRoot = (Resolve-Path -LiteralPath $CoreRoot).Path
if (!$CodecRoot) { $CodecRoot = Split-Path -Parent $CoreRoot }
if (!$SdkRoot) { $SdkRoot = "$CodecRoot\Validation-VRC" }
$projectName = if ($WithSdk) { 'tsmp-versioned-sdk-probe' } else { 'tsmp-versioned-probe' }
$project = Join-Path $InspectorRoot ".validation\$projectName"
$marker = "$project\.tsmp-archive-project"
if (!(Test-Path -LiteralPath "$editor\Unity.exe")) { throw "Missing Unity $unity" }
if (!(Test-Path -LiteralPath $project)) {
    [void][IO.Directory]::CreateDirectory($project)
    [IO.File]::WriteAllText($marker, $unity)
}
if (!(Test-Path -LiteralPath $marker) -or (Get-Content -Raw -LiteralPath $marker) -ne $unity) {
    throw "Refusing to use an unrecognized project at $project"
}
# Columns are Luma4, Color256, RGB16 and RGB20, in that order. Codec repositories
# have independent releases. In particular RGB20's beta counter is ahead by one.
$pins = [ordered]@{
    '1.2.0-beta.1' = '25094459c81b6b7a9de74cbc5ffec216d01a5445 72e89724c72a0edfc6ffe2dfcc3a56da7bae4af0 0e52fdf180f6fcf8960bb1f5db864a77eb9d5958 20000b2f552fe8ba0606bba60037e0aa42e9a06b'
    '1.1.0'        = '1.1.0 2.1.0 2.1.0 2.1.0'
    '1.0.0'        = '1.0.0 2.0.0 2.0.0 2.0.0'
    '0.3.0-beta.3' = '0.0.4-beta.2 0.0.3-beta.4 0.0.3-beta.4 0.0.3-beta.5'
    '0.3.0-beta.2' = '0.0.4-beta.1 0.0.3-beta.3 0.0.3-beta.3 0.0.3-beta.4'
    '0.3.0-beta.1' = '0.0.3 0.0.3-beta.2 0.0.3-beta.2 0.0.3-beta.3'
    '0.2.0'        = '0.0.3 0.0.3-beta.2 0.0.3-beta.2 0.0.3-beta.3'
    '0.2.0-beta.1' = '0.0.3-beta.3 0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1'
    '0.0.1'        = '0.0.1 1.0.0 1.0.0 1.0.0'
    '0.1.0'        = '0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1'
    '0.0.2'        = '0.0.1 1.0.0 1.0.0 1.0.0'
    '0.0.3-beta.1' = '0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1'
    '0.0.3-beta.2' = '0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1'
    '0.0.3-beta.3' = '0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1'
    '0.0.3-beta.4' = '0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1 0.0.3-beta.1'
}
# The original editors up to 0.1.0 and the RGB codecs available for
# 0.2.0-beta.1 require the VRChat SDK. Isolate those in another Library.
$requiresSdk = '^0\.(0\.|1\.0$|2\.0-beta\.1$)'
if (!$Versions) { $Versions = @($pins.Keys | Where-Object { ($_ -match $requiresSdk) -eq $WithSdk.IsPresent }) }
foreach ($version in $Versions) {
    if (($version -match $requiresSdk) -ne $WithSdk.IsPresent) { throw "Wrong SDK mode for $version" }
    if (!$pins.Contains($version)) { throw "Unknown TSMP version $version" }
}

function Add-LocalPackage([string]$Source, [string]$Name) {
    $dest = "$project\Packages\$Name"
    [void][IO.Directory]::CreateDirectory($dest)
    foreach ($item in Get-ChildItem -LiteralPath $Source -Exclude 'Tests~') {
        Copy-Item -LiteralPath $item.FullName -Destination $dest -Recurse -Force
    }
}
function Set-OfflinePackages {
    # Seed UPM from the locally installed Unity modules and embedded package metadata.
    # Nothing in this dependency set needs a remote registry.
    $dependencies = [ordered]@{}
    foreach ($name in $deps.Keys) {
        $meta = Get-Content -Raw -LiteralPath "$editor\Data\Resources\PackageManager\BuiltInPackages\$name\package.json" | ConvertFrom-Json
        $dependencies[$name] = @{version=$meta.version;source='builtin';depth=0;dependencies=($meta.dependencies ?? @{})}
    }
    if ($WithSdk) {
        foreach ($name in $sdkPackages.entries.Keys) { $dependencies[$name] = $sdkPackages.entries[$name] }
    }
    foreach ($folder in Get-ChildItem -LiteralPath "$project\Packages" -Directory) {
        $meta = Get-Content -Raw -LiteralPath "$($folder.FullName)\package.json" | ConvertFrom-Json
        $dependencies[$meta.name] = @{version="file:$($folder.Name)";source='embedded';depth=0;dependencies=($meta.dependencies ?? @{})}
    }
    [IO.File]::WriteAllText("$project\Packages\packages-lock.json",(@{dependencies=$dependencies}|ConvertTo-Json -Depth 8))
}
function Set-ArchiveSdkSymbols {
    # The SDK script scanner reads PlayerSettings separately from csc. A newly
    # created project only has this file after Unity's first import.
    $settings = "$project\ProjectSettings\ProjectSettings.asset"
    if (!(Test-Path -LiteralPath $settings)) { return $false }
    $asset = Get-Content -Raw -LiteralPath $settings
    $symbols = 'UNITY_POST_PROCESSING_STACK_V2;UDON;VRC_SDK_VRCSDK3;VRC_ENABLE_PLAYER_PERSISTENCE;UDONSHARP'
    if ($asset -match '    Standalone: [^\r\n]*UDONSHARP') { return $true }
    $updated = $asset.Replace('    Standalone: UNITY_POST_PROCESSING_STACK_V2', '    Standalone: ' + $symbols)
    if ($updated -eq $asset) { throw 'Could not find SDK Standalone scripting symbols' }
    [IO.File]::WriteAllText($settings, $updated)
    return $true
}
function Export-ArchiveInspector([string]$Version) {
    if (Test-Path -LiteralPath "$project\Temp\UnityLockfile") {
        [IO.File]::Open("$project\Temp\UnityLockfile",'Open','Read','None').Dispose()
    }
    $result = "$project\Results\$Version"
    [void][IO.Directory]::CreateDirectory($result)
    $previous = "$project\Previous\$([guid]::NewGuid())"
    [void][IO.Directory]::CreateDirectory($previous)
    foreach ($name in 'com.kibalab.tsmp.core', 'com.kibalab.tsmp.codec.luma4', 'com.kibalab.tsmp.codec.rgb16', 'com.kibalab.tsmp.codec.rgb20', 'com.kibalab.tsmp.codec.color256') {
        if (Test-Path -LiteralPath "$project\Packages\$name") {
            Move-Item -LiteralPath "$project\Packages\$name" -Destination $previous
        }
    }
    if (Test-Path -LiteralPath "$project\Assets\TSMPGenerated") {
        Move-Item -LiteralPath "$project\Assets\TSMPGenerated" -Destination $previous
    }
    $versions = @($Version) + $pins[$Version].Split(' ')
    $repos = @('Core','Luma4','Color256','RGB16','RGB20')
    $commits = [ordered]@{}
    for ($i=0; $i -lt $repos.Count; $i++) {
        $repo = if (!$i) { $CoreRoot } else { "$CodecRoot\TSMPCodec-$($repos[$i])" }
        $name = if (!$i) { 'com.kibalab.tsmp.core' } else { 'com.kibalab.tsmp.codec.'+$repos[$i].ToLowerInvariant() }
        $pinnedCommit = $versions[$i] -match '^[0-9a-f]{40}$'
        $ref = if ($pinnedCommit) { $versions[$i] } else { 'refs/tags/v'+$versions[$i] }
        $sha = git -C $repo rev-parse --verify "$ref^{commit}"
        if ($LASTEXITCODE -or $sha -notmatch '^[0-9a-f]{40}$') { throw "Missing $name $ref" }
        $commits[$name] = @{commit=$sha}
        if (!$pinnedCommit) { $commits[$name].tag=$ref }
        $spec = @("Packages/$name")
        if (!$i) {
            $spec = @("Packages/$name/Editor","Packages/$name/Runtime","Packages/$name/Shaders","Packages/$name/package.json","Packages/$name/Samples/TSMPController.prefab*","Packages/$name/Samples/TSMPExample.meta","Packages/$name/Samples/TSMPExample/EncodedOutput.renderTexture*","Packages/$name/Samples/TSMPExample/PayloadResult.renderTexture*")
        }
        $tar = "$project\$name.tar"
        git -C $repo archive --format=tar --output=$tar $sha -- @spec
        if ($LASTEXITCODE) { throw "Cannot read $name $ref" }
        tar.exe -xf $tar -C $project
        if ($LASTEXITCODE) { throw "Cannot unpack $name $ref" }
        Remove-Item -LiteralPath $tar
        $meta = Get-Content -Raw -LiteralPath "$project\Packages\$name\package.json" | ConvertFrom-Json
        if ($WithSdk) {
            # Old VPM dependencies use semver ranges not understood by UPM.
            # Resolve only those declarations to the actual local package versions.
            $resolved = @{ 'com.kibalab.tsmp.core'=$Version; 'com.vrchat.worlds'=(Get-Content "$project\SdkCache\com.vrchat.worlds\package.json" -Raw|ConvertFrom-Json).version }
            foreach ($d in $resolved.Keys) {
                if ($meta.dependencies.$d -like '>=*') { $meta.dependencies.$d = $resolved[$d] }
            }
            [IO.File]::WriteAllText("$project\Packages\$name\package.json",($meta|ConvertTo-Json -Depth 8))
        }
        if ($meta.name -ne $name -or $meta.version -ne $versions[$i]) { throw "Incorrect package identity for $name $ref" }
    }
    [IO.File]::WriteAllText("$result\source.json",($commits | ConvertTo-Json -Depth 5))
    $source = "#define TSMP_ARCHIVE`n" + (Get-Content -Raw -LiteralPath "$PSScriptRoot\ToraProbe.cs")
    if ($Version -in '0.0.1','0.0.2','0.0.3-beta.1') {
        $source = $source -replace '(?m)^.*AddComponent<TSMPTransSyncDebugCanvas>.*$', ''
    }
    if ($Version -eq '0.2.0-beta.1') {
        # This tag adds a world-build hook that copies runtime Udon VM data.
        # For the Inspector use TSMP's built-in Unity Instantiate fallback.
        $source = $source.Replace('var controller=','SetupInstantiation.InstantiateCodecAction = null; var controller=')
    }
    if ($WithSdk) {
        $source = $source.Replace('(GameObject)PrefabUtility.InstantiatePrefab(prefab)', 'ArchiveLegacy.Instantiate(prefab)')
        $source = $source -replace '(?s)var spout=Child\(root,"Spout Output"\);.*?var output=spout.AddComponent<TSMPSpoutOutput>\(\);', 'var output=ArchiveLegacy.Spout(root);'
    }
    [IO.File]::WriteAllText("$project\Assets\Editor\ToraProbe.cs",$source)
    Set-OfflinePackages
    $firstSdkImport = $WithSdk -and !(Set-ArchiveSdkSymbols)
    $log = "$result\unity.log"
    $start = [DateTime]::UtcNow
    $gfx = if ($Headless) { '-nographics' } else { '-force-d3d11' }
    $arguments = @('-batchmode','-job-worker-count','6',$gfx,'-silent-crashes','-projectPath',('"'+$project+'"'),'-logFile',('"'+$log+'"'),'-executeMethod','ToraProbe.Run')
    if ($firstSdkImport) {
        $warmup = $arguments -replace [regex]::Escape($log), "$result\initial-sdk-import.log"
        $import = Start-Process -FilePath "$editor\Unity.exe" -ArgumentList $warmup -WindowStyle Hidden -PassThru
        $import.WaitForExit()
        if (!(Set-ArchiveSdkSymbols)) { throw 'Unity did not initialize the SDK project.' }
        $start = [DateTime]::UtcNow
    }
    $proc = Start-Process -FilePath "$editor\Unity.exe" -ArgumentList $arguments -WindowStyle Hidden -PassThru
    Write-Output "TSMP $Version $($commits['com.kibalab.tsmp.core'].commit) Unity $unity PID $($proc.Id)"
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) {
        Get-Content -LiteralPath $log | Select-String 'error CS|Exception|error:|Aborting|ERROR:' -Context 0,2 | Select-Object -First 8
        throw "Unity failed. See $log"
    }
    $file = "$project\Results\inspector.json"
    if ((Get-Item -LiteralPath $file).LastWriteTimeUtc -lt $start) { throw "Stale archive export" }
    Copy-Item -LiteralPath $file -Destination $result -Force
    $args = @("$PSScriptRoot\ArchiveVerify.mjs", $result, $Version, $CoreRoot, '--verify-sources')
    if ($Headless) { $args += '--headless' }
    if ($Stage) { $args += '--stage' }
    node @args
    if ($LASTEXITCODE) { throw "Archive validation failed for $Version" }
}
$lock = [IO.File]::Open("$project\.export-lock",'OpenOrCreate','ReadWrite','None')
try {
    foreach ($dir in 'Packages','Assets\Editor','ProjectSettings','Results') {
        [void][IO.Directory]::CreateDirectory("$project\$dir")
    }
    $deps = @{}
    foreach ($module in 'animation','imgui','jsonserialize','ui','uielements','physics','imageconversion','terrain','audio','assetbundle','particlesystem','unitywebrequest','director') {
        $deps["com.unity.modules.$module"] = '1.0.0'
    }
    $deps['com.unity.ugui'] = (Get-Content -Raw -LiteralPath "$editor\Data\Resources\PackageManager\BuiltInPackages\com.unity.ugui\package.json"|ConvertFrom-Json).version
    $manifestDeps = $deps.Clone()
    if ($WithSdk) {
        if (!(Test-Path -LiteralPath "$project\SdkCache\packages.json")) {
            node "$PSScriptRoot\ArchiveSdk.mjs" $project $SdkRoot
            if ($LASTEXITCODE) { throw 'Could not prepare the installed SDK.' }
        }
        $sdkPackages = Get-Content -LiteralPath "$project\SdkCache\packages.json" -Raw | ConvertFrom-Json -AsHashtable
        foreach ($name in $sdkPackages.dependencies.Keys) { $manifestDeps[$name] = $sdkPackages.dependencies[$name] }
        [IO.File]::WriteAllText("$project\Assets\csc.rsp",'-define:UDONSHARP;UDON;VRC_SDK_VRCSDK3;VRC_ENABLE_PLAYER_PERSISTENCE;UNITY_POST_PROCESSING_STACK_V2')
        Copy-Item -LiteralPath "$PSScriptRoot\ArchiveLegacy.cs" -Destination "$project\Assets\Editor" -Force
    }
    [IO.File]::WriteAllText("$project\Packages\manifest.json",(@{dependencies=$manifestDeps}|ConvertTo-Json))
    [IO.File]::WriteAllText("$project\ProjectSettings\ProjectVersion.txt","m_EditorVersion: $unity")
    Add-LocalPackage $NewtonsoftRoot 'com.unity.nuget.newtonsoft-json'
    Add-LocalPackage "$InspectorRoot\unity\com.kibalab.web-inspector" 'com.kibalab.web-inspector'
    if ($WithSdk) {
        # The SDK is a host dependency, like UnityEditor. Restrict the disposable
        # exporter's managed-code walk to the TSMP assemblies so unrelated SDK
        # program bodies and back-references never enter the portable bundle.
        $portable = "$project\Packages\com.kibalab.web-inspector\Editor\Portable"
        $graph = Get-Content -Raw -LiteralPath "$portable\ILGraph.cs"
        $hook = 'string assembly = type.Assembly.GetName().Name;'
        if (!$graph.Contains($hook)) { throw 'Unrecognized IL graph host boundary' }
        [IO.File]::WriteAllText("$portable\ILGraph.cs",$graph.Replace($hook, $hook + ' if (!assembly.StartsWith("K13A.TSMP.", StringComparison.Ordinal)) return false;'))
        # UdonSharp wraps custom editors. If that wrapper is outside the export
        # boundary, let the exporter's existing CustomEditor search resolve the
        # actual TSMP class declared for the selected component.
        $editors = Get-Content -Raw -LiteralPath "$portable\PortableEditors.cs"
        $hook = 'editors[type] = editor;'
        if (!$editors.Contains($hook)) { throw 'Unrecognized editor resolver' }
        [IO.File]::WriteAllText("$portable\PortableEditors.cs",$editors.Replace($hook,'if (ILGraph.IsUserType(type) && !ILGraph.IsUserType(editor)) editor = FindCustomType<CustomEditor, Editor>(type); ' + $hook))
        $scene = Get-Content -Raw -LiteralPath "$portable\PortableExporter.cs"
        $hook = 'if (!target) return 0;'
        if (!$scene.Contains($hook)) { throw 'Unrecognized object graph host boundary' }
        [IO.File]::WriteAllText("$portable\PortableExporter.cs",$scene.Replace($hook, $hook + ' if (!target.GetType().FullName.StartsWith("K13A.TSMP.") && !target.GetType().FullName.StartsWith("Unity")) return 0;'))
    }
    foreach ($version in $Versions) { Export-ArchiveInspector $version }
}
finally { $lock.Dispose() }
