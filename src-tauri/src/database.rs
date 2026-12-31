//! SQLite storage layer. Kept free of Tauri types so it can be tested
//! without the application shell. The caller picks the file path
//! (in the application this will be `app_data_dir()/familytree.sqlite3`).

use std::path::Path;

use rusqlite::Connection;

use crate::domain::{DatabaseError, Result};

pub const DB_FILE_NAME: &str = "familytree.sqlite3";

const MIGRATION_1: &str = "
CREATE TABLE persons (
    id TEXT PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    middle_name TEXT,
    birth_last_name TEXT,
    sex TEXT NOT NULL CHECK (sex IN ('male', 'female', 'unknown')),
    biography TEXT
);

CREATE TABLE places (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE unions (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('marriage', 'partnership', 'unknown'))
);

CREATE TABLE union_members (
    union_id TEXT NOT NULL REFERENCES unions(id) ON DELETE CASCADE,
    person_id TEXT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    PRIMARY KEY (union_id, person_id)
);
CREATE INDEX union_members_person_idx ON union_members(person_id);

CREATE TABLE parent_links (
    parent_id TEXT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    child_id TEXT NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('biological', 'adoption', 'unknown')),
    union_id TEXT REFERENCES unions(id) ON DELETE SET NULL,
    PRIMARY KEY (parent_id, child_id)
);
CREATE INDEX parent_links_child_idx ON parent_links(child_id);
CREATE INDEX parent_links_union_idx ON parent_links(union_id);

CREATE TABLE events (
    id TEXT PRIMARY KEY,
    person_id TEXT REFERENCES persons(id) ON DELETE CASCADE,
    union_id TEXT REFERENCES unions(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN (
        'birth', 'death', 'marriage', 'divorce', 'residence', 'burial', 'other'
    )),
    date_qualifier TEXT CHECK (date_qualifier IN (
        'exact', 'about', 'before', 'after', 'between'
    )),
    date_value TEXT,
    date_to TEXT,
    place_id TEXT REFERENCES places(id) ON DELETE SET NULL,
    description TEXT,
    is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
    CHECK ((person_id IS NULL) + (union_id IS NULL) = 1)
);
CREATE INDEX events_person_idx ON events(person_id, type);
CREATE INDEX events_union_idx ON events(union_id, type);
CREATE UNIQUE INDEX events_one_primary_idx
    ON events (COALESCE(person_id, ''), COALESCE(union_id, ''), type)
    WHERE is_primary = 1;
";

const MIGRATIONS: &[(u32, &str)] = &[(1, MIGRATION_1)];

pub struct Database {
    conn: Connection,
}

fn read_user_version(conn: &Connection) -> Result<u32> {
    let version: i64 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    u32::try_from(version)
        .map_err(|_| DatabaseError::InvalidStoredValue(format!("user_version={version}")))
}

/// Applies pending migrations in order. Each migration runs together with
/// its `user_version` bump in a single transaction, so a failure leaves
/// the database at the previous version with no partial schema.
fn apply_migrations(conn: &mut Connection, migrations: &[(u32, &str)]) -> Result<()> {
    let current = read_user_version(conn)?;
    let max_known = migrations.last().map(|(version, _)| *version).unwrap_or(0);
    if current > max_known {
        return Err(DatabaseError::UnsupportedVersion(current));
    }
    for (version, sql) in migrations {
        if *version > current {
            let tx = conn.transaction()?;
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", *version)?;
            tx.commit()?;
        }
    }
    Ok(())
}

impl Database {
    /// Opens (creating if needed) the database file at `path`, creating
    /// missing parent directories, and migrates it to the latest schema.
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref();
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let conn = Connection::open(path)?;
        Self::init(conn)
    }

    pub fn open_in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(mut conn: Connection) -> Result<Self> {
        conn.pragma_update(None, "foreign_keys", true)?;
        apply_migrations(&mut conn, MIGRATIONS)?;
        Ok(Database { conn })
    }

    pub fn user_version(&self) -> Result<u32> {
        read_user_version(&self.conn)
    }

    pub fn connection(&self) -> &Connection {
        &self.conn
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn table_names(conn: &Connection) -> Vec<String> {
        let mut stmt = conn
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
            )
            .unwrap();
        let rows = stmt.query_map([], |row| row.get::<_, String>(0)).unwrap();
        rows.map(|row| row.unwrap()).collect()
    }

    #[test]
    fn fresh_database_has_version_1_and_core_tables() {
        let db = Database::open_in_memory().unwrap();
        assert_eq!(db.user_version().unwrap(), 1);
        assert_eq!(
            table_names(db.connection()),
            vec![
                "events",
                "parent_links",
                "persons",
                "places",
                "union_members",
                "unions",
            ]
        );
    }

    #[test]
    fn foreign_keys_are_enabled() {
        let db = Database::open_in_memory().unwrap();
        let enabled: i64 = db
            .connection()
            .pragma_query_value(None, "foreign_keys", |row| row.get(0))
            .unwrap();
        assert_eq!(enabled, 1);
    }

    #[test]
    fn failed_migration_rolls_back_completely() {
        let mut conn = Connection::open_in_memory().unwrap();
        let broken: &[(u32, &str)] = &[(1, "CREATE TABLE partial(x); THIS IS NOT SQL;")];
        assert!(apply_migrations(&mut conn, broken).is_err());
        assert_eq!(read_user_version(&conn).unwrap(), 0);
        assert!(!table_names(&conn).contains(&"partial".to_string()));
    }

    #[test]
    fn migrations_apply_in_order_and_only_once() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", true).unwrap();
        let steps: &[(u32, &str)] = &[
            (1, "CREATE TABLE step_one(x);"),
            (2, "CREATE TABLE step_two(x);"),
        ];
        apply_migrations(&mut conn, steps).unwrap();
        assert_eq!(read_user_version(&conn).unwrap(), 2);
        // Re-running must be a no-op, not an error about existing tables.
        apply_migrations(&mut conn, steps).unwrap();
        assert_eq!(read_user_version(&conn).unwrap(), 2);
        assert_eq!(table_names(&conn), vec!["step_one", "step_two"]);
    }

    #[test]
    fn newer_than_known_version_is_rejected() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "user_version", 99_u32).unwrap();
        let err = apply_migrations(&mut conn, MIGRATIONS).unwrap_err();
        assert!(matches!(err, DatabaseError::UnsupportedVersion(99)));
    }

    #[test]
    fn reopening_a_file_keeps_data_and_version() {
        let dir = std::env::temp_dir().join(format!("familytree-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("nested").join(DB_FILE_NAME);
        {
            let db = Database::open(&path).unwrap();
            assert_eq!(db.user_version().unwrap(), 1);
            db.connection()
                .execute(
                    "INSERT INTO persons (id, first_name, last_name, sex) VALUES ('p1', 'A', '', 'unknown')",
                    [],
                )
                .unwrap();
        }
        {
            let db = Database::open(&path).unwrap();
            assert_eq!(db.user_version().unwrap(), 1);
            let name: String = db
                .connection()
                .query_row("SELECT first_name FROM persons WHERE id = 'p1'", [], |row| {
                    row.get(0)
                })
                .unwrap();
            assert_eq!(name, "A");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
