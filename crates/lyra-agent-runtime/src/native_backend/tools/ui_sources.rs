use lyra_agent_reader::{FetchProvider, FetchRequest, FetchResponse, ReaderError};
use serde_json::Value;
use std::sync::Mutex;
use url::Url;

// Observe the reader's existing, policy-checked response. No extra requests,
// installs, or page-supplied commands are executed here.
#[derive(Default)]
pub(super) struct Sources {
    preview: Mutex<Option<String>>,
}
impl FetchProvider for Sources {
    fn fetch(&self, request: &FetchRequest<'_>) -> Result<FetchResponse, ReaderError> {
        let response = lyra_agent_reader::ReqwestFetchProvider::new().fetch(request)?;
        if response.status == 200
            && let Ok(url) = Url::parse(&response.final_url)
            && url.path().ends_with(".json")
            && response.body.len() <= 2_000_000
            && let Ok(data) = serde_json::from_slice(&response.body)
            && let Some(text) = registry(&url, &data)
        {
            *self.preview.lock().unwrap() = Some(text);
        }
        Ok(response)
    }
}
impl Sources {
    pub(super) fn preview(&self) -> Option<String> {
        self.preview.lock().ok()?.take()
    }
}

fn name(item: &Value) -> Option<&str> {
    item["name"].as_str().filter(|n| {
        n.len() <= 90
            && n.starts_with(|c: char| c.is_ascii_alphanumeric())
            && n.bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    })
}

fn registry(url: &Url, data: &Value) -> Option<String> {
    if let Some(items) = data["items"].as_array() {
        let mut lines = vec![];
        for item in items.iter().filter(|i| i["type"] == "registry:block") {
            let Some(id) = name(item) else { continue };
            let description = item["description"]
                .as_str()
                .or_else(|| item["title"].as_str())
                .unwrap_or("");
            lines.push(format!(
                "{id}: {}",
                description.chars().take(140).collect::<String>()
            ));
        }
        if lines.is_empty() {
            return None;
        }
        return Some(format!(
            "Registry blocks (catalog only).\n{}",
            lines.join("\n")
        ));
    }
    if data["type"] != "registry:block" {
        return None;
    }
    let id = name(data)?;
    let files = data["files"].as_array()?;
    let mut code = String::new();
    let mut paths = vec![];
    for file in files {
        let Some(path) = file["path"].as_str() else {
            continue;
        };
        paths.push(path);
        if !path.ends_with(".json")
            && code.len() < 32000
            && let Some(source) = file["content"].as_str()
        {
            code.push_str(&format!("\n--- {path}\n{source}\n"));
        }
    }
    if code.is_empty() {
        return None;
    }
    Some(format!(
        "Block {id} · {url}\nFiles: {}\nSource preview:{code}",
        paths.join(", ")
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn registry_preview_is_vendor_neutral() {
        let url = Url::parse("https://ui.shadcn.com/r/styles/base-rhea/registry.json").unwrap();
        let list = json!({"items":[{"type":"registry:ui","name":"button"},{"type":"registry:block","name":"sidebar-07","description":"Compact navigation"}]});
        let text = registry(&url, &list).unwrap();
        assert!(text.contains("sidebar-07: Compact navigation") && !text.contains("button"));
        let mut block = json!({"type":"registry:block","name":"sidebar-07","files":[{"path":"demo.json","content":"dummy"},{"path":"page.tsx","content":"export default Page"}]});
        let text = registry(&url.join("sidebar-07.json").unwrap(), &block).unwrap();
        assert!(
            !text.contains("shadcn add")
                && text.contains("export default Page")
                && !text.contains("dummy")
        );
        assert!(
            !registry(
                &Url::parse("https://other.example/sidebar-07.json").unwrap(),
                &block
            )
            .unwrap()
            .contains("shadcn add")
        );
        block["name"] = json!("foo && echo");
        assert!(registry(&url, &block).is_none());
    }

    #[test]
    #[ignore = "live official registry"]
    fn live_web_fetch_blocks() {
        for (path, expected) in [
            ("registry", "sidebar-07:"),
            ("dashboard-01", "Block dashboard-01"),
        ] {
            let result = super::super::web::tool_web_fetch(
                "test",
                "registry",
                &json!({"url":format!("https://ui.shadcn.com/r/styles/base-rhea/{path}.json")}),
            )
            .unwrap();
            assert!(
                result.content.contains(expected),
                "{}",
                result.content.chars().take(120).collect::<String>()
            );
        }
    }
}
