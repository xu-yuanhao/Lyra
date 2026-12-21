import { KeyRound } from "@lyra/icons";

import type { LoginManagerAppIconKey } from "./types";

const wrapIcon = (node: JSX.Element) => (
  <span className="lyra-file-manager-icon-shell" aria-hidden="true">
    {node}
  </span>
);

export const renderLoginManagerAppIcon = (
  iconKey: LoginManagerAppIconKey
): JSX.Element => {
  if (iconKey === "login-manager-default") {
    return wrapIcon(<KeyRound size={15} />);
  }
  return wrapIcon(<KeyRound size={15} />);
};
