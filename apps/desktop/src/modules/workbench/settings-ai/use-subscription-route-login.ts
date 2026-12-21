import { useState } from "react";
import type { AgentModelCatalogSnapshot } from "../../../shared/agent";
import type { SettingsAiSubscriptionLoginBridge } from "./types";

export function useSubscriptionRouteLogin({
  loginBridge = null,
  routeId,
  baseUrl,
  onConnected,
}: {
  readonly loginBridge?: SettingsAiSubscriptionLoginBridge | null;
  readonly routeId: string;
  readonly baseUrl: string;
  readonly onConnected: (catalog?: AgentModelCatalogSnapshot | null) => void;
}) {
  const [flowId, setFlowId] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [userCode, setUserCode] = useState<string | null>(null);
  const [loginBaseUrl, setLoginBaseUrl] = useState<string | null>(null);
  const [account, setAccount] = useState("");
  const [callback, setCallback] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accountName, setAccountName] = useState<string | null>(null);
  const [accountAvatar, setAccountAvatar] = useState<string | null>(null);

  if (loginBridge === null) {
    return null;
  }

  const start = () => {
    setBusy(true);
    setMessage("Opening sign-in…");
    void loginBridge.startAccountLogin({
      provider: routeId,
      ...(routeId === "snowflake_cortex" && account.trim().length > 0
        ? { account: account.trim() }
        : {}),
    }).then((started) => {
      setFlowId(started.flowId);
      setAuthUrl(started.authUrl ?? null);
      setUserCode(started.userCode ?? null);
      setLoginBaseUrl(started.baseUrl ?? null);
      setMessage(started.instructions);
      if (started.authUrl) {
        void loginBridge.openExternal(started.authUrl);
      }
    }).catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : String(error));
    }).finally(() => setBusy(false));
  };

  const complete = (borrow: boolean) => {
    if (flowId === null && !borrow) {
      return;
    }
    setBusy(true);
    setMessage(borrow ? "Checking the local login…" : "Finishing sign-in…");
    void loginBridge.completeAccountLogin({
      provider: routeId,
      flowId,
      callbackInput: borrow ? "borrow" : callback,
      baseUrl: loginBaseUrl ?? (baseUrl.trim().length > 0 ? baseUrl.trim() : null),
      setDefault: false,
    }).then((response) => {
      const name = response.displayName ?? response.email ?? null;
      setAccountName(name);
      setAccountAvatar(response.avatarUrl ?? null);
      setMessage(response.message);
      setCallback("");
      onConnected(response.catalog);
    }).catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : String(error));
    }).finally(() => setBusy(false));
  };

  return {
    accountName, accountAvatar, account, setAccount, callback, setCallback,
    busy, userCode, authUrl, flowId, message, start, complete,
    showAccountInput: routeId === "snowflake_cortex",
    canBorrowLogin: routeId === "azure_openai"
  };
}
