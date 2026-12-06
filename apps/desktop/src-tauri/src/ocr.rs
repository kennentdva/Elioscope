#[tauri::command]
pub async fn review_market_window() -> Result<Vec<String>, String> {
    use std::{os::windows::process::CommandExt, process::Command, time::Duration};
    let system = std::env::var_os("SystemRoot").ok_or("Windows no está disponible.")?;
    let executable =
        std::path::PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let script = concat!(
        include_str!("market-ocr.ps1"),
        "\ntry { $image = Get-MarketBitmap; try { Read-MarketBitmap $image } finally { $image.Dispose() } } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }"
    );
    let mut command = Command::new(executable);
    command
        .creation_flags(0x08000000)
        .args(["-NoProfile", "-NonInteractive", "-Command", script]);
    let output = tokio::time::timeout(
        Duration::from_secs(25),
        tokio::process::Command::from(command)
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| "La captura tardó demasiado. Revisa la ventana y vuelve a intentarlo.")?
    .map_err(|_| "No se pudo iniciar el lector de Windows.")?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr)
            .trim()
            .chars()
            .take(400)
            .collect());
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter(|line| !line.trim().is_empty())
        .take(400)
        .map(str::to_owned)
        .collect())
}
