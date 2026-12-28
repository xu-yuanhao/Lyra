//! Resolve the interpreter before logging and approval. Do not probe by execution.
use super::tools::{self, ShellKind};
use serde_json::Value;
use std::{path::PathBuf, process::Command};

fn pwsh_path() -> PathBuf {
    PathBuf::from(std::env::var_os("ProgramFiles").unwrap_or_else(|| r"C:\Program Files".into()))
        .join(r"PowerShell\7\pwsh.exe")
}

pub(super) fn plan(input: &mut Value) {
    if ["background", "runInBackground"]
        .iter()
        .any(|k| input[*k] == true)
    {
        return;
    }
    let Some(command) = input["command"].as_str() else {
        return;
    };
    let from_bash = match input["shell"].as_str() {
        Some("powershell" | "pwsh") => false,
        None | Some("default") => match tools::detect_windows_shell() {
            ShellKind::GitBash => true,
            ShellKind::PowerShell | ShellKind::Pwsh => false,
            _ => return,
        },
        _ => return,
    };
    // Interpreter selection and script transport are orthogonal. An explicit
    // shell can still contain a launcher. Normalize only one complete layer.
    if let Some((shell, script)) = unwrap_launcher(command, from_bash) {
        if shell == "pwsh" && !pwsh_path().is_file() {
            return;
        }
        // An interpreter payload remains opaque to the Bash mutation classifier.
        input["routedInterpreter"] = Value::Bool(true);
        input["command"] = Value::String(script);
        input["shell"] = Value::from(shell);
    } else if from_bash && let Some(command) = protect_sequence(command) {
        input["command"] = Value::String(command);
        input["routedInterpreter"] = Value::Bool(true);
    }
}

// Keep Bash in charge of a sequence and its redirects. Only quote complete
// PowerShell payloads at the top level, never substitutions or heredocs.
fn protect_sequence(text: &str) -> Option<String> {
    if !text.contains(';') || !text.to_ascii_lowercase().contains("powershell") {
        return None;
    }
    let mut parser = tree_sitter::Parser::new();
    parser
        .set_language(&tree_sitter_bash::LANGUAGE.into())
        .ok()?;
    let tree = parser.parse(text, None)?;
    let root = tree.root_node();
    if root.has_error() || root.named_child_count() < 2 {
        return None;
    }
    let mut out = String::new();
    let mut end = 0;
    for node in root.named_children(&mut root.walk()) {
        if node.kind() != "command" {
            continue;
        }
        let source = &text[node.byte_range()];
        let Some(("powershell", script)) = standalone(source) else {
            continue;
        };
        let Some(open) = source.find('"') else {
            continue;
        };
        if source[..open].contains('\'') {
            continue;
        }
        out.push_str(&text[end..node.start_byte() + open]);
        out.push_str(&tools::single_quote_for_eval(&script));
        end = node.end_byte();
    }
    if end == 0 {
        return None;
    }
    out.push_str(&text[end..]);
    Some(out)
}

// Recognize a complete single invocation, never a substring of a pipeline.
// Do not drop unknown switches, -File, profile loading or outer substitutions.
fn standalone(text: &str) -> Option<(&'static str, String)> {
    unwrap_launcher(text, true)
}

fn unwrap_launcher(text: &str, from_bash: bool) -> Option<(&'static str, String)> {
    let (exe, mut rest) = text.trim().split_once([' ', '\t'])?;
    if exe.len() > "powershell.exe".len() {
        return None;
    }
    let name = exe.to_ascii_lowercase();
    let shell = match name.strip_suffix(".exe").unwrap_or(&name) {
        "powershell" => "powershell",
        "pwsh" => "pwsh",
        _ => return None,
    };
    let mut no_profile = false;
    loop {
        let (flag, tail) = rest
            .trim_start_matches([' ', '\t'])
            .split_once([' ', '\t'])?;
        rest = tail.trim_start_matches([' ', '\t']);
        match flag.to_ascii_lowercase().as_str() {
            "-noprofile" | "-nop" => no_profile = true,
            "-nologo" | "-noninteractive" => (),
            "-command" | "-c" if no_profile => break,
            _ => return None,
        }
    }
    let quote = rest.chars().next()?;
    if !matches!(quote, '\'' | '"') {
        return None;
    }
    let body = rest[1..].strip_suffix(quote)?;
    if body.is_empty() {
        return None;
    }
    if quote == '\'' {
        return (!body.contains('\'')).then(|| (shell, body.to_owned()));
    }
    let mut script = String::with_capacity(body.len());
    let mut chars = body.chars().peekable();
    let mut inner_string = false;
    let mut assigned = std::collections::HashSet::new();
    while let Some(c) = chars.next() {
        match c {
            '"' => return None,
            '\x60' if !from_bash => script.push(c),
            '\x60'
                if inner_string
                    && matches!(
                        chars.peek(),
                        Some('n' | 'r' | 't' | 'a' | 'b' | 'f' | 'v' | '0')
                    ) =>
            {
                script.push(c)
            }
            '\x60' => return None,
            '\\' => match chars.peek() {
                Some('"') => {
                    inner_string = !inner_string;
                    script.push(chars.next()?);
                }
                Some('\\' | '\x60') if from_bash => script.push(chars.next()?),
                Some('$') => script.push(chars.next()?),
                Some('\n' | '\r') | None => return None,
                _ => script.push(c),
            },
            '$' if from_bash => {
                let mut var = String::new();
                while chars
                    .peek()
                    .is_some_and(|x| x.is_ascii_alphanumeric() || *x == '_')
                {
                    var.push(chars.next()?);
                }
                if var.is_empty() || var.starts_with(|c: char| c.is_ascii_digit()) {
                    return None;
                }
                // Keep unbound variables with Bash. Track names assigned by
                // the PowerShell payload, independent of the host environment.
                let assignment = chars.clone().find(|c| !matches!(c, ' ' | '\t')) == Some('=');
                if assignment {
                    assigned.insert(var.to_ascii_lowercase());
                }
                let automatic = matches!(
                    var.to_ascii_lowercase().as_str(),
                    "_" | "null" | "true" | "false"
                ) || (var.eq_ignore_ascii_case("env")
                    && chars.peek() == Some(&':'));
                if !automatic && !assigned.contains(&var.to_ascii_lowercase()) {
                    return None;
                }
                script.push('$');
                script.push_str(&var);
            }
            _ => script.push(c),
        }
    }
    (!inner_string).then_some((shell, script))
}

/// Resolve only explicit WSL shares. Other UNC servers remain Windows paths.
pub(super) fn wsl_location(path: &std::path::Path) -> Option<(String, String)> {
    use std::path::{Component, Prefix};
    let mut parts = path.components();
    let Component::Prefix(prefix) = parts.next()? else {
        return None;
    };
    let (server, share) = match prefix.kind() {
        Prefix::UNC(host, distro) | Prefix::VerbatimUNC(host, distro) => (host, distro),
        _ => return None,
    };
    if !matches!(
        server.to_str()?.to_ascii_lowercase().as_str(),
        "wsl.localhost" | "wsl$"
    ) {
        return None;
    }
    let distro = share.to_str()?;
    if distro.is_empty() || distro.starts_with('-') {
        return None;
    }
    let mut linux = String::new();
    for component in parts {
        match component {
            Component::RootDir => (),
            Component::Normal(name) => {
                linux.push('/');
                linux.push_str(name.to_str()?);
            }
            _ => return None,
        }
    }
    if linux.is_empty() {
        linux.push('/');
    }
    Some((distro.to_owned(), linux))
}

pub fn windows_command_in(shell: &str, script: &str, cwd: &std::path::Path) -> Command {
    let launcher = script.split_whitespace().next().is_some_and(|word| {
        word.eq_ignore_ascii_case("wsl") || word.eq_ignore_ascii_case("wsl.exe")
    });
    let mut cmd = if !matches!(shell, "powershell" | "pwsh")
        && !launcher
        && let Some((distro, linux)) = wsl_location(cwd)
    {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        let mut child = Command::new(PathBuf::from(root).join(r"System32\wsl.exe"));
        child.args([
            "--distribution",
            &distro,
            "--cd",
            &linux,
            "--exec",
            "bash",
            "-c",
            script,
        ]);
        child
    } else {
        let mut child = windows_command(shell, script);
        if launcher && !matches!(shell, "powershell" | "pwsh") {
            child.env("MSYS2_ARG_CONV_EXCL", "*");
        }
        child
    };
    if !cwd.as_os_str().is_empty() {
        cmd.current_dir(cwd);
    }
    cmd
}

#[test]
fn wsl_share_maps_only_its_own_distribution() {
    for host in [
        r"\\wsl$\Ubuntu",
        r"\\?\UNC\wsl.localhost\Ubuntu",
        r"\\WSL.LOCALHOST\Ubuntu",
    ] {
        let path = PathBuf::from(host).join("home").join("a b");
        assert_eq!(
            wsl_location(&path),
            Some(("Ubuntu".into(), "/home/a b".into()))
        );
        let cmd = windows_command_in("default", "printf '%s' \"$PWD\"", &path);
        assert_eq!(cmd.get_args().nth(3).unwrap(), "/home/a b");
        assert_eq!(cmd.get_args().last().unwrap(), "printf '%s' \"$PWD\"");
        assert!(
            windows_command_in("powershell", "pwd", &path)
                .get_program()
                .to_string_lossy()
                .ends_with("powershell.exe")
        );
    }
    for path in [
        r"\\server\Ubuntu\home",
        r"C:\home",
        r"\\wsl.localhost.fake\Ubuntu\home",
    ] {
        assert!(wsl_location(std::path::Path::new(path)).is_none());
    }
}

// Both hosts use exactly the same shell-specific argv construction.
pub fn windows_command(shell: &str, script: &str) -> Command {
    match shell {
        "powershell" => powershell(script, false),
        "pwsh" => powershell(script, true),
        _ => tools::build_shell_command(
            tools::detect_windows_shell(),
            &tools::detected_shell_path(),
            script,
            None,
        )
        .into_std(),
    }
}
fn powershell(script: &str, modern: bool) -> std::process::Command {
    let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
    let exe =
        std::path::PathBuf::from(root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    // Save the last pipeline status before reporting a suppressed error.
    // Never turn useful stdout into a successful exit or replay a command.
    const REPORT: &str = r#"
if (-not $?) {
    if ($Error.Count) {
        [Console]::Error.WriteLine("Last PowerShell error: {0} [{1}] {2} at script line {3}, column {4}" -f @(
            $Error[0].FullyQualifiedErrorId
            $Error[0].CategoryInfo.Category
            $Error[0].InvocationInfo.MyCommand.Name
            [Math]::Max(1, $Error[0].InvocationInfo.ScriptLineNumber - 1)
            $Error[0].InvocationInfo.OffsetInLine
        ))
    }
    if ($LASTEXITCODE) { [Console]::Error.WriteLine("Last native exit: " + $LASTEXITCODE) }
    exit 1
}
"#;
    let mut cmd = std::process::Command::new(if modern { pwsh_path() } else { exe });
    cmd.args(["-NoProfile", "-NoLogo", "-NonInteractive", "-Command"])
        .arg(format!("{}{script}{REPORT}", tools::POWERSHELL_UTF8_PREFIX));
    cmd
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_outer_semantics() {
        for command in [
            r#"powershell -NoProfile -Command "$x=1" | head"#,
            r#"powershell -NoProfile -Command "$x=1; echo $HOME""#,
            r#"powershell -NoProfile -Command "$x=1; echo $userValue""#,
            r#"powershell -NoProfile -Command "$x=1; echo $1""#,
            r#"powershell -NoProfile -Command "$x=1; echo `pwd`""#,
            r#"powershell -NoProfile -Command "$x=1; echo $(pwd)""#,
            r#"powershell -NoProfile -Command "$x=1" > out"#,
            r#"powershell -NoProfile -Command "$x=1" && echo ok"#,
            r#"powershell -NoProfile -File x.ps1"#,
            r#"powershell -Command "Get-Date""#,
            r#"echo powershell -NoProfile -Command 'x'"#,
        ] {
            assert_eq!(standalone(command), None, "{command}");
        }
    }

    #[test]
    fn preserve_quoted_variables_and_literal_paths() {
        let raw = r#"powershell -NoProfile -Command "$ErrorActionPreference='Stop'
$b=1; $b | ForEach-Object { \"$_ $env:TEMP\\a b\" } 2>$null""#;
        let (_, script) = standalone(raw).unwrap();
        assert!(script.ends_with(r#"{ "$_ $env:TEMP\a b" } 2>$null"#));
        let raw = r#"powershell.exe -NoProfile -Command "1 | ForEach-Object { $_.Length }""#;
        assert!(standalone(raw).unwrap().1.contains("$_.Length"));
    }

    #[test]
    fn null_redirects_escapes_and_sequences() {
        let cmd = r#"powershell -NoProfile -Command "Get-Date 2>$null""#;
        assert_eq!(standalone(cmd).unwrap().1, "Get-Date 2>$null");
        let cmd = r#"powershell -NoProfile -Command "1 | ForEach-Object { $_.Message -split \"\x60n\" }""#;
        assert!(
            standalone(&cmd.replace("\\x60", "\x60"))
                .unwrap()
                .1
                .contains("\x60n")
        );
        let cmd = r#"echo before 2>NUL; powershell -NoProfile -Command "$l = 4; Write-Output $l""#;
        assert_eq!(
            protect_sequence(cmd).unwrap(),
            "echo before 2>NUL; powershell -NoProfile -Command '$l = 4; Write-Output $l'"
        );
    }

    #[test]
    fn explicit_shell_accepts_wrapped_scripts_without_double_expansion() {
        for body in [
            r#"foreach($p in $paths){$p}"#,
            r#"Get-Date 2>$null"#,
            r#"$_.Length"#,
            r#"Get-Item \\server\share"#,
        ] {
            let mut input = serde_json::json!({"shell":"powershell","command":format!("powershell -NoProfile -Command \"{body}\"")});
            plan(&mut input);
            assert_eq!(input["command"], body);
            assert!(tools::shell_input_requires_permission(&input));
        }
        for body in [
            r#"Get-Date | Format-List"#,
            r#"powershell -NoProfile -File example.ps1"#,
            r#"powershell -NoProfile -Command "Get-Date" | Out-String"#,
        ] {
            let mut input = serde_json::json!({"shell":"powershell","command":body});
            plan(&mut input);
            assert_eq!(input["command"], body);
        }
    }

    #[test]
    fn routes_once_before_permission() {
        let raw =
            r#"PowerShell.exe -NoProfile -Command "$os=42; 1 | ForEach-Object { \"$_ $os\" }""#;
        let (shell, script) = standalone(raw).unwrap();
        assert_eq!(script, r#"$os=42; 1 | ForEach-Object { "$_ $os" }"#);
        assert_eq!(shell, "powershell");
        if tools::detect_windows_shell() == ShellKind::GitBash {
            let mut input = serde_json::json!({"command":raw,"shell":"default"});
            plan(&mut input);
            assert_eq!(input["command"], script);
            assert!(tools::shell_input_requires_permission(&input));
            let original = input.clone();
            plan(&mut input);
            assert_eq!(original, input);
        }
        assert_eq!(standalone("pwsh -nop -c 'Get-Date'").unwrap().0, "pwsh");
    }
}

#[cfg(test)]
#[test]
#[ignore = "local Windows hardware queries"]
fn replay_local_windows_probes() {
    let dir = tempfile::tempdir().unwrap();
    for (i, raw) in [ r####"powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'
Write-Host '=== BATTERY ==='
Get-CimInstance Win32_Battery | Select-Object Name,BatteryStatus,EstimatedChargeRemaining,EstimatedRunTime,Voltage | Format-List
if(Get-CimInstance Win32_Battery){ $b=Get-WmiObject -Class BatteryStatus -Namespace root\wmi; $b | Format-List * }
Write-Host '=== POWER ==='
powercfg /batteryreport /output \"$env:TEMP\\battery-report.html\" 2>$null
Write-Host 'battery report generated:' (Test-Path \"$env:TEMP\\battery-report.html\")""####,r####"powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'
Write-Host '=== SYSTEM ==='
Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,LastBootUpTime,@{n='UptimeDays';e={[math]::Round(((Get-Date)-$_.LastBootUpTime).TotalDays,1)}},@{n='FreeMemGB';e={[math]::Round($_.FreePhysicalMemory/1MB,2)}},@{n='TotalMemGB';e={[math]::Round($_.TotalVisibleMemorySize/1MB,2)}} | Format-List
Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed | Format-List
Get-CimInstance Win32_BIOS | Select-Object Manufacturer,SMBIOSBIOSVersion,ReleaseDate | Format-List
Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer,Product | Format-List""####,r####"powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'
Write-Host '=== DISKS ==='
Get-PhysicalDisk | Select-Object FriendlyName,MediaType,HealthStatus,OperationalStatus,Size | Format-Table -AutoSize
Get-Volume | Where-Object {$_.DriveLetter} | Select-Object DriveLetter,FileSystemLabel,@{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}},@{n='FreeGB';e={[math]::Round($_.SizeRemaining/1GB,1)}},@{n='FreePct';e={[math]::Round($_.SizeRemaining/$_.Size*100,1)}},HealthStatus | Format-Table -AutoSize
Write-Host '=== DISK HEALTH ==='
Get-PhysicalDisk | Get-StorageReliabilityCounter | Select-Object DeviceId,Temperature,ReadErrorsTotal,WriteErrorsTotal,PowerOnHours | Format-Table -AutoSize""#### ].into_iter().enumerate() {
        let mut input=serde_json::json!({"command":raw,"shell":"default"});
        plan(&mut input);
        assert_eq!(input["shell"], "powershell");
        let start=std::time::Instant::now();
        let out=windows_command("powershell",input["command"].as_str().unwrap())
            .env("TEMP",dir.path()).env("TMP",dir.path()).current_dir(dir.path()).output().unwrap();
        let stdout=String::from_utf8_lossy(&out.stdout);
        eprintln!("case {i} {:?} {:?} len={} err={}",start.elapsed(),out.status.code(),stdout.len(),String::from_utf8_lossy(&out.stderr).chars().take(110).collect::<String>());
        assert!(out.status.success());
        match i {
            0=>assert!(dir.path().join("battery-report.html").exists()),
            1=>assert!(stdout.contains("UptimeDays") && stdout.contains("FreeMemGB")),
            _=>assert!(stdout.contains("FreeGB") && stdout.contains("FreePct")),
        }
    }
}
