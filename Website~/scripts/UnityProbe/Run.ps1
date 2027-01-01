#requires -Version 7.0
param(
    [ValidateSet('2022.3.22f1')] [string]$Version = '2022.3.22f1',
    [Parameter(Mandatory)] [string]$InspectorRoot,
    [string]$CoreRoot = "$PSScriptRoot\..\..\..",
    [string]$CodecRoot,
    [string]$AndcRoot,
    [string]$AdapterRoot,
    [string]$EditorRoot = "$env:ProgramFiles\Unity\Hub\Editor",
    [string]$NewtonsoftRoot = "$env:LOCALAPPDATA\Unity\cache\packages\packages.unity.com\com.unity.nuget.newtonsoft-json@3.2.1",
    [switch]$BakeWindow,
    [switch]$Stage
)
$ErrorActionPreference='Stop'
$InspectorRoot=(Resolve-Path -LiteralPath $InspectorRoot).Path
$CoreRoot=(Resolve-Path -LiteralPath $CoreRoot).Path
if(!$CodecRoot){$CodecRoot=Split-Path -Parent $CoreRoot}
if(!$AndcRoot){$AndcRoot=Join-Path (Split-Path -Parent $CodecRoot) 'TNMC'}
if(!$AdapterRoot){$AdapterRoot=Join-Path $CodecRoot 'TSMPCompression-ANDC'}
$editor = "$EditorRoot\$Version\Editor"
$project = "$InspectorRoot\.validation\tora-probe-$Version"
if (!(Test-Path -LiteralPath "$editor\Unity.exe")) { throw "Unity $Version unavailable" }
if (Test-Path -LiteralPath "$project\Temp\UnityLockfile") {
    try { [IO.File]::Open("$project\Temp\UnityLockfile",'Open','Read','None').Dispose() }
    catch { throw "Unity is running on $project" }
}
foreach($subdir in 'Packages','Assets\Editor','ProjectSettings','Results'){
    [void][IO.Directory]::CreateDirectory("$project\$subdir")
}
$deps = @{}
foreach ($module in 'animation','imgui','jsonserialize','ui','uielements','physics','imageconversion','terrain','audio','assetbundle','particlesystem','unitywebrequest','director') {
    $deps["com.unity.modules.$module"] = '1.0.0'
}
$deps['com.unity.ugui'] = (Get-Content -Raw -LiteralPath "$editor\Data\Resources\PackageManager\BuiltInPackages\com.unity.ugui\package.json"|ConvertFrom-Json).version
[IO.File]::WriteAllText("$project\Packages\manifest.json",(@{dependencies=$deps}|ConvertTo-Json))
[IO.File]::WriteAllText("$project\ProjectSettings\ProjectVersion.txt","m_EditorVersion: $Version")
# Pin each package to the documented revision. git archive reads the committed
# files without checking out a branch or modifying any source checkout.
$refs=@{
    'Core'='8329dec37ca021fea10a93141ba9de2824cd6428'
    'ANDC'='1b691adedc74f07984591dab188a68aefb460064'
    'Adapter'='31aa603f33563d4a6ce0ce51c77edfcddd4ea0a2'
    'Luma4'='25094459c81b6b7a9de74cbc5ffec216d01a5445'
    'Color256'='72e89724c72a0edfc6ffe2dfcc3a56da7bae4af0'
    'RGB16'='0e52fdf180f6fcf8960bb1f5db864a77eb9d5958'
    'RGB20'='20000b2f552fe8ba0606bba60037e0aa42e9a06b'
}
foreach($entry in $refs.GetEnumerator()){
    $core=$entry.Key -eq 'Core'
    $repository,$name=switch($entry.Key) {
        'Core' { $CoreRoot; 'com.kibalab.tsmp.core' }
        'ANDC' { $AndcRoot; 'com.kibalab.andc' }
        'Adapter' { $AdapterRoot; 'com.kibalab.tsmp.compression.andc' }
        default { "$CodecRoot\TSMPCodec-$($entry.Key)"; "com.kibalab.tsmp.codec.$($entry.Key.ToLowerInvariant())" }
    }
    $spec=@("Packages/$name")
    if ($entry.Key -in 'ANDC','Adapter'){
        $spec=@("Packages/$name/Runtime","Packages/$name/Shaders","Packages/$name/package.json")
    }
    if ($core){
        $spec=@("Packages/$name/Editor","Packages/$name/Runtime","Packages/$name/Shaders","Packages/$name/package.json","Packages/$name/Samples/TSMPController.prefab*","Packages/$name/Samples/TSMPExample.meta","Packages/$name/Samples/TSMPExample/EncodedOutput.renderTexture*","Packages/$name/Samples/TSMPExample/PayloadResult.renderTexture*")
    }
    $tmp="$project\$name.tar"
    git -C $repository archive --format=tar --output=$tmp $entry.Value -- @spec
    if ($LASTEXITCODE) {throw "Cannot read pinned TSMP package $name"}
    tar.exe -xf $tmp -C $project
    if ($LASTEXITCODE) {throw "Cannot unpack $name"}
    Remove-Item -LiteralPath $tmp
}
$web = "$InspectorRoot\unity\com.kibalab.web-inspector"
foreach ($entry in @(@($NewtonsoftRoot,'com.unity.nuget.newtonsoft-json'), @($web,'com.kibalab.web-inspector'))) {
    $dest = "$project\Packages\$($entry[1])"
    [void][IO.Directory]::CreateDirectory($dest)
    foreach ($item in Get-ChildItem -LiteralPath $entry[0] -Exclude 'Tests~') {
        Copy-Item -LiteralPath $item.FullName -Destination $dest -Recurse -Force
    }
}
Copy-Item -LiteralPath "$PSScriptRoot\ToraProbe.cs" -Destination "$project\Assets\Editor" -Force
Copy-Item -LiteralPath "$PSScriptRoot\StageLightSync.cs" -Destination "$project\Assets" -Force
$method='ToraProbe.Run'
if($BakeWindow) {
    Copy-Item -LiteralPath "$PSScriptRoot\BakeWindowCapture.cs" -Destination "$project\Assets\Editor" -Force
    $fbx="Packages/com.kibalab.tsmp.core/Samples/TSMPExample/Models/Shapell/data/shapell.fbx"
    $archive="$project\model.tar"
    git -C $CoreRoot archive --format=tar --output=$archive $refs.Core -- $fbx "$fbx.meta"
    if($LASTEXITCODE){throw "Cannot read model from pinned revision"}
    tar.exe -xf $archive -C "$project\Assets" --strip-components 7
    if($LASTEXITCODE){throw "Cannot unpack model"}
    Remove-Item -LiteralPath $archive
    $method='BakeWindowCapture.Run'
}
$start=[DateTime]::UtcNow
$arguments=@('-batchmode','-accept-apiupdate','-force-d3d11','-silent-crashes','-projectPath',('"'+$project+'"'),'-logFile',('"'+$project+'\tora.log"'),'-executeMethod',$method)
$proc=Start-Process -FilePath "$editor\Unity.exe" -ArgumentList $arguments -WindowStyle Hidden -PassThru
Write-Output "Unity $Version PID $($proc.Id)"
$proc.WaitForExit()
if($proc.ExitCode -ne 0){
    Get-Content -LiteralPath "$project\tora.log"|Select-String 'error CS|Exception|error:|Aborting|ERROR:' -Context 0,3|Select-Object -First 10
    throw "Unity failed. See $project\tora.log"
}
if($BakeWindow) {
    $image="$project\Results\bake-results.png"
    if((Get-Item -LiteralPath $image).LastWriteTimeUtc -lt $start){throw "Stale capture"}
    Get-FileHash -Algorithm SHA256 -LiteralPath $image
    if($Stage) {
        Copy-Item -LiteralPath $image -Destination "$CoreRoot/Website~/shared/images/bake-results.png" -Force
    }
    return
}
$file="$project\Results\inspector.json"
if((Get-Item -LiteralPath $file).LastWriteTimeUtc -lt $start){throw "Stale export"}
Get-FileHash -Algorithm SHA256 -LiteralPath $file
if($Stage) {
    node "$PSScriptRoot\verify.mjs" $InspectorRoot $CoreRoot $Version --stage
    if($LASTEXITCODE){throw 'Validation failed'}
}
