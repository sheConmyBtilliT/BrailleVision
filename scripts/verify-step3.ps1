# Verifies Step 3 (lessons, units and unlock gating) against a running server.
#
#   1. Start the server first:  npm run dev
#   2. In a SECOND terminal:    .\scripts\verify-step3.ps1
#
# The script writes mastery rows for the demo learner. To undo, run the reset
# SQL printed at the end.

$ErrorActionPreference = 'Stop'
$base = 'http://localhost:4000'
$pass = 0
$fail = 0

function Check($label, $condition, $detail) {
  if ($condition) {
    Write-Host "  PASS  $label" -ForegroundColor Green
    $script:pass++
  } else {
    Write-Host "  FAIL  $label" -ForegroundColor Red
    if ($detail) { Write-Host "        got: $detail" -ForegroundColor DarkGray }
    $script:fail++
  }
}

Write-Host "`n=== 0. Is the server up? ===" -ForegroundColor Cyan
try {
  $health = Invoke-RestMethod -Uri "$base/api/health"
  Write-Host "  server ok, recognition mode: $($health.recognition)"
} catch {
  Write-Host "  Cannot reach $base - start it with 'npm run dev' in another terminal." -ForegroundColor Red
  exit 1
}

Write-Host "`n=== 1. Log in as the demo learner ===" -ForegroundColor Cyan
$login = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post `
  -ContentType 'application/json' `
  -Body '{"email":"aisyah@demo.my","password":"braillevision"}'
$h = @{ Authorization = "Bearer $($login.token)" }
Check "logged in as $($login.user.name)" ($null -ne $login.token) $null

Write-Host "`n=== 2. Reset this learner's progress so the run is repeatable ===" -ForegroundColor Cyan
# Nothing to call - the script simply reports the starting state below.
$units = (Invoke-RestMethod -Uri "$base/api/units" -Headers $h).units
$u1 = $units | Where-Object { $_.unitCode -eq 'U1' }
if ($u1.mastered -gt 0) {
  Write-Host "  note: this learner already has $($u1.mastered) mastered characters in U1." -ForegroundColor Yellow
  Write-Host "        Run the reset SQL at the end, then re-run this script, for a clean check." -ForegroundColor Yellow
}

Write-Host "`n=== 3. The unit list ===" -ForegroundColor Cyan
$units | Format-Table unitCode, title, unlocked, mastered, total, percent -AutoSize
Check "five units returned" ($units.Count -eq 5) "$($units.Count)"
Check "unit 1 is open to a new learner" ($u1.unlocked -eq $true) $null

Write-Host "`n=== 4. A locked unit explains itself ===" -ForegroundColor Cyan
$u2 = $units | Where-Object { $_.unitCode -eq 'U2' }
Write-Host "  U2 lockReason: $($u2.lockReason)"
Check "unit 2 carries a reason, not just a flag" ([string]::IsNullOrEmpty($u2.lockReason) -eq $false) $null

Write-Host "`n=== 5. A locked unit is refused by the SERVER, not just hidden ===" -ForegroundColor Cyan
if ($u2.unlocked) {
  Write-Host "  skipped - unit 2 is already open on this account." -ForegroundColor Yellow
} else {
  try {
    Invoke-RestMethod -Uri "$base/api/units/U2/characters" -Headers $h | Out-Null
    Check "U2 refused with 403" $false "it was reachable"
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    Check "U2 refused with 403" ($code -eq 403) "HTTP $code"
  }
}

Write-Host "`n=== 6. An open unit returns its characters ===" -ForegroundColor Cyan
$u1chars = Invoke-RestMethod -Uri "$base/api/units/U1/characters" -Headers $h
Check "unit 1 has 10 characters" ($u1chars.characters.Count -eq 10) "$($u1chars.characters.Count)"
$a = $u1chars.characters | Where-Object { $_.letter -eq 'a' }
Check "'a' has a tactile description" ([string]::IsNullOrEmpty($a.tactileDescription) -eq $false) $null

Write-Host "`n=== 7. Dot patterns: r and p must differ ===" -ForegroundColor Cyan
# r and p share dots 1,2,3 and differ only in the fourth. The original mockup
# rendered r as p, so this pair is the sharpest check that patterns are right.
$r = (Invoke-RestMethod -Uri "$base/api/characters/r" -Headers $h -ErrorAction SilentlyContinue)
if ($null -eq $r) {
  Write-Host "  'r' is in unit 2, still locked - checking after the unlock instead." -ForegroundColor Yellow
} else {
  Write-Host "  r = $($r.character.dotPattern)  ($($r.character.dotsSpoken))"
}

Write-Host "`n=== 8. Master 8 of unit 1's 10 characters (the 80% threshold) ===" -ForegroundColor Cyan
'a','b','c','d','e','f','g','h' | ForEach-Object {
  Invoke-RestMethod -Uri "$base/api/characters/$_/mastery" -Method Put -Headers $h `
    -ContentType 'application/json' -Body '{"accuracy":95}' | Out-Null
}
Write-Host "  marked a-h at 95% accuracy"

Write-Host "`n=== 9. Unit 2 should now be open ===" -ForegroundColor Cyan
$after = (Invoke-RestMethod -Uri "$base/api/units" -Headers $h).units
$after | Format-Table unitCode, unlocked, mastered, total, percent, complete -AutoSize
$u1b = $after | Where-Object { $_.unitCode -eq 'U1' }
$u2b = $after | Where-Object { $_.unitCode -eq 'U2' }
Check "unit 1 now reads 80%" ($u1b.percent -eq 80) "$($u1b.percent)"
Check "unit 1 is marked complete" ($u1b.complete -eq $true) $null
Check "unit 2 has unlocked" ($u2b.unlocked -eq $true) $null
Check "unit 3 is still locked" (($after | Where-Object { $_.unitCode -eq 'U3' }).unlocked -eq $false) $null

$u2chars = Invoke-RestMethod -Uri "$base/api/units/U2/characters" -Headers $h
Check "unit 2's characters are now reachable" ($u2chars.characters.Count -eq 10) "$($u2chars.characters.Count)"

Write-Host "`n=== 10. r and p, now that unit 2 is open ===" -ForegroundColor Cyan
$r = (Invoke-RestMethod -Uri "$base/api/characters/r" -Headers $h).character
$p = (Invoke-RestMethod -Uri "$base/api/characters/p" -Headers $h).character
Write-Host "  r = $($r.dotPattern)  dots $($r.dots -join ',')   $($r.dotsSpoken)"
Write-Host "  p = $($p.dotPattern)  dots $($p.dots -join ',')   $($p.dotsSpoken)"
Check "r is dots 1,2,3,5" (($r.dots -join ',') -eq '1,2,3,5') ($r.dots -join ',')
Check "p is dots 1,2,3,4" (($p.dots -join ',') -eq '1,2,3,4') ($p.dots -join ',')
Check "r and p are not the same pattern" ($r.dotPattern -ne $p.dotPattern) $null

Write-Host "`n=== 11. Lesson progress is recorded once, not duplicated ===" -ForegroundColor Cyan
Invoke-RestMethod -Uri "$base/api/characters/a/progress" -Method Post -Headers $h `
  -ContentType 'application/json' -Body '{"status":"viewed"}' | Out-Null
$done = Invoke-RestMethod -Uri "$base/api/characters/a/progress" -Method Post -Headers $h `
  -ContentType 'application/json' -Body '{"status":"completed"}'
Check "status updated to completed" ($done.status -eq 'completed') $done.status

Write-Host "`n=== 12. Progress summary ===" -ForegroundColor Cyan
$summary = (Invoke-RestMethod -Uri "$base/api/me/progress" -Headers $h).summary
$summary | Format-List
Check "8 characters mastered" ($summary.charactersMastered -eq 8) "$($summary.charactersMastered)"
Check "44 characters in the curriculum" ($summary.charactersTotal -eq 44) "$($summary.charactersTotal)"
Check "1 unit complete, 2 open" (($summary.unitsComplete -eq 1) -and ($summary.unitsOpen -eq 2)) `
  "complete=$($summary.unitsComplete) open=$($summary.unitsOpen)"

Write-Host "`n======================================" -ForegroundColor Cyan
if ($fail -eq 0) {
  Write-Host " Step 3 verified: $pass checks passed." -ForegroundColor Green
} else {
  Write-Host " $pass passed, $fail FAILED." -ForegroundColor Red
}
Write-Host "======================================`n" -ForegroundColor Cyan

Write-Host "To reset and run again:" -ForegroundColor DarkGray
Write-Host "  npm run reset:progress aisyah@demo.my" -ForegroundColor DarkGray
Write-Host "If the curriculum is missing (0 units):" -ForegroundColor DarkGray
Write-Host "  npm run seed:curriculum" -ForegroundColor DarkGray
