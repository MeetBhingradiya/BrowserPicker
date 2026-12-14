#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

#define AppName "Browser Picker"
#define AppPublisher "Meet Bhingradiya"
#define AppURL "https://github.com/MeetBhingradiya/BrowserPicker"
#define AppExeName "BrowserPicker.exe"

[Setup]
AppId={{8D6B2A1E-9C4F-4E7B-B31A-5F2C9E1D4A80}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}/issues
AppUpdatesURL={#AppURL}/releases
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=..\src\icon.ico
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName={#AppName}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
OutputBaseFilename=BrowserPicker-v{#AppVersion}-setup-x64

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\target\release\{#AppExeName}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Parameters: "--config"; IconFilename: "{app}\{#AppExeName}"
Name: "{group}\Uninstall {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Parameters: "--config"; IconFilename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Registry]
; Register Browser Picker as a Windows StartMenuInternet web browser for current user
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\BrowserPicker"; ValueType: string; ValueData: "Browser Picker"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\BrowserPicker\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Browser Picker"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\BrowserPicker\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Multi-Browser Profile & Link Picker"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\BrowserPicker\Capabilities\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "BrowserPickerHTML"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\BrowserPicker\Capabilities\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "BrowserPickerHTML"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\BrowserPicker\DefaultIcon"; ValueType: string; ValueData: """{app}\{#AppExeName}"",0"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\BrowserPicker\shell\open\command"; ValueType: string; ValueData: """{app}\{#AppExeName}"" ""%1"""; Flags: uninsdeletekey

Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "BrowserPicker"; ValueData: "Software\Clients\StartMenuInternet\BrowserPicker\Capabilities"; Flags: uninsdeletevalue

Root: HKCU; Subkey: "Software\Classes\BrowserPickerHTML"; ValueType: string; ValueData: "Browser Picker HTML Document"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\BrowserPickerHTML\shell\open\command"; ValueType: string; ValueData: """{app}\{#AppExeName}"" ""%1"""; Flags: uninsdeletekey

[UninstallDelete]
Type: filesandordirs; Name: "{app}\BrowserPicker.exe.WebView2"

[Run]
Filename: "{app}\{#AppExeName}"; Parameters: "--config"; Description: "{cm:LaunchProgram,{#StringChange(AppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
