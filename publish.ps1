# publish.ps1 — push this checkout to GitHub after you create the empty public repo.
#
# Prerequisites:
#   1. Git for Windows installed (https://git-scm.com/download/win).
#   2. https://github.com/Wu-windy/dsh-calendar-widget exists, public, empty
#      (no README / .gitignore / license, so the first push is not rejected).
#
# Usage (from this directory):
#   powershell -ExecutionPolicy Bypass -File .\publish.ps1
#
# The GitHub noreply address attributes the commit to the Wu-windy account
# without exposing a real email address.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw 'git is not installed. Install Git for Windows first.'
}

$remote = 'https://github.com/Wu-windy/dsh-calendar-widget.git'

if (-not (Test-Path '.git')) {
    git init
}

git config user.name 'Wu_windy'
git config user.email '368483425+Wu-windy@users.noreply.github.com'

git add .
git commit -m 'dsh-calendar-widget 1.0.0'

git branch -M main
git remote remove origin 2>$null
git remote add origin $remote

# Fail early with a clear message when the repository was not created yet.
# An empty repository is fine: ls-remote exits 0 with no refs.
git ls-remote origin *> $null
if ($LASTEXITCODE -ne 0) {
    throw "Remote $remote is not reachable. Create the empty public repo on GitHub first, and make sure your Git credentials can push to it."
}

git push -u origin main
Write-Host ''
Write-Host 'Pushed. Next:' -ForegroundColor Green
Write-Host '  1. Repository Settings -> Topics: add dsh-plugin'
Write-Host '  2. Releases -> Draft a new release -> tag v1.0.0'
Write-Host '     attach dist/dsh-calendar-widget-1.0.0.tgz'
Write-Host '  3. Fork awesome-dsh-plugin and add'
Write-Host '     data/plugins/Wu-windy__dsh-calendar-widget.yml'
