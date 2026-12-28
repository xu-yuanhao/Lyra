use lyra_agent_runtime::prompt_contract::current_prompt_runtime_contract;
use lyra_agent_runtime::prompt_policy::{
    build_system_prompt_report, PersonaContext, PromptAccounting, PromptBuildReport,
    PromptDeliveryMode, PromptPolicyInput,
};
use serde_json::{json, Value};

fn persona() -> PersonaContext {
    PersonaContext {
        current_time: Some("Monday, June 22, 2026, 9:30 AM GMT+8".to_string()),
        location_label: Some("Shanghai, China".to_string()),
        device_summary: Some("macOS arm64 · Lyra test fixture".to_string()),
        user_name: Some("petehsu".to_string()),
        current_epoch_ms: Some(1750966200000),
        timezone: Some("Asia/Shanghai".to_string()),
        timezone_offset_minutes: Some(480),
        screen_width: Some(2560),
        screen_height: Some(1600),
        screen_scale_factor: Some(2.0),
        screen_display_count: Some(1),
    }
}

fn accounting() -> PromptAccounting {
    PromptAccounting {
        system_budget: 1200,
        tools_budget: 800,
        memory_budget: 600,
        history_budget: 400,
        artifact_budget: 200,
    }
}

fn runtime_context(scene: &str) -> Value {
    json!({
        "identity": "Lyra",
        "planPhase": "none",
        "scene": scene,
        "memoryLayers": {
            "workingMemory": {
                "latestUserIntent": "inspect the current browser page and cite it"
            },
            "pinnedContext": [
                {
                    "kind": "repo",
                    "title": "Lyra",
                    "summary": "Dynamic prompt delivery refactor"
                }
            ],
            "systemRecall": [
                {
                    "summary": "Prompt prose should live in prompt templates, not Rust helper strings."
                }
            ]
        },
        "spatiotemporal": {
            "session": {
                "startedAt": "2026-06-22T09:10:00Z",
                "ageSeconds": 1200,
                "turnCount": 5,
                "secondsSinceLastInteraction": 3
            },
            "workspace": {
                "windowWidth": 1440,
                "windowHeight": 900,
                "layoutMode": "single",
                "paneCount": 1,
                "activeTab": {"title":"Lyra · workbench","kind":"page","tabId":"sample"},
                "activeTabKind": "page"
            }
        }
    })
}

fn memory_prompt() -> &'static str {
    "Project: Lyra dynamic prompt delivery\nPreference: keep deferred capabilities in ToolSearch instead of always-on system prompt"
}

fn full_report() -> PromptBuildReport {
    build_system_prompt_report(&PromptPolicyInput {
        runtime_context: runtime_context("browser"),
        persona: persona(),
        memory_prompt: memory_prompt().to_string(),
        accounting: accounting(),
        delivery_mode: Some(PromptDeliveryMode::Full),
        ..PromptPolicyInput::default()
    })
}

fn lean_report(previous_prompt_hash: String) -> PromptBuildReport {
    build_system_prompt_report(&PromptPolicyInput {
        runtime_context: runtime_context("general"),
        persona: persona(),
        memory_prompt: memory_prompt().to_string(),
        accounting: accounting(),
        delivery_mode: Some(PromptDeliveryMode::LeanExperimental),
        previous_runtime_contract: Some(
            serde_json::to_value(current_prompt_runtime_contract()).expect("contract json"),
        ),
        previous_prompt_hash: Some(previous_prompt_hash),
        ..PromptPolicyInput::default()
    })
}

fn prompt_projection(report: &PromptBuildReport) -> Value {
    json!({
        "promptMode": report.prompt_mode,
        "refreshReason": report.refresh_reason,
        "contract": report.contract,
        "stablePromptHash": report.stable_prompt_hash,
        "sectionHashes": report.section_hashes,
        "sections": report.sections,
        "sceneModules": report.scene_modules,
        "missedModuleRecovery": report.missed_module_recovery,
        "estimatedPromptTokens": report.estimated_prompt_tokens,
        "estimatedSavedTokens": report.estimated_saved_tokens,
        "omittedStableTokens": report.omitted_stable_tokens,
        "prefixCacheEligibleTokens": report.prefix_cache_eligible_tokens,
        "prompt": report.prompt,
    })
}

fn pretty(value: &Value) -> String {
    serde_json::to_string_pretty(value).expect("snapshot json")
}

#[test]
fn full_prompt_report_snapshot() {
    let report = full_report();
    insta::assert_snapshot!("full_prompt_report", pretty(&prompt_projection(&report)));
}

#[test]
fn lean_prompt_report_snapshot() {
    let full = full_report();
    let report = lean_report(full.stable_base_hash);
    insta::assert_snapshot!("lean_prompt_report", pretty(&prompt_projection(&report)));
}

#[test]
fn product_guidance_preserves_project_and_user_context() {
    for (project, intent) in [
        (
            "Windows desktop, existing component kit",
            "Add a settings page",
        ),
        ("Android Kotlin", "Use native views"),
        ("Marketing site", "Create a bespoke landing page"),
        ("Teaching project", "Show a deliberately broken layout"),
    ] {
        let report = build_system_prompt_report(&PromptPolicyInput {
            project_instructions: project.to_string(),
            runtime_context: json!({"memoryLayers":{"workingMemory":{"latestUserIntent":intent}}}),
            ..PromptPolicyInput::default()
        });
        assert!(report.prompt.contains(project));
        assert_eq!(
            report
                .prompt
                .matches("select a mature styled component library")
                .count(),
            1
        );
        assert!(!report.prompt.contains("design_quality"));
        let craft = report.sections.iter().find(|s| s.id == "P0.craft").unwrap();
        assert!(craft.estimated_tokens < 404);
    }
}


#[test]
fn both_modes_use_one_ai_role_and_keep_device_facts_separate_from_identity() {
    let full = full_report();
    let lean = lean_report(full.stable_base_hash.clone());
    for report in [full, lean] {
        assert_eq!(report.prompt.matches("You are Lyra, a general-purpose AI agent").count(), 1);
        assert!(report.prompt.contains("Use docs as leads only"));
        assert!(report.prompt.contains("including custom kits"));
        assert!(report.prompt.contains("Services own business rules"));
        assert!(report.turn_tail_prompt.contains("macOS arm64"));
        assert!(!report.prompt.contains("petehsu"));
        assert!(!report.prompt.contains("hired by"));
        assert!(!report.prompt.contains("You work at Lyra"));
    }
}
