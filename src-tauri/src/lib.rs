pub mod commands;
pub mod database;
pub mod domain;

use std::path::Path;
use std::sync::Mutex;

use tauri::Manager;

use crate::commands::DatabaseState;
use crate::database::{Database, DB_FILE_NAME};

pub fn open_database_state(path: &Path) -> DatabaseState {
    let path_string = path.display().to_string();
    match Database::open(path) {
        Ok(db) => DatabaseState::ready(path_string, db),
        Err(err) => DatabaseState::failed(path_string, err.to_string()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let state = match app.path().app_data_dir() {
                Ok(dir) => open_database_state(&dir.join(DB_FILE_NAME)),
                Err(err) => DatabaseState::failed(
                    String::new(),
                    format!("cannot resolve app data directory: {err}"),
                ),
            };
            app.manage(Mutex::new(state));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::database_status,
            commands::create_person,
            commands::update_person,
            commands::delete_person,
            commands::get_person,
            commands::list_persons,
            commands::create_place,
            commands::update_place,
            commands::delete_place,
            commands::get_place,
            commands::list_places,
            commands::create_union,
            commands::update_union,
            commands::delete_union,
            commands::get_union,
            commands::list_unions,
            commands::add_union_member,
            commands::remove_union_member,
            commands::list_union_members,
            commands::add_parent_link,
            commands::remove_parent_link,
            commands::list_parent_links,
            commands::create_event,
            commands::update_event,
            commands::delete_event,
            commands::get_event,
            commands::list_events,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_database_state_ready_and_failed() {
        let dir = std::env::temp_dir().join(format!("familytree-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join(DB_FILE_NAME);
        match open_database_state(&path) {
            DatabaseState::Ready { path: reported, .. } => {
                assert_eq!(reported, path.display().to_string());
            }
            _ => panic!("expected ready state"),
        }
        std::fs::remove_dir_all(&dir).unwrap();

        // A directory at the database path makes opening the file impossible.
        let blocked = std::env::temp_dir().join(format!("familytree-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(blocked.join(DB_FILE_NAME)).unwrap();
        let blocked_path = blocked.join(DB_FILE_NAME);
        match open_database_state(&blocked_path) {
            DatabaseState::Failed { path: reported, message } => {
                assert_eq!(reported, blocked_path.display().to_string());
                assert!(!message.is_empty());
            }
            _ => panic!("expected failed state"),
        }
        std::fs::remove_dir_all(&blocked).unwrap();
    }
}
