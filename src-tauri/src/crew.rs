use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs::{self, OpenOptions},
    io::{BufRead, BufReader},
    path::Path,
    sync::Mutex,
    time::SystemTime,
};

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Session {
    id: String,
    title: String,
    status: String,
    phase: String,
    target: String,
    tasks: Vec<Task>,
}

#[derive(Clone, Default, Serialize)]
struct Task {
    id: String,
    name: String,
    role: String,
    task: String,
    status: String,
}

#[derive(Default)]
struct Transcript {
    session: Session,
    agents: HashMap<String, String>,
}

fn field<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default()
}

impl Transcript {
    fn apply(&mut self, event: &Value) {
        if event["schema_version"] != 1 {
            return;
        }
        let data = &event["data"];
        let session = &mut self.session;
        match field(event, "event") {
            "agent_added" => {
                self.agents
                    .insert(field(data, "id").into(), field(data, "name").into());
            }
            "started" => {
                session.title = data.as_str().unwrap_or("Crew run").into();
                session.status = "running".into();
                session.phase = "Starting".into();
                session.target = field(event, "target").into();
                session.tasks.clear();
            }
            "phase" => {
                session.phase = match field(data, "phase") {
                    "planning" => "Planning",
                    "synthesizing" => "Synthesizing",
                    _ => "Working",
                }
                .into();
            }
            "plan" => {
                if let Some(assignments) = data.as_array() {
                    for assignment in assignments {
                        self.task(assignment, assignment, "queued");
                    }
                }
            }
            "worker_started" => self.task(data, &data["assignment"], "running"),
            "worker" => self.task(
                data,
                &data["assignment"],
                if data.get("error").is_some() {
                    "failed"
                } else {
                    "complete"
                },
            ),
            "completed" | "failed" | "interrupted" => {
                let (status, phase) = match field(event, "event") {
                    "completed" => ("complete", "Complete"),
                    "failed" => ("failed", "Failed"),
                    _ => ("interrupted", "Interrupted"),
                };
                session.status = status.into();
                session.phase = phase.into();
                for task in &mut session.tasks {
                    if task.status == "running" || task.status == "queued" {
                        task.status = status.into();
                    }
                }
            }
            _ => {}
        }
    }

    fn task(&mut self, data: &Value, assignment: &Value, status: &str) {
        let id = match &data["assignment_id"] {
            Value::String(id) => id.clone(),
            Value::Number(id) => id.to_string(),
            _ => return,
        };
        if let Some(task) = self.session.tasks.iter_mut().find(|task| task.id == id) {
            task.status = status.into();
            return;
        }
        let agent = field(data, "agent_id");
        let role = field(assignment, "role");
        self.session.tasks.push(Task {
            id,
            name: self
                .agents
                .get(agent)
                .cloned()
                .unwrap_or_else(|| role.into()),
            role: role.into(),
            task: field(assignment, "task").into(),
            status: status.into(),
        });
    }
}

fn read_transcript(path: &Path, id: String) -> std::io::Result<Session> {
    let mut reader = BufReader::new(fs::File::open(path)?);
    let mut transcript = Transcript::default();
    transcript.session.id = id;
    let mut line = Vec::new();
    loop {
        line.clear();
        reader.read_until(b'\n', &mut line)?;
        if line.last() != Some(&b'\n') {
            break;
        }
        if let Ok(event) = serde_json::from_slice::<Value>(&line) {
            transcript.apply(&event);
        }
    }
    Ok(transcript.session)
}

struct CachedSession {
    len: u64,
    modified: Option<SystemTime>,
    session: Session,
}

#[derive(Default)]
pub struct Cache(Mutex<HashMap<String, CachedSession>>);

#[tauri::command]
pub async fn crew_sessions(cache: tauri::State<'_, Cache>) -> Result<Vec<Session>, String> {
    let root = std::env::home_dir().ok_or("Could not find your home directory")?;
    let directories = match fs::read_dir(root.join(".agents").join("crew-ai").join("sessions")) {
        Ok(directories) => directories,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    let mut cache = cache.0.lock().map_err(|error| error.to_string())?;
    let mut seen = HashSet::new();
    let mut sessions = Vec::new();
    for directory in directories.flatten() {
        if !directory.file_type().is_ok_and(|kind| kind.is_dir()) {
            continue;
        }
        let id = directory.file_name().to_string_lossy().into_owned();
        let path = directory.path().join("events.jsonl");
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            continue;
        };
        if !metadata.is_file() {
            continue;
        }
        seen.insert(id.clone());
        let modified = metadata.modified().ok();
        if cache
            .get(&id)
            .is_none_or(|item| item.len != metadata.len() || item.modified != modified)
        {
            let Ok(session) = read_transcript(&path, id.clone()) else {
                continue;
            };
            cache.insert(
                id.clone(),
                CachedSession {
                    len: metadata.len(),
                    modified,
                    session,
                },
            );
        }
        let mut session = cache[&id].session.clone();
        if session.title.is_empty() {
            continue;
        }
        if session.status == "running"
            && let Ok(lock) = OpenOptions::new()
                .read(true)
                .write(true)
                .open(directory.path().join("crew.lock"))
            && lock.try_lock().is_ok()
        {
            session.status = "interrupted".into();
            session.phase = "Interrupted".into();
            for task in &mut session.tasks {
                if matches!(task.status.as_str(), "queued" | "running") {
                    task.status = "interrupted".into();
                }
            }
        }
        sessions.push(session);
    }
    cache.retain(|id, _| seen.contains(id));
    sessions.sort_unstable_by(|a, b| b.id.cmp(&a.id));
    Ok(sessions)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn correlates_worker_events_and_resets_between_turns() {
        let mut journal = Transcript::default();
        for (event, data) in [
            ("started", json!("Draft a map")),
            ("agent_added", json!({"id":"agent-1","name":"Builder"})),
            (
                "plan",
                json!([{"assignment_id":1,"agent_id":"agent-1","role":"builder","task":"Build map"}]),
            ),
            ("worker_started", json!({"assignment_id":1})),
            (
                "worker",
                json!({"assignment_id":1,"error":"Provider failed"}),
            ),
            ("completed", json!("Done")),
        ] {
            journal.apply(&json!({"schema_version":1,"event":event,"data":data}));
        }
        assert_eq!(journal.session.tasks[0].name, "Builder");
        assert_eq!(journal.session.tasks[0].status, "failed");
        assert_eq!(journal.session.status, "complete");
        journal.apply(&json!({"schema_version":1,"event":"started","data":"Next turn"}));
        assert!(journal.session.tasks.is_empty());
        assert_eq!(journal.session.status, "running");
    }
}
