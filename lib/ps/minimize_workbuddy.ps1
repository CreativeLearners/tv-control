# Wait for WorkBuddy main window and minimize it without stealing focus.
param([int]$WaitSeconds = 90)

$code = @'
using System;
using System.Runtime.InteropServices;
public class WbMin {
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
}
'@
Add-Type -TypeDefinition $code -ErrorAction Stop

$deadline = (Get-Date).AddSeconds($WaitSeconds)
$done = $false
while ((Get-Date) -lt $deadline) {
    $p = Get-Process 'WorkBuddy-app' -ErrorAction SilentlyContinue |
         Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -match 'WorkBuddy' } |
         Select-Object -First 1
    if ($p) {
        $h = [IntPtr]$p.MainWindowHandle
        if ([WbMin]::IsWindowVisible($h) -and -not [WbMin]::IsIconic($h)) {
            [void][WbMin]::ShowWindow($h, 6)
            Write-Output "MINIMIZED pid=$($p.Id) hwnd=$h"
        } else {
            Write-Output "ALREADY_MINIMIZED pid=$($p.Id) hwnd=$h"
        }
        $done = $true
        break
    }
    Start-Sleep -Milliseconds 100
}
if (-not $done) { Write-Output 'NO_WINDOW_FOUND' }
