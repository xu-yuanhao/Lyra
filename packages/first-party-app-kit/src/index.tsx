import {
  createContext,
  createElement,
  useContext,
  type ComponentType,
  type CSSProperties,
  type ReactNode
} from "react";
import { createRoot, type Root } from "react-dom/client";

import type {
  HostContributionsV1,
  HostRegistrationV1,
  JsonValue,
  LyraAppInstanceV1,
  LyraAppModule,
  LyraHostApiV1,
  LyraNestedAppCreateRequestV1,
  LyraNestedAppSlotErrorV1,
  LyraNestedAppSlotsV1,
  WorkspaceTabV2
} from "@lyra/app-runtime";

import { useFirstPartyPresentation, type FirstPartyPresentationV1 } from "./use-first-party-presentation";
import { useFirstPartyWorkbenchChrome as useWorkbenchChromeRegistration, type FirstPartyWorkbenchChromeBuild } from "./use-first-party-workbench-chrome";
import { useNestedAppSlot } from "./use-nested-app-slot";
import { LyraAppState } from "./app-state";
export { LyraAppState, type LyraAppStateKind, type LyraAppStateProps } from "./app-state";
export {
  optionalFirstPartyCodeEditorService
} from "@lyra/workbench-ui-runtime";
export type {
  FirstPartyCodeDiffHandleV1,
  FirstPartyCodeDiffMountOptionsV1,
  FirstPartyCodeEditorCompletionItemV1,
  FirstPartyCodeEditorCompletionPositionV1,
  FirstPartyCodeEditorHandleV1,
  FirstPartyCodeEditorMountOptionsV1,
  FirstPartyCodeEditorPresentationV1,
  FirstPartyCodeEditorSelectionV1,
  FirstPartyCodeEditorServiceV1
} from "@lyra/workbench-ui-runtime";

declare global {
  /** Replaced by the private first-party app build from that package's version. */
  const __LYRA_APP_VERSION__: string;
}

export type FirstPartySurfaceProps = {
  readonly host: LyraHostApiV1;
  readonly appId: string;
  readonly instanceId: string;
  readonly route: string;
  readonly opaqueState: JsonValue;
  readonly slots: LyraNestedAppSlotsV1;
  readonly presentation: FirstPartyPresentationV1;
  readonly updateOpaqueState: (value: JsonValue) => void;
};

export type { FirstPartyPresentationV1 } from "./use-first-party-presentation";

const FirstPartySurfaceContext = createContext<FirstPartySurfaceProps | null>(null);

/** Access to the current private first-party surface and its Core-owned child slots. */
export const useFirstPartySurfaceContext = (): FirstPartySurfaceProps => {
  const context = useContext(FirstPartySurfaceContext);
  if (context === null) {
    throw new Error("First-party surface context is unavailable.");
  }
  return context;
};

export type { FirstPartyWorkbenchChromeBuild } from "./use-first-party-workbench-chrome";

export const useFirstPartyWorkbenchChrome = (
  ownerId: string,
  build: () => FirstPartyWorkbenchChromeBuild | null,
  deps: readonly unknown[]
): void => {
  const { host, instanceId } = useFirstPartySurfaceContext();
  useWorkbenchChromeRegistration(host, instanceId, ownerId, build, deps);
};

export type FirstPartyNestedAppSlotProps = {
  readonly slotId: string;
  /**
   * A complete descriptor restores a child. A create request lets Core pin the
   * current version and reports the resulting descriptor to the parent.
   */
  readonly child: WorkspaceTabV2 | LyraNestedAppCreateRequestV1;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly onDescriptorChange?: (descriptor: WorkspaceTabV2) => void;
  readonly renderError?: (
    error: LyraNestedAppSlotErrorV1,
    retry: () => void
  ) => ReactNode;
};

export const FirstPartyNestedAppSlot = ({
  slotId,
  child,
  className,
  style,
  onDescriptorChange,
  renderError
}: FirstPartyNestedAppSlotProps) => {
  const { slots } = useFirstPartySurfaceContext();
  const { childContainerRef, error, retry } = useNestedAppSlot(slots, { slotId, child, ...(onDescriptorChange === undefined ? {} : { onDescriptorChange }) });

  return <NestedAppSlotView {...{ slotId, className, style, renderError, childContainerRef, error, retry }} />;
};

const NestedAppSlotView = ({
  slotId, className, style, renderError, childContainerRef, error, retry
}: {
  slotId: string;
  className: FirstPartyNestedAppSlotProps["className"];
  style: FirstPartyNestedAppSlotProps["style"];
  renderError: FirstPartyNestedAppSlotProps["renderError"];
} & ReturnType<typeof useNestedAppSlot>) => {
  return (
    <div
      className={className}
      style={{ position: "relative", minWidth: 0, minHeight: 0, ...style }}
      data-lyra-nested-app-slot={slotId}
    >
      <div ref={childContainerRef} style={{ width: "100%", height: "100%" }} />
      {error === null ? null : (
        <div
          data-lyra-nested-app-error={error.code}
          data-lyra-repairable={String(error.repairable)}
          style={{ position: "absolute", inset: 0 }}
        >
          {renderError?.(error, retry) ?? (
            <LyraAppState
              kind="error"
              title={error.message}
              {...(error.repairable
                ? { actionLabel: "Retry", onAction: retry }
                : {})}
            />
          )}
        </div>
      )}
    </div>
  );
};

export type FirstPartySurfaceDefinition = {
  readonly title: string;
  readonly description: string;
  /** A real independently shipped application surface. Metadata-only entries retain the safe fallback. */
  readonly component?: ComponentType<FirstPartySurfaceProps>;
};

export type FirstPartyAppModuleDefinition = {
  readonly componentId: string;
  readonly version: string;
  readonly surfaces: Readonly<Record<string, FirstPartySurfaceDefinition>>;
  readonly contributions?: HostContributionsV1;
  readonly commandHandlers?: Readonly<Record<
    string,
    (host: LyraHostApiV1, input: JsonValue) => JsonValue | Promise<JsonValue>
  >>;
};

type FirstPartyInstance = LyraAppInstanceV1 & {
  readonly appId: string;
  readonly route: string;
  opaqueState: JsonValue;
};

const surfaceStyle = {
  boxSizing: "border-box",
  width: "100%",
  height: "100%",
  padding: "24px",
  color: "var(--lyra-text-primary, #202124)",
  background: "var(--lyra-surface-primary, #ffffff)",
  fontFamily: "var(--lyra-font-sans, system-ui, sans-serif)",
  overflow: "auto"
} as const;

const metadataStyle = {
  marginTop: "18px",
  padding: "12px",
  border: "1px solid var(--lyra-border-subtle, #d9dce1)",
  borderRadius: "8px",
  background: "var(--lyra-surface-secondary, #f7f8fa)",
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
  fontFamily: "var(--lyra-font-mono, ui-monospace, monospace)",
  fontSize: "12px"
} as const;

const DefaultFirstPartySurface = ({
  definition,
  instance
}: {
  readonly definition: FirstPartyAppModuleDefinition;
  readonly instance: FirstPartyInstance;
}) => {
  const surface = definition.surfaces[instance.appId] ?? {
    title: instance.appId,
    description: "This Lyra application surface is installed and ready."
  };
  return (
    <section style={surfaceStyle} data-lyra-component={definition.componentId}>
      <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 650 }}>{surface.title}</h1>
      <p style={{ margin: "8px 0 0", color: "var(--lyra-text-secondary, #62666d)" }}>
        {surface.description}
      </p>
      <pre style={metadataStyle}>{JSON.stringify({
        componentId: definition.componentId,
        version: definition.version,
        appId: instance.appId,
        route: instance.route,
        state: instance.opaqueState
      }, null, 2)}</pre>
    </section>
  );
};

const FirstPartySurface = ({
  definition,
  instance,
  host,
  slots,
  updateOpaqueState
}: {
  readonly definition: FirstPartyAppModuleDefinition;
  readonly instance: FirstPartyInstance;
  readonly host: LyraHostApiV1;
  readonly slots: LyraNestedAppSlotsV1;
  readonly updateOpaqueState: (value: JsonValue) => void;
}) => {
  const presentation = useFirstPartyPresentation(host);
  const surface = definition.surfaces[instance.appId];
  const SurfaceComponent = surface?.component;
  if (SurfaceComponent === undefined) {
    return createElement(DefaultFirstPartySurface, { definition, instance });
  }
  const props = {
    host,
    appId: instance.appId,
    instanceId: instance.instanceId,
    route: instance.route,
    opaqueState: instance.opaqueState,
    slots,
    presentation,
    updateOpaqueState
  };
  return createElement(
    FirstPartySurfaceContext.Provider,
    { value: props },
    createElement(SurfaceComponent, props)
  );
};

export const createFirstPartyAppModule = (
  definition: FirstPartyAppModuleDefinition
): LyraAppModule => {
  const declaredCommands = new Set(
    (definition.contributions?.commands ?? []).map(({ id }) => id)
  );
  const handledCommands = new Set(Object.keys(definition.commandHandlers ?? {}));
  if (
    declaredCommands.size !== handledCommands.size
    || [...declaredCommands].some((id) => !handledCommands.has(id))
  ) {
    throw new Error(`${definition.componentId} command contributions and handlers must match.`);
  }
  const instances = new Map<string, FirstPartyInstance>();
  const roots = new Map<string, Root>();
  const commandRegistrations: HostRegistrationV1[] = [];
  let host: LyraHostApiV1 | null = null;

  const open = ({
    appId,
    instanceId,
    route,
    opaqueState
  }: {
    readonly appId: string;
    readonly instanceId: string;
    readonly route: string;
    readonly opaqueState: JsonValue;
  }): FirstPartyInstance => {
    const instance = { instanceId, appId, route, opaqueState };
    instances.set(instanceId, instance);
    return instance;
  };

  return {
    id: definition.componentId,
    version: definition.version,
    ...(definition.contributions === undefined ? {} : { contributions: definition.contributions }),
    activate: (nextHost) => {
      host = nextHost;
      try {
        for (const [commandId, handler] of Object.entries(definition.commandHandlers ?? {})) {
          commandRegistrations.push(nextHost.registerCommand(
            commandId,
            (input) => handler(nextHost, input)
          ));
        }
      } catch (error) {
        for (const registration of commandRegistrations.splice(0)) {
          registration.dispose();
        }
        host = null;
        throw error;
      }
    },
    create: ({ appId, instanceId, route }) => open({
      appId,
      instanceId,
      route,
      opaqueState: {}
    }),
    restore: ({ appId, instanceId, route, opaqueState }) => open({
      appId,
      instanceId,
      route,
      opaqueState
    }),
    snapshot: ({ instanceId }) => instances.get(instanceId)?.opaqueState ?? {},
    mount: ({ instance, container, slots }) => {
      const current = instances.get(instance.instanceId);
      if (current === undefined || host === null) {
        throw new Error(`First-party app instance is unavailable: ${instance.instanceId}`);
      }
      roots.get(instance.instanceId)?.unmount();
      const root = createRoot(container);
      roots.set(instance.instanceId, root);
      root.render(createElement(FirstPartySurface, {
        definition,
        instance: current,
        host,
        slots,
        updateOpaqueState: (value: JsonValue) => {
          const active = instances.get(instance.instanceId);
          if (active !== undefined) {
            active.opaqueState = value;
          }
        }
      }));
    },
    unmount: ({ instanceId }) => {
      roots.get(instanceId)?.unmount();
      roots.delete(instanceId);
    },
    close: ({ instanceId }) => {
      roots.get(instanceId)?.unmount();
      roots.delete(instanceId);
      instances.delete(instanceId);
    },
    deactivate: () => {
      if (instances.size > 0) {
        throw new Error(`Cannot deactivate ${definition.componentId} with open instances.`);
      }
      for (const registration of commandRegistrations.splice(0)) {
        registration.dispose();
      }
      host = null;
    }
  };
};
