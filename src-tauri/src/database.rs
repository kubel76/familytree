//! SQLite storage layer. Kept free of Tauri types so it can be tested
//! without the application shell. The caller picks the file path
//! (in the application this will be `app_data_dir()/familytree.sqlite3`).

use std::path::Path;

use rusqlite::Connection;

use crate::domain::{
    DatabaseError, Event, GenealogyDate, Id, NewEvent, NewPerson, NewPlace, NewUnion, ParentLink,
    Person, Place, Result, Sex, Union, UnionMember,
};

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

    fn exists(conn: &Connection, sql: &str, id: &str) -> Result<bool> {
        let count: i64 = conn.query_row(sql, rusqlite::params![id], |row| row.get(0))?;
        Ok(count > 0)
    }

    fn person_exists(conn: &Connection, id: &str) -> Result<bool> {
        Self::exists(conn, "SELECT COUNT(*) FROM persons WHERE id = ?1", id)
    }

    fn place_exists(conn: &Connection, id: &str) -> Result<bool> {
        Self::exists(conn, "SELECT COUNT(*) FROM places WHERE id = ?1", id)
    }

    fn union_exists(conn: &Connection, id: &str) -> Result<bool> {
        Self::exists(conn, "SELECT COUNT(*) FROM unions WHERE id = ?1", id)
    }

    fn event_exists(conn: &Connection, id: &str) -> Result<bool> {
        Self::exists(conn, "SELECT COUNT(*) FROM events WHERE id = ?1", id)
    }

    fn resolve_id(conn: &Connection, requested: &Option<Id>, exists_sql: &str) -> Result<Id> {
        if let Some(id) = requested {
            if crate::domain::is_blank(id) {
                return Err(DatabaseError::domain("invalid-id"));
            }
            if Self::exists(conn, exists_sql, id)? {
                return Err(DatabaseError::domain("duplicate-id"));
            }
            return Ok(id.clone());
        }
        loop {
            let id = uuid::Uuid::new_v4().to_string();
            if !Self::exists(conn, exists_sql, &id)? {
                return Ok(id);
            }
        }
    }

    fn assert_person_name(first_name: &str, last_name: &str) -> Result<()> {
        if crate::domain::is_blank(first_name) && crate::domain::is_blank(last_name) {
            return Err(DatabaseError::domain("person-name-required"));
        }
        Ok(())
    }

    fn assert_place_name(name: &str) -> Result<()> {
        if crate::domain::is_blank(name) {
            return Err(DatabaseError::domain("place-name-required"));
        }
        Ok(())
    }

    fn row_to_person(row: &rusqlite::Row<'_>) -> Result<Person> {
        let sex: String = row.get("sex")?;
        let sex = Sex::from_db_str(&sex)
            .ok_or_else(|| DatabaseError::InvalidStoredValue(sex.clone()))?;
        Ok(Person {
            id: row.get("id")?,
            first_name: row.get("first_name")?,
            last_name: row.get("last_name")?,
            middle_name: row.get("middle_name")?,
            birth_last_name: row.get("birth_last_name")?,
            sex,
            biography: row.get("biography")?,
        })
    }

    fn fetch_person(conn: &Connection, id: &str) -> Result<Option<Person>> {
        let mut stmt = conn.prepare(
            "SELECT id, first_name, last_name, middle_name, birth_last_name, sex, biography \
             FROM persons WHERE id = ?1",
        )?;
        let mut rows = stmt.query(rusqlite::params![id])?;
        match rows.next()? {
            Some(row) => Ok(Some(Self::row_to_person(row)?)),
            None => Ok(None),
        }
    }

    pub fn create_person(&mut self, input: NewPerson) -> Result<Person> {
        Self::assert_person_name(&input.first_name, &input.last_name)?;
        let tx = self.conn.transaction()?;
        let id = Self::resolve_id(
            &tx,
            &input.id,
            "SELECT COUNT(*) FROM persons WHERE id = ?1",
        )?;
        let person = Person {
            id: id.clone(),
            first_name: input.first_name,
            last_name: input.last_name,
            middle_name: input.middle_name,
            birth_last_name: input.birth_last_name,
            sex: input.sex,
            biography: input.biography,
        };
        tx.execute(
            "INSERT INTO persons (id, first_name, last_name, middle_name, birth_last_name, sex, biography) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                person.id,
                person.first_name,
                person.last_name,
                person.middle_name,
                person.birth_last_name,
                person.sex.as_str(),
                person.biography
            ],
        )?;
        tx.commit()?;
        Ok(person)
    }

    pub fn update_person(&mut self, person: Person) -> Result<Person> {
        let tx = self.conn.transaction()?;
        if !Self::person_exists(&tx, &person.id)? {
            return Err(DatabaseError::domain("person-not-found"));
        }
        Self::assert_person_name(&person.first_name, &person.last_name)?;
        tx.execute(
            "UPDATE persons SET first_name = ?1, last_name = ?2, middle_name = ?3, \
             birth_last_name = ?4, sex = ?5, biography = ?6 WHERE id = ?7",
            rusqlite::params![
                person.first_name,
                person.last_name,
                person.middle_name,
                person.birth_last_name,
                person.sex.as_str(),
                person.biography,
                person.id
            ],
        )?;
        tx.commit()?;
        Ok(person)
    }

    pub fn delete_person(&mut self, id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        if !Self::person_exists(&tx, id)? {
            return Err(DatabaseError::domain("person-not-found"));
        }
        let affected_unions: Vec<Id> = {
            let mut stmt = tx.prepare("SELECT union_id FROM union_members WHERE person_id = ?1")?;
            let mut rows = stmt.query(rusqlite::params![id])?;
            let mut unions = Vec::new();
            while let Some(row) = rows.next()? {
                unions.push(row.get::<_, Id>(0)?);
            }
            unions
        };
        tx.execute("DELETE FROM events WHERE person_id = ?1", rusqlite::params![id])?;
        tx.execute(
            "DELETE FROM parent_links WHERE parent_id = ?1 OR child_id = ?1",
            rusqlite::params![id],
        )?;
        tx.execute(
            "DELETE FROM union_members WHERE person_id = ?1",
            rusqlite::params![id],
        )?;
        tx.execute("DELETE FROM persons WHERE id = ?1", rusqlite::params![id])?;
        for union_id in affected_unions {
            Self::remove_union_if_empty(&tx, &union_id)?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn get_person(&self, id: &str) -> Result<Option<Person>> {
        Self::fetch_person(&self.conn, id)
    }

    pub fn list_persons(&self) -> Result<Vec<Person>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, first_name, last_name, middle_name, birth_last_name, sex, biography \
             FROM persons ORDER BY rowid",
        )?;
        let mut rows = stmt.query([])?;
        let mut persons = Vec::new();
        while let Some(row) = rows.next()? {
            persons.push(Self::row_to_person(row)?);
        }
        Ok(persons)
    }

    pub fn create_place(&mut self, input: NewPlace) -> Result<Place> {
        Self::assert_place_name(&input.name)?;
        let tx = self.conn.transaction()?;
        let id = Self::resolve_id(
            &tx,
            &input.id,
            "SELECT COUNT(*) FROM places WHERE id = ?1",
        )?;
        let place = Place {
            id,
            name: input.name,
        };
        tx.execute(
            "INSERT INTO places (id, name) VALUES (?1, ?2)",
            rusqlite::params![place.id, place.name],
        )?;
        tx.commit()?;
        Ok(place)
    }

    pub fn update_place(&mut self, place: Place) -> Result<Place> {
        let tx = self.conn.transaction()?;
        if !Self::place_exists(&tx, &place.id)? {
            return Err(DatabaseError::domain("place-not-found"));
        }
        Self::assert_place_name(&place.name)?;
        tx.execute(
            "UPDATE places SET name = ?1 WHERE id = ?2",
            rusqlite::params![place.name, place.id],
        )?;
        tx.commit()?;
        Ok(place)
    }

    pub fn delete_place(&mut self, id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        if !Self::place_exists(&tx, id)? {
            return Err(DatabaseError::domain("place-not-found"));
        }
        tx.execute(
            "UPDATE events SET place_id = NULL WHERE place_id = ?1",
            rusqlite::params![id],
        )?;
        tx.execute("DELETE FROM places WHERE id = ?1", rusqlite::params![id])?;
        tx.commit()?;
        Ok(())
    }

    pub fn get_place(&self, id: &str) -> Result<Option<Place>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name FROM places WHERE id = ?1")?;
        let mut rows = stmt.query(rusqlite::params![id])?;
        match rows.next()? {
            Some(row) => Ok(Some(Place {
                id: row.get("id")?,
                name: row.get("name")?,
            })),
            None => Ok(None),
        }
    }

    pub fn list_places(&self) -> Result<Vec<Place>> {
        let mut stmt = self.conn.prepare("SELECT id, name FROM places ORDER BY rowid")?;
        let mut rows = stmt.query([])?;
        let mut places = Vec::new();
        while let Some(row) = rows.next()? {
            places.push(Place {
                id: row.get("id")?,
                name: row.get("name")?,
            });
        }
        Ok(places)
    }

    fn delete_union_internal(conn: &Connection, union_id: &str) -> Result<()> {
        conn.execute(
            "DELETE FROM union_members WHERE union_id = ?1",
            rusqlite::params![union_id],
        )?;
        conn.execute(
            "DELETE FROM events WHERE union_id = ?1",
            rusqlite::params![union_id],
        )?;
        conn.execute(
            "UPDATE parent_links SET union_id = NULL WHERE union_id = ?1",
            rusqlite::params![union_id],
        )?;
        conn.execute("DELETE FROM unions WHERE id = ?1", rusqlite::params![union_id])?;
        Ok(())
    }

    fn remove_union_if_empty(conn: &Connection, union_id: &str) -> Result<()> {
        if !Self::union_exists(conn, union_id)? {
            return Ok(());
        }
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM union_members WHERE union_id = ?1",
            rusqlite::params![union_id],
            |row| row.get(0),
        )?;
        if count == 0 {
            Self::delete_union_internal(conn, union_id)?;
        }
        Ok(())
    }

    pub fn create_union(&mut self, input: NewUnion) -> Result<Union> {
        let tx = self.conn.transaction()?;
        let id = Self::resolve_id(
            &tx,
            &input.id,
            "SELECT COUNT(*) FROM unions WHERE id = ?1",
        )?;
        let union = Union {
            id,
            union_type: input.union_type,
        };
        tx.execute(
            "INSERT INTO unions (id, type) VALUES (?1, ?2)",
            rusqlite::params![union.id, union.union_type.as_str()],
        )?;
        tx.commit()?;
        Ok(union)
    }

    pub fn update_union(&mut self, union: Union) -> Result<Union> {
        let tx = self.conn.transaction()?;
        if !Self::union_exists(&tx, &union.id)? {
            return Err(DatabaseError::domain("union-not-found"));
        }
        tx.execute(
            "UPDATE unions SET type = ?1 WHERE id = ?2",
            rusqlite::params![union.union_type.as_str(), union.id],
        )?;
        tx.commit()?;
        Ok(union)
    }

    pub fn delete_union(&mut self, id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        if !Self::union_exists(&tx, id)? {
            return Err(DatabaseError::domain("union-not-found"));
        }
        Self::delete_union_internal(&tx, id)?;
        tx.commit()?;
        Ok(())
    }

    pub fn get_union(&self, id: &str) -> Result<Option<Union>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, type FROM unions WHERE id = ?1")?;
        let mut rows = stmt.query(rusqlite::params![id])?;
        match rows.next()? {
            Some(row) => Ok(Some(Self::row_to_union(row)?)),
            None => Ok(None),
        }
    }

    fn row_to_union(row: &rusqlite::Row<'_>) -> Result<Union> {
        let raw: String = row.get("type")?;
        let union_type = crate::domain::UnionType::from_db_str(&raw)
            .ok_or_else(|| DatabaseError::InvalidStoredValue(raw.clone()))?;
        Ok(Union {
            id: row.get("id")?,
            union_type,
        })
    }

    pub fn list_unions(&self) -> Result<Vec<Union>> {
        let mut stmt = self.conn.prepare("SELECT id, type FROM unions ORDER BY rowid")?;
        let mut rows = stmt.query([])?;
        let mut unions = Vec::new();
        while let Some(row) = rows.next()? {
            unions.push(Self::row_to_union(row)?);
        }
        Ok(unions)
    }

    fn union_member_exists(conn: &Connection, union_id: &str, person_id: &str) -> Result<bool> {
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM union_members WHERE union_id = ?1 AND person_id = ?2",
            rusqlite::params![union_id, person_id],
            |row| row.get(0),
        )?;
        Ok(count > 0)
    }

    pub fn add_union_member(&mut self, union_id: &str, person_id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        if !Self::union_exists(&tx, union_id)? {
            return Err(DatabaseError::domain("union-not-found"));
        }
        if !Self::person_exists(&tx, person_id)? {
            return Err(DatabaseError::domain("person-not-found"));
        }
        if Self::union_member_exists(&tx, union_id, person_id)? {
            return Err(DatabaseError::domain("union-member-exists"));
        }
        tx.execute(
            "INSERT INTO union_members (union_id, person_id) VALUES (?1, ?2)",
            rusqlite::params![union_id, person_id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn remove_union_member(&mut self, union_id: &str, person_id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        if !Self::union_exists(&tx, union_id)? {
            return Err(DatabaseError::domain("union-not-found"));
        }
        if !Self::union_member_exists(&tx, union_id, person_id)? {
            return Err(DatabaseError::domain("union-member-not-found"));
        }
        tx.execute(
            "DELETE FROM union_members WHERE union_id = ?1 AND person_id = ?2",
            rusqlite::params![union_id, person_id],
        )?;
        tx.execute(
            "UPDATE parent_links SET union_id = NULL WHERE union_id = ?1 AND parent_id = ?2",
            rusqlite::params![union_id, person_id],
        )?;
        Self::remove_union_if_empty(&tx, union_id)?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_union_members(&self, union_id: &str) -> Result<Vec<UnionMember>> {
        if !Self::union_exists(&self.conn, union_id)? {
            return Err(DatabaseError::domain("union-not-found"));
        }
        let mut stmt = self.conn.prepare(
            "SELECT union_id, person_id FROM union_members WHERE union_id = ?1 ORDER BY rowid",
        )?;
        let mut rows = stmt.query(rusqlite::params![union_id])?;
        let mut members = Vec::new();
        while let Some(row) = rows.next()? {
            members.push(UnionMember {
                union_id: row.get("union_id")?,
                person_id: row.get("person_id")?,
            });
        }
        Ok(members)
    }

    fn parent_link_exists(conn: &Connection, parent_id: &str, child_id: &str) -> Result<bool> {
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM parent_links WHERE parent_id = ?1 AND child_id = ?2",
            rusqlite::params![parent_id, child_id],
            |row| row.get(0),
        )?;
        Ok(count > 0)
    }

    fn load_link_pairs(conn: &Connection) -> Result<Vec<(Id, Id)>> {
        let mut stmt = conn.prepare("SELECT parent_id, child_id FROM parent_links")?;
        let mut rows = stmt.query([])?;
        let mut pairs = Vec::new();
        while let Some(row) = rows.next()? {
            pairs.push((row.get::<_, Id>(0)?, row.get::<_, Id>(1)?));
        }
        Ok(pairs)
    }

    fn row_to_parent_link(row: &rusqlite::Row<'_>) -> Result<ParentLink> {
        let raw: String = row.get("type")?;
        let link_type = crate::domain::ParentLinkType::from_db_str(&raw)
            .ok_or_else(|| DatabaseError::InvalidStoredValue(raw.clone()))?;
        Ok(ParentLink {
            parent_id: row.get("parent_id")?,
            child_id: row.get("child_id")?,
            link_type,
            union_id: row.get("union_id")?,
        })
    }

    pub fn add_parent_link(&mut self, link: ParentLink) -> Result<ParentLink> {
        let tx = self.conn.transaction()?;
        if !Self::person_exists(&tx, &link.parent_id)? {
            return Err(DatabaseError::domain("person-not-found"));
        }
        if !Self::person_exists(&tx, &link.child_id)? {
            return Err(DatabaseError::domain("person-not-found"));
        }
        if Self::parent_link_exists(&tx, &link.parent_id, &link.child_id)? {
            return Err(DatabaseError::domain("parent-link-exists"));
        }
        let pairs = Self::load_link_pairs(&tx)?;
        if crate::domain::would_create_cycle(&link.parent_id, &link.child_id, &pairs) {
            return Err(DatabaseError::domain("cycle-detected"));
        }
        if let Some(union_id) = &link.union_id {
            if !Self::union_exists(&tx, union_id)? {
                return Err(DatabaseError::domain("union-not-found"));
            }
            if !Self::union_member_exists(&tx, union_id, &link.parent_id)? {
                return Err(DatabaseError::domain("parent-not-in-union"));
            }
        }
        tx.execute(
            "INSERT INTO parent_links (parent_id, child_id, type, union_id) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![
                link.parent_id,
                link.child_id,
                link.link_type.as_str(),
                link.union_id
            ],
        )?;
        tx.commit()?;
        Ok(link)
    }

    pub fn remove_parent_link(&mut self, parent_id: &str, child_id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        if !Self::parent_link_exists(&tx, parent_id, child_id)? {
            return Err(DatabaseError::domain("parent-link-not-found"));
        }
        tx.execute(
            "DELETE FROM parent_links WHERE parent_id = ?1 AND child_id = ?2",
            rusqlite::params![parent_id, child_id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_parent_links(&self) -> Result<Vec<ParentLink>> {
        let mut stmt = self.conn.prepare(
            "SELECT parent_id, child_id, type, union_id FROM parent_links ORDER BY rowid",
        )?;
        let mut rows = stmt.query([])?;
        let mut links = Vec::new();
        while let Some(row) = rows.next()? {
            links.push(Self::row_to_parent_link(row)?);
        }
        Ok(links)
    }

    fn validate_event(
        conn: &Connection,
        person_id: Option<&str>,
        union_id: Option<&str>,
        place_id: Option<&str>,
        date: Option<&GenealogyDate>,
    ) -> Result<()> {
        match (person_id, union_id) {
            (None, None) => return Err(DatabaseError::domain("event-target-required")),
            (Some(_), Some(_)) => return Err(DatabaseError::domain("event-target-conflict")),
            _ => {}
        }
        if let Some(person_id) = person_id {
            if !Self::person_exists(conn, person_id)? {
                return Err(DatabaseError::domain("person-not-found"));
            }
        }
        if let Some(union_id) = union_id {
            if !Self::union_exists(conn, union_id)? {
                return Err(DatabaseError::domain("union-not-found"));
            }
        }
        if let Some(place_id) = place_id {
            if !Self::place_exists(conn, place_id)? {
                return Err(DatabaseError::domain("place-not-found"));
            }
        }
        if let Some(date) = date {
            if crate::domain::validate_genealogy_date(date).is_some() {
                return Err(DatabaseError::domain("invalid-date"));
            }
        }
        Ok(())
    }

    fn demote_other_primary_events(conn: &Connection, event: &Event) -> Result<()> {
        if !event.is_primary {
            return Ok(());
        }
        conn.execute(
            "UPDATE events SET is_primary = 0 \
             WHERE id != ?1 AND is_primary = 1 AND type = ?2 \
             AND person_id IS ?3 AND union_id IS ?4",
            rusqlite::params![
                event.id,
                event.event_type.as_str(),
                event.person_id,
                event.union_id
            ],
        )?;
        Ok(())
    }

    fn row_to_event(row: &rusqlite::Row<'_>) -> Result<Event> {
        let qualifier: Option<String> = row.get("date_qualifier")?;
        let date = match qualifier {
            Some(raw) => {
                let qualifier = crate::domain::DateQualifier::from_db_str(&raw)
                    .ok_or_else(|| DatabaseError::InvalidStoredValue(raw.clone()))?;
                let value: Option<String> = row.get("date_value")?;
                let value = value
                    .ok_or_else(|| DatabaseError::InvalidStoredValue("date_value".to_string()))?;
                Some(GenealogyDate {
                    qualifier,
                    value,
                    date_to: row.get("date_to")?,
                })
            }
            None => None,
        };
        let is_primary: i64 = row.get("is_primary")?;
        Ok(Event {
            id: row.get("id")?,
            person_id: row.get("person_id")?,
            union_id: row.get("union_id")?,
            event_type: crate::domain::EventType::from_db_str(
                &row.get::<_, String>("type")?,
            )
            .ok_or_else(|| {
                DatabaseError::InvalidStoredValue(
                    row.get::<_, String>("type").unwrap_or_default(),
                )
            })?,
            date,
            place_id: row.get("place_id")?,
            description: row.get("description")?,
            is_primary: is_primary != 0,
        })
    }

    fn fetch_event(conn: &Connection, id: &str) -> Result<Option<Event>> {
        let mut stmt = conn.prepare(
            "SELECT id, person_id, union_id, type, date_qualifier, date_value, date_to, \
             place_id, description, is_primary FROM events WHERE id = ?1",
        )?;
        let mut rows = stmt.query(rusqlite::params![id])?;
        match rows.next()? {
            Some(row) => Ok(Some(Self::row_to_event(row)?)),
            None => Ok(None),
        }
    }

    pub fn create_event(&mut self, input: NewEvent) -> Result<Event> {
        let tx = self.conn.transaction()?;
        Self::validate_event(
            &tx,
            input.person_id.as_deref(),
            input.union_id.as_deref(),
            input.place_id.as_deref(),
            input.date.as_ref(),
        )?;
        let id = Self::resolve_id(&tx, &input.id, "SELECT COUNT(*) FROM events WHERE id = ?1")?;
        let event = Event {
            id,
            person_id: input.person_id,
            union_id: input.union_id,
            event_type: input.event_type,
            date: input.date,
            place_id: input.place_id,
            description: input.description,
            is_primary: input.is_primary,
        };
        Self::demote_other_primary_events(&tx, &event)?;
        tx.execute(
            "INSERT INTO events (id, person_id, union_id, type, date_qualifier, date_value, \
             date_to, place_id, description, is_primary) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            rusqlite::params![
                event.id,
                event.person_id,
                event.union_id,
                event.event_type.as_str(),
                event.date.as_ref().map(|date| date.qualifier.as_str()),
                event.date.as_ref().map(|date| &date.value),
                event.date.as_ref().and_then(|date| date.date_to.as_deref()),
                event.place_id,
                event.description,
                i64::from(event.is_primary)
            ],
        )?;
        tx.commit()?;
        Ok(event)
    }

    pub fn update_event(&mut self, event: Event) -> Result<Event> {
        let tx = self.conn.transaction()?;
        if !Self::event_exists(&tx, &event.id)? {
            return Err(DatabaseError::domain("event-not-found"));
        }
        Self::validate_event(
            &tx,
            event.person_id.as_deref(),
            event.union_id.as_deref(),
            event.place_id.as_deref(),
            event.date.as_ref(),
        )?;
        Self::demote_other_primary_events(&tx, &event)?;
        tx.execute(
            "UPDATE events SET person_id = ?1, union_id = ?2, type = ?3, date_qualifier = ?4, \
             date_value = ?5, date_to = ?6, place_id = ?7, description = ?8, is_primary = ?9 \
             WHERE id = ?10",
            rusqlite::params![
                event.person_id,
                event.union_id,
                event.event_type.as_str(),
                event.date.as_ref().map(|date| date.qualifier.as_str()),
                event.date.as_ref().map(|date| &date.value),
                event.date.as_ref().and_then(|date| date.date_to.as_deref()),
                event.place_id,
                event.description,
                i64::from(event.is_primary),
                event.id
            ],
        )?;
        tx.commit()?;
        Ok(event)
    }

    pub fn delete_event(&mut self, id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        if !Self::event_exists(&tx, id)? {
            return Err(DatabaseError::domain("event-not-found"));
        }
        tx.execute("DELETE FROM events WHERE id = ?1", rusqlite::params![id])?;
        tx.commit()?;
        Ok(())
    }

    pub fn get_event(&self, id: &str) -> Result<Option<Event>> {
        Self::fetch_event(&self.conn, id)
    }

    pub fn list_events(&self) -> Result<Vec<Event>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, person_id, union_id, type, date_qualifier, date_value, date_to, \
             place_id, description, is_primary FROM events ORDER BY rowid",
        )?;
        let mut rows = stmt.query([])?;
        let mut events = Vec::new();
        while let Some(row) = rows.next()? {
            events.push(Self::row_to_event(row)?);
        }
        Ok(events)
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

    fn fresh() -> Database {
        Database::open_in_memory().unwrap()
    }

    fn err_code<T: std::fmt::Debug>(result: Result<T>) -> &'static str {
        result.unwrap_err().code()
    }

    fn seed_person(db: &mut Database, id: &str) -> Person {
        db.create_person(NewPerson {
            id: Some(id.to_string()),
            first_name: id.to_string(),
            last_name: String::new(),
            middle_name: None,
            birth_last_name: None,
            sex: crate::domain::Sex::Unknown,
            biography: None,
        })
        .unwrap()
    }

    fn seed_union(db: &mut Database, id: &str) -> Union {
        db.create_union(NewUnion {
            id: Some(id.to_string()),
            union_type: crate::domain::UnionType::Marriage,
        })
        .unwrap()
    }

    fn sorted_person_ids(db: &Database) -> Vec<String> {
        let mut ids: Vec<String> = db
            .list_persons()
            .unwrap()
            .into_iter()
            .map(|person| person.id)
            .collect();
        ids.sort();
        ids
    }

    fn sorted_member_ids(db: &Database, union_id: &str) -> Vec<String> {
        let mut ids: Vec<String> = db
            .list_union_members(union_id)
            .unwrap()
            .into_iter()
            .map(|member| member.person_id)
            .collect();
        ids.sort();
        ids
    }

    #[test]
    fn contract_person_generated_id_and_fields() {
        let mut db = fresh();
        let created = db
            .create_person(NewPerson {
                id: None,
                first_name: "Тарас".to_string(),
                last_name: "Шевченко".to_string(),
                middle_name: Some("Григорович".to_string()),
                birth_last_name: Some("Шевченко".to_string()),
                sex: crate::domain::Sex::Male,
                biography: Some("Поет".to_string()),
            })
            .unwrap();
        assert!(!created.id.is_empty());
        assert_eq!(db.get_person(&created.id).unwrap(), Some(created.clone()));
        let second = seed_person(&mut db, "other");
        assert_ne!(second.id, created.id);
    }

    #[test]
    fn contract_person_explicit_duplicate_and_blank_id() {
        let mut db = fresh();
        let created = db
            .create_person(NewPerson {
                id: Some("p1".to_string()),
                first_name: "Іван".to_string(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Unknown,
                biography: None,
            })
            .unwrap();
        assert_eq!(created.id, "p1");
        assert_eq!(
            err_code(db.create_person(NewPerson {
                id: Some("p1".to_string()),
                first_name: "Інший".to_string(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Unknown,
                biography: None,
            })),
            "duplicate-id"
        );
        assert_eq!(
            err_code(db.create_person(NewPerson {
                id: Some("   ".to_string()),
                first_name: "Інший".to_string(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Unknown,
                biography: None,
            })),
            "invalid-id"
        );
    }

    #[test]
    fn contract_person_name_required() {
        let mut db = fresh();
        for (first, last) in [("", ""), ("   ", "  ")] {
            assert_eq!(
                err_code(db.create_person(NewPerson {
                    id: None,
                    first_name: first.to_string(),
                    last_name: last.to_string(),
                    middle_name: None,
                    birth_last_name: None,
                    sex: crate::domain::Sex::Unknown,
                    biography: None,
                })),
                "person-name-required"
            );
        }
        // Name is validated before the id, as in MemoryRepository.
        assert_eq!(
            err_code(db.create_person(NewPerson {
                id: Some("  ".to_string()),
                first_name: String::new(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Unknown,
                biography: None,
            })),
            "person-name-required"
        );
        let surname_only = db
            .create_person(NewPerson {
                id: None,
                first_name: String::new(),
                last_name: "Шевченко".to_string(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Unknown,
                biography: None,
            })
            .unwrap();
        assert_eq!(surname_only.last_name, "Шевченко");
        let name_only = db
            .create_person(NewPerson {
                id: None,
                first_name: "Тарас".to_string(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Male,
                biography: None,
            })
            .unwrap();
        assert_eq!(name_only.first_name, "Тарас");
    }

    #[test]
    fn contract_person_missing_and_list() {
        let mut db = fresh();
        assert_eq!(db.get_person("missing").unwrap(), None);
        seed_person(&mut db, "a");
        seed_person(&mut db, "b");
        assert_eq!(sorted_person_ids(&db), vec!["a", "b"]);
    }

    #[test]
    fn contract_person_update() {
        let mut db = fresh();
        assert_eq!(
            err_code(db.update_person(Person {
                id: "missing".to_string(),
                first_name: "A".to_string(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Unknown,
                biography: None,
            })),
            "person-not-found"
        );
        let created = seed_person(&mut db, "p1");
        let updated = db
            .update_person(Person {
                first_name: "Олена".to_string(),
                last_name: "Коваль".to_string(),
                middle_name: Some("Іванівна".to_string()),
                sex: crate::domain::Sex::Female,
                biography: Some("Лікар".to_string()),
                ..created.clone()
            })
            .unwrap();
        assert_eq!(db.get_person("p1").unwrap(), Some(updated.clone()));
        assert_eq!(
            err_code(db.update_person(Person {
                first_name: String::new(),
                last_name: " ".to_string(),
                ..created
            })),
            "person-name-required"
        );
        assert_eq!(db.get_person("p1").unwrap(), Some(updated));
    }

    #[test]
    fn contract_person_delete() {
        let mut db = fresh();
        assert_eq!(err_code(db.delete_person("missing")), "person-not-found");
        seed_person(&mut db, "p1");
        db.delete_person("p1").unwrap();
        assert_eq!(db.get_person("p1").unwrap(), None);
        assert!(db.list_persons().unwrap().is_empty());
    }

    #[test]
    fn contract_place_crud() {
        let mut db = fresh();
        let created = db
            .create_place(NewPlace {
                id: None,
                name: "Київ".to_string(),
            })
            .unwrap();
        assert!(!created.id.is_empty());
        assert_eq!(db.get_place(&created.id).unwrap(), Some(created.clone()));
        let explicit = db
            .create_place(NewPlace {
                id: Some("pl".to_string()),
                name: "Львів".to_string(),
            })
            .unwrap();
        assert_eq!(explicit.id, "pl");
        assert_eq!(db.get_place("missing").unwrap(), None);
        let mut ids: Vec<String> = db
            .list_places()
            .unwrap()
            .into_iter()
            .map(|place| place.id)
            .collect();
        ids.sort();
        let mut expected = vec![created.id.clone(), "pl".to_string()];
        expected.sort();
        assert_eq!(ids, expected);

        let updated = db
            .update_place(Place {
                id: created.id.clone(),
                name: "Київська губернія".to_string(),
            })
            .unwrap();
        assert_eq!(db.get_place(&created.id).unwrap(), Some(updated));
    }

    #[test]
    fn contract_place_rejects_invalid() {
        let mut db = fresh();
        for name in ["", "  "] {
            assert_eq!(
                err_code(db.create_place(NewPlace {
                    id: None,
                    name: name.to_string(),
                })),
                "place-name-required"
            );
        }
        assert_eq!(
            err_code(db.create_place(NewPlace {
                id: Some(" ".to_string()),
                name: "Київ".to_string(),
            })),
            "invalid-id"
        );
        let place = db
            .create_place(NewPlace {
                id: Some("pl".to_string()),
                name: "Київ".to_string(),
            })
            .unwrap();
        assert_eq!(
            err_code(db.create_place(NewPlace {
                id: Some("pl".to_string()),
                name: "Інше".to_string(),
            })),
            "duplicate-id"
        );
        assert_eq!(
            err_code(db.update_place(Place {
                id: "missing".to_string(),
                name: "Інше".to_string(),
            })),
            "place-not-found"
        );
        assert_eq!(
            err_code(db.update_place(Place {
                name: " ".to_string(),
                ..place.clone()
            })),
            "place-name-required"
        );
        assert_eq!(db.get_place("pl").unwrap(), Some(place));
    }

    #[test]
    fn contract_union_crud() {
        let mut db = fresh();
        let created = db
            .create_union(NewUnion {
                id: None,
                union_type: crate::domain::UnionType::Marriage,
            })
            .unwrap();
        assert!(!created.id.is_empty());
        assert_eq!(db.get_union(&created.id).unwrap(), Some(created.clone()));
        let explicit = db
            .create_union(NewUnion {
                id: Some("u1".to_string()),
                union_type: crate::domain::UnionType::Partnership,
            })
            .unwrap();
        assert_eq!(
            explicit,
            Union {
                id: "u1".to_string(),
                union_type: crate::domain::UnionType::Partnership,
            }
        );
        let unknown = db
            .create_union(NewUnion {
                id: None,
                union_type: crate::domain::UnionType::Unknown,
            })
            .unwrap();
        assert_eq!(unknown.union_type, crate::domain::UnionType::Unknown);
        assert_eq!(db.get_union("missing").unwrap(), None);
        let mut ids: Vec<String> = db
            .list_unions()
            .unwrap()
            .into_iter()
            .map(|union| union.id)
            .collect();
        ids.sort();
        let mut expected = vec![created.id.clone(), "u1".to_string(), unknown.id.clone()];
        expected.sort();
        assert_eq!(ids, expected);

        let updated = db
            .update_union(Union {
                id: "u1".to_string(),
                union_type: crate::domain::UnionType::Marriage,
            })
            .unwrap();
        assert_eq!(updated.union_type, crate::domain::UnionType::Marriage);
        assert_eq!(
            err_code(db.update_union(Union {
                id: "missing".to_string(),
                union_type: crate::domain::UnionType::Marriage,
            })),
            "union-not-found"
        );
        assert_eq!(
            err_code(db.create_union(NewUnion {
                id: Some("u1".to_string()),
                union_type: crate::domain::UnionType::Unknown,
            })),
            "duplicate-id"
        );
    }

    #[test]
    fn contract_union_members_add_list_remove() {
        let mut db = fresh();
        let union = seed_union(&mut db, "u1");
        let a = seed_person(&mut db, "a");
        let b = seed_person(&mut db, "b");
        assert!(db.list_union_members(&union.id).unwrap().is_empty());

        assert_eq!(
            err_code(db.add_union_member("missing", &a.id)),
            "union-not-found"
        );
        assert_eq!(
            err_code(db.add_union_member(&union.id, "missing")),
            "person-not-found"
        );
        db.add_union_member(&union.id, &a.id).unwrap();
        assert_eq!(
            err_code(db.add_union_member(&union.id, &a.id)),
            "union-member-exists"
        );
        db.add_union_member(&union.id, &b.id).unwrap();
        assert_eq!(sorted_member_ids(&db, &union.id), vec!["a", "b"]);

        assert_eq!(
            err_code(db.remove_union_member("missing", &a.id)),
            "union-not-found"
        );
        assert_eq!(
            err_code(db.remove_union_member(&union.id, "missing")),
            "union-member-not-found"
        );
        db.remove_union_member(&union.id, &a.id).unwrap();
        assert_eq!(sorted_member_ids(&db, &union.id), vec!["b"]);
        assert!(db.get_union(&union.id).unwrap().is_some());
        assert!(db.get_person(&a.id).unwrap().is_some());
    }

    #[test]
    fn contract_union_single_member_allowed() {
        let mut db = fresh();
        let union = seed_union(&mut db, "u1");
        let a = seed_person(&mut db, "a");
        db.add_union_member(&union.id, &a.id).unwrap();
        assert_eq!(sorted_member_ids(&db, &union.id), vec!["a"]);
    }

    #[test]
    fn contract_union_members_missing_union() {
        let db = fresh();
        assert_eq!(err_code(db.list_union_members("missing")), "union-not-found");
    }

    #[test]
    fn removing_last_member_deletes_empty_union() {
        let mut db = fresh();
        let union = seed_union(&mut db, "u1");
        let a = seed_person(&mut db, "a");
        db.add_union_member(&union.id, &a.id).unwrap();
        db.remove_union_member(&union.id, &a.id).unwrap();
        assert_eq!(db.get_union(&union.id).unwrap(), None);
        assert_eq!(
            err_code(db.list_union_members(&union.id)),
            "union-not-found"
        );
    }

    fn link(parent: &str, child: &str, link_type: crate::domain::ParentLinkType) -> ParentLink {
        ParentLink {
            parent_id: parent.to_string(),
            child_id: child.to_string(),
            link_type,
            union_id: None,
        }
    }

    fn sorted_link_keys(db: &Database) -> Vec<String> {
        let mut keys: Vec<String> = db
            .list_parent_links()
            .unwrap()
            .into_iter()
            .map(|link| format!("{}>{}", link.parent_id, link.child_id))
            .collect();
        keys.sort();
        keys
    }

    #[test]
    fn contract_parent_link_all_types_crud() {
        use crate::domain::ParentLinkType;
        let mut db = fresh();
        seed_person(&mut db, "parent");
        seed_person(&mut db, "c1");
        seed_person(&mut db, "c2");
        seed_person(&mut db, "c3");

        let l1 = db.add_parent_link(link("parent", "c1", ParentLinkType::Biological)).unwrap();
        assert_eq!(l1, link("parent", "c1", ParentLinkType::Biological));
        let l2 = db.add_parent_link(link("parent", "c2", ParentLinkType::Adoption)).unwrap();
        assert_eq!(l2.link_type, ParentLinkType::Adoption);
        let l3 = db.add_parent_link(link("parent", "c3", ParentLinkType::Unknown)).unwrap();
        assert_eq!(l3.link_type, ParentLinkType::Unknown);

        assert_eq!(
            sorted_link_keys(&db),
            vec!["parent>c1", "parent>c2", "parent>c3"]
        );
        let mut types: Vec<&'static str> = db
            .list_parent_links()
            .unwrap()
            .iter()
            .map(|link| link.link_type.as_str())
            .collect();
        types.sort();
        assert_eq!(types, vec!["adoption", "biological", "unknown"]);

        assert_eq!(
            err_code(db.remove_parent_link("parent", "c1x")),
            "parent-link-not-found"
        );
        db.remove_parent_link("parent", "c1").unwrap();
        assert_eq!(sorted_link_keys(&db), vec!["parent>c2", "parent>c3"]);
        db.remove_parent_link("parent", "c2").unwrap();
        db.remove_parent_link("parent", "c3").unwrap();
        assert!(db.list_parent_links().unwrap().is_empty());
        assert_eq!(
            err_code(db.remove_parent_link("missing", "x")),
            "parent-link-not-found"
        );
    }

    #[test]
    fn contract_parent_link_requires_existing_people() {
        use crate::domain::ParentLinkType;
        let mut db = fresh();
        seed_person(&mut db, "a");
        assert_eq!(
            err_code(db.add_parent_link(link("missing", "a", ParentLinkType::Biological))),
            "person-not-found"
        );
        assert_eq!(
            err_code(db.add_parent_link(link("a", "missing", ParentLinkType::Biological))),
            "person-not-found"
        );
    }

    #[test]
    fn contract_parent_link_duplicate_rejected() {
        use crate::domain::ParentLinkType;
        let mut db = fresh();
        seed_person(&mut db, "a");
        seed_person(&mut db, "b");
        db.add_parent_link(link("a", "b", ParentLinkType::Biological)).unwrap();
        assert_eq!(
            err_code(db.add_parent_link(link("a", "b", ParentLinkType::Adoption))),
            "parent-link-exists"
        );
        assert_eq!(db.list_parent_links().unwrap().len(), 1);
    }

    #[test]
    fn contract_parent_link_cycles_forbidden() {
        use crate::domain::ParentLinkType;
        let mut db = fresh();
        seed_person(&mut db, "a");
        seed_person(&mut db, "b");
        seed_person(&mut db, "c");
        assert_eq!(
            err_code(db.add_parent_link(link("a", "a", ParentLinkType::Biological))),
            "cycle-detected"
        );
        db.add_parent_link(link("a", "b", ParentLinkType::Biological)).unwrap();
        assert_eq!(
            err_code(db.add_parent_link(link("b", "a", ParentLinkType::Biological))),
            "cycle-detected"
        );
        db.add_parent_link(link("b", "c", ParentLinkType::Adoption)).unwrap();
        assert_eq!(
            err_code(db.add_parent_link(link("c", "a", ParentLinkType::Unknown))),
            "cycle-detected"
        );
        assert_eq!(sorted_link_keys(&db), vec!["a>b", "b>c"]);
    }

    #[test]
    fn contract_parent_link_union_membership_validated() {
        use crate::domain::ParentLinkType;
        let mut db = fresh();
        seed_person(&mut db, "parent");
        seed_person(&mut db, "other");
        seed_person(&mut db, "child");
        seed_union(&mut db, "u1");

        let with_union = |union_id: &str| ParentLink {
            parent_id: "parent".to_string(),
            child_id: "child".to_string(),
            link_type: ParentLinkType::Biological,
            union_id: Some(union_id.to_string()),
        };
        assert_eq!(
            err_code(db.add_parent_link(with_union("missing"))),
            "union-not-found"
        );
        assert_eq!(
            err_code(db.add_parent_link(with_union("u1"))),
            "parent-not-in-union"
        );
        db.add_union_member("u1", "other").unwrap();
        assert_eq!(
            err_code(db.add_parent_link(with_union("u1"))),
            "parent-not-in-union"
        );

        db.add_union_member("u1", "parent").unwrap();
        let added = db.add_parent_link(with_union("u1")).unwrap();
        assert_eq!(added.union_id.as_deref(), Some("u1"));
        assert_eq!(
            db.list_parent_links().unwrap()[0].union_id.as_deref(),
            Some("u1")
        );
    }

    fn exact(value: &str) -> GenealogyDate {
        GenealogyDate {
            qualifier: crate::domain::DateQualifier::Exact,
            value: value.to_string(),
            date_to: None,
        }
    }

    fn person_event(
        db: &mut Database,
        person_id: &str,
        event_type: crate::domain::EventType,
        date: Option<GenealogyDate>,
        is_primary: bool,
    ) -> Event {
        db.create_event(NewEvent {
            id: None,
            person_id: Some(person_id.to_string()),
            union_id: None,
            event_type,
            date,
            place_id: None,
            description: None,
            is_primary,
        })
        .unwrap()
    }

    fn is_primary_of(db: &Database, event_id: &str) -> bool {
        db.get_event(event_id).unwrap().unwrap().is_primary
    }

    #[test]
    fn contract_event_create_and_read_person_and_union() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_person(&mut db, "p1");
        db.create_place(NewPlace {
            id: Some("pl".to_string()),
            name: "Київ".to_string(),
        })
        .unwrap();
        let created = db
            .create_event(NewEvent {
                id: None,
                person_id: Some("p1".to_string()),
                union_id: None,
                event_type: EventType::Birth,
                date: Some(exact("1850-03-12")),
                place_id: Some("pl".to_string()),
                description: Some("запис у метриці".to_string()),
                is_primary: true,
            })
            .unwrap();
        assert!(!created.id.is_empty());
        assert_eq!(db.get_event(&created.id).unwrap(), Some(created.clone()));

        seed_union(&mut db, "u1");
        let union_event = db
            .create_event(NewEvent {
                id: None,
                person_id: None,
                union_id: Some("u1".to_string()),
                event_type: EventType::Marriage,
                date: Some(exact("1875")),
                place_id: None,
                description: None,
                is_primary: true,
            })
            .unwrap();
        assert_eq!(union_event.union_id.as_deref(), Some("u1"));
        assert_eq!(db.get_event(&union_event.id).unwrap(), Some(union_event));
        assert_eq!(db.get_event("missing").unwrap(), None);
    }

    #[test]
    fn contract_event_explicit_and_duplicate_id() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_person(&mut db, "p1");
        let created = db
            .create_event(NewEvent {
                id: Some("e1".to_string()),
                person_id: Some("p1".to_string()),
                union_id: None,
                event_type: EventType::Birth,
                date: None,
                place_id: None,
                description: None,
                is_primary: true,
            })
            .unwrap();
        assert_eq!(created.id, "e1");
        assert_eq!(
            err_code(db.create_event(NewEvent {
                id: Some("e1".to_string()),
                person_id: Some("p1".to_string()),
                union_id: None,
                event_type: EventType::Death,
                date: None,
                place_id: None,
                description: None,
                is_primary: true,
            })),
            "duplicate-id"
        );
    }

    #[test]
    fn contract_event_requires_exactly_one_existing_target() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_person(&mut db, "p1");
        seed_union(&mut db, "u1");
        let base = |person_id: Option<&str>, union_id: Option<&str>, place_id: Option<&str>| {
            NewEvent {
                id: None,
                person_id: person_id.map(str::to_string),
                union_id: union_id.map(str::to_string),
                event_type: EventType::Birth,
                date: None,
                place_id: place_id.map(str::to_string),
                description: None,
                is_primary: true,
            }
        };
        assert_eq!(
            err_code(db.create_event(base(None, None, None))),
            "event-target-required"
        );
        assert_eq!(
            err_code(db.create_event(base(Some("p1"), Some("u1"), None))),
            "event-target-conflict"
        );
        assert_eq!(
            err_code(db.create_event(base(Some("missing"), None, None))),
            "person-not-found"
        );
        assert_eq!(
            err_code(db.create_event(base(None, Some("missing"), None))),
            "union-not-found"
        );
        assert_eq!(
            err_code(db.create_event(base(Some("p1"), None, Some("missing")))),
            "place-not-found"
        );
        assert!(db.list_events().unwrap().is_empty());
    }

    #[test]
    fn contract_event_invalid_dates_rejected() {
        use crate::domain::{DateQualifier, EventType};
        let mut db = fresh();
        seed_person(&mut db, "p1");
        let invalid_dates = [
            exact("2023-02-29"),
            GenealogyDate {
                qualifier: DateQualifier::Between,
                value: "1850".to_string(),
                date_to: None,
            },
            GenealogyDate {
                qualifier: DateQualifier::Between,
                value: "1852".to_string(),
                date_to: Some("1850".to_string()),
            },
            GenealogyDate {
                qualifier: DateQualifier::About,
                value: "1850".to_string(),
                date_to: Some("1851".to_string()),
            },
        ];
        for date in invalid_dates {
            assert_eq!(
                err_code(db.create_event(NewEvent {
                    id: None,
                    person_id: Some("p1".to_string()),
                    union_id: None,
                    event_type: EventType::Birth,
                    date: Some(date),
                    place_id: None,
                    description: None,
                    is_primary: true,
                })),
                "invalid-date"
            );
        }
        let valid = db
            .create_event(NewEvent {
                id: None,
                person_id: Some("p1".to_string()),
                union_id: None,
                event_type: EventType::Birth,
                date: Some(exact("1850")),
                place_id: None,
                description: None,
                is_primary: true,
            })
            .unwrap();
        // Date validation runs before id resolution, as in memory.
        assert_eq!(
            err_code(db.create_event(NewEvent {
                id: Some(valid.id.clone()),
                person_id: Some("p1".to_string()),
                union_id: None,
                event_type: EventType::Death,
                date: Some(exact("2023-02-29")),
                place_id: None,
                description: None,
                is_primary: true,
            })),
            "invalid-date"
        );
        assert_eq!(
            err_code(db.update_event(Event {
                date: Some(exact("2023-02-29")),
                ..valid.clone()
            })),
            "invalid-date"
        );
        assert_eq!(
            db.get_event(&valid.id).unwrap().unwrap().date,
            Some(exact("1850"))
        );
    }

    #[test]
    fn contract_event_one_primary_per_target_and_type() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_person(&mut db, "p1");
        seed_person(&mut db, "p2");
        let first = person_event(&mut db, "p1", EventType::Birth, Some(exact("1850")), true);
        let non_primary =
            person_event(&mut db, "p1", EventType::Birth, Some(exact("1851")), false);
        assert!(is_primary_of(&db, &first.id));

        let second = person_event(&mut db, "p1", EventType::Birth, Some(exact("1852")), true);
        assert!(!is_primary_of(&db, &first.id));
        assert!(!is_primary_of(&db, &non_primary.id));
        assert!(is_primary_of(&db, &second.id));

        let death = person_event(&mut db, "p1", EventType::Death, Some(exact("1920")), true);
        assert!(is_primary_of(&db, &second.id));
        assert!(is_primary_of(&db, &death.id));

        let other_birth =
            person_event(&mut db, "p2", EventType::Birth, Some(exact("1860")), true);
        assert!(is_primary_of(&db, &second.id));
        assert!(is_primary_of(&db, &other_birth.id));
    }

    #[test]
    fn contract_event_primary_demotion_separate_for_union_and_update() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_person(&mut db, "p1");
        seed_union(&mut db, "u1");
        let person_marriage =
            person_event(&mut db, "p1", EventType::Marriage, None, true);
        let union_first = db
            .create_event(NewEvent {
                id: None,
                person_id: None,
                union_id: Some("u1".to_string()),
                event_type: EventType::Marriage,
                date: None,
                place_id: None,
                description: None,
                is_primary: true,
            })
            .unwrap();
        assert!(is_primary_of(&db, &person_marriage.id));
        assert!(is_primary_of(&db, &union_first.id));

        let union_second = db
            .create_event(NewEvent {
                id: None,
                person_id: None,
                union_id: Some("u1".to_string()),
                event_type: EventType::Marriage,
                date: None,
                place_id: None,
                description: None,
                is_primary: true,
            })
            .unwrap();
        assert!(!is_primary_of(&db, &union_first.id));
        assert!(is_primary_of(&db, &union_second.id));

        let birth_first = person_event(&mut db, "p1", EventType::Birth, None, true);
        let birth_second = person_event(&mut db, "p1", EventType::Birth, None, false);
        let promoted = db
            .update_event(Event {
                is_primary: true,
                ..birth_second.clone()
            })
            .unwrap();
        assert!(promoted.is_primary);
        assert!(!is_primary_of(&db, &birth_first.id));
        assert!(is_primary_of(&db, &promoted.id));
    }

    #[test]
    fn contract_event_update_validates_targets() {
        use crate::domain::{DateQualifier, EventType};
        let mut db = fresh();
        seed_person(&mut db, "p1");
        seed_union(&mut db, "u1");
        db.create_place(NewPlace {
            id: Some("pl".to_string()),
            name: "Київ".to_string(),
        })
        .unwrap();
        let created = person_event(&mut db, "p1", EventType::Birth, None, true);

        assert_eq!(
            err_code(db.update_event(Event {
                id: "missing".to_string(),
                ..created.clone()
            })),
            "event-not-found"
        );
        assert_eq!(
            err_code(db.update_event(Event {
                id: created.id.clone(),
                person_id: None,
                union_id: None,
                event_type: EventType::Birth,
                date: None,
                place_id: None,
                description: None,
                is_primary: true,
            })),
            "event-target-required"
        );
        assert_eq!(
            err_code(db.update_event(Event {
                union_id: Some("u1".to_string()),
                ..created.clone()
            })),
            "event-target-conflict"
        );
        assert_eq!(
            err_code(db.update_event(Event {
                person_id: Some("missing".to_string()),
                ..created.clone()
            })),
            "person-not-found"
        );
        assert_eq!(
            err_code(db.update_event(Event {
                place_id: Some("missing".to_string()),
                ..created.clone()
            })),
            "place-not-found"
        );

        let updated = db
            .update_event(Event {
                id: created.id.clone(),
                person_id: None,
                union_id: Some("u1".to_string()),
                event_type: EventType::Marriage,
                date: Some(GenealogyDate {
                    qualifier: DateQualifier::About,
                    value: "1875-06".to_string(),
                    date_to: None,
                }),
                place_id: Some("pl".to_string()),
                description: Some("вінчання".to_string()),
                is_primary: true,
            })
            .unwrap();
        assert_eq!(updated.person_id, None);
        assert_eq!(db.get_event(&created.id).unwrap(), Some(updated.clone()));

        let cleared = db
            .update_event(Event {
                place_id: None,
                ..updated
            })
            .unwrap();
        assert_eq!(cleared.place_id, None);
        assert_eq!(
            db.get_event(&created.id).unwrap().unwrap().place_id,
            None
        );
    }

    #[test]
    fn contract_event_delete_and_list() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_person(&mut db, "p1");
        let birth = person_event(&mut db, "p1", EventType::Birth, None, true);
        let death = person_event(&mut db, "p1", EventType::Death, None, true);
        let mut ids: Vec<String> = db
            .list_events()
            .unwrap()
            .into_iter()
            .map(|event| event.id)
            .collect();
        ids.sort();
        let mut expected = vec![birth.id.clone(), death.id.clone()];
        expected.sort();
        assert_eq!(ids, expected);

        assert_eq!(err_code(db.delete_event("missing")), "event-not-found");
        db.delete_event(&birth.id).unwrap();
        assert_eq!(db.get_event(&birth.id).unwrap(), None);
        let remaining: Vec<String> = db
            .list_events()
            .unwrap()
            .into_iter()
            .map(|event| event.id)
            .collect();
        assert_eq!(remaining, vec![death.id]);
    }

    #[test]
    fn contract_place_delete_clears_event_place() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_person(&mut db, "p1");
        db.create_place(NewPlace {
            id: Some("pl".to_string()),
            name: "Київ".to_string(),
        })
        .unwrap();
        let event = db
            .create_event(NewEvent {
                id: None,
                person_id: Some("p1".to_string()),
                union_id: None,
                event_type: EventType::Birth,
                date: None,
                place_id: Some("pl".to_string()),
                description: None,
                is_primary: true,
            })
            .unwrap();

        assert_eq!(err_code(db.delete_place("missing")), "place-not-found");
        db.delete_place("pl").unwrap();
        assert_eq!(db.get_place("pl").unwrap(), None);
        let stored = db.get_event(&event.id).unwrap().unwrap();
        assert_eq!(stored.place_id, None);
    }

    fn union_event(db: &mut Database, union_id: &str, event_type: crate::domain::EventType) -> Event {
        db.create_event(NewEvent {
            id: None,
            person_id: None,
            union_id: Some(union_id.to_string()),
            event_type,
            date: None,
            place_id: None,
            description: None,
            is_primary: true,
        })
        .unwrap()
    }

    fn link_with_union(parent: &str, child: &str, union_id: &str) -> ParentLink {
        ParentLink {
            parent_id: parent.to_string(),
            child_id: child.to_string(),
            link_type: crate::domain::ParentLinkType::Biological,
            union_id: Some(union_id.to_string()),
        }
    }

    #[test]
    fn contract_empty_union_deleted_after_last_member_removed() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_union(&mut db, "u1");
        seed_person(&mut db, "a");
        seed_person(&mut db, "c");
        db.add_union_member("u1", "a").unwrap();
        db.add_parent_link(link_with_union("a", "c", "u1")).unwrap();
        let union_event = union_event(&mut db, "u1", EventType::Marriage);

        db.remove_union_member("u1", "a").unwrap();

        assert_eq!(db.get_union("u1").unwrap(), None);
        assert_eq!(db.get_event(&union_event.id).unwrap(), None);
        assert_eq!(err_code(db.list_union_members("u1")), "union-not-found");
        let links = db.list_parent_links().unwrap();
        assert_eq!(links.len(), 1);
        assert_eq!(links[0].parent_id, "a");
        assert_eq!(links[0].child_id, "c");
        assert_eq!(links[0].union_id, None);
    }

    #[test]
    fn contract_remove_member_clears_union_only_for_that_parent() {
        let mut db = fresh();
        seed_union(&mut db, "u1");
        for id in ["a", "b", "c", "d"] {
            seed_person(&mut db, id);
        }
        db.add_union_member("u1", "a").unwrap();
        db.add_union_member("u1", "b").unwrap();
        db.add_parent_link(link_with_union("a", "c", "u1")).unwrap();
        db.add_parent_link(link_with_union("b", "d", "u1")).unwrap();

        db.remove_union_member("u1", "a").unwrap();

        assert!(db.get_union("u1").unwrap().is_some());
        let links = db.list_parent_links().unwrap();
        let link_a = links.iter().find(|link| link.parent_id == "a").unwrap();
        let link_b = links.iter().find(|link| link.parent_id == "b").unwrap();
        assert_eq!(link_a.union_id, None);
        assert_eq!(link_b.union_id.as_deref(), Some("u1"));
    }

    #[test]
    fn contract_delete_union_with_members_events_and_links() {
        use crate::domain::EventType;
        let mut db = fresh();
        seed_union(&mut db, "u1");
        seed_person(&mut db, "a");
        seed_person(&mut db, "b");
        seed_person(&mut db, "c");
        db.add_union_member("u1", "a").unwrap();
        db.add_union_member("u1", "b").unwrap();
        db.add_parent_link(link_with_union("a", "c", "u1")).unwrap();
        let union_event = union_event(&mut db, "u1", EventType::Marriage);
        let person_event = person_event(&mut db, "a", EventType::Birth, None, true);

        assert_eq!(err_code(db.delete_union("missing")), "union-not-found");
        db.delete_union("u1").unwrap();

        assert_eq!(db.get_union("u1").unwrap(), None);
        assert_eq!(err_code(db.list_union_members("u1")), "union-not-found");
        assert_eq!(db.get_event(&union_event.id).unwrap(), None);
        assert!(db.get_event(&person_event.id).unwrap().is_some());
        assert_eq!(sorted_person_ids(&db), vec!["a", "b", "c"]);
        let links = db.list_parent_links().unwrap();
        assert_eq!(links.len(), 1);
        assert_eq!(links[0].union_id, None);
    }

    #[test]
    fn contract_cascading_delete_person() {
        use crate::domain::EventType;
        let mut db = fresh();
        for id in ["a", "b", "c", "d", "e"] {
            seed_person(&mut db, id);
        }
        db.create_place(NewPlace {
            id: Some("pl".to_string()),
            name: "Київ".to_string(),
        })
        .unwrap();
        seed_union(&mut db, "shared");
        seed_union(&mut db, "solo");
        db.add_union_member("shared", "a").unwrap();
        db.add_union_member("shared", "b").unwrap();
        db.add_union_member("solo", "a").unwrap();

        db.add_parent_link(link_with_union("a", "c", "shared")).unwrap();
        db.add_parent_link(link_with_union("b", "d", "shared")).unwrap();
        db.add_parent_link(link_with_union("a", "d", "solo")).unwrap();
        db.add_parent_link(link("e", "a", crate::domain::ParentLinkType::Biological))
            .unwrap();

        let a_birth = person_event(&mut db, "a", EventType::Birth, None, true);
        let b_birth = person_event(&mut db, "b", EventType::Birth, None, true);
        let shared_event = union_event(&mut db, "shared", EventType::Marriage);
        let solo_event = union_event(&mut db, "solo", EventType::Residence);

        db.delete_person("a").unwrap();

        assert_eq!(db.get_person("a").unwrap(), None);
        assert_eq!(sorted_person_ids(&db), vec!["b", "c", "d", "e"]);
        assert_eq!(db.get_event(&a_birth.id).unwrap(), None);
        assert!(db.get_event(&b_birth.id).unwrap().is_some());
        assert!(db.get_event(&shared_event.id).unwrap().is_some());
        assert_eq!(db.get_event(&solo_event.id).unwrap(), None);
        assert!(db.get_union("shared").unwrap().is_some());
        assert_eq!(db.get_union("solo").unwrap(), None);
        assert_eq!(sorted_member_ids(&db, "shared"), vec!["b"]);
        assert_eq!(err_code(db.list_union_members("solo")), "union-not-found");

        let links = db.list_parent_links().unwrap();
        assert_eq!(links.len(), 1);
        assert_eq!(links[0].parent_id, "b");
        assert_eq!(links[0].child_id, "d");
        assert_eq!(links[0].union_id.as_deref(), Some("shared"));
        assert_eq!(db.get_place("pl").unwrap().unwrap().name, "Київ");
    }

    #[test]
    fn blank_id_with_bom_is_invalid_like_js_trim() {
        let mut db = fresh();
        assert_eq!(
            err_code(db.create_person(NewPerson {
                id: Some("\u{FEFF}".to_string()),
                first_name: "A".to_string(),
                last_name: String::new(),
                middle_name: None,
                birth_last_name: None,
                sex: crate::domain::Sex::Unknown,
                biography: None,
            })),
            "invalid-id"
        );
        assert_eq!(
            err_code(db.create_place(NewPlace {
                id: None,
                name: "\u{FEFF}".to_string(),
            })),
            "place-name-required"
        );
    }

    #[test]
    fn reopening_file_persists_created_person() {
        let dir = std::env::temp_dir().join(format!("familytree-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join(DB_FILE_NAME);
        {
            let mut db = Database::open(&path).unwrap();
            seed_person(&mut db, "p1");
        }
        {
            let db = Database::open(&path).unwrap();
            let loaded = db.get_person("p1").unwrap().unwrap();
            assert_eq!(loaded.first_name, "p1");
            assert_eq!(db.user_version().unwrap(), 1);
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
