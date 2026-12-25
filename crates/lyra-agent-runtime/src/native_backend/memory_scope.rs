use super::*;

// Keep the owner in the same SQLite field as scope so a partial write cannot
// publish a project fact globally. Bare "project" is legacy, never a wildcard.
pub(crate) fn key(id: &str) -> String {
    format!("project:{id}")
}
pub(crate) fn owner(scope: &str) -> Option<&str> {
    scope.strip_prefix("project:")
}
pub(crate) fn public(scope: &str) -> &str {
    if owner(scope).is_some() {
        "project"
    } else {
        scope
    }
}
pub(crate) fn invalid() -> AgentRuntimeError {
    AgentRuntimeError::Core("Memory project mismatch".into())
}
pub(crate) fn for_dir(dir: Option<&str>) -> Option<String> {
    projects::for_root(dir).ok().flatten().map(|p| key(&p.id))
}
pub(crate) fn for_session(id: &str) -> AgentRuntimeResult<Option<String>> {
    Ok(for_dir(projects::session_root(id)?.as_deref()))
}
pub(crate) fn resolve(p: &Value) -> AgentRuntimeResult<Option<String>> {
    if let Some(id) = string_opt(p, "sessionId") {
        return for_session(&id);
    }
    if let Some(id) = string_opt(p, "projectId") {
        if !projects::read_projects()?.iter().any(|x| x.id == id) {
            return Err(invalid());
        }
        return Ok(Some(key(&id)));
    }
    Ok(for_dir(p["workingDir"].as_str()))
}
pub(crate) fn write_scope(p: &Value) -> AgentRuntimeResult<String> {
    match p["scope"].as_str().unwrap_or("global") {
        "global" => Ok("global".into()),
        "project" => resolve(p)?.ok_or_else(invalid),
        _ => Err(invalid()),
    }
}
pub(crate) fn read_scope(p: &Value) -> AgentRuntimeResult<String> {
    let project = resolve(p)?;
    match p["scope"].as_str() {
        Some("global") => Ok("global".into()),
        Some("project") => project.ok_or_else(invalid),
        None => Ok(combined(project)),
        _ => Err(invalid()),
    }
}
pub(crate) fn combined(scope: Option<String>) -> String {
    scope
        .map(|s| format!("with-global:{s}"))
        .unwrap_or_else(|| "global".into())
}
pub(crate) fn matches(scope: &str, filter: &str) -> bool {
    if let Some(project) = filter.strip_prefix("with-global:") {
        scope == "global" || scope == project
    } else {
        scope == filter
    }
}
