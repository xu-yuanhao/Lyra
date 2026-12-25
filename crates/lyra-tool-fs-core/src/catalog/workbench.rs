use crate::model::ToolManifest;

pub(super) fn manifests() -> Vec<ToolManifest> {
    vec![
        super::s(
            "/tools/workbench/list_tabs",
            "workbench",
            "list_tabs",
            "List workbench tabs",
            "List connected host tabs.",
            Some("workbench_list_tabs"),
        ),
        super::s(
            "/tools/workbench/read_workspace",
            "workbench",
            "read_workspace",
            "Read workspace",
            "Read visible workspace state.",
            Some("workbench_read_workspace"),
        ),
        super::s(
            "/tools/workbench/read_tab",
            "workbench",
            "read_tab",
            "Read workbench tab",
            "Read one connected host tab.",
            Some("workbench_read_tab"),
        ),
        super::s(
            "/tools/workbench/capture_visual_evidence",
            "workbench",
            "capture_visual_evidence",
            "Capture workspace visual evidence",
            "Request visual evidence from the connected host.",
            Some("workbench_capture_visual_evidence"),
        ),
        super::s(
            "/tools/workbench/activate_tab",
            "workbench",
            "activate_tab",
            "Activate workbench tab",
            "Activate one connected host tab.",
            None,
        ),
        super::s(
            "/tools/workbench/close_tab",
            "workbench",
            "close_tab",
            "Close workbench tab",
            "Close one connected host tab.",
            None,
        ),
        super::s(
            "/tools/workbench/extract_tab_text",
            "workbench",
            "extract_tab_text",
            "Extract tab text",
            "Extract paginated text from one workbench tab.",
            Some("workbench_extract_tab_text"),
        ),
        super::s(
            "/tools/workbench/list_favorites",
            "workbench",
            "list_favorites",
            "List favorites",
            "List host bookmarks, including paths, web pages, and agent sessions.",
            Some("workbench_list_favorites"),
        ),
        super::s(
            "/tools/workbench/remove_favorite",
            "workbench",
            "remove_favorite",
            "Remove favorite",
            "Remove one Lyra favorite by id.",
            Some("workbench_remove_favorite"),
        ),
    ]
}
