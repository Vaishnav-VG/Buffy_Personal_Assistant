# Right-click → Run with PowerShell. Puts a bear-icon "Buffy" shortcut on your Desktop.
$s = (New-Object -ComObject WScript.Shell).CreateShortcut("$([Environment]::GetFolderPath('Desktop'))\Buffy.lnk")
$s.TargetPath = "$PSScriptRoot\start-buffy.bat"; $s.WorkingDirectory = $PSScriptRoot
$s.IconLocation = "$PSScriptRoot\icons\buffy.ico"; $s.WindowStyle = 7; $s.Save()
Write-Host "Buffy shortcut created on your Desktop."
