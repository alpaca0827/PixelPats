# 빌드한 앱을 임시 데이터로 실행해 핵심 동작을 확인한다. 실제 사용자 데이터와 실행 중인 앱은 건드리지 않는다.
# 사용법: powershell -ExecutionPolicy Bypass -File scripts\smoke.ps1 [-Exe 경로] [-Out 캡처를 저장할 폴더] [-Port 디버그 포트]
param(
    [string]$Exe = "$PSScriptRoot\..\src-tauri\target\release\pixelpot.exe",
    [string]$Out = (Join-Path ([IO.Path]::GetTempPath()) "pixelpot-smoke"),
    [int]$Port = 9225
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Pets {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each c, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr menu);
  public static IntPtr[] Find(uint pid) { return Find(pid, "PixelPotPet"); }
  public static IntPtr[] Find(uint pid, string cls) {
    var found = new List<IntPtr>();
    EnumWindows((h, l) => {
      uint owner; GetWindowThreadProcessId(h, out owner);
      var name = new StringBuilder(64); GetClassName(h, name, 64);
      if (owner == pid && name.ToString() == cls) found.Add(h);
      return true;
    }, IntPtr.Zero);
    return found.ToArray();
  }
}
'@
$inspect = Join-Path $PSScriptRoot 'inspect.mjs'
$failed = 0
function Test-That($name, $ok) {
    if ($ok) { "통과  $name" } else { "실패  $name"; $script:failed++ }
}
function Save-Pet($hwnd, $file) {
    $bitmap = New-Object Drawing.Bitmap 128, 128
    $g = [Drawing.Graphics]::FromImage($bitmap); $dc = $g.GetHdc()
    [void][Pets]::PrintWindow($hwnd, $dc, 2)
    $g.ReleaseHdc($dc); $bitmap.Save($file)
}
# 마스코트는 반응할 때만 반짝임 색(builtin.rs의 JOY)을 쓴다.
function Test-Reaction($hwnd, $file) {
    Save-Pet $hwnd $file
    $bitmap = New-Object Drawing.Bitmap $file
    $joy = 0
    for ($x = 0; $x -lt 128; $x++) { for ($y = 0; $y -lt 128; $y++) {
        $c = $bitmap.GetPixel($x, $y)
        if ($c.R -eq 255 -and $c.G -eq 236 -and $c.B -eq 140) { $joy++ }
    } }
    $bitmap.Dispose()
    $joy -ge 20
}
function Get-PetCount { @([Pets]::Find($app.Id)).Count }

New-Item -ItemType Directory -Force $Out | Out-Null
$run = Join-Path $Out ([guid]::NewGuid())
$env:PIXELPOT_DATA_DIR = "$run\data"
$env:WEBVIEW2_USER_DATA_FOLDER = "$run\webview"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port"
$env:PIXELPOT_DEBUG_PORT = "$Port"
$app = $null
try {
    $app = Start-Process $Exe -PassThru
    # 결과가 흔들리지 않게 캐릭터를 바로 내려앉아 가만히 있게 하고, 전체 화면 숨기기와 창 위 걷기를 끈다.
    $n = node $inspect eval @'
const i = window.__TAURI_INTERNALS__.invoke;
await i('save_settings', { settings: { ...await i('get_settings'), hideOnFullscreen: false, walkOnWindows: false } });
const c = (await i('list_characters'))[0];
c.behavior = { ...c.behavior, gravity: 3000, reactToOthers: false, weights: { idle: 1, walk: 0, run: 0, sit: 0, sleep: 0, climb: 0 } };
await i('save_character', { character: c });
await i('spawn', { id: c.id });
await i('spawn', { id: c.id });
await new Promise((r) => setTimeout(r, 2500));
(await i('list_instances')).length
'@
    Test-That '캐릭터 두 개 부르기' ($n -eq '2' -and (Get-PetCount) -eq 2)

    # 엔진은 끌기를 실제 커서 위치로 판단한다. 누름과 뗌을 연달아 보내 사용자의 마우스 움직임에 영향받지 않게 한다.
    # 첫 시도가 화면 갱신과 엇갈릴 수 있어 몇 번 시도한다.
    $pet = [Pets]::Find($app.Id)[0]
    $zero = [IntPtr]::Zero
    $clicked = $false
    for ($try = 0; $try -lt 4 -and -not $clicked; $try++) {
        [void][Pets]::PostMessage($pet, 0x201, [IntPtr]1, $zero)
        [void][Pets]::PostMessage($pet, 0x202, $zero, $zero)
        Start-Sleep -Milliseconds 300
        $clicked = Test-Reaction $pet "$Out\clicked.png"
        if (-not $clicked) { Start-Sleep -Milliseconds 700 }
    }
    Test-That '클릭하면 반응함' $clicked

    node $inspect shot "$Out\manager.png" | Out-Null
    node $inspect eval "window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }); 1" | Out-Null
    Start-Sleep 2
    Test-That '관리 창을 닫아도 캐릭터가 남음' ((Get-PetCount) -eq 2)

    Stop-Process -Id $app.Id; Start-Sleep 1
    $app = Start-Process $Exe -ArgumentList '--hidden' -PassThru
    Start-Sleep 3
    Test-That '다시 실행하면 캐릭터가 돌아옴' ((Get-PetCount) -eq 2)

    $p = Get-Process -Id $app.Id; $cpu = $p.TotalProcessorTime; Start-Sleep 8; $p.Refresh()
    "참고  메모리 {0:n1}MB, CPU {1:n1}% (코어 하나 기준)" -f ($p.PrivateMemorySize64 / 1MB), (($p.TotalProcessorTime - $cpu).TotalMilliseconds / 80)

    # 우클릭 메뉴를 열고 마지막 항목 '모두 보내기'를 고른다. 메뉴가 커서 자리에 열려 마우스가 선택을 바꿀 수 있으므로
    # 화살표 키 대신 항목 번호로 고른다. (0x1E1 = MN_GETHMENU, 0x1E5 = MN_SELECTITEM)
    [void][Pets]::PostMessage([Pets]::Find($app.Id)[0], 0x205, $zero, $zero); Start-Sleep -Milliseconds 600
    $menu = @([Pets]::Find($app.Id, '#32768'))
    Test-That '우클릭하면 메뉴가 열림' ($menu.Count -ge 1)
    if ($menu.Count) {
        $last = [Pets]::GetMenuItemCount([Pets]::SendMessage($menu[0], 0x1E1, $zero, $zero)) - 1
        [void][Pets]::SendMessage($menu[0], 0x1E5, [IntPtr]$last, $zero)
        [void][Pets]::PostMessage([Pets]::Find($app.Id, 'PixelPotControl')[0], 0x100, [IntPtr]0x0D, $zero)
    }
    Start-Sleep -Milliseconds 300
    Test-That "메뉴에서 '모두 보내기'" ((Get-PetCount) -eq 0)
} finally {
    if ($app -and -not $app.HasExited) { Stop-Process -Id $app.Id }
    Start-Sleep 1
    Remove-Item -Recurse -Force $run -ErrorAction SilentlyContinue
}
"캡처  $Out"
exit $failed
