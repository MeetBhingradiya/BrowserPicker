# Register BrowserPicker as a Windows Web Browser (HKCU - No Admin Required)

$appPath = "M:\Workspace\BrowserPicker"
$pickerExe = "M:\Workspace\BrowserPicker\BrowserPicker.exe"
$openCommand = "`"$pickerExe`" `"%1`""
$iconPath = "`"$pickerExe`",0"

# 1. StartMenuInternet registration
$regRoot = "HKCU:\Software\Clients\StartMenuInternet\BrowserPicker"
New-Item -Path $regRoot -Force | Out-Null
Set-ItemProperty -Path $regRoot -Name "(Default)" -Value "Browser Picker"

$capPath = "$regRoot\Capabilities"
New-Item -Path $capPath -Force | Out-Null
Set-ItemProperty -Path $capPath -Name "ApplicationName" -Value "Browser Picker"
Set-ItemProperty -Path $capPath -Name "ApplicationDescription" -Value "Sovereign Multi-Browser Profile & Link Router"

$urlAssoc = "$capPath\URLAssociations"
New-Item -Path $urlAssoc -Force | Out-Null
Set-ItemProperty -Path $urlAssoc -Name "http" -Value "BrowserPickerHTML"
Set-ItemProperty -Path $urlAssoc -Name "https" -Value "BrowserPickerHTML"

$iconReg = "$regRoot\DefaultIcon"
New-Item -Path $iconReg -Force | Out-Null
Set-ItemProperty -Path $iconReg -Name "(Default)" -Value $iconPath

$shellCmd = "$regRoot\shell\open\command"
New-Item -Path $shellCmd -Force | Out-Null
Set-ItemProperty -Path $shellCmd -Name "(Default)" -Value $openCommand

# 2. RegisteredApplications
$registeredApps = "HKCU:\Software\RegisteredApplications"
if (!(Test-Path $registeredApps)) { New-Item -Path $registeredApps -Force | Out-Null }
Set-ItemProperty -Path $registeredApps -Name "BrowserPicker" -Value "Software\Clients\StartMenuInternet\BrowserPicker\Capabilities"

# 3. Classes BrowserPickerHTML
$progId = "HKCU:\Software\Classes\BrowserPickerHTML"
New-Item -Path $progId -Force | Out-Null
Set-ItemProperty -Path $progId -Name "(Default)" -Value "Browser Picker HTML Document"

$progCmd = "$progId\shell\open\command"
New-Item -Path $progCmd -Force | Out-Null
Set-ItemProperty -Path $progCmd -Name "(Default)" -Value $openCommand

Write-Host "BrowserPicker successfully registered in Windows Registry as a web browser!"
Write-Host "Now you can set it as default in Windows Settings -> Default Apps -> Web browser."
