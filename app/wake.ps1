param([switch]$TestAudio)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
# The wake words are English. Use US English when Windows has it, otherwise
# any installed English recognizer (en-IN, en-GB...), so a PC set to another
# English never loses Hey Neon. Say why on stdout when it can't start.
$installed=@([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers())
$pick=$installed | Where-Object {$_.Culture.Name -eq 'en-US'} | Select-Object -First 1
if(-not $pick){$pick=$installed | Where-Object {$_.Culture.TwoLetterISOLanguageName -eq 'en'} | Select-Object -First 1}
if(-not $pick){[Console]::WriteLine('NORECOGNIZER');exit 3}
$culture=$pick.Culture
$engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($pick)
$spec=Get-Content -Raw (Join-Path $PSScriptRoot 'wake.json') | ConvertFrom-Json
$phrases=[Collections.Generic.List[string]]::new()
foreach($prefix in $spec.wake){$phrases.Add($prefix)}
foreach($cmd in $spec.commands.PSObject.Properties.Value){
  foreach($phrase in $cmd){
    $phrases.Add($phrase)
    foreach($prefix in $spec.wake){$phrases.Add("$prefix $phrase")}
  }
}
$grammar=[System.Speech.Recognition.GrammarBuilder]::new()
$grammar.Culture=$culture
$grammar.Append([System.Speech.Recognition.Choices]::new($phrases.ToArray()))
$engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($grammar))
try {
 if($TestAudio){
   $voice=[System.Speech.Synthesis.SpeechSynthesizer]::new()
   foreach($text in 'hey neon','hey neon open notepad','open calculator','stop'){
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
   # Sure enough to act at 0.85. Between 0.76 and 0.85 Neon only asks again.
   if($null -ne $r -and $r.Confidence -ge 0.85){[Console]::WriteLine('HEARD '+$r.Text)}
   elseif($null -ne $r -and $r.Confidence -ge 0.76){[Console]::WriteLine('UNSURE '+$r.Text)}
 }
} finally {$engine.Dispose()}
