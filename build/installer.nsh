# Additions to electron-builder's assisted installer (see electron-builder.yml).
#
# The desktop shortcut is a checkbox on the last page instead of something the
# installer always does. electron-builder is told not to make one
# (createDesktopShortcut: false), which also stops it touching the shortcut on
# update or uninstall - so both are handled here:
#   - made only when the box is ticked, which a silent update never shows;
#   - kept through updates (whatever the friend chose stays chosen);
#   - removed on a real uninstall.
#
# Strings by Windows language id, the form electron-builder itself uses:
# 1033 English, 1036 French.

LangString fcDesktopShortcut 1033 "Create a desktop shortcut"
LangString fcDesktopShortcut 1036 "Créer un raccourci sur le bureau"

!macro customFinishPage
  # Same as electron-builder's own finish page, plus the shortcut checkbox.
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function CreateDesktopShortcut
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  # MUI's "show readme" checkbox is the only second checkbox the finish page
  # has; it is ticked by default and runs this function when left ticked.
  !define MUI_FINISHPAGE_SHOWREADME
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "$(fcDesktopShortcut)"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION "CreateDesktopShortcut"
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnInstall
  # An update runs the old uninstaller too; the shortcut must survive that.
  ${ifNot} ${isUpdated}
    WinShell::UninstShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk"
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${endIf}
!macroend
