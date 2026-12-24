# 새 버전을 서명해 빌드하고 release 폴더에 GitHub 릴리즈에 올릴 파일을 만든다. 업로드는 하지 않는다.
#   처음 한 번:  scripts\release.ps1 -Setup
#   배포할 때:   scripts\release.ps1 -Version 0.2.0 -Notes "바뀐 점"
param(
    [string]$Version,
    [string]$Notes = '',
    [string]$Key = "$HOME\.tauri\pixelpot.key",
    [switch]$Setup
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$conf = 'src-tauri\tauri.conf.json'
$utf8 = New-Object Text.UTF8Encoding $false

function Edit-File($path, $pattern, $to) {
    $full = (Resolve-Path $path).Path
    $text = [IO.File]::ReadAllText($full)
    $regex = [regex]$pattern
    if (-not $regex.IsMatch($text)) { throw "$path 에서 바꿀 곳을 찾지 못했습니다." }
    [IO.File]::WriteAllText($full, $regex.Replace($text, $to, 1), $utf8)
}
function Invoke-Step($name, [scriptblock]$run) {
    Write-Host "== $name"
    & $run
    if ($LASTEXITCODE -ne 0) { throw "$name 단계에서 실패했습니다." }
}

if ($Setup) {
    # 이미 배포한 앱은 처음 넣은 공개 키로만 업데이트를 받으므로 키를 덮어쓰지 않는다.
    if (-not (Test-Path $Key)) {
        New-Item -ItemType Directory -Force (Split-Path $Key) | Out-Null
        Invoke-Step '서명 키 만들기 (암호를 정해 두 번 입력하세요)' { npx tauri signer generate -w $Key }
    }
    $public = [IO.File]::ReadAllText("$Key.pub").Trim()
    Edit-File $conf '"pubkey": "[^"]*"' "`"pubkey`": `"$public`""
    Write-Host "공개 키를 $conf 에 넣었습니다."
    Write-Host "$Key 파일과 암호를 안전한 곳에 백업하세요. 잃어버리면 이미 배포한 앱을 업데이트할 수 없습니다."
    Write-Host '이 파일은 GitHub에 올리거나 다른 사람에게 보내지 마세요.'
    return
}

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw '버전을 0.2.0처럼 적어 주세요: scripts\release.ps1 -Version 0.2.0' }
if (-not (Test-Path $Key)) { throw '서명 키가 없습니다. 먼저 scripts\release.ps1 -Setup 을 실행하세요.' }
$settings = [IO.File]::ReadAllText((Resolve-Path $conf).Path) | ConvertFrom-Json
if (-not $settings.plugins.updater.pubkey) { throw '공개 키가 없습니다. 먼저 scripts\release.ps1 -Setup 을 실행하세요.' }
if ([version]$Version -lt [version]$settings.version) { throw "지금 버전($($settings.version))보다 낮습니다." }
$endpoint = $settings.plugins.updater.endpoints[0]
$downloads = $endpoint -replace '/latest/download/latest\.json$', "/download/v$Version"

$hadPassword = Test-Path Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD
if (-not $hadPassword) {
    $secure = Read-Host '서명 키 암호' -AsSecureString
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = (New-Object Net.NetworkCredential '', $secure).Password
}
$env:TAURI_SIGNING_PRIVATE_KEY = $Key
$extra = Join-Path ([IO.Path]::GetTempPath()) "pixelpot-release-$PID.json"
try {
    Edit-File $conf '"version": "[^"]*"' "`"version`": `"$Version`""
    Edit-File 'src-tauri\Cargo.toml' '(?m)^version = "[^"]*"' "version = `"$Version`""
    Invoke-Step '버전 바꾸기' { npm version $Version --no-git-tag-version --allow-same-version | Out-Null }
    Invoke-Step '프런트엔드 테스트' { npm test }
    Invoke-Step 'Rust 테스트' { cargo test --manifest-path src-tauri/Cargo.toml --lib }
    [IO.File]::WriteAllText($extra, '{"bundle":{"createUpdaterArtifacts":true}}', $utf8)
    Invoke-Step '설치 파일 빌드' { npx tauri build --config $extra }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY
    if (-not $hadPassword) { Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue }
    if (Test-Path $extra) { Remove-Item $extra }
}

$target = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { 'src-tauri\target' }
$name = "$($settings.productName)_${Version}_x64-setup.exe"
$built = Join-Path $target "release\bundle\nsis\$name"
$out = "release\v$Version"
New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item $built $out -Force
$latest = [ordered]@{
    version   = $Version
    notes     = $Notes
    pub_date  = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = @{ 'windows-x86_64' = [ordered]@{
        signature = [IO.File]::ReadAllText((Resolve-Path "$built.sig").Path).Trim()
        url       = "$downloads/$name"
    } }
}
[IO.File]::WriteAllText((Join-Path (Resolve-Path $out).Path 'latest.json'), ($latest | ConvertTo-Json -Depth 5), $utf8)
Write-Host "`n$out 에 파일 두 개를 만들었습니다: $name, latest.json"
Write-Host "GitHub에서 태그 v$Version 으로 새 릴리즈를 만들고 두 파일을 모두 올려 게시하세요."
Write-Host '사전 릴리즈(pre-release)로 게시하면 사용자에게 알림이 가지 않습니다.'
