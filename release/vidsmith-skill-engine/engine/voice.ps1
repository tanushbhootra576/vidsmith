<#
  Vidsmith voiceover synth (Windows SAPI).
  Reads a manifest JSON: { gender, voiceName, sapiRate, scenes: [{ file, text }] }
  Writes one .wav per scene into OutDir using the selected installed voice.
#>
param(
  [Parameter(Mandatory = $true)][string]$Manifest,
  [Parameter(Mandatory = $true)][string]$OutDir
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$data = Get-Content $Manifest -Raw | ConvertFrom-Json
$sy = New-Object System.Speech.Synthesis.SpeechSynthesizer

$voices = $sy.GetInstalledVoices()
$sel = $null
$accentMap = @{ 'in' = 'en-IN'; 'gb' = 'en-GB'; 'us' = 'en-US' }
$culture = if ($data.accent -and $accentMap.ContainsKey([string]$data.accent)) { $accentMap[[string]$data.accent] } else { '' }
if ($data.voiceName) {
  $sel = $voices | Where-Object { $_.VoiceInfo.Name -like "*$($data.voiceName)*" } | Select-Object -First 1
}
if (-not $sel -and $culture) {
  $sel = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like "$culture*" -and $_.VoiceInfo.Gender -eq $data.gender } | Select-Object -First 1
}
if (-not $sel -and $culture) {
  $sel = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like "$culture*" } | Select-Object -First 1
}
if (-not $sel) {
  $sel = $voices | Where-Object { $_.VoiceInfo.Gender -eq $data.gender } | Select-Object -First 1
}
if (-not $sel) {
  $sel = $voices | Select-Object -First 1
}
if ($sel) { $sy.SelectVoice($sel.VoiceInfo.Name) }
$sy.Rate = [int]$data.sapiRate

foreach ($scene in $data.scenes) {
  $out = Join-Path $OutDir $scene.file
  $sy.SetOutputToWaveFile($out)
  $sy.Speak([string]$scene.text)
  $sy.SetOutputToNull()
}
"OK $($data.scenes.Count) clips, voice=$($sy.Voice.Name)"
