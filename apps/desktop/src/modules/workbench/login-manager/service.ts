import type { WorkspaceAppTabOpenRequest } from "../workspace-tabs";
import type { LoginManagerAppIconKey } from "./types";

export const LOGIN_MANAGER_APP_ID = "login-manager" as const;
export const LOGIN_MANAGER_INSTANCE_ID = "login-manager" as const;
export const LOGIN_MANAGER_ICON_KEY = "login-manager-default" as const satisfies LoginManagerAppIconKey;

export const createLoginManagerAppRequest = (
  title: string
): WorkspaceAppTabOpenRequest => ({
  appId: LOGIN_MANAGER_APP_ID,
  appInstanceId: LOGIN_MANAGER_INSTANCE_ID,
  title,
  iconKey: LOGIN_MANAGER_ICON_KEY
});
