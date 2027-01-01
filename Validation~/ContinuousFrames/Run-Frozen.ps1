param(
 [Parameter(Mandatory=$true)][string]$BaselineProject,
 [Parameter(Mandatory=$true)][string]$CandidateProject,
 [Parameter(Mandatory=$true)][string]$ResultsDirectory,
 [int]$Blocks=12,[int]$Seconds=60,[int]$Warmup=10,[switch]$AA,
 [ValidateSet(0,1)][int]$Codec=0,[ValidateSet(4,7)][int]$Bits=4,[switch]$Sender,[switch]$Phases,
 [ValidateSet('cues','cues-repeat3','duet','large')][string]$Workload='cues',[switch]$SingleCandidateSoak,[switch]$PreciseCallbacks,[int]$PinnedLogicalCore=-1,
 [string]$UnityPath='C:/Program Files/Unity/Hub/Editor/2022.3.22f1/Editor/Unity.exe'
)
$ErrorActionPreference='Stop'
if($SingleCandidateSoak){$Blocks=1;$Seconds=600;$Warmup=10;$AA=$false;$PreciseCallbacks=$true}
elseif($Blocks-lt 4 -or $Blocks%4-ne 0){throw 'Use a multiple of four blocks to balance ABBA order.'}
$projects=@((Resolve-Path -LiteralPath $BaselineProject).Path,(Resolve-Path -LiteralPath $CandidateProject).Path)
if($projects[0]-eq $projects[1]){throw 'Baseline and candidate must be separate isolated projects.'}
[IO.Directory]::CreateDirectory($ResultsDirectory)|Out-Null
$result=(Resolve-Path -LiteralPath $ResultsDirectory).Path
if(Get-ChildItem -Force -LiteralPath $result | Select-Object -First 1){throw 'Use an empty results directory.'}
for($i=0;$i-lt 2;$i++){
 $project=$projects[$i]
 if(-not(Test-Path "$project/ProjectSettings/ProjectVersion.txt")){throw 'Unity project missing'}
 $assets="$project/Assets/ContinuousFrames";[IO.Directory]::CreateDirectory("$assets/Editor")|Out-Null
 foreach($file in @('ContinuousFrameProbe.cs','ContinuousFrameValidation.cs','ResourceProfile.cs','MeasurementMath.cs',
  'Editor/ContinuousFrameUdonValidation.cs','Editor/ShowWorkload.cs','Editor/FrozenUdonComparison.cs')){
  Copy-Item -LiteralPath "$PSScriptRoot/$file" -Destination "$assets/$file"
 }
 $label=if($i-eq 0){'A'}else{'B'}
 $env:TSMP_FROZEN_EXPORT="$result/programs/$label";[IO.Directory]::CreateDirectory($env:TSMP_FROZEN_EXPORT)|Out-Null
 $job=Start-Process -FilePath $UnityPath -ArgumentList "-batchmode -force-d3d11 -projectPath `"$project`" -executeMethod FrozenUdonComparison.Export -logFile `"$result/Export-$label.log`"" -WindowStyle Hidden -PassThru
 $job.WaitForExit();if($job.ExitCode-ne 0){throw "Export $label failed"}
 $dest="$($projects[1])/Assets/TSMPFrozen/$label";[IO.Directory]::CreateDirectory($dest)|Out-Null
 Get-ChildItem -LiteralPath $env:TSMP_FROZEN_EXPORT -Filter '*.asset'|Copy-Item -Destination $dest
}
$env:TSMP_CONTINUOUS_RESULTS=$result;$env:TSMP_CONTINUOUS_FILTER='';$env:TSMP_AUTOMATIC_SCHEDULING=''
$env:TSMP_FROZEN_BLOCKS="$Blocks";$env:TSMP_FROZEN_SECONDS="$Seconds";$env:TSMP_FROZEN_WARMUP="$Warmup"
$env:TSMP_FROZEN_AA=$(if($AA){'1'}else{'0'});$env:TSMP_FROZEN_CODEC="$Codec";$env:TSMP_FROZEN_BITS="$Bits"
$env:TSMP_FROZEN_SENDER=$(if($Sender){'1'}else{'0'});$env:TSMP_TIMING_PHASES=$(if($Phases){'1'}else{'0'})
$env:TSMP_FROZEN_WORKLOAD=$Workload;$env:TSMP_FROZEN_FORCE=$(if($SingleCandidateSoak){'B'}else{''})
$env:TSMP_FROZEN_LIFECYCLE='1';$env:TSMP_EXPLICIT_LIFECYCLE='0'
$env:TSMP_PRECISE_CALLBACKS=$(if($PreciseCallbacks){'1'}else{'0'})
$env:TSMP_PIN_LOGICAL_CORE=$(if($PinnedLogicalCore-ge 0){"$PinnedLogicalCore"}else{''})
$env:TSMP_CONTINUOUS_REVISION='Frozen serialized client programs; single process ABBA; no measured compilation'
if (-not $SingleCandidateSoak) {
 $mode = if ($AA) {'AA'} else {'AB'}
 python "$PSScriptRoot/Write-FrozenConfig.py" $result "$result/programs" "$($projects[1])/Assets/TSMPFrozen" $mode $Workload $Codec $Bits $Blocks $Seconds $Warmup $PinnedLogicalCore ([int]$Sender.IsPresent) ([int]$Phases.IsPresent) ([int]$PreciseCallbacks.IsPresent) --baseline-project $projects[0]
 if ($LASTEXITCODE -ne 0) {throw 'Frozen experiment configuration mismatch'}
}
$job=Start-Process -FilePath $UnityPath -ArgumentList "-batchmode -force-d3d11 -projectPath `"$($projects[1])`" -executeMethod FrozenUdonComparison.Run -logFile `"$result/Editor.log`"" -WindowStyle Hidden -PassThru
$job.WaitForExit();if($job.ExitCode-ne 0){throw 'Frozen measurement failed'}
if($SingleCandidateSoak){python "$PSScriptRoot/Audit-Frozen.py" $result --blocks 1 --single-side}
else{python "$PSScriptRoot/Audit-Frozen.py" $result --blocks $Blocks}
if($LASTEXITCODE-ne 0){throw 'Frozen trace audit failed'}
