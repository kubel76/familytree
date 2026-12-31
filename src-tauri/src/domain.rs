use std::collections::HashSet;
use std::fmt;

use serde::{Deserialize, Serialize};

pub type Id = String;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sex {
    Male,
    Female,
    Unknown,
}

impl Sex {
    pub fn as_str(self) -> &'static str {
        match self {
            Sex::Male => "male",
            Sex::Female => "female",
            Sex::Unknown => "unknown",
        }
    }

    pub fn from_db_str(value: &str) -> Option<Self> {
        match value {
            "male" => Some(Sex::Male),
            "female" => Some(Sex::Female),
            "unknown" => Some(Sex::Unknown),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UnionType {
    Marriage,
    Partnership,
    Unknown,
}

impl UnionType {
    pub fn as_str(self) -> &'static str {
        match self {
            UnionType::Marriage => "marriage",
            UnionType::Partnership => "partnership",
            UnionType::Unknown => "unknown",
        }
    }

    pub fn from_db_str(value: &str) -> Option<Self> {
        match value {
            "marriage" => Some(UnionType::Marriage),
            "partnership" => Some(UnionType::Partnership),
            "unknown" => Some(UnionType::Unknown),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ParentLinkType {
    Biological,
    Adoption,
    Unknown,
}

impl ParentLinkType {
    pub fn as_str(self) -> &'static str {
        match self {
            ParentLinkType::Biological => "biological",
            ParentLinkType::Adoption => "adoption",
            ParentLinkType::Unknown => "unknown",
        }
    }

    pub fn from_db_str(value: &str) -> Option<Self> {
        match value {
            "biological" => Some(ParentLinkType::Biological),
            "adoption" => Some(ParentLinkType::Adoption),
            "unknown" => Some(ParentLinkType::Unknown),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EventType {
    Birth,
    Death,
    Marriage,
    Divorce,
    Residence,
    Burial,
    Other,
}

impl EventType {
    pub fn as_str(self) -> &'static str {
        match self {
            EventType::Birth => "birth",
            EventType::Death => "death",
            EventType::Marriage => "marriage",
            EventType::Divorce => "divorce",
            EventType::Residence => "residence",
            EventType::Burial => "burial",
            EventType::Other => "other",
        }
    }

    pub fn from_db_str(value: &str) -> Option<Self> {
        match value {
            "birth" => Some(EventType::Birth),
            "death" => Some(EventType::Death),
            "marriage" => Some(EventType::Marriage),
            "divorce" => Some(EventType::Divorce),
            "residence" => Some(EventType::Residence),
            "burial" => Some(EventType::Burial),
            "other" => Some(EventType::Other),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DateQualifier {
    Exact,
    About,
    Before,
    After,
    Between,
}

impl DateQualifier {
    pub fn as_str(self) -> &'static str {
        match self {
            DateQualifier::Exact => "exact",
            DateQualifier::About => "about",
            DateQualifier::Before => "before",
            DateQualifier::After => "after",
            DateQualifier::Between => "between",
        }
    }

    pub fn from_db_str(value: &str) -> Option<Self> {
        match value {
            "exact" => Some(DateQualifier::Exact),
            "about" => Some(DateQualifier::About),
            "before" => Some(DateQualifier::Before),
            "after" => Some(DateQualifier::After),
            "between" => Some(DateQualifier::Between),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenealogyDate {
    pub qualifier: DateQualifier,
    pub value: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date_to: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: Id,
    pub first_name: String,
    pub last_name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub middle_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub birth_last_name: Option<String>,
    pub sex: Sex,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub biography: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewPerson {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<Id>,
    pub first_name: String,
    pub last_name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub middle_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub birth_last_name: Option<String>,
    pub sex: Sex,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub biography: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    pub id: Id,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewPlace {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<Id>,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Union {
    pub id: Id,
    #[serde(rename = "type")]
    pub union_type: UnionType,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewUnion {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<Id>,
    #[serde(rename = "type")]
    pub union_type: UnionType,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnionMember {
    pub union_id: Id,
    pub person_id: Id,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParentLink {
    pub parent_id: Id,
    pub child_id: Id,
    #[serde(rename = "type")]
    pub link_type: ParentLinkType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub union_id: Option<Id>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: Id,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub person_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub union_id: Option<Id>,
    #[serde(rename = "type")]
    pub event_type: EventType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<GenealogyDate>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub is_primary: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewEvent {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub person_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub union_id: Option<Id>,
    #[serde(rename = "type")]
    pub event_type: EventType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<GenealogyDate>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub place_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub is_primary: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DomainError {
    pub code: &'static str,
    pub message: String,
}

impl DomainError {
    pub fn new(code: &'static str) -> Self {
        DomainError {
            code,
            message: code.to_string(),
        }
    }
}

impl fmt::Display for DomainError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.code)
    }
}

impl std::error::Error for DomainError {}

#[derive(Debug)]
pub enum DatabaseError {
    Domain(DomainError),
    Sqlite(rusqlite::Error),
    Io(std::io::Error),
    UnsupportedVersion(u32),
    InvalidStoredValue(String),
}

impl DatabaseError {
    pub fn domain(code: &'static str) -> Self {
        DatabaseError::Domain(DomainError::new(code))
    }

    pub fn code(&self) -> &'static str {
        match self {
            DatabaseError::Domain(err) => err.code,
            _ => "internal",
        }
    }
}

impl fmt::Display for DatabaseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DatabaseError::Domain(err) => write!(f, "{}", err.code),
            DatabaseError::Sqlite(err) => write!(f, "sqlite error: {err}"),
            DatabaseError::Io(err) => write!(f, "io error: {err}"),
            DatabaseError::UnsupportedVersion(version) => {
                write!(f, "unsupported database version: {version}")
            }
            DatabaseError::InvalidStoredValue(value) => {
                write!(f, "invalid stored value: {value}")
            }
        }
    }
}

impl std::error::Error for DatabaseError {}

impl From<rusqlite::Error> for DatabaseError {
    fn from(err: rusqlite::Error) -> Self {
        DatabaseError::Sqlite(err)
    }
}

impl From<std::io::Error> for DatabaseError {
    fn from(err: std::io::Error) -> Self {
        DatabaseError::Io(err)
    }
}

pub type Result<T> = std::result::Result<T, DatabaseError>;

/// Blank check matching JS `value.trim() === ''`: Unicode whitespace plus
/// U+FEFF, which Rust's `char::is_whitespace` does not include.
pub fn is_blank(value: &str) -> bool {
    value.chars().all(|c| c.is_whitespace() || c == '\u{FEFF}')
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DateValidationError {
    InvalidValue,
    UnexpectedDateTo,
    MissingDateTo,
    InvalidRange,
}

const MAX_YEAR: i64 = 9999;

fn is_leap_year(year: i64) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

fn days_in_month(year: i64, month: i64) -> i64 {
    match month {
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = if month > 2 { month - 3 } else { month + 9 };
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

struct DateParts {
    year: i64,
    month: Option<i64>,
    day: Option<i64>,
}

fn parse_date_parts(value: &str) -> Option<DateParts> {
    let bytes = value.as_bytes();
    let digits = |slice: &[u8]| -> Option<i64> {
        if slice.is_empty() || !slice.iter().all(|b| b.is_ascii_digit()) {
            return None;
        }
        let mut result: i64 = 0;
        for b in slice {
            result = result * 10 + i64::from(b - b'0');
        }
        Some(result)
    };

    match bytes.len() {
        4 => {
            let year = digits(bytes)?;
            if !(1..=MAX_YEAR).contains(&year) {
                return None;
            }
            Some(DateParts {
                year,
                month: None,
                day: None,
            })
        }
        7 => {
            if bytes[4] != b'-' {
                return None;
            }
            let year = digits(&bytes[0..4])?;
            let month = digits(&bytes[5..7])?;
            if !(1..=MAX_YEAR).contains(&year) || !(1..=12).contains(&month) {
                return None;
            }
            Some(DateParts {
                year,
                month: Some(month),
                day: None,
            })
        }
        10 => {
            if bytes[4] != b'-' || bytes[7] != b'-' {
                return None;
            }
            let year = digits(&bytes[0..4])?;
            let month = digits(&bytes[5..7])?;
            let day = digits(&bytes[8..10])?;
            if !(1..=MAX_YEAR).contains(&year) || !(1..=12).contains(&month) {
                return None;
            }
            if day < 1 || day > days_in_month(year, month) {
                return None;
            }
            Some(DateParts {
                year,
                month: Some(month),
                day: Some(day),
            })
        }
        _ => None,
    }
}

pub fn is_valid_date_value(value: &str) -> bool {
    parse_date_parts(value).is_some()
}

fn first_day_of_value(value: &str) -> Option<i64> {
    let parts = parse_date_parts(value)?;
    Some(days_from_civil(
        parts.year,
        parts.month.unwrap_or(1),
        parts.day.unwrap_or(1),
    ))
}

/// Port of `validateGenealogyDate` from `src/core/dates.ts`.
pub fn validate_genealogy_date(date: &GenealogyDate) -> Option<DateValidationError> {
    if !is_valid_date_value(&date.value) {
        return Some(DateValidationError::InvalidValue);
    }
    match date.qualifier {
        DateQualifier::Between => {
            let Some(date_to) = date.date_to.as_deref() else {
                return Some(DateValidationError::MissingDateTo);
            };
            if !is_valid_date_value(date_to) {
                return Some(DateValidationError::InvalidValue);
            }
            let from = first_day_of_value(&date.value).expect("value already validated");
            let to = first_day_of_value(date_to).expect("date_to already validated");
            if to < from {
                return Some(DateValidationError::InvalidRange);
            }
            None
        }
        DateQualifier::Exact
        | DateQualifier::About
        | DateQualifier::Before
        | DateQualifier::After => {
            if date.date_to.is_some() {
                return Some(DateValidationError::UnexpectedDateTo);
            }
            None
        }
    }
}

pub fn collect_ancestors(person_id: &str, links: &[(Id, Id)]) -> HashSet<Id> {
    let mut ancestors: HashSet<Id> = HashSet::new();
    let mut queue: Vec<Id> = vec![person_id.to_string()];
    while let Some(current) = queue.pop() {
        for (parent_id, child_id) in links {
            if child_id == &current && !ancestors.contains(parent_id) {
                ancestors.insert(parent_id.clone());
                queue.push(parent_id.clone());
            }
        }
    }
    ancestors
}

pub fn is_ancestor(ancestor_id: &str, descendant_id: &str, links: &[(Id, Id)]) -> bool {
    if ancestor_id == descendant_id {
        return false;
    }
    collect_ancestors(descendant_id, links).contains(ancestor_id)
}

/// Port of `wouldCreateCycle` from `src/core/kinship.ts`.
pub fn would_create_cycle(parent_id: &str, child_id: &str, links: &[(Id, Id)]) -> bool {
    if parent_id == child_id {
        return true;
    }
    is_ancestor(child_id, parent_id, links)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn date(qualifier: DateQualifier, value: &str) -> GenealogyDate {
        GenealogyDate {
            qualifier,
            value: value.to_string(),
            date_to: None,
        }
    }

    fn between(value: &str, date_to: &str) -> GenealogyDate {
        GenealogyDate {
            qualifier: DateQualifier::Between,
            value: value.to_string(),
            date_to: Some(date_to.to_string()),
        }
    }

    #[test]
    fn validates_exact_date_values() {
        assert_eq!(validate_genealogy_date(&date(DateQualifier::Exact, "1850")), None);
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "1850-03-12")),
            None
        );
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "2024-02-29")),
            None
        );
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "2000-02-29")),
            None
        );
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "2023-02-29")),
            Some(DateValidationError::InvalidValue)
        );
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "1900-02-29")),
            Some(DateValidationError::InvalidValue)
        );
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "0000")),
            Some(DateValidationError::InvalidValue)
        );
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "1850-13")),
            Some(DateValidationError::InvalidValue)
        );
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Exact, "1850-3-1")),
            Some(DateValidationError::InvalidValue)
        );
    }

    #[test]
    fn validates_between_ranges() {
        assert_eq!(
            validate_genealogy_date(&date(DateQualifier::Between, "1850")),
            Some(DateValidationError::MissingDateTo)
        );
        assert_eq!(
            validate_genealogy_date(&between("1852", "1850")),
            Some(DateValidationError::InvalidRange)
        );
        assert_eq!(
            validate_genealogy_date(&between("1850-06", "1850-01")),
            Some(DateValidationError::InvalidRange)
        );
        assert_eq!(validate_genealogy_date(&between("1850", "1852")), None);
        assert_eq!(validate_genealogy_date(&between("1850", "1850")), None);
        assert_eq!(
            validate_genealogy_date(&between("1850", "2023-02-29")),
            Some(DateValidationError::InvalidValue)
        );
    }

    #[test]
    fn rejects_unexpected_date_to_for_non_between() {
        for qualifier in [
            DateQualifier::Exact,
            DateQualifier::About,
            DateQualifier::Before,
            DateQualifier::After,
        ] {
            let mut value = date(qualifier, "1850");
            value.date_to = Some("1851".to_string());
            assert_eq!(
                validate_genealogy_date(&value),
                Some(DateValidationError::UnexpectedDateTo),
                "{qualifier:?}"
            );
        }
    }

    #[test]
    fn detects_cycles() {
        let links: Vec<(Id, Id)> = vec![
            ("a".to_string(), "b".to_string()),
            ("b".to_string(), "c".to_string()),
        ];
        assert!(would_create_cycle("a", "a", &links));
        assert!(would_create_cycle("b", "a", &links));
        assert!(would_create_cycle("c", "a", &links));
        assert!(!would_create_cycle("c", "a", &[] as &[(Id, Id)]));
        assert!(!would_create_cycle("a", "c", &links));
        assert!(would_create_cycle("c", "b", &links));
    }

    #[test]
    fn blank_check_matches_js_trim() {
        assert!(is_blank(""));
        assert!(is_blank("   "));
        assert!(is_blank("\u{FEFF}"));
        assert!(is_blank("\u{00A0}"));
        assert!(!is_blank(" a "));
        assert!(!is_blank("\u{FEFF}a"));
    }

    #[test]
    fn serde_uses_camel_case_and_omits_missing_optionals() {
        let person = Person {
            id: "p1".to_string(),
            first_name: "Іван".to_string(),
            last_name: String::new(),
            middle_name: None,
            birth_last_name: None,
            sex: Sex::Male,
            biography: None,
        };
        let json = serde_json::to_value(&person).unwrap();
        assert_eq!(
            json,
            serde_json::json!({
                "id": "p1",
                "firstName": "Іван",
                "lastName": "",
                "sex": "male"
            })
        );

        let input: NewEvent = serde_json::from_value(serde_json::json!({
            "personId": "p1",
            "type": "birth",
            "date": { "qualifier": "between", "value": "1850", "dateTo": "1852" },
            "isPrimary": true
        }))
        .unwrap();
        assert_eq!(input.person_id.as_deref(), Some("p1"));
        assert_eq!(input.event_type, EventType::Birth);
        assert_eq!(input.union_id, None);
        assert_eq!(
            input.date,
            Some(GenealogyDate {
                qualifier: DateQualifier::Between,
                value: "1850".to_string(),
                date_to: Some("1852".to_string()),
            })
        );

        let date_without_range = serde_json::from_value::<GenealogyDate>(serde_json::json!({
            "qualifier": "exact",
            "value": "1850"
        }))
        .unwrap();
        assert_eq!(date_without_range.date_to, None);
    }
}
