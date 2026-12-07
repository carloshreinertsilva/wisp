# Gera a chave de envio (upload key) do Wisp! para a Google Play e grava os secrets no GitHub.
# Rode no PowerShell, na pasta do projeto:
#   powershell -ExecutionPolicy Bypass -File tool\gerar_chave_android.ps1
# Usa o openssl que vem com o Git for Windows e o GitHub CLI (gh) já logado.
# A chave e a senha ficam em %USERPROFILE%\wisp-chave: GUARDE os dois (gerenciador de senhas + cópia de segurança).

$ErrorActionPreference = 'Stop'
# Procura o openssl do Git for Windows (instalado para todos ou só para o usuário) e, por último, no PATH.
$gitDir = $null
$git = Get-Command git -ErrorAction SilentlyContinue
if ($git) { $gitDir = Split-Path (Split-Path $git.Source) }
$candidatos = @('C:\Program Files\Git\usr\bin\openssl.exe', "$env:LOCALAPPDATA\Programs\Git\usr\bin\openssl.exe")
if ($gitDir) { $candidatos = @("$gitDir\usr\bin\openssl.exe", "$gitDir\ucrt64\bin\openssl.exe", "$gitDir\mingw64\bin\openssl.exe") + $candidatos }
$openssl = $candidatos | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $openssl) {
  $cmd = Get-Command openssl -ErrorAction SilentlyContinue
  if (-not $cmd) { Write-Error 'Não achei o openssl. Instale o Git for Windows ou o OpenSSL e rode de novo.' }
  $openssl = $cmd.Source
}
Write-Host "Usando $openssl"

$pasta = Join-Path $HOME 'wisp-chave'
New-Item -ItemType Directory -Force -Path $pasta | Out-Null
$p12 = Join-Path $pasta 'wisp-upload.p12'
if (Test-Path $p12) { Write-Error "Já existe uma chave em $p12. Não sobrescrevo." }

$senha = & $openssl rand -hex 18
$chaveTemp = Join-Path $env:TEMP ("wisp-" + [guid]::NewGuid() + ".pem")
$cert = Join-Path $pasta 'wisp-upload-cert.pem'
try {
  & $openssl req -x509 -newkey rsa:2048 -days 10000 -nodes -keyout $chaveTemp -out $cert -subj '/CN=Wisp upload key/O=CHS/C=BR'
  & $openssl pkcs12 -export -inkey $chaveTemp -in $cert -name upload -out $p12 -passout "pass:$senha"
} finally {
  Remove-Item -Force -ErrorAction SilentlyContinue $chaveTemp
}
"Chave de envio (upload key) do Wisp! na Play Store`r`narquivo: wisp-upload.p12 (PKCS12)`r`nalias: upload`r`nsenha: $senha" |
  Set-Content -Encoding utf8 (Join-Path $pasta 'wisp-senha.txt')

[Convert]::ToBase64String([IO.File]::ReadAllBytes($p12)) | gh secret set ANDROID_KEYSTORE_B64 -R carloshreinertsilva/wisp
$senha | gh secret set ANDROID_KEYSTORE_PASSWORD -R carloshreinertsilva/wisp
'upload' | gh secret set ANDROID_KEY_ALIAS -R carloshreinertsilva/wisp

Write-Host ''
Write-Host "Pronto! Chave em $p12 e senha em $pasta\wisp-senha.txt"
Write-Host 'Os secrets ANDROID_KEYSTORE_B64, ANDROID_KEYSTORE_PASSWORD e ANDROID_KEY_ALIAS foram gravados no GitHub.'
