param([switch]$TestAudio,[switch]$Probe,[ValidateSet('auto','desktop','winrt')][string]$Engine='auto')
$ErrorActionPreference='Stop'
# Hey Neon listens with whatever English speech Windows has. First the
# classic desktop recognizer: the one for this PC's own English (en-IN on an
# Indian PC), else US English, else any English. Many PCs only have the newer
# Windows speech that Settings installs with a language, so that is the
# fallback, again English first, then Hindi. Hinglish commands are written in
# Latin letters, as an English recognizer hears them. Say why on stdout when
# it can't start.
$spec=Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'wake.json') | ConvertFrom-Json
$phrases=[Collections.Generic.List[string]]::new()
foreach($prefix in $spec.wake){$phrases.Add($prefix)}
foreach($cmd in $spec.commands.PSObject.Properties.Value){
  foreach($phrase in $cmd){
    $phrases.Add($phrase)
    foreach($prefix in $spec.wake){$phrases.Add("$prefix $phrase")}
  }
}
$wakeOnly=[Collections.Generic.HashSet[string]]::new([string[]]$spec.wake)
$here=[Globalization.CultureInfo]::CurrentCulture.Name
# Sure enough to act at 0.85. Waking alone does nothing yet, so it needs 0.72.
# Between 0.76 and 0.85 a command is only named back, never run.
function Say([string]$text,[double]$confidence){
  if($wakeOnly.Contains($text) -and $confidence -ge 0.72){[Console]::WriteLine('HEARD '+$text)}
  elseif($confidence -ge 0.85){[Console]::WriteLine('HEARD '+$text)}
  elseif($confidence -ge 0.76){[Console]::WriteLine('UNSURE '+$text)}
}
function Pick($items,[scriptblock]$name){
  $english=@($items | Where-Object {(& $name $_) -like 'en-*'})
  $first=$english | Where-Object {(& $name $_) -eq $here} | Select-Object -First 1
  if(-not $first){$first=$english | Where-Object {(& $name $_) -eq 'en-US'} | Select-Object -First 1}
  if(-not $first){$first=$english | Select-Object -First 1}
  if(-not $first){$first=$items | Where-Object {(& $name $_) -like 'hi-*'} | Select-Object -First 1}
  $first
}

$pick=$null
if($Engine -ne 'winrt'){
  try {
    Add-Type -AssemblyName System.Speech
    $installed=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers())
    $pick=Pick $installed {param($r) $r.Culture.Name}
    if($pick -and $pick.Culture.TwoLetterISOLanguageName -ne 'en'){$pick=$null}
  } catch {$pick=$null}
}
if($pick){
  $culture=$pick.Culture
  $engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($pick)
  $grammar=[System.Speech.Recognition.GrammarBuilder]::new()
  $grammar.Culture=$culture
  $grammar.Append([System.Speech.Recognition.Choices]::new($phrases.ToArray()))
  $engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($grammar))
  try {
   if($Probe){[Console]::WriteLine('ENGINE desktop '+$culture.Name);exit 0}
   if($TestAudio){
     $voice=[System.Speech.Synthesis.SpeechSynthesizer]::new()
     foreach($text in 'hey neon','hey neon open notepad','open calculator','stop','suno neon chrome kholo'){
      $stream=[IO.MemoryStream]::new()
      $voice.SetOutputToWaveStream($stream)
      $voice.Speak($text)
      $voice.SetOutputToNull()
      $stream.Position=0
      $engine.SetInputToWaveStream($stream)
      $r=$engine.Recognize()
      Write-Output "$text => $($r.Text) $($r.Confidence)"
      $engine.SetInputToNull()
      $stream.Dispose()
     }
     $voice.Dispose()
     exit
   }
   try {$engine.SetInputToDefaultAudioDevice()} catch {[Console]::WriteLine('NOMIC');exit 4}
   [Console]::WriteLine('READY '+$culture.Name)
   while($true){
     $r=$engine.Recognize([TimeSpan]::FromSeconds(5))
     if($null -ne $r){Say $r.Text $r.Confidence}
   }
  } finally {$engine.Dispose()}
}
if($Engine -eq 'desktop' -or $TestAudio){[Console]::WriteLine('NORECOGNIZER');exit 3}

# The newer Windows speech (Windows.Media.SpeechRecognition).
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null=[Windows.Media.SpeechRecognition.SpeechRecognizer,Windows.Media.SpeechRecognition,ContentType=WindowsRuntime]
  $null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
  $asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  function Await($operation,[Type]$type){
    $task=$asTask.MakeGenericMethod($type).Invoke($null,@($operation))
    [void]$task.Wait(-1)
    $task.Result
  }
  $language=Pick @([Windows.Media.SpeechRecognition.SpeechRecognizer]::SupportedGrammarLanguages) {param($l) $l.LanguageTag}
  if(-not $language){[Console]::WriteLine('NORECOGNIZER');exit 3}
  $recognizer=[Windows.Media.SpeechRecognition.SpeechRecognizer]::new($language)
  $recognizer.Constraints.Add([Windows.Media.SpeechRecognition.SpeechRecognitionListConstraint]::new([string[]]$phrases.ToArray(),'neon'))
  $compiled=Await ($recognizer.CompileConstraintsAsync()) ([Windows.Media.SpeechRecognition.SpeechRecognitionCompilationResult])
  if($compiled.Status -ne [Windows.Media.SpeechRecognition.SpeechRecognitionResultStatus]::Success){[Console]::WriteLine('NORECOGNIZER');exit 3}
} catch {[Console]::WriteLine('NORECOGNIZER');exit 3}
if($Probe){[Console]::WriteLine('ENGINE winrt '+$language.LanguageTag);exit 0}
$recognizer.Timeouts.InitialSilenceTimeout=[TimeSpan]::FromSeconds(30)
$recognizer.Timeouts.EndSilenceTimeout=[TimeSpan]::FromMilliseconds(700)
$score=@{High=0.9;Medium=0.8;Low=0.73;Rejected=0}
[Console]::WriteLine('READY '+$language.LanguageTag)
while($true){
  try {
    $r=Await ($recognizer.RecognizeAsync()) ([Windows.Media.SpeechRecognition.SpeechRecognitionResult])
  } catch {
    # Windows says why: speech privacy, microphone access, or no microphone.
    $codes=@(); $e=$_.Exception; while($e){$codes+=$e.HResult; $e=$e.InnerException}
    if($codes -contains -2147199735){[Console]::WriteLine('PRIVACY')}
    elseif($codes -contains -2147024891){[Console]::WriteLine('NOACCESS')}
    else {[Console]::WriteLine('NOMIC')}
    exit 4
  }
  $status=[string]$r.Status
  if($status -eq 'MicrophoneUnavailable'){[Console]::WriteLine('NOMIC');exit 4}
  if($status -eq 'Success' -and $r.Text){Say $r.Text.ToLowerInvariant() $score[[string]$r.Confidence]}
}
