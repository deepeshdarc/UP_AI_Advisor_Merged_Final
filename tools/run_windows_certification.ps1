$ErrorActionPreference = 'Stop'
Write-Host "=== ODOP FINAL CERTIFICATION RUNNER ===" -ForegroundColor Cyan
Write-Host "Project: $((Get-Location).Path)"

Write-Host "`n[1/8] npm ci" -ForegroundColor Yellow
npm ci

Write-Host "`n[2/8] npm audit" -ForegroundColor Yellow
npm audit

Write-Host "`n[3/8] npm audit --omit=dev" -ForegroundColor Yellow
npm audit --omit=dev

Write-Host "`n[4/8] F6/F12/F13 static security contracts" -ForegroundColor Yellow
node tools/f6_upload_security_test.js
node tools/f12_error_security_test.js
node tools/f13_admin_allowlist_test.js

Write-Host "`n[5/8] Jest" -ForegroundColor Yellow
npm test -- --runInBand

Write-Host "`n[6/8] 714 benchmark" -ForegroundColor Yellow
npm run benchmark:714

Write-Host "`n[7/8] Release gate" -ForegroundColor Yellow
node tools/release_gate.js

Write-Host "`n[8/8] Syntax sweep" -ForegroundColor Yellow
Get-ChildItem services,routes -Filter *.js -File -Recurse | ForEach-Object { node --check $_.FullName }
node --check server-improved.js
Write-Host "`n=== STATIC/REGRESSION CERTIFICATION RUN COMPLETE ===" -ForegroundColor Green
Write-Host "Real HTTP F6, concurrency and restart tests remain deployment-environment tests." -ForegroundColor Magenta
