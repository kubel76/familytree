use std::sync::Mutex;

use serde::Serialize;
use tauri::State;

use crate::database::Database;
use crate::domain::{
    DatabaseError, Event, NewEvent, NewPerson, NewPlace, NewUnion, ParentLink, Person, Place,
    Result as DbResult, Union, UnionMember,
};

pub enum DatabaseState {
    Ready { path: String, db: Database },
    Failed { path: String, message: String },
}

impl DatabaseState {
    pub fn ready(path: String, db: Database) -> Self {
        DatabaseState::Ready { path, db }
    }

    pub fn failed(path: String, message: String) -> Self {
        DatabaseState::Failed { path, message }
    }
}

#[derive(Debug, Serialize)]
pub struct CommandError {
    pub code: String,
    pub message: String,
}

impl CommandError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        CommandError {
            code: code.into(),
            message: message.into(),
        }
    }
}

impl From<DatabaseError> for CommandError {
    fn from(err: DatabaseError) -> Self {
        match &err {
            DatabaseError::Domain(domain) => {
                CommandError::new(domain.code, domain.message.clone())
            }
            _ => CommandError::new("internal", err.to_string()),
        }
    }
}

fn with_db<T>(
    state: &Mutex<DatabaseState>,
    action: impl FnOnce(&mut Database) -> DbResult<T>,
) -> Result<T, CommandError> {
    let mut guard = state
        .lock()
        .map_err(|_| CommandError::new("internal", "database lock is poisoned"))?;
    match &mut *guard {
        DatabaseState::Ready { db, .. } => action(db).map_err(CommandError::from),
        DatabaseState::Failed { path, message } => Err(CommandError::new(
            "database-open-failed",
            format!("{message} ({path})"),
        )),
    }
}

#[derive(Debug, Serialize)]
pub struct DatabaseInfo {
    pub path: String,
}

#[tauri::command]
pub fn database_status(state: State<'_, Mutex<DatabaseState>>) -> Result<DatabaseInfo, CommandError> {
    let guard = state
        .lock()
        .map_err(|_| CommandError::new("internal", "database lock is poisoned"))?;
    match &*guard {
        DatabaseState::Ready { path, .. } => Ok(DatabaseInfo { path: path.clone() }),
        DatabaseState::Failed { path, message } => Err(CommandError::new(
            "database-open-failed",
            format!("{message} ({path})"),
        )),
    }
}

#[tauri::command]
pub fn create_person(
    state: State<'_, Mutex<DatabaseState>>,
    input: NewPerson,
) -> Result<Person, CommandError> {
    with_db(&state, |db| db.create_person(input))
}

#[tauri::command]
pub fn update_person(
    state: State<'_, Mutex<DatabaseState>>,
    person: Person,
) -> Result<Person, CommandError> {
    with_db(&state, |db| db.update_person(person))
}

#[tauri::command]
pub fn delete_person(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<(), CommandError> {
    with_db(&state, |db| db.delete_person(&id))
}

#[tauri::command]
pub fn get_person(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<Option<Person>, CommandError> {
    with_db(&state, |db| db.get_person(&id))
}

#[tauri::command]
pub fn list_persons(state: State<'_, Mutex<DatabaseState>>) -> Result<Vec<Person>, CommandError> {
    with_db(&state, |db| db.list_persons())
}

#[tauri::command]
pub fn create_place(
    state: State<'_, Mutex<DatabaseState>>,
    input: NewPlace,
) -> Result<Place, CommandError> {
    with_db(&state, |db| db.create_place(input))
}

#[tauri::command]
pub fn update_place(
    state: State<'_, Mutex<DatabaseState>>,
    place: Place,
) -> Result<Place, CommandError> {
    with_db(&state, |db| db.update_place(place))
}

#[tauri::command]
pub fn delete_place(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<(), CommandError> {
    with_db(&state, |db| db.delete_place(&id))
}

#[tauri::command]
pub fn get_place(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<Option<Place>, CommandError> {
    with_db(&state, |db| db.get_place(&id))
}

#[tauri::command]
pub fn list_places(state: State<'_, Mutex<DatabaseState>>) -> Result<Vec<Place>, CommandError> {
    with_db(&state, |db| db.list_places())
}

#[tauri::command]
pub fn create_union(
    state: State<'_, Mutex<DatabaseState>>,
    input: NewUnion,
) -> Result<Union, CommandError> {
    with_db(&state, |db| db.create_union(input))
}

#[tauri::command]
pub fn update_union(
    state: State<'_, Mutex<DatabaseState>>,
    r#union: Union,
) -> Result<Union, CommandError> {
    with_db(&state, |db| db.update_union(r#union))
}

#[tauri::command]
pub fn delete_union(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<(), CommandError> {
    with_db(&state, |db| db.delete_union(&id))
}

#[tauri::command]
pub fn get_union(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<Option<Union>, CommandError> {
    with_db(&state, |db| db.get_union(&id))
}

#[tauri::command]
pub fn list_unions(state: State<'_, Mutex<DatabaseState>>) -> Result<Vec<Union>, CommandError> {
    with_db(&state, |db| db.list_unions())
}

#[tauri::command]
pub fn add_union_member(
    state: State<'_, Mutex<DatabaseState>>,
    union_id: String,
    person_id: String,
) -> Result<(), CommandError> {
    with_db(&state, |db| db.add_union_member(&union_id, &person_id))
}

#[tauri::command]
pub fn remove_union_member(
    state: State<'_, Mutex<DatabaseState>>,
    union_id: String,
    person_id: String,
) -> Result<(), CommandError> {
    with_db(&state, |db| db.remove_union_member(&union_id, &person_id))
}

#[tauri::command]
pub fn list_union_members(
    state: State<'_, Mutex<DatabaseState>>,
    union_id: String,
) -> Result<Vec<UnionMember>, CommandError> {
    with_db(&state, |db| db.list_union_members(&union_id))
}

#[tauri::command]
pub fn add_parent_link(
    state: State<'_, Mutex<DatabaseState>>,
    link: ParentLink,
) -> Result<ParentLink, CommandError> {
    with_db(&state, |db| db.add_parent_link(link))
}

#[tauri::command]
pub fn remove_parent_link(
    state: State<'_, Mutex<DatabaseState>>,
    parent_id: String,
    child_id: String,
) -> Result<(), CommandError> {
    with_db(&state, |db| db.remove_parent_link(&parent_id, &child_id))
}

#[tauri::command]
pub fn list_parent_links(
    state: State<'_, Mutex<DatabaseState>>,
) -> Result<Vec<ParentLink>, CommandError> {
    with_db(&state, |db| db.list_parent_links())
}

#[tauri::command]
pub fn create_event(
    state: State<'_, Mutex<DatabaseState>>,
    input: NewEvent,
) -> Result<Event, CommandError> {
    with_db(&state, |db| db.create_event(input))
}

#[tauri::command]
pub fn update_event(
    state: State<'_, Mutex<DatabaseState>>,
    event: Event,
) -> Result<Event, CommandError> {
    with_db(&state, |db| db.update_event(event))
}

#[tauri::command]
pub fn delete_event(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<(), CommandError> {
    with_db(&state, |db| db.delete_event(&id))
}

#[tauri::command]
pub fn get_event(
    state: State<'_, Mutex<DatabaseState>>,
    id: String,
) -> Result<Option<Event>, CommandError> {
    with_db(&state, |db| db.get_event(&id))
}

#[tauri::command]
pub fn list_events(state: State<'_, Mutex<DatabaseState>>) -> Result<Vec<Event>, CommandError> {
    with_db(&state, |db| db.list_events())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{DomainError, NewPerson, Sex};

    fn failed_state() -> Mutex<DatabaseState> {
        Mutex::new(DatabaseState::failed(
            "C:\\data\\familytree.sqlite3".to_string(),
            "failed to open".to_string(),
        ))
    }

    #[test]
    fn domain_error_maps_to_code_and_message() {
        let error: CommandError = DatabaseError::Domain(DomainError::new("cycle-detected")).into();
        assert_eq!(error.code, "cycle-detected");
        assert_eq!(error.message, "cycle-detected");

        let json = serde_json::to_value(&error).unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "code": "cycle-detected", "message": "cycle-detected" })
        );
    }

    #[test]
    fn internal_error_maps_to_internal_code() {
        let error: CommandError = DatabaseError::InvalidStoredValue("bad".to_string()).into();
        assert_eq!(error.code, "internal");
        assert!(error.message.contains("bad"));
    }

    #[test]
    fn failed_open_is_reported_not_swallowed() {
        let state = failed_state();
        let result = with_db(&state, |db| db.list_persons());
        let error = result.unwrap_err();
        assert_eq!(error.code, "database-open-failed");
        assert!(error.message.contains("C:\\data\\familytree.sqlite3"));
    }

    #[test]
    fn ready_state_runs_queries() {
        let state = Mutex::new(DatabaseState::ready(
            "memory".to_string(),
            Database::open_in_memory().unwrap(),
        ));
        let created = with_db(&state, |db| {
            db.create_person(NewPerson {
                id: Some("p1".to_string()),
                first_name: "A".to_string(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: Sex::Unknown,
                biography: None,
            })
        })
        .unwrap();
        assert_eq!(created.id, "p1");
        assert_eq!(with_db(&state, |db| db.list_persons()).unwrap().len(), 1);
    }
}
