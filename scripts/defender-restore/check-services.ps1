$services = @('WinDefend','WdFilter','WdBoot','WdNisSvc','WdNisDrv','Wdf01000','SecurityHealthService','wscsvc','Sense','mpssvc','SgrmBroker')
foreach ($svc in $services) {
  try {
    $path = "SYSTEM\CurrentControlSet\Services\$svc"
    $k = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($path)
    if ($k) {
      $start = $k.GetValue('Start')
      $img = $k.GetValue('ImagePath')
      "{0,-25} Start={1}  Image={2}" -f $svc, $start, $img
      $k.Close()
    } else {
      "{0,-25} KEY MISSING" -f $svc
    }
  } catch {
    "{0,-25} ERROR: {1}" -f $svc, $_.Exception.Message
  }
}
Write-Host ''
Write-Host 'Start: 0=Boot 1=System 2=Auto 3=Manual 4=Disabled'
