//! Signed auto-updater powered by Tauri v2 + GitHub Releases (`latest.json`).
//! Checks silently in the background on startup and lets the user update & restart with 1 click.

use serde::Serialize;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::UpdaterExt;

use crate::combat::ingame_window;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    /// "idle" | "checking" | "available" | "downloading" | "installing" | "up_to_date" | "error"
    pub state: String,
    pub current_version: String,
    pub available_version: Option<String>,
    pub notes: Option<String>,
    pub progress: Option<u8>,
    pub error: Option<String>,
}

pub struct UpdaterState {
    status: Mutex<UpdateStatus>,
}

impl UpdaterState {
    pub fn new(current_version: String) -> Self {
        Self {
            status: Mutex::new(UpdateStatus {
                state: "idle".to_string(),
                current_version,
                available_version: None,
                notes: None,
                progress: None,
                error: None,
            }),
        }
    }

    pub fn snapshot(&self) -> UpdateStatus {
        self.status
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn set_and_emit(&self, app: &AppHandle, next: UpdateStatus) {
        *self.status.lock().unwrap_or_else(PoisonError::into_inner) = next.clone();
        let _ = app.emit("updater:status", next);
    }
}

pub fn spawn_startup_check(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(4)).await;
        let _ = perform_check(&app, false).await;
    });
}

pub async fn perform_check(app: &AppHandle, manual: bool) -> UpdateStatus {
    let state = app.state::<UpdaterState>();
    let current = app.package_info().version.to_string();

    if cfg!(debug_assertions) {
        let status = UpdateStatus {
            state: "up_to_date".to_string(),
            current_version: current,
            available_version: None,
            notes: None,
            progress: None,
            error: None,
        };
        if manual {
            state.set_and_emit(app, status.clone());
        }
        return status;
    }

    state.set_and_emit(
        app,
        UpdateStatus {
            state: "checking".to_string(),
            current_version: current.clone(),
            available_version: None,
            notes: None,
            progress: None,
            error: None,
        },
    );

    let updater = match app.updater() {
        Ok(u) => u,
        Err(err) => {
            let status = UpdateStatus {
                state: if manual { "error" } else { "idle" }.to_string(),
                current_version: current,
                available_version: None,
                notes: None,
                progress: None,
                error: manual.then(|| format!("Actualizador no disponible: {err}")),
            };
            state.set_and_emit(app, status.clone());
            return status;
        }
    };

    match updater.check().await {
        Ok(Some(update)) => {
            let status = UpdateStatus {
                state: "available".to_string(),
                current_version: current,
                available_version: Some(update.version.clone()),
                notes: update.body.clone(),
                progress: None,
                error: None,
            };
            state.set_and_emit(app, status.clone());
            status
        }
        Ok(None) => {
            let status = UpdateStatus {
                state: if manual { "up_to_date" } else { "idle" }.to_string(),
                current_version: current,
                available_version: None,
                notes: None,
                progress: None,
                error: None,
            };
            state.set_and_emit(app, status.clone());
            status
        }
        Err(err) => {
            let status = UpdateStatus {
                state: if manual { "error" } else { "idle" }.to_string(),
                current_version: current,
                available_version: None,
                notes: None,
                progress: None,
                error: manual.then(|| format!("No se pudo comprobar actualizaciones: {err}")),
            };
            state.set_and_emit(app, status.clone());
            status
        }
    }
}

#[tauri::command]
pub async fn updater_get_status(state: State<'_, UpdaterState>) -> Result<UpdateStatus, String> {
    Ok(state.snapshot())
}

#[tauri::command]
pub async fn updater_check(app: AppHandle) -> Result<UpdateStatus, String> {
    Ok(perform_check(&app, true).await)
}

#[tauri::command]
pub async fn updater_install_and_restart(app: AppHandle) -> Result<(), String> {
    let state = app.state::<UpdaterState>();
    let current = app.package_info().version.to_string();

    let updater = app
        .updater()
        .map_err(|e| format!("No se pudo iniciar el actualizador: {e}"))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("No se pudo verificar la actualización: {e}"))?
    else {
        state.set_and_emit(
            &app,
            UpdateStatus {
                state: "up_to_date".to_string(),
                current_version: current,
                available_version: None,
                notes: None,
                progress: None,
                error: None,
            },
        );
        return Ok(());
    };

    let version = update.version.clone();
    let notes = update.body.clone();
    let app_prog = app.clone();
    let mut downloaded: usize = 0;

    state.set_and_emit(
        &app,
        UpdateStatus {
            state: "downloading".to_string(),
            current_version: current.clone(),
            available_version: Some(version.clone()),
            notes: notes.clone(),
            progress: Some(0),
            error: None,
        },
    );

    let res = update
        .download_and_install(
            |chunk, total| {
                downloaded = downloaded.saturating_add(chunk);
                let pct = total
                    .filter(|&t| t > 0)
                    .map(|t| ((downloaded as f64 / t as f64) * 100.0).clamp(0.0, 100.0) as u8);
                let st = app_prog.state::<UpdaterState>();
                st.set_and_emit(
                    &app_prog,
                    UpdateStatus {
                        state: "downloading".to_string(),
                        current_version: current.clone(),
                        available_version: Some(version.clone()),
                        notes: notes.clone(),
                        progress: pct,
                        error: None,
                    },
                );
            },
            || {
                let st = app_prog.state::<UpdaterState>();
                st.set_and_emit(
                    &app_prog,
                    UpdateStatus {
                        state: "installing".to_string(),
                        current_version: current.clone(),
                        available_version: Some(version.clone()),
                        notes: notes.clone(),
                        progress: Some(100),
                        error: None,
                    },
                );
            },
        )
        .await;

    if let Err(err) = res {
        state.set_and_emit(
            &app,
            UpdateStatus {
                state: "error".to_string(),
                current_version: current,
                available_version: Some(version),
                notes,
                progress: None,
                error: Some(format!("Error al instalar actualización: {err}")),
            },
        );
        return Err(format!("Error al instalar actualización: {err}"));
    }

    ingame_window::close(&app);
    app.restart();
}
