use lyra_tool_fs_core::ToolFsRegistry;

#[test]
fn desktop_context_schemas_are_reachable() {
    let paths = "/tools/workbench/read_workspace,/tools/workbench/read_tab";
    if std::env::var("LYRA_CONTEXT_SCHEMA_CHILD").is_err() {
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .env("LYRA_CONTEXT_SCHEMA_CHILD", "1")
            .env("LYRA_DESKTOP_HOST_PATHS", paths)
            .status()
            .unwrap();
        assert!(status.success());
        return;
    }
    let registry = ToolFsRegistry::builtin();
    for path in paths.split(',') {
        let tool = registry.manifests().iter().find(|m| m.path == path).unwrap();
        assert!(tool.input_schema["$id"].is_string());
        let fields = &tool.input_schema["properties"];
        for key in ["detail", "offset", "maxChars", "entryOffset", "maxEntries"] {
            assert!(fields.get(key).is_some(), "{path}: {key}");
        }
        assert_eq!(fields.get("tabId").is_some(), path.ends_with("read_tab"));
    }
}
