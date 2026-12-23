param([ValidateSet('play','pause','toggle','next','previous','volume','brightness','theme','status')][string]$Do='status',[int]$Set=-1,[int]$Change=0,[ValidateSet('','on','off')][string]$Mute='')
$ErrorActionPreference='Stop'
# Neon's media helper. Play and pause go through Windows' own media controls,
# the ones the keyboard's media keys and the volume flyout use, so they reach
# YouTube in Chrome or Edge, Spotify, Media Player and most other players,
# and "play" never pauses something that is already playing. The volume is
# the PC's main volume, in percent.
if($Do -eq 'brightness'){
  # Laptop and tablet screens. Most desktop monitors don't take it from Windows.
  try {
    $now=(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness
    $next = if($Set -ge 0){$Set}else{[int]$now + $Change}
    $next = [Math]::Max(0,[Math]::Min(100,$next))
    $methods=Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1
    [void](Invoke-CimMethod -InputObject $methods -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1;Brightness=[byte]$next})
    [Console]::WriteLine('BRIGHTNESS ' + $next)
  } catch {[Console]::WriteLine('NOBRIGHTNESS')}
  exit
}
if($Do -eq 'theme'){
  # -Set 1 is dark mode, 0 light mode, for apps and Windows itself.
  try {
    $light = if($Set -eq 1){0}else{1}
    $key='HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
    if(-not (Test-Path $key)){[void](New-Item $key -Force)}
    Set-ItemProperty $key -Name AppsUseLightTheme -Value $light -Type DWord
    Set-ItemProperty $key -Name SystemUsesLightTheme -Value $light -Type DWord
    Add-Type -Namespace Neon -Name Theme -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, UIntPtr w, string l, uint f, uint t, out UIntPtr r);'
    $r=[UIntPtr]::Zero
    [void][Neon.Theme]::SendMessageTimeout([IntPtr]0xffff,0x1A,[UIntPtr]::Zero,'ImmersiveColorSet',2,1000,[ref]$r)
    [Console]::WriteLine('THEME ' + $(if($light -eq 0){'dark'}else{'light'}))
  } catch {[Console]::WriteLine('NOTHEME')}
  exit
}
if($Do -eq 'volume'){
  try {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p);
  int GetChannelCount(out uint c); int SetMasterVolumeLevel(float l, ref Guid g);
  int SetMasterVolumeLevelScalar(float l, ref Guid g); int GetMasterVolumeLevel(out float l);
  int GetMasterVolumeLevelScalar(out float l);
  int SetChannelVolumeLevel(uint c, float l, ref Guid g); int SetChannelVolumeLevelScalar(uint c, float l, ref Guid g);
  int GetChannelVolumeLevel(uint c, out float l); int GetChannelVolumeLevelScalar(uint c, out float l);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int EnumAudioEndpoints(int f, int s, out IntPtr d); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
public static class NeonVolume {
  static IAudioEndpointVolume Endpoint() {
    var e = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d));
    var id = typeof(IAudioEndpointVolume).GUID; object o;
    Marshal.ThrowExceptionForHR(d.Activate(ref id, 23, IntPtr.Zero, out o));
    return (IAudioEndpointVolume)o;
  }
  public static string Apply(int set, int change, int mute) {
    var v = Endpoint(); var g = Guid.Empty; float level;
    Marshal.ThrowExceptionForHR(v.GetMasterVolumeLevelScalar(out level));
    int now = (int)Math.Round(level * 100);
    int next = set >= 0 ? set : now + change;
    next = Math.Max(0, Math.Min(100, next));
    if (set >= 0 || change != 0) {
      Marshal.ThrowExceptionForHR(v.SetMasterVolumeLevelScalar(next / 100f, ref g));
      // A volume asked for is meant to be heard.
      if (mute < 0 && next > 0) Marshal.ThrowExceptionForHR(v.SetMute(false, ref g));
    }
    if (mute >= 0) Marshal.ThrowExceptionForHR(v.SetMute(mute == 1, ref g));
    bool muted; Marshal.ThrowExceptionForHR(v.GetMute(out muted));
    Marshal.ThrowExceptionForHR(v.GetMasterVolumeLevelScalar(out level));
    return "VOLUME " + (int)Math.Round(level * 100) + " MUTED " + muted;
  }
}
'@
    $m = if($Mute -eq 'on'){1}elseif($Mute -eq 'off'){0}else{-1}
    [Console]::WriteLine([NeonVolume]::Apply($Set,$Change,$m))
  } catch {[Console]::WriteLine('NOAUDIO')}
  exit
}
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
  $asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  function Await($operation,[Type]$type){
    $task=$asTask.MakeGenericMethod($type).Invoke($null,@($operation))
    [void]$task.Wait(5000)
    $task.Result
  }
  $manager=Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $session=$manager.GetCurrentSession()
} catch {[Console]::WriteLine('NOSESSION');exit}
if(-not $session){[Console]::WriteLine('NOSESSION');exit}
$state=[string]$session.GetPlaybackInfo().PlaybackStatus
$app=$session.SourceAppUserModelId
if($Do -eq 'toggle'){$Do = if($state -eq 'Playing'){'pause'}else{'play'}}
if($Do -eq 'play' -and $state -ne 'Playing'){[void](Await ($session.TryPlayAsync()) ([bool]))}
if($Do -eq 'pause' -and $state -eq 'Playing'){[void](Await ($session.TryPauseAsync()) ([bool]))}
if($Do -eq 'next'){[void](Await ($session.TrySkipNextAsync()) ([bool]))}
if($Do -eq 'previous'){[void](Await ($session.TrySkipPreviousAsync()) ([bool]))}
Start-Sleep -Milliseconds 250
[Console]::WriteLine('MEDIA ' + [string]$session.GetPlaybackInfo().PlaybackStatus + ' ' + $app)
