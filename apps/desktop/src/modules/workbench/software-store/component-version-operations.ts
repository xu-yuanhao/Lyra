import { beginWorkspaceAppVersionActivation, loadInstalledWorkspaceAppModule } from "../workspace-apps";
import { toUserError, type ComponentSoftwareItem } from "./catalog-model";
import type { SoftwareStoreSurfaceProps } from "./types";

export const SOFTWARE_STORE_OPERATION_CANCELLED = Symbol("software-store-operation-cancelled");

export const createComponentVersionOperations = ({ desktopApi, labels, confirm, runOperation }: {
  readonly desktopApi: SoftwareStoreSurfaceProps["desktopApi"];
  readonly labels: SoftwareStoreSurfaceProps["labels"];
  readonly confirm: (message: string) => boolean;
  readonly runOperation: (label: string, operation: () => Promise<string | void | typeof SOFTWARE_STORE_OPERATION_CANCELLED>) => Promise<void>;
}) => {
  const activateComponent = (item: ComponentSoftwareItem): void => {
    const isCore = item.component.kind === "core";
    void runOperation(isCore ? labels.restartAndApply : labels.activate, async () => {
      if (desktopApi?.components === undefined) {
        throw new Error(labels.unavailable);
      }
      const assessment = await desktopApi.components.assessActivation(item.component.componentId);
      if (assessment.requiresConfirmation) {
        const permissions = assessment.addedPermissions.length === 0
          ? ""
          : `\n\nNew permissions:\n${assessment.addedPermissions.join("\n")}`;
        const accepted = confirm(
          `This component update requires confirmation.\n\n${assessment.reasons.join("\n")}${permissions}`
        );
        if (!accepted) {
          return SOFTWARE_STORE_OPERATION_CANCELLED;
        }
      }
      const activationRequest = {
        componentId: item.component.componentId,
        confirmedReasons: assessment.reasons
      };
      if (isCore) {
        if (!confirm(labels.coreRestartConfirm)) {
          return SOFTWARE_STORE_OPERATION_CANCELLED;
        }
        await desktopApi.components.applyCore(activationRequest);
        return labels.coreUpdateStarting;
      }
      if (item.component.kind !== "app") {
        await desktopApi.components.activate(activationRequest);
        return;
      }
      const targetVersion = item.component.pending;
      if (targetVersion === undefined) {
        throw new Error(`No pending app version is available for ${item.component.componentId}.`);
      }
      await loadInstalledWorkspaceAppModule({
        components: desktopApi.components,
        componentId: item.component.componentId,
        version: targetVersion
      });
      const rendererActivation = beginWorkspaceAppVersionActivation(
        item.component.componentId,
        targetVersion,
        {
          ...(item.component.active === undefined
            ? {}
            : { expectedActiveVersion: item.component.active })
        }
      );
      let diskActivated = false;
      try {
        const activated = await desktopApi.components.activate(activationRequest);
        diskActivated = true;
        if (activated.componentId !== item.component.componentId) {
          throw new Error(`Component activation returned the wrong component: ${activated.componentId}`);
        }
        if (activated.active === undefined) {
          throw new Error(`Component activation did not return an active version: ${activated.componentId}`);
        }
        await rendererActivation.commit(activated.active);
      } catch (activationError) {
        rendererActivation.cancel();
        if (diskActivated) {
          try {
            await desktopApi.components.rollback(item.component.componentId);
          } catch (rollbackError) {
            console.error(
              "[lyra-software-store] failed to compensate app activation",
              rollbackError
            );
            throw new Error(
              `${toUserError(activationError)} Automatic disk rollback also failed: ${toUserError(rollbackError)}`
            );
          }
        }
        throw activationError;
      }
    });
  };

  const rollbackComponent = (item: ComponentSoftwareItem): void => {
    void runOperation(labels.rollback, async () => {
      if (desktopApi?.components === undefined) {
        throw new Error(labels.unavailable);
      }
      if (item.component.kind !== "app") {
        await desktopApi.components.rollback(item.component.componentId);
        return;
      }
      const targetVersion = item.component.previous;
      if (targetVersion === undefined) {
        throw new Error(`No previous app version is available for ${item.component.componentId}.`);
      }
      await loadInstalledWorkspaceAppModule({
        components: desktopApi.components,
        componentId: item.component.componentId,
        version: targetVersion
      });
      const rendererActivation = beginWorkspaceAppVersionActivation(
        item.component.componentId,
        targetVersion,
        {
          ...(item.component.active === undefined
            ? {}
            : { expectedActiveVersion: item.component.active })
        }
      );
      let diskRolledBack = false;
      try {
        const rolledBack = await desktopApi.components.rollback(item.component.componentId);
        diskRolledBack = true;
        if (rolledBack.componentId !== item.component.componentId) {
          throw new Error(`Component rollback returned the wrong component: ${rolledBack.componentId}`);
        }
        if (rolledBack.active === undefined) {
          throw new Error(`Component rollback did not return an active version: ${rolledBack.componentId}`);
        }
        await rendererActivation.commit(rolledBack.active);
      } catch (rollbackError) {
        rendererActivation.cancel();
        if (diskRolledBack) {
          try {
            await desktopApi.components.rollback(item.component.componentId);
          } catch (restoreError) {
            console.error(
              "[lyra-software-store] failed to compensate app rollback",
              restoreError
            );
            throw new Error(
              `${toUserError(rollbackError)} Automatic disk restore also failed: ${toUserError(restoreError)}`
            );
          }
        }
        throw rollbackError;
      }
    });
  };
  return { activateComponent, rollbackComponent };
};
