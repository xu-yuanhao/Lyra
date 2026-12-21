import type { SettingsAiModel } from "./types";
import { resolveElectronFilePath } from "@workbench/shell/electron-file-path";

export const resolveDroppedSkillInput = (dataTransfer: DataTransfer): string | null => {
  for (const file of Array.from(dataTransfer.files)) {
    const path = resolveElectronFilePath(file);
    if (path !== null) return path;
  }
  return (dataTransfer.getData("text/uri-list") || dataTransfer.getData("text/plain")).trim() || null;
};

type ParsedSkillInstallInput =
  | {
    readonly kind: "git";
    readonly ref: string | null;
    readonly subdir: string | null;
    readonly url: string;
  }
  | {
    readonly kind: "local";
    readonly sourcePath: string;
  };

const decodeSkillPathPart = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const trimNullable = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim() ?? "";
  return trimmed.length === 0 ? null : trimmed;
};

const skillUrlParam = (url: URL, key: string): string | null => {
  const hash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const hashParams = hash.includes("=") ? new URLSearchParams(hash) : null;
  return trimNullable(url.searchParams.get(key) ?? hashParams?.get(key) ?? null);
};

const stripSkillUrlMetadata = (url: URL): string => {
  const clone = new URL(url.href);
  clone.search = "";
  clone.hash = "";
  return clone.toString();
};

export const parseSkillInstallInput = (value: string): ParsedSkillInstallInput | null => {
  const input = value.trim().replace(/^['"]|['"]$/gu, "");
  if (input.length === 0) return null;

  if (/^[\w.-]+\/[\w.-]+$/u.test(input)) {
    const parts = input.split("/");
    const owner = parts[0] ?? "";
    const repo = parts[1] ?? "";
    return {
      kind: "git",
      url: `https://github.com/${owner}/${repo.replace(/\.git$/u, "")}.git`,
      ref: null,
      subdir: null,
    };
  }

  const urlInput = input.startsWith("github.com/") ? `https://${input}` : input;
  try {
    const url = new URL(urlInput);
    if (url.protocol === "file:") {
      return {
        kind: "local",
        sourcePath: decodeSkillPathPart(url.pathname),
      };
    }
    if (url.hostname === "github.com" || url.hostname.endsWith(".github.com")) {
      const parts = url.pathname.split("/").filter(Boolean).map(decodeSkillPathPart);
      const owner = parts[0] ?? "";
      const repo = (parts[1] ?? "").replace(/\.git$/u, "");
      if (owner.length > 0 && repo.length > 0) {
        const sourceIndex = parts.findIndex((part) => part === "tree" || part === "blob");
        const ref = sourceIndex >= 0
          ? trimNullable(parts[sourceIndex + 1])
          : skillUrlParam(url, "ref");
        const subdirParts = sourceIndex >= 0 ? parts.slice(sourceIndex + 2) : [];
        if (subdirParts.at(-1)?.toLocaleLowerCase() === "skill.md") {
          subdirParts.pop();
        }
        const subdir = sourceIndex >= 0
          ? trimNullable(subdirParts.join("/"))
          : skillUrlParam(url, "subdir") ?? skillUrlParam(url, "path");
        return {
          kind: "git",
          url: `https://github.com/${owner}/${repo}.git`,
          ref,
          subdir,
        };
      }
    }

    return {
      kind: "git",
      url: stripSkillUrlMetadata(url),
      ref: skillUrlParam(url, "ref"),
      subdir: skillUrlParam(url, "subdir") ?? skillUrlParam(url, "path"),
    };
  } catch {
    if (/^(git@|ssh:\/\/|git:\/\/)/iu.test(input) || /\.git(?:$|[?#/])/iu.test(input)) {
      return {
        kind: "git",
        url: input,
        ref: null,
        subdir: null,
      };
    }
  }

  return {
    kind: "local",
    sourcePath: input,
  };
};

export const installSkill = async (model: Pick<SettingsAiModel, "installAgentSkillFromGit" | "installAgentSkillFromLocal">, parsed: ParsedSkillInstallInput): Promise<void> => {
  if (parsed.kind === "git") {
    await model.installAgentSkillFromGit?.({
      url: parsed.url,
      ref: parsed.ref,
      subdir: parsed.subdir,
    });
  } else {
    await model.installAgentSkillFromLocal?.({ sourcePath: parsed.sourcePath });
  }
};
