# Shows one Windows notification. Reads {title, body, url, tag} as UTF-8 JSON from standard input.
# Needs Windows PowerShell 5.1: newer versions cannot use the Windows notification classes.
$ErrorActionPreference = 'Stop'
try {
  $reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
  $message = $reader.ReadToEnd() | ConvertFrom-Json
  if ($message.url -notmatch '^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?/' -and $message.url -notmatch '^https://') {
    throw 'Unexpected address'
  }

  # A name for the notification centre. Only the current user is affected.
  $app = 'JobSearchOS'
  $key = "HKCU:\Software\Classes\AppUserModelId\$app"
  if (-not (Test-Path $key)) {
    New-Item -Path $key -Force | Out-Null
    New-ItemProperty -Path $key -Name DisplayName -Value 'Job Search OS' -PropertyType String -Force | Out-Null
  }

  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null

  $escape = { param($text) [System.Security.SecurityElement]::Escape([string]$text) }
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml(('<toast activationType="protocol" launch="{0}"><visual><binding template="ToastGeneric"><text>{1}</text><text>{2}</text></binding></visual></toast>' -f (& $escape $message.url), (& $escape $message.title), (& $escape $message.body)))
  $toast = New-Object Windows.UI.Notifications.ToastNotification $xml
  $toast.Tag = [string]$message.tag
  $toast.Group = 'jobhunt'
  $toast.ExpirationTime = [DateTimeOffset]::Now.AddHours(12)

  $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app)
  # Windows cannot tell the setting before the first message of an app.
  $state = 'Enabled'
  try { $state = [string]$notifier.Setting } catch { $state = 'Enabled' }
  if ($state -ne 'Enabled') {
    Write-Output 'OFF'
    exit 2
  }
  $notifier.Show($toast)
  # The message leaves the process in the background.
  Start-Sleep -Milliseconds 500
  Write-Output 'OK'
  exit 0
} catch {
  Write-Output 'FAILED'
  exit 1
}
