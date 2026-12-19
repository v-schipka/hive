; Asks during the installation whether Hive should start with Windows.
; The answer is written to a small file that Hive reads on its first start (it then registers or skips autostart).
!macro customInstall
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION "Start Hive with Windows?$\r$\n$\r$\nHive can start every time you sign in, so your entries and break reminders are always there." IDYES hiveYes IDNO hiveNo
    hiveYes:
      StrCpy $0 "yes"
      Goto hiveWrite
    hiveNo:
      StrCpy $0 "no"
    hiveWrite:
      CreateDirectory "$APPDATA\Hive"
      FileOpen $1 "$APPDATA\Hive\install-choice.txt" w
      FileWrite $1 "$0"
      FileClose $1
  ${EndIf}
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Hive"
!macroend
