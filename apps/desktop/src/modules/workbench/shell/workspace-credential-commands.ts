import type { JsonValue } from "@lyra/app-runtime";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import type { LoginManagerAuthMethodKind, LoginManagerFactSource } from "../../../shared/login-manager";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import { asRecord, optionalString, requiredString, toJsonValue } from "./workspace-command-input";

const CREDENTIAL_AUTH_METHOD_KINDS: readonly LoginManagerAuthMethodKind[] = [
  "site_session", "password", "passkey", "oauth", "sso", "magic_link", "unknown"
];
const CREDENTIAL_AUTH_METHOD_SOURCES: readonly LoginManagerFactSource[] = [
  "observed", "inferred", "manual", "unknown"
];
const authMethodKindOf = (value: JsonValue | undefined): LoginManagerAuthMethodKind =>
  typeof value === "string" && (CREDENTIAL_AUTH_METHOD_KINDS as readonly string[]).includes(value)
    ? value as LoginManagerAuthMethodKind
    : "unknown";
const authMethodSourceOf = (value: JsonValue | undefined): LoginManagerFactSource =>
  typeof value === "string" && (CREDENTIAL_AUTH_METHOD_SOURCES as readonly string[]).includes(value)
    ? value as LoginManagerFactSource
    : "unknown";

const requireSensitiveIntent = (
  input: Readonly<Record<string, JsonValue>>,
  expected: "user-reveal" | "user-copy" | "user-fill"
): void => {
  if (input.reason !== expected) {
    throw new Error(`Core credential action requires explicit ${expected} intent.`);
  }
};

export const registerWorkspaceCredentialCommands = (desktopApi: LyraDesktopApi | null) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readCredentials, async () => {
    const loginManager = desktopApi?.loginManager;
    if (loginManager === undefined) {
      throw new Error("Core credential manager is unavailable.");
    }
    return toJsonValue(await loginManager.list());
  }, "credentials:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.deleteCredential, async (value) => {
    const loginManager = desktopApi?.loginManager;
    if (loginManager === undefined) throw new Error("Core credential manager is unavailable.");
    return toJsonValue(await loginManager.deleteCredential({
      credentialId: requiredString(asRecord(value), "credentialId")
    }));
  }, "credentials:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.revealCredential, async (value) => {
    const loginManager = desktopApi?.loginManager;
    if (loginManager === undefined) throw new Error("Core credential manager is unavailable.");
    const input = asRecord(value);
    requireSensitiveIntent(input, "user-reveal");
    return toJsonValue(await loginManager.revealCredential({
      credentialId: requiredString(input, "credentialId"),
      reason: "user-reveal"
    }));
  }, "credentials:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.copyCredential, async (value) => {
    const loginManager = desktopApi?.loginManager;
    if (loginManager === undefined) throw new Error("Core credential manager is unavailable.");
    const input = asRecord(value);
    requireSensitiveIntent(input, "user-copy");
    const revealed = await loginManager.revealCredential({
      credentialId: requiredString(input, "credentialId"),
      reason: "user-copy"
    });
    if (navigator.clipboard?.writeText === undefined) {
      throw new Error("Core clipboard access is unavailable.");
    }
    await navigator.clipboard.writeText(revealed.password);
    return null;
  }, "credentials:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.fillCredential, async (value) => {
    const loginManager = desktopApi?.loginManager;
    if (loginManager === undefined) throw new Error("Core credential manager is unavailable.");
    const input = asRecord(value);
    requireSensitiveIntent(input, "user-fill");
    return toJsonValue(await loginManager.fillCredential({
      credentialId: requiredString(input, "credentialId"),
      reason: "user-fill"
    }));
  }, "credentials:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.clearCredentialSite, async (value) => {
    if (desktopApi?.loginManager === undefined) {
      throw new Error("Core credential manager is unavailable.");
    }
    const input = asRecord(value);
    const sessionId = optionalString(input, "sessionId");
    const origin = optionalString(input, "origin");
    const hostname = optionalString(input, "hostname");
    if (sessionId === undefined && origin === undefined && hostname === undefined) {
      throw new Error("Core credential site selector is required.");
    }
    const cleared = await desktopApi.loginManager.clearSite({
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(origin === undefined ? {} : { origin }),
      ...(hostname === undefined ? {} : { hostname })
    });
    await desktopApi.browser.clearSiteData({ origin: cleared.origin }).catch(() => undefined);
    return toJsonValue(cleared);
  }, "credentials:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.updateCredentialSession, async (value) => {
    const loginManager = desktopApi?.loginManager;
    if (loginManager === undefined) throw new Error("Core credential manager is unavailable.");
    const input = asRecord(value);
    const sessionId = optionalString(input, "sessionId");
    const origin = optionalString(input, "origin");
    const accountHint = input.accountHint;
    const notes = input.notes;
    const authMethodKind = optionalString(input, "authMethodKind");
    const authMethodObject = typeof input.authMethod === "object" && input.authMethod !== null && !Array.isArray(input.authMethod)
      ? input.authMethod as Readonly<Record<string, JsonValue>>
      : undefined;
    const authMethod = authMethodObject !== undefined
      ? {
          kind: authMethodKindOf(authMethodObject.kind),
          label: typeof authMethodObject.label === "string" ? authMethodObject.label : "",
          source: authMethodSourceOf(authMethodObject.source),
          confidence: typeof authMethodObject.confidence === "number" ? authMethodObject.confidence : 1
        }
      : authMethodKind !== undefined
        ? { kind: authMethodKindOf(authMethodKind), label: authMethodKind, source: "manual" as const, confidence: 1 }
        : undefined;
    return toJsonValue(await loginManager.updateSession({
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(origin === undefined ? {} : { origin }),
      ...(authMethod === undefined ? {} : { authMethod }),
      ...(accountHint === undefined ? {} : { accountHint: typeof accountHint === "string" && accountHint.length > 0 ? accountHint : null }),
      ...(notes === undefined ? {} : { notes: typeof notes === "string" && notes.length > 0 ? notes : null })
    }));
  }, "credentials:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.setCredentialCaptureEnabled, async (value) => {
    const loginManager = desktopApi?.loginManager;
    if (loginManager === undefined) throw new Error("Core credential manager is unavailable.");
    const input = asRecord(value);
    const enabled = input.enabled;
    if (typeof enabled !== "boolean") throw new Error("Credential capture enabled flag is required.");
    return toJsonValue(await loginManager.setCredentialCaptureEnabled(enabled));
  }, "credentials:write"),
];
