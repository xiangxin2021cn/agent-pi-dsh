Unicode true
!ifndef APP_VERSION
  !define APP_VERSION "3.1.0"
!endif
!ifndef APP_ICON
  !define APP_ICON "${NSISDIR}\Contrib\Graphics\Icons\modern-install.ico"
!endif
!ifndef INSTALLER_HEADER
  !define INSTALLER_HEADER "${NSISDIR}\Contrib\Graphics\Header\nsis3-grey.bmp"
!endif
!ifndef PRODUCT_NAME
  !define PRODUCT_NAME "Agent Pi DSH"
!endif
!ifndef PRODUCT_ID
  !define PRODUCT_ID "do.agentpi.dsh"
!endif
!ifndef PRODUCT_EXE
  !define PRODUCT_EXE "agent-pi-DSH"
!endif
!ifndef PRODUCT_ARTIFACT
  !define PRODUCT_ARTIFACT "Agent-Pi-DSH"
!endif
!ifndef INSTALLER_NAME
  !define INSTALLER_NAME "${PRODUCT_ARTIFACT}-${APP_VERSION}-x64.exe"
!endif
!ifndef PRODUCT_USER_DATA
  !define PRODUCT_USER_DATA "agent-pi-dsh-desktop"
!endif
!ifndef PRODUCT_EDITION
  !define PRODUCT_EDITION "mainline"
!endif
!ifndef UNINST_KEY
  !define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AgentPiDSH"
!endif
!define INSTALL_ROOT_RECEIPT ".agent-pi-install-root.ini"
!define INSTALL_ROOT_RECEIPT_SECTION "AgentPiDSH"
Name "${PRODUCT_NAME}"
OutFile "${INSTALLER_NAME}"
InstallDir "$LOCALAPPDATA\Programs\${PRODUCT_NAME}"
InstallDirRegKey HKCU "${UNINST_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompress off
Icon "${APP_ICON}"
UninstallIcon "${APP_ICON}"
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!define MUI_ABORTWARNING
!define MUI_ICON "${APP_ICON}"
!define MUI_UNICON "${APP_ICON}"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "${INSTALLER_HEADER}"
!define MUI_HEADERIMAGE_UNBITMAP "${INSTALLER_HEADER}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${PRODUCT_EXE}.exe"

!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

; Only a dedicated, ordinary directory may become an install root. A valid
; receipt allows subsequent upgrades; the exact default legacy directory is
; accepted once so existing installations can acquire the receipt.
Function ValidateInstallRoot
  GetFullPathName $0 "$INSTDIR"
  StrCmp $0 "" 0 install_root_normalized
  ; NSIS may fail when the selected directory does not yet exist. Normalize
  ; the new path without creating it, then apply the same ownership checks.
  System::Call 'kernel32::GetFullPathNameW(w "$INSTDIR", i ${NSIS_MAX_STRLEN}, w .r0, p 0)i.r1'
  IntCmp $1 0 install_root_invalid
  IntCmp $1 ${NSIS_MAX_STRLEN} install_root_invalid 0 install_root_invalid
  install_root_normalized:
  StrCpy $INSTDIR "$0"
  StrLen $0 "$INSTDIR"
  IntCmp $0 3 install_root_invalid install_root_invalid
  StrCpy $0 "$INSTDIR" 2
  StrCmp $0 "\\" install_root_invalid

  System::Call 'kernel32::GetFileAttributesW(w "$INSTDIR")i.r4'
  StrCpy $1 "$INSTDIR"
  install_root_reparse_loop:
    System::Call 'kernel32::GetFileAttributesW(w r1)i.r2'
    ${If} $2 != -1
      IntOp $3 $2 & 0x400
      ${If} $3 != 0
        Goto install_root_invalid
      ${EndIf}
    ${EndIf}
    ${GetParent} "$1" $0
    StrCmp $0 "" install_root_reparse_done
    StrCmp $0 "$1" install_root_reparse_done
    StrCpy $1 "$0"
    Goto install_root_reparse_loop
  install_root_reparse_done:
  ${If} $4 != -1
    IntOp $3 $4 & 0x10
    ${If} $3 == 0
      Goto install_root_invalid
    ${EndIf}
  ${EndIf}

  IfFileExists "$INSTDIR\${INSTALL_ROOT_RECEIPT}" 0 install_root_unowned
    ReadINIStr $0 "$INSTDIR\${INSTALL_ROOT_RECEIPT}" "${INSTALL_ROOT_RECEIPT_SECTION}" "Schema"
    StrCmp $0 "1" 0 install_root_invalid
    ReadINIStr $0 "$INSTDIR\${INSTALL_ROOT_RECEIPT}" "${INSTALL_ROOT_RECEIPT_SECTION}" "Product"
    StrCmp $0 "${PRODUCT_ID}" 0 install_root_invalid
    ReadINIStr $0 "$INSTDIR\${INSTALL_ROOT_RECEIPT}" "${INSTALL_ROOT_RECEIPT_SECTION}" "InstallLocation"
    StrCmp $0 "$INSTDIR" install_root_ok install_root_invalid

  install_root_unowned:
    ${GetFileName} "$INSTDIR" $0
    StrCmp $0 "${PRODUCT_NAME}" 0 install_root_invalid
    IntCmp $4 -1 install_root_ok
    FindFirst $0 $1 "$INSTDIR\*.*"
    IfErrors install_root_ok
  install_root_entries:
    StrCmp $1 "." install_root_next
    StrCmp $1 ".." install_root_next
    FindClose $0
    Goto install_root_legacy
  install_root_next:
    FindNext $0 $1
    IfErrors install_root_empty install_root_entries
  install_root_empty:
    FindClose $0
    Goto install_root_ok
  install_root_legacy:
    IfFileExists "$INSTDIR\${PRODUCT_EXE}.exe" 0 install_root_invalid
    IfFileExists "$INSTDIR\resources\app.asar" install_root_ok install_root_invalid

  install_root_invalid:
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "无法确认所选目录是 Agent Pi DSH 的专属本地安装目录：$\r$\n$INSTDIR$\r$\n$\r$\n正常升级可直接使用原安装目录，无需更换位置或先卸载。请勿选择磁盘根目录、共享路径、链接目录或存放其他文件的非安装目录。$\r$\n$\r$\nThe selected folder could not be verified as a dedicated local Agent Pi DSH installation. Normal upgrades can use the existing install folder without moving or uninstalling first. Do not select a drive root, network share, reparse-point directory, or an unrelated data folder."
    Abort
  install_root_ok:
FunctionEnd

Function EnsureInstallRootReceipt
  IfFileExists "$INSTDIR\${INSTALL_ROOT_RECEIPT}" install_receipt_ok 0
  StrCpy $9 ""
  ClearErrors
  CreateDirectory "$INSTDIR"
  IfErrors install_receipt_failed 0
  ; Publish the complete receipt atomically on the same volume. An interrupted
  ; temporary write stays outside the still-empty first-install directory.
  ${GetParent} "$INSTDIR" $8
  GetTempFileName $9 "$8"
  IfErrors install_receipt_failed 0
  FileOpen $8 "$9" w
  IfErrors install_receipt_failed 0
  FileWriteUTF16LE /BOM $8 "[${INSTALL_ROOT_RECEIPT_SECTION}]$\r$\nSchema=1$\r$\nProduct=${PRODUCT_ID}$\r$\nInstallLocation=$INSTDIR$\r$\n"
  FileClose $8
  IfErrors install_receipt_failed 0
  Rename "$9" "$INSTDIR\${INSTALL_ROOT_RECEIPT}"
  IfErrors install_receipt_failed 0
  Goto install_receipt_ok
  install_receipt_failed:
    StrCmp $9 "" +2
    Delete "$9"
    SetErrorLevel 6
    MessageBox MB_OK|MB_ICONSTOP "无法写入 Agent Pi DSH 安装收据；为保护该目录，安装已中止。 Failed to write the Agent Pi DSH install receipt; setup stopped to protect this directory."
    Abort
  install_receipt_ok:
FunctionEnd

Function un.ValidateInstallRoot
  GetFullPathName $INSTDIR "$INSTDIR"
  StrLen $0 "$INSTDIR"
  IntCmp $0 3 uninstall_root_invalid uninstall_root_invalid
  StrCpy $0 "$INSTDIR" 2
  StrCmp $0 "\\" uninstall_root_invalid
  System::Call 'kernel32::GetFileAttributesW(w "$INSTDIR")i.r4'
  IntCmp $4 -1 uninstall_root_invalid
  StrCpy $1 "$INSTDIR"
  uninstall_root_reparse_loop:
    System::Call 'kernel32::GetFileAttributesW(w r1)i.r2'
    ${If} $2 != -1
      IntOp $3 $2 & 0x400
      ${If} $3 != 0
        Goto uninstall_root_invalid
      ${EndIf}
    ${EndIf}
    ${GetParent} "$1" $0
    StrCmp $0 "" uninstall_root_reparse_done
    StrCmp $0 "$1" uninstall_root_reparse_done
    StrCpy $1 "$0"
    Goto uninstall_root_reparse_loop
  uninstall_root_reparse_done:
  IntOp $3 $4 & 0x10
  IntCmp $3 0 uninstall_root_invalid
  ReadINIStr $0 "$INSTDIR\${INSTALL_ROOT_RECEIPT}" "${INSTALL_ROOT_RECEIPT_SECTION}" "Schema"
  StrCmp $0 "1" 0 uninstall_root_invalid
  ReadINIStr $0 "$INSTDIR\${INSTALL_ROOT_RECEIPT}" "${INSTALL_ROOT_RECEIPT_SECTION}" "Product"
  StrCmp $0 "${PRODUCT_ID}" 0 uninstall_root_invalid
  ReadINIStr $0 "$INSTDIR\${INSTALL_ROOT_RECEIPT}" "${INSTALL_ROOT_RECEIPT_SECTION}" "InstallLocation"
  StrCmp $0 "$INSTDIR" 0 uninstall_root_invalid
  ReadRegStr $0 HKCU "${UNINST_KEY}" "InstallLocation"
  StrCmp $0 "$INSTDIR" 0 uninstall_root_invalid
  IfFileExists "$INSTDIR\${PRODUCT_EXE}.exe" uninstall_root_ok uninstall_root_invalid
  uninstall_root_invalid:
    SetErrorLevel 5
    MessageBox MB_OK|MB_ICONSTOP "无法确认该目录由 Agent Pi DSH 安装程序独占，卸载已停止且没有删除文件。请在同一目录重新安装后再卸载。$\r$\n$\r$\nThe installer cannot prove ownership of this directory. Uninstall stopped without deleting files. Reinstall to the same directory, then retry."
    Abort
  uninstall_root_ok:
FunctionEnd

; Close the packaged app so 7za can replace resources\app.asar. Do not
; taskkill editors (Cursor can also lock that file); the asar fallback
; below still finishes the payload if only the asar is busy.
Function CloseRunningApp
  nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c tasklist /FI "IMAGENAME eq ${PRODUCT_EXE}.exe" /NH | find /I "${PRODUCT_EXE}.exe"'
  Pop $0
  Pop $1
  ${If} $0 == 0
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "检测到 ${PRODUCT_NAME} 仍在运行（含托盘）。点「确定」将退出后继续安装。$\r$\n$\r$\nAgent Pi DSH is still running (including the tray). OK will close it and continue." IDOK do_kill
    Abort
    do_kill:
      DetailPrint "Closing ${PRODUCT_NAME}..."
      nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM ${PRODUCT_EXE}.exe /T'
      Pop $0
      Sleep 1500
  ${EndIf}
FunctionEnd

; 7za -aoa replaces files but never deletes files removed by a newer package.
; Move this installer-owned plugin out of the overlay path first so an upgrade
; cannot combine two wrapper versions. The previous directory stays available
; until the new runtime passes its receipt and DSH compatibility checks.
Function PrepareUniverCleanup
  ; Use this payload's Node and standalone helper even when an older install
  ; is incomplete. Never run cleanup through the tree being replaced.
  DetailPrint "Preparing safe Office cleanup..."
  nsExec::ExecToLog '"$PLUGINSDIR\7za.exe" e -y -aoa -bd "$PLUGINSDIR\payload.7z" "-o$PLUGINSDIR" "resources\runtime\node\node.exe" "resources\runtime\node\msvcp140.dll" "resources\runtime\node\vcruntime140.dll" "resources\runtime\node\vcruntime140_1.dll" "resources\runtime\product\scripts\installer-remove-univer-tree.mjs" "resources\runtime\product\scripts\installer-stage-runtime.mjs"'
  Pop $0
  StrCmp $0 "0" cleanup_runtime_files cleanup_runtime_failed
  cleanup_runtime_files:
  IfFileExists "$PLUGINSDIR\node.exe" 0 cleanup_runtime_failed
  IfFileExists "$PLUGINSDIR\msvcp140.dll" 0 cleanup_runtime_failed
  IfFileExists "$PLUGINSDIR\vcruntime140.dll" 0 cleanup_runtime_failed
  IfFileExists "$PLUGINSDIR\vcruntime140_1.dll" 0 cleanup_runtime_failed
  IfFileExists "$PLUGINSDIR\installer-remove-univer-tree.mjs" 0 cleanup_runtime_failed
  IfFileExists "$PLUGINSDIR\installer-stage-runtime.mjs" cleanup_runtime_ready cleanup_runtime_failed
  cleanup_runtime_failed:
    SetErrorLevel 9
    MessageBox MB_OK|MB_ICONSTOP "无法从安装包准备安全清理程序，安装尚未修改旧应用。请重新下载安装包后重试。 Failed to prepare safe cleanup from the installer payload. The old application has not been changed. Download the installer again and retry."
    Abort
  cleanup_runtime_ready:
  !ifdef INCLUDE_NATIVE_CAD
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" check --native-cad'
  !else
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" check'
  !endif
  Pop $0
  StrCmp $0 "0" cleanup_paths_ready
  StrCmp $0 "20" cleanup_resume_commit
    SetErrorLevel 9
    MessageBox MB_OK|MB_ICONSTOP "安装目录的运行时路径或事务记录未通过安全检查，旧应用尚未修改。请点「显示详情」查看错误。 Managed runtime paths or transaction records failed the safety check. The old application has not been changed."
    Abort
  cleanup_resume_commit:
  Call CompleteVerifiedRuntime
  cleanup_paths_ready:
FunctionEnd

Function StageManagedRuntime
  DetailPrint "Staging previous installer-owned runtime dependencies..."
  !ifdef INCLUDE_NATIVE_CAD
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" stage --native-cad'
  !else
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" stage'
  !endif
  Pop $0
  StrCmp $0 "0" stage_managed_done
    Call RollbackUniverVendor
    Call RollbackAppAsar
    SetErrorLevel 11
    MessageBox MB_OK|MB_ICONSTOP "无法安全暂存旧运行时依赖，安装已停止；旧目录和事务记录已保留。请完全退出应用后在原目录重试。 Failed to stage the managed runtime dependencies safely. Quit the app and reinstall to the same directory."
    Abort
  stage_managed_done:
FunctionEnd

Function RollbackManagedRuntime
  !ifdef INCLUDE_NATIVE_CAD
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" rollback --native-cad'
  !else
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" rollback'
  !endif
  Pop $0
  StrCmp $0 "0" rollback_managed_done
    Call RollbackAppAsar
    SetErrorLevel 11
    MessageBox MB_OK|MB_ICONSTOP "无法安全恢复旧运行时依赖，安装已停止；备份和事务记录已保留。请完全退出应用后在原目录重试。 Failed to restore managed runtime dependencies safely. Backups were preserved; reinstall to the same directory."
    Abort
  rollback_managed_done:
FunctionEnd

Function CommitManagedRuntime
  DetailPrint "Removing verified previous runtime dependencies..."
  !ifdef INCLUDE_NATIVE_CAD
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" commit --native-cad'
  !else
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" commit'
  !endif
  Pop $0
  StrCmp $0 "0" commit_managed_done
    SetErrorLevel 11
    MessageBox MB_OK|MB_ICONSTOP "新运行时已校验，但旧依赖备份尚未清理完成。安装事务已保留，请完全退出应用后在原目录重试。 The new runtime was verified, but previous dependencies could not be fully cleaned up. Reinstall to the same directory."
    Abort
  commit_managed_done:
FunctionEnd

Function CompleteVerifiedRuntime
  ; The durable committing marker must precede every backup deletion. A retry
  ; resumes this sequence before staging any verified current app or Office.
  Call CommitManagedRuntime
  Call CommitUniverVendor
  IfFileExists "$INSTDIR\resources\app.asar.old" 0 finish_verified_archive_done
  ClearErrors
  Delete "$INSTDIR\resources\app.asar.old"
  IfErrors finish_verified_failed
  finish_verified_archive_done:
  !ifdef INCLUDE_NATIVE_CAD
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" finish --native-cad'
  !else
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-stage-runtime.mjs" "$INSTDIR" finish'
  !endif
  Pop $0
  StrCmp $0 "0" finish_verified_done
  finish_verified_failed:
    SetErrorLevel 11
    MessageBox MB_OK|MB_ICONSTOP "新运行时已校验，但升级备份尚未全部清理。事务已保留，请完全退出应用后在原目录重试。 The verified upgrade still has pending backup cleanup. Quit the app and reinstall to the same directory."
    Abort
  finish_verified_done:
FunctionEnd

Function StageUniverVendor
  ; If a previous attempt stopped after staging, the backup is the last known
  ; good copy. Discard only the partial current directory and keep the backup.
  IfFileExists "$INSTDIR\resources\runtime\product\vendor\.agent-pi-univer-previous\*.*" stage_univer_has_backup 0
  IfFileExists "$INSTDIR\resources\runtime\product\vendor\dsh-univer-office\*.*" stage_univer_current 0
  Goto stage_univer_done
  stage_univer_has_backup:
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-remove-univer-tree.mjs" "$INSTDIR" current'
  Pop $0
  StrCmp $0 "0" stage_univer_done stage_univer_delete_failed
  stage_univer_delete_failed:
    Call RollbackAppAsar
    SetErrorLevel 9
    MessageBox MB_OK|MB_ICONSTOP "无法清理上次安装留下的 dsh-univer-office 临时目录；最后可用备份仍已保留。请完全退出应用后重试。 Failed to clear the partial dsh-univer-office from the previous attempt; the last known-good backup was preserved. Quit the app fully and retry."
    Abort
  stage_univer_current:
  RMDir "$INSTDIR\resources\runtime\product\vendor\.agent-pi-univer-previous"
  ClearErrors
  Rename "$INSTDIR\resources\runtime\product\vendor\dsh-univer-office" "$INSTDIR\resources\runtime\product\vendor\.agent-pi-univer-previous"
  IfErrors 0 stage_univer_done
    Call RollbackAppAsar
    MessageBox MB_OK|MB_ICONSTOP "无法暂存旧版 dsh-univer-office。请确认 Agent Pi DSH 已完全退出后重试。 Failed to stage the previous dsh-univer-office. Quit Agent Pi DSH fully and retry."
    Abort
  stage_univer_done:
FunctionEnd

Function RollbackUniverVendor
  Call RollbackManagedRuntime
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-remove-univer-tree.mjs" "$INSTDIR" current'
  Pop $0
  StrCmp $0 "0" rollback_univer_removed rollback_univer_failed
  rollback_univer_removed:
  IfFileExists "$INSTDIR\resources\runtime\product\vendor\.agent-pi-univer-previous\*.*" 0 rollback_univer_done
  ClearErrors
  Rename "$INSTDIR\resources\runtime\product\vendor\.agent-pi-univer-previous" "$INSTDIR\resources\runtime\product\vendor\dsh-univer-office"
  IfErrors rollback_univer_failed rollback_univer_done
  rollback_univer_failed:
    Call RollbackAppAsar
    SetErrorLevel 9
    MessageBox MB_OK|MB_ICONSTOP "无法安全恢复旧 Office 目录，安装已停止。请完全退出应用后在原目录重试安装。 Failed to safely restore the previous Office directory. Setup stopped. Quit the app fully and reinstall to the same directory."
    Abort
  rollback_univer_done:
FunctionEnd

Function CommitUniverVendor
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "$PLUGINSDIR\installer-remove-univer-tree.mjs" "$INSTDIR" previous'
  Pop $0
  StrCmp $0 "0" commit_univer_done
    SetErrorLevel 9
    MessageBox MB_OK|MB_ICONSTOP "无法安全清理旧 Office 备份，安装尚未完成。请完全退出应用后在原目录重试安装。 Failed to safely remove the previous Office backup. Setup is incomplete. Quit the app fully and reinstall to the same directory."
    Abort
  commit_univer_done:
FunctionEnd

Function StageAppAsar
  ; A prior interrupted attempt may already have preserved the last known-good
  ; archive. Keep it and discard only the unverified current archive.
  IfFileExists "$INSTDIR\resources\app.asar.old" stage_asar_has_backup 0
  IfFileExists "$INSTDIR\resources\app.asar" stage_asar_current 0
  Goto stage_asar_done
  stage_asar_has_backup:
  IfFileExists "$INSTDIR\resources\app.asar" 0 stage_asar_done
  ClearErrors
  Delete "$INSTDIR\resources\app.asar"
  IfErrors stage_asar_delete_failed 0
  Goto stage_asar_done
  stage_asar_delete_failed:
    MessageBox MB_OK|MB_ICONSTOP "无法清理上次安装留下的 resources\app.asar；最后可用备份仍已保留。请完全退出应用后重试。 Failed to clear the unverified resources\app.asar from the previous attempt; the last known-good backup was preserved. Quit the app fully and retry."
    Abort
  stage_asar_current:
  ClearErrors
  Rename "$INSTDIR\resources\app.asar" "$INSTDIR\resources\app.asar.old"
  IfErrors 0 stage_asar_done
    MessageBox MB_OK|MB_ICONSTOP "无法暂存旧版 resources\app.asar。请确认 Agent Pi DSH 已完全退出后重试。 Failed to stage the previous resources\app.asar. Quit Agent Pi DSH fully and retry."
    Abort
  stage_asar_done:
FunctionEnd

Function RollbackAppAsar
  IfFileExists "$INSTDIR\resources\app.asar.old" rollback_asar_previous 0
  Delete "$INSTDIR\resources\app.asar"
  Goto rollback_asar_done
  rollback_asar_previous:
  Delete "$INSTDIR\resources\app.asar"
  Rename "$INSTDIR\resources\app.asar.old" "$INSTDIR\resources\app.asar"
  rollback_asar_done:
FunctionEnd

Function un.CloseRunningApp
  nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c tasklist /FI "IMAGENAME eq ${PRODUCT_EXE}.exe" /NH | find /I "${PRODUCT_EXE}.exe"'
  Pop $0
  Pop $1
  ${If} $0 == 0
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "检测到 ${PRODUCT_NAME} 仍在运行（含托盘）。点「确定」将退出后继续卸载。 Agent Pi DSH is still running (including the tray). OK will close it and continue uninstalling." IDOK un_do_kill
    Abort
    un_do_kill:
      DetailPrint "Closing ${PRODUCT_NAME}..."
      nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM ${PRODUCT_EXE}.exe /T'
      Pop $0
      Sleep 1500
  ${EndIf}
FunctionEnd

Section "Install"
  Call ValidateInstallRoot
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "7za.exe"
  File "payload.7z"
  Call CloseRunningApp
  Call PrepareUniverCleanup
  Call EnsureInstallRootReceipt
  Call StageAppAsar
  Call StageUniverVendor
  Call StageManagedRuntime
  SetOutPath "$INSTDIR"
  DetailPrint "Extracting Agent Pi DSH..."
  StrCpy $6 "压缩包解压失败 / Archive extraction failed."
  nsExec::ExecToStack '"$PLUGINSDIR\7za.exe" x -y -aoa -bd -bso0 -bsp0 -bse1 "$PLUGINSDIR\payload.7z" "-o$INSTDIR"'
  Pop $0
  Pop $8
  ${If} $0 != 0
    DetailPrint "7-Zip extraction result: $0. $8"
    DetailPrint "Retrying extract..."
    Sleep 1000
    nsExec::ExecToStack '"$PLUGINSDIR\7za.exe" x -y -aoa -bd -bso0 -bsp0 -bse1 "$PLUGINSDIR\payload.7z" "-o$INSTDIR"'
    Pop $0
    Pop $8
  ${EndIf}
  ${If} $0 != 0
    Goto extract_fail
  ${EndIf}

  ; Always commit app.asar separately. A bulk 7za extraction can report
  ; success while antivirus or a stale Electron handle skips this one file.
  DetailPrint "Installing app.asar transactionally..."
  Delete "$PLUGINSDIR\app.asar"
  nsExec::ExecToLog '"$PLUGINSDIR\7za.exe" e -y -aoa -bd "$PLUGINSDIR\payload.7z" "-o$PLUGINSDIR" "resources\app.asar"'
  Pop $1
  ${If} $1 != 0
    DetailPrint "Separate app.asar extraction result: $1"
  ${EndIf}
  ClearErrors
  Delete "$INSTDIR\resources\app.asar"
  IfFileExists "$PLUGINSDIR\app.asar" 0 asar_restore
    Rename "$PLUGINSDIR\app.asar" "$INSTDIR\resources\app.asar"
  IfFileExists "$INSTDIR\resources\app.asar" asar_ok asar_restore

  asar_restore:
    Call RollbackUniverVendor
    Call RollbackAppAsar
  asar_fail:
    SetErrorLevel 2
    MessageBox MB_OK|MB_ICONSTOP "resources\app.asar 安装失败；已尝试恢复旧应用入口和 Office，但不保证整套运行时已恢复。请完全退出应用及占用安装目录的编辑器，在原目录重试安装。$\r$\n$\r$\nFailed to install resources\app.asar. Restoration of the previous archive and Office was attempted; the entire runtime is not rolled back. Quit the app and editors locking the install folder, then reinstall to the same directory."
    Abort

  asar_ok:
  StrCpy $6 "缺少必需文件 / Missing file: ${PRODUCT_EXE}.exe"
  IfFileExists "$INSTDIR\${PRODUCT_EXE}.exe" 0 extract_fail
  StrCpy $6 "缺少必需文件 / Missing file: resources\runtime\node\node.exe"
  IfFileExists "$INSTDIR\resources\runtime\node\node.exe" 0 extract_fail
  StrCpy $6 "缺少必需文件 / Missing file: resources\runtime\node\msvcp140.dll"
  IfFileExists "$INSTDIR\resources\runtime\node\msvcp140.dll" 0 extract_fail
  StrCpy $6 "缺少必需文件 / Missing file: resources\runtime\node\vcruntime140.dll"
  IfFileExists "$INSTDIR\resources\runtime\node\vcruntime140.dll" 0 extract_fail
  StrCpy $6 "缺少必需文件 / Missing file: resources\runtime\node\vcruntime140_1.dll"
  IfFileExists "$INSTDIR\resources\runtime\node\vcruntime140_1.dll" 0 extract_fail
  StrCpy $6 "缺少必需文件 / Missing file: resources\runtime\deepseek-harness\apps\cli\lib\bin.js"
  IfFileExists "$INSTDIR\resources\runtime\deepseek-harness\apps\cli\lib\bin.js" 0 extract_fail
  StrCpy $6 "缺少必需文件 / Missing file: resources\runtime\product\scripts\repair-dsh-links.mjs"
  IfFileExists "$INSTDIR\resources\runtime\product\scripts\repair-dsh-links.mjs" 0 extract_fail
  StrCpy $6 "缺少必需文件 / Missing file: resources\runtime\product\scripts\installer-univer-lifecycle.mjs"
  IfFileExists "$INSTDIR\resources\runtime\product\scripts\installer-univer-lifecycle.mjs" 0 extract_fail
  Goto extract_ok

  extract_fail:
    DetailPrint "Extraction check failed ($0): $6 $8"
    Push $0
    Push $6
    Push $8
    Call RollbackUniverVendor
    Call RollbackAppAsar
    Pop $8
    Pop $6
    Pop $7
    StrCpy $8 "$8" 384
    SetErrorLevel 3
    MessageBox MB_OK|MB_ICONSTOP "安装文件检查未通过。$\r$\n7-Zip 退出结果：$7$\r$\n$6$\r$\n$8$\r$\n$\r$\n请点「显示详情」保留错误信息，并完全退出应用后重试。$\r$\n$\r$\nApplication file verification failed (7-Zip: $7). See Show details."
    Abort

  extract_ok:
  DetailPrint "Repairing DeepSeek Harness plugin links..."
  SetOutPath "$INSTDIR\resources\runtime"
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "product\scripts\repair-dsh-links.mjs" repair "deepseek-harness" --required'
  Pop $0
  StrCmp $0 "0" repair_ok
    Call RollbackUniverVendor
    Call RollbackAppAsar
    SetErrorLevel 7
    MessageBox MB_OK|MB_ICONSTOP "Failed to repair plugin links ($0)."
    Abort
  repair_ok:
  DetailPrint "Verifying dsh-univer-office install boundary..."
  !ifdef INCLUDE_LICENSED_UNIVER
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "product\scripts\installer-univer-lifecycle.mjs" verify-product "product" --required'
  !else
  nsExec::ExecToLog '"$PLUGINSDIR\node.exe" "product\scripts\installer-univer-lifecycle.mjs" verify-product "product"'
  !endif
  Pop $0
  StrCmp $0 "0" univer_verify_ok
    Call RollbackUniverVendor
    Call RollbackAppAsar
    SetErrorLevel 8
    MessageBox MB_OK|MB_ICONSTOP "dsh-univer-office 校验失败。已尝试恢复旧 Office 和应用入口，但不保证整套运行时已恢复。请点「显示详情」查看具体错误，并在原目录重试安装。$\r$\n$\r$\ndsh-univer-office verification failed. Restoration of the previous Office and app archive was attempted; the entire runtime is not rolled back. See Show details for the error and reinstall to the same directory."
    Abort
  univer_verify_ok:
  ; Keep both Office and dependency backups until every installed gate passes.
  DetailPrint "Verifying installed DeepSeek Harness build receipt..."
  ; Keep this command below NSIS's string limit for long install directories.
  SetOutPath "$INSTDIR\resources\runtime"
  StrCpy $6 "DSH build receipt"
  nsExec::ExecToStack '"$PLUGINSDIR\node.exe" "product\scripts\dsh-build-receipt.mjs" verify-installed --dsh "deepseek-harness" --product "product" --receipt "deepseek-harness\DSH-BUILD-RECEIPT.json"'
  Pop $0
  Pop $1
  StrCmp $0 "0" installed_receipt_verified
  Goto installed_runtime_failed
  installed_receipt_verified:
  !if "${PRODUCT_EDITION}" == "mainline"
    DetailPrint "Checking installed workspace interfaces..."
    StrCpy $6 "Workspace Typert"
    nsExec::ExecToStack '"$PLUGINSDIR\node.exe" "product\scripts\verify-dsh-runtime.mjs" "deepseek-harness" "product" --workspace-typert'
    Pop $0
    Pop $1
    StrCmp $0 "0" installed_native_checks
    Goto installed_runtime_failed
  !else
    Goto installed_native_checks
  !endif
  installed_native_checks:
  !ifdef INCLUDE_NATIVE_CAD
    DetailPrint "Verifying installed native CAD and BIM runtimes..."
    StrCpy $6 "Native CAD runtime"
    nsExec::ExecToStack '"$PLUGINSDIR\node.exe" "product\scripts\cad-native-candidate.mjs" verify --product "product"'
    Pop $0
    Pop $1
    StrCmp $0 "0" installed_native_cad_verified
    Goto installed_runtime_failed
    installed_native_cad_verified:
    StrCpy $6 "Packaged BIM runtime"
    nsExec::ExecToStack '"$PLUGINSDIR\node.exe" "product\scripts\verify-bim-runtime.mjs" --product "product"'
    Pop $0
    Pop $1
    StrCmp $0 "0" installed_runtime_verified
    Goto installed_runtime_failed
  !else
    Goto installed_runtime_verified
  !endif
  installed_runtime_failed:
    DetailPrint "$6 failed ($0): $1"
    StrCpy $7 "$0"
    StrCpy $9 ""
    ClearErrors
    GetTempFileName $9 "$TEMP"
    IfErrors installed_runtime_log_failed
    FileOpen $8 "$9" w
    IfErrors installed_runtime_log_failed
    FileWriteUTF16LE /BOM $8 "${PRODUCT_NAME} ${APP_VERSION}$\r$\n$6 ($7)$\r$\n$1$\r$\n"
    FileClose $8
    Goto installed_runtime_rollback
  installed_runtime_log_failed:
    StrCpy $9 "（未能写入，请查看显示详情 / See Show details）"
  installed_runtime_rollback:
    Call RollbackUniverVendor
    Call RollbackAppAsar
    SetErrorLevel 10
    MessageBox MB_OK|MB_ICONSTOP "DSH 运行时校验失败，安装尚未完成。请保留下面的诊断文件；暂勿启动此安装。$\r$\nDeepSeek Harness verification failed. Setup is incomplete.$\r$\n$6 ($7)$\r$\n$9"
    Abort
  installed_runtime_verified:
  SetOutPath "$INSTDIR"
  Call CompleteVerifiedRuntime
  CreateShortCut "$DESKTOP\${PRODUCT_NAME}.lnk" "$INSTDIR\${PRODUCT_EXE}.exe"
  CreateDirectory "$SMPROGRAMS\${PRODUCT_NAME}"
  CreateShortCut "$SMPROGRAMS\${PRODUCT_NAME}\${PRODUCT_NAME}.lnk" "$INSTDIR\${PRODUCT_EXE}.exe"
  CreateShortCut "$SMPROGRAMS\${PRODUCT_NAME}\Uninstall.lnk" "$INSTDIR\Uninstall.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${PRODUCT_EXE}.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Agent Pi DSH"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" 1900000
SectionEnd

Section "Uninstall"
  Call un.ValidateInstallRoot
  Call un.CloseRunningApp
  DetailPrint "Detaching installer-owned dsh-univer-office profile link..."
  IfFileExists "$INSTDIR\resources\runtime\node\node.exe" 0 uninstall_helper_missing
  IfFileExists "$INSTDIR\resources\runtime\product\scripts\installer-univer-lifecycle.mjs" 0 uninstall_helper_missing
  nsExec::ExecToLog '"$INSTDIR\resources\runtime\node\node.exe" "$INSTDIR\resources\runtime\product\scripts\installer-univer-lifecycle.mjs" detach-profile "$APPDATA\${PRODUCT_USER_DATA}\dsh-home\profiles\tender" "$INSTDIR\resources\runtime\product"'
  Pop $0
  IntCmp $0 0 uninstall_detach_ok
  Goto uninstall_detach_failed
  uninstall_detach_ok:
  DetailPrint "Removing DeepSeek Harness plugin links..."
  IfFileExists "$INSTDIR\resources\runtime\product\scripts\repair-dsh-links.mjs" 0 uninstall_helper_missing
  nsExec::ExecToLog '"$INSTDIR\resources\runtime\node\node.exe" "$INSTDIR\resources\runtime\product\scripts\repair-dsh-links.mjs" strip "$INSTDIR"'
  Pop $0
  IntCmp $0 0 uninstall_strip_ok
  Goto uninstall_strip_failed
  uninstall_strip_ok:
  Goto uninstall_helpers_ok
  uninstall_helper_missing:
    SetErrorLevel 6
    MessageBox MB_OK|MB_ICONSTOP "卸载所需的 Agent Pi DSH 运行时或清理程序缺失。为避免留下损坏配置或误删文件，卸载已停止；请先在同一目录重新安装。 The required runtime or cleanup helper is missing. Uninstall stopped to avoid corrupting configuration or deleting unrelated files; reinstall to the same directory first."
    Abort
  uninstall_detach_failed:
    SetErrorLevel 7
    MessageBox MB_OK|MB_ICONSTOP "无法安全解除 dsh-univer-office 配置 ($0)。程序和卸载记录均已保留；请修复配置或在同一目录重新安装后重试。 Failed to detach dsh-univer-office safely ($0). The program and uninstall entry were preserved; repair the configuration or reinstall to the same directory, then retry."
    Abort
  uninstall_strip_failed:
    SetErrorLevel 8
    MessageBox MB_OK|MB_ICONSTOP "无法安全清理 DeepSeek Harness 插件链接 ($0)。程序和卸载记录均已保留；请在同一目录重新安装后重试。 Failed to clean DeepSeek Harness plugin links safely ($0). The program and uninstall entry were preserved; reinstall to the same directory, then retry."
    Abort
  uninstall_helpers_ok:
  SetOutPath $TEMP
  RMDir /r "$INSTDIR"
  IfFileExists "$INSTDIR\*.*" 0 uninstall_delete_ok
    Sleep 1000
    RMDir /r "$INSTDIR"
  IfFileExists "$INSTDIR\*.*" uninstall_delete_fail uninstall_delete_ok
  uninstall_delete_fail:
    SetErrorLevel 4
    MessageBox MB_OK|MB_ICONSTOP "未能完全删除 Agent Pi DSH 安装目录。卸载记录已保留；部分安装收据或程序文件可能已经删除，请先在原目录重新安装，再重试卸载。 The install directory could not be removed completely. The uninstall entry was kept, but receipt or program files may already be gone; reinstall to the same directory before retrying uninstall."
    Abort
  uninstall_delete_ok:
  Delete "$DESKTOP\${PRODUCT_NAME}.lnk"
  !if "${PRODUCT_EDITION}" == "mainline"
    Delete "$DESKTOP\Agent Pi 3.0.lnk"
  !endif
  RMDir /r "$SMPROGRAMS\${PRODUCT_NAME}"
  DeleteRegKey HKCU "${UNINST_KEY}"
  !if "${PRODUCT_EDITION}" == "mainline"
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AgentPi30"
  !endif
SectionEnd
