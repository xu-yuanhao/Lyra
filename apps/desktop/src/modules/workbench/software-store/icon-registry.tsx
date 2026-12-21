import { Store } from "@lyra/icons";

import type { SoftwareStoreAppIconKey } from "./types";

const wrapIcon = (node: JSX.Element) => (
  <span className="lyra-file-manager-icon-shell" aria-hidden="true">
    {node}
  </span>
);

export const renderSoftwareStoreAppIcon = (
  iconKey: SoftwareStoreAppIconKey
): JSX.Element => {
  if (iconKey === "software-store-default") {
    return wrapIcon(<Store size={15} />);
  }
  return wrapIcon(<Store size={15} />);
};
