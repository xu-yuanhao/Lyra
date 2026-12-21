import {
  useState,
  useRef,
  useEffect,
  type CSSProperties,
  type FormEvent,
  type ReactNode
} from "react";
import { useComposerToolbarLabelMode } from "./composer-toolbar-labels";
import type {
  AgentPageCitation,
  AgentTranscriptCitation
} from "../../../../../../shared/agent";
import {
  AlertTriangle,
  ArrowUp,
  Camera,
  CircleAlert,
  File as FileIcon,
  LayoutGrid,
  Monitor,
  Plus,
  Settings2,
  Shield,
  ShieldAlert,
  Terminal
} from "@lyra/icons";
import {
  AppButton,
  AppIconButton,
  AppMenu,
  AppMenuContent,
  AppMenuItem,
  AppMenuSub,
  AppMenuSubContent,
  AppMenuSubTrigger,
  AppMenuTrigger,
  AppModelMenu,
  AppSelect,
  AppStatusMessage,
  type AppModelMenuGroup,
  type AppModelMenuSubmenu
} from "@renderer/ui/components";
import {
  CitationComposerInput,
  type CitationComposerInputHandle
} from "./CitationComposerInput";
import {
  hasComposerContent,
  type ComposerInsertableCitation,
  type ComposerSegment
} from "./message-citation";
import { useComposerSend } from "./use-composer-send";
import { resolveComposerModelSelection } from "./composer-model-selection";
import {
  composerModelTriggerLabel,
  groupComposerModelsByProvider
} from "./composer-model";
import { useComposerAttachmentRequest } from "./use-composer-attachment-request";
import {
  ComposerAttachMenuLeadingIcon,
  TerminalTabAttachMenuIcon,
  WorkspaceTabAttachMenuIcon
} from "./composer-attach-menu-icons";
import { buildTerminalTabPageCitation } from "./terminal-tab-citation";
import { resolveWorkspaceTabAttachment } from "./workspace-tab-citation";
import { t } from "@workbench/i18n";
import type { TerminalDockTab } from "../../../../terminal-dock/types";
import type { WorkspaceTab } from "../../../../workspace-tabs/types";
import type {
  AgentImageAttachment,
  ComposerModelControls,
  ComposerPermissionModeControls
} from "../../core/types";
import type { AgentFileAttachment } from "./composer-file";
import { AgentProviderBrandIcon } from "../../../../agent-provider-brand-icon";



const TOOLBAR_ICON_SIZE = 14;
const TOOLBAR_ICON_STROKE_WIDTH = 2.1;
const PERMISSION_MODE_ICON_SIZE = 12;
const SEND_LOGO_BURST_MS = 560;
const LYRA_COMPOSER_SEND_LOGO_URL = new URL(
  "../../../../../../renderer/assets/brand/lyra-mark.svg",
  import.meta.url
).toString();
const SEND_LOGO_STYLE = {
  "--lyra-agents-composer-send-logo-url": `url("${LYRA_COMPOSER_SEND_LOGO_URL}")`
} as CSSProperties;
type PermissionPickerValue = "approval" | "full_auto" | "autonomous" | "custom";

const permissionModeIcon = (mode: PermissionPickerValue) => {
  const iconProps = { size: PERMISSION_MODE_ICON_SIZE, strokeWidth: TOOLBAR_ICON_STROKE_WIDTH };
  switch (mode) {
    case "approval":
      return <Shield {...iconProps} />;
    case "full_auto":
      return <ShieldAlert {...iconProps} />;
    case "autonomous":
      return <AlertTriangle {...iconProps} />;
    case "custom":
      return <Settings2 {...iconProps} />;
  }
};

const reasoningEffortLabel = (option: string): string => {
  switch (option) {
    case "default":
      return t("lyra-agents-composer.reasoningEffortDefault");
    case "none":
      return t("ai.reasoningEffortNone");
    case "minimal":
      return t("ai.reasoningEffortMinimal");
    case "low":
      return t("ai.reasoningEffortLow");
    case "medium":
      return t("ai.reasoningEffortMedium");
    case "high":
      return t("ai.reasoningEffortHigh");
    case "xhigh":
      return t("ai.reasoningEffortXHigh");
    case "max":
      return t("ai.reasoningEffortMax");
    default:
      return option;
  }
};

export { composerModelTriggerLabel } from "./composer-model";

export function Composer({
  onDismissScreenshotPreview,
  onSend,
  onCaptureWorkspaceScreenshot,
  onCaptureWindowScreenshot,
  onPickFileFromFileManager,
  onImageAttachmentClick,
  onLinkClick,
  workspaceTabs = [],
  terminalTabs = [],
  modelControls,
  permissionModeControls,
  topSlot,
  modeSlot,
  onOpenModelSettings,
  disabledReason,
  isTurnRunning,
  onCancelTurn,
  onTranscriptCitationClick,
  onPageCitationClick,
  pendingCitation = null,
  pendingCitationNonce = 0,
  pendingImages = [],
  pendingImagesNonce = 0,
  pendingFiles = [],
  pendingFilesNonce = 0,
}: {
  onDismissScreenshotPreview?: () => void;
  onSend: (
    text: string,
    images?: readonly AgentImageAttachment[],
    citations?: readonly AgentTranscriptCitation[],
    pageCitations?: readonly AgentPageCitation[],
    fileCitations?: readonly AgentFileAttachment[],
    segments?: readonly ComposerSegment[]
  ) => Promise<void> | void;
  onTranscriptCitationClick?: (citation: AgentTranscriptCitation) => void;
  onPageCitationClick?: (citation: AgentPageCitation) => void;
  pendingCitation?: ComposerInsertableCitation | null;
  pendingCitationNonce?: number;
  pendingImages?: readonly AgentImageAttachment[];
  pendingImagesNonce?: number;
  pendingFiles?: readonly AgentFileAttachment[];
  pendingFilesNonce?: number;
  onCaptureWorkspaceScreenshot?: () => Promise<AgentImageAttachment | null>;
  onCaptureWindowScreenshot?: () => Promise<AgentImageAttachment | null>;
  onPickFileFromFileManager?: () => Promise<
    | { readonly kind: "image"; readonly attachment: AgentImageAttachment }
    | { readonly kind: "file"; readonly attachment: AgentFileAttachment }
    | null
  >;
  onImageAttachmentClick?: (image: AgentImageAttachment) => void;
  onLinkClick?: (url: string, title?: string) => void;
  workspaceTabs?: readonly WorkspaceTab[];
  terminalTabs?: readonly TerminalDockTab[];
  modelControls?: ComposerModelControls | null;
  permissionModeControls?: ComposerPermissionModeControls | null;
  topSlot?: ReactNode;
  modeSlot?: ReactNode;
  onOpenModelSettings?: () => Promise<void>;
  disabledReason?: string | undefined;
  isTurnRunning: boolean;
  onCancelTurn: () => Promise<void> | void;
}) {
  const [segments, setSegments] = useState<ComposerSegment[]>([]);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [attachmentSubmenuId, setAttachmentSubmenuId] = useState<string | null>(null);
  const { attachmentBusy, requestAttachment } = useComposerAttachmentRequest();
  const [sendLogoVisible, setSendLogoVisible] = useState(false);
  const composerRootRef = useRef<HTMLFormElement>(null);
  const composerInputRef = useRef<CitationComposerInputHandle>(null);
  const sendLogoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSendLogoBurst = () => {
    if (sendLogoTimerRef.current !== null) {
      clearTimeout(sendLogoTimerRef.current);
    }
    setSendLogoVisible(true);
    sendLogoTimerRef.current = setTimeout(() => {
      setSendLogoVisible(false);
      sendLogoTimerRef.current = null;
    }, SEND_LOGO_BURST_MS);
  };

  const { submit, sendBusy, sendError, cancelBusy, cancelTurn } = useComposerSend({
    onCancelTurn,
    disabled: disabledReason !== undefined,
    readSegments: () => composerInputRef.current?.readSegments() ?? segments,
    onSend,
    onStart: showSendLogoBurst,
    onSuccess: () => {
      setSegments([]);
      composerInputRef.current?.clear();
      setAttachmentMenuOpen(false);
    }
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  const pickFileAttachment = () => requestAttachment(
    onPickFileFromFileManager,
    (result) => {
        if (result.kind === "image") {
          composerInputRef.current?.insertImage(result.attachment);
        } else {
          composerInputRef.current?.insertFile(result.attachment);
        }
        composerInputRef.current?.focus();
    },
    () => {
      setAttachmentMenuOpen(false);
      setAttachmentSubmenuId(null);
    }
  );

  const insertWorkspaceTabCitation = (tab: WorkspaceTab) => {
    const attachment = resolveWorkspaceTabAttachment(tab);
    if (attachment.kind === "image") {
      composerInputRef.current?.insertImage(attachment.image);
    } else {
      composerInputRef.current?.insertCitation(attachment);
    }
    composerInputRef.current?.focus();
    setAttachmentMenuOpen(false);
    setAttachmentSubmenuId(null);
  };

  const insertTerminalTabCitation = (tab: TerminalDockTab) => {
    composerInputRef.current?.insertCitation({
      kind: "page",
      citation: buildTerminalTabPageCitation(tab, workspaceTabs)
    });
    composerInputRef.current?.focus();
    setAttachmentMenuOpen(false);
    setAttachmentSubmenuId(null);
  };

  const captureAttachment = (
    capture: (() => Promise<AgentImageAttachment | null>) | undefined
  ) => requestAttachment(capture, (attachment) => {
    composerInputRef.current?.insertImage(attachment);
    composerInputRef.current?.focus();
  }, () => setAttachmentMenuOpen(false));

  const handleImageAttachmentsAccepted = (attachments: readonly AgentImageAttachment[]) => {
    for (const attachment of attachments) {
      composerInputRef.current?.insertImage(attachment);
    }
    if (attachments.length > 0) {
      composerInputRef.current?.focus();
      onDismissScreenshotPreview?.();
    }
  };

  useEffect(() => {
    if (pendingCitation === null || pendingCitationNonce === 0) return;
    composerInputRef.current?.insertCitation(pendingCitation);
    composerInputRef.current?.focus();
  }, [onDismissScreenshotPreview, pendingCitation, pendingCitationNonce]);

  useEffect(() => {
    if (pendingImages.length === 0 || pendingImagesNonce === 0) return;
    for (const attachment of pendingImages) {
      composerInputRef.current?.insertImage(attachment);
    }
    composerInputRef.current?.focus();
    onDismissScreenshotPreview?.();
  }, [onDismissScreenshotPreview, pendingImages, pendingImagesNonce]);

  useEffect(() => {
    if (pendingFiles.length === 0 || pendingFilesNonce === 0) return;
    for (const file of pendingFiles) {
      composerInputRef.current?.insertFile(file);
    }
    composerInputRef.current?.focus();
  }, [pendingFiles, pendingFilesNonce]);

  useEffect(() => () => {
    if (sendLogoTimerRef.current !== null) {
      clearTimeout(sendLogoTimerRef.current);
    }
  }, []);

  const canSend = disabledReason === undefined && !sendBusy && hasComposerContent(segments);
  const hasDraft = hasComposerContent(segments);
  const showPauseButton = isTurnRunning && !hasDraft;
  const primaryActionMode = sendLogoVisible ? "sending" : showPauseButton ? "pause" : "send";
  const primaryActionLabel = primaryActionMode === "pause" ? t("lyra-agents-composer.pause") : t("lyra-agents-composer.send");
  const { configuredModels, selectedModel, onOptionSubmenuSelect } = resolveComposerModelSelection(modelControls);
  const modelPickerOptions = configuredModels.map((model) => ({
    value: model.id,
    label: model.label,
    icon: (
      <AgentProviderBrandIcon
        imageUrl={model.accountAvatarUrl}
        label={model.accountName ?? model.accountEmail ?? model.provider ?? model.label}
        modelId={model.model}
        provider={model.provider}
        providerId={model.providerId}
        routeId={model.providerKey}
      />
    )
  }));
  const permissionModeOptions = permissionModeControls === null || permissionModeControls === undefined
    ? []
    : [
        {
          value: "approval" as const,
          label: t("lyra-agents-composer.permissionModeApproval"),
          icon: permissionModeIcon("approval"),
          className: "lyra-permission-mode-option-approval"
        },
        {
          value: "full_auto" as const,
          label: t("lyra-agents-composer.permissionModeFullAuto"),
          icon: permissionModeIcon("full_auto"),
          className: "lyra-permission-mode-option-full-auto"
        },
        {
          value: "autonomous" as const,
          label: t("lyra-agents-composer.permissionModeAutonomous"),
          icon: permissionModeIcon("autonomous"),
          className: "lyra-permission-mode-option-autonomous"
        },
        ...(permissionModeControls.currentMode === "custom"
          ? [{
              value: "custom" as const,
              label: t("lyra-agents-composer.permissionModeCustom"),
              icon: permissionModeIcon("custom"),
              disabled: true
            }]
          : [])
      ];
  const selectedPermissionModeOption = permissionModeOptions.find(
    (option) => option.value === permissionModeControls?.currentMode
  );
  const fastValue = modelControls?.serviceTier.current ?? "default";
  const reasoningEffortOptions = (modelControls?.reasoningEffort.options ?? []).map((option) => ({
    value: option,
    label: reasoningEffortLabel(option)
  }));
  const showReasoningEffort =
    modelControls !== null
    && modelControls !== undefined
    && modelControls.reasoningEffort.supported
    && reasoningEffortOptions.length > 0;
  const reasoningEffortValue = modelControls?.reasoningEffort.current ?? "default";
  const modelParameterSubmenus: AppModelMenuSubmenu[] = modelControls === null || modelControls === undefined
    ? []
    : [
        ...(modelControls.verbosity.supported
          ? [{
              id: "verbosity",
              ariaLabel: t("lyra-agents-composer.verbosity"),
              label: t("lyra-agents-composer.verbosity"),
              value: modelControls.verbosity.current ?? "medium",
              options: modelControls.verbosity.options.map((option) => ({
                label: option,
                value: option
              })),
              disabled: modelControls.isSwitching,
              onValueChange: (nextValue: string) => {
                void modelControls.updateVerbosity(nextValue);
              }
            }]
          : []),
        ...(modelControls.serviceTier.supported
          ? [{
              id: "service-tier",
              ariaLabel: t("lyra-agents-composer.fastMode"),
              label: t("lyra-agents-composer.fastMode"),
              value: fastValue,
              options: [
                { label: t("lyra-agents-composer.serviceTierStandard"), value: "default" },
                ...modelControls.serviceTier.options.map((option) => ({
                  label: option,
                  value: option
                }))
              ],
              disabled: modelControls.isSwitching,
              onValueChange: (nextValue: string) => {
                void modelControls.updateServiceTier(nextValue);
              }
            }]
          : [])
      ];

  const modelPickerGroups: readonly AppModelMenuGroup[] = groupComposerModelsByProvider(
    configuredModels,
    modelPickerOptions
  );
  const openModelSettingsHandler = modelControls?.openModelSettings ?? onOpenModelSettings;
  const showComposerControlGroup =
    (modelControls !== null && modelControls !== undefined)
    || (permissionModeControls !== null && permissionModeControls !== undefined)
    || (modeSlot !== null && modeSlot !== undefined)
    || openModelSettingsHandler !== undefined;
  const toolbarLabelMode = useComposerToolbarLabelMode(
    composerRootRef,
    showComposerControlGroup,
    selectedModel?.id ?? "",
    permissionModeControls?.currentMode ?? ""
  );
  const hideModelLabel = toolbarLabelMode === "icons";
  const hidePermissionLabel = toolbarLabelMode === "icons";

  return (
    <form ref={composerRootRef} className="lyra-agents-composer" onSubmit={handleSubmit}>
      {sendError !== null && (
        <AppStatusMessage
          className="lyra-agents-composer-send-error lyra-app-status-message-boxed"
          icon={<CircleAlert size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />}
          role="alert"
          tone="error"
        >
          {sendError}
        </AppStatusMessage>
      )}
      {topSlot}
      <CitationComposerInput
        ref={composerInputRef}
        segments={segments}
        workspaceTabs={workspaceTabs}
        disabled={disabledReason !== undefined}
        placeholder={disabledReason ?? t("lyra-agents-composer.placeholder")}
        onSegmentsChange={(nextSegments) => {
          setSegments(nextSegments);
        }}
        onSubmit={() => {
          void submit();
        }}
        {...(onTranscriptCitationClick === undefined ? {} : { onTranscriptCitationClick })}
        {...(onPageCitationClick === undefined ? {} : { onPageCitationClick })}
        {...(onImageAttachmentClick === undefined ? {} : { onImageAttachmentClick })}
        {...(onLinkClick === undefined ? {} : { onLinkClick })}
        onImageAttachmentsAccepted={handleImageAttachmentsAccepted}
      />
      <div className="lyra-agents-composer-bottom">
        <AppMenu
          open={attachmentMenuOpen}
          onOpenChange={(nextOpen) => {
            setAttachmentMenuOpen(nextOpen);
            if (!nextOpen) {
              setAttachmentSubmenuId(null);
            }
          }}
        >
          <div className="lyra-agents-composer-attach-menu-wrap">
            <AppMenuTrigger asChild>
              <AppIconButton
                className="lyra-agents-composer-action"
                type="button"
                aria-label={t("lyra-agents-composer.attach")}
                title={t("lyra-agents-composer.attach")}
                active={attachmentMenuOpen}
                disabled={disabledReason !== undefined || attachmentBusy}
                onClick={() => {
                  if (!attachmentMenuOpen) {
                    setAttachmentMenuOpen(true);
                  }
                }}
              >
                <Plus size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
              </AppIconButton>
            </AppMenuTrigger>
            <AppMenuContent
              className="lyra-agents-composer-attach-menu"
              side="top"
              align="start"
              sideOffset={8}
            >
              <AppMenuItem
                className="lyra-agents-composer-attach-menu-item lyra-agents-composer-attach-menu-entry"
                onSelect={() => {
                  void pickFileAttachment();
                }}
              >
                <ComposerAttachMenuLeadingIcon>
                  <FileIcon size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
                </ComposerAttachMenuLeadingIcon>
                <span className="lyra-app-menu-item-label">{t("lyra-agents-composer.attachFile")}</span>
              </AppMenuItem>
              {workspaceTabs.length > 0 ? (
                <AppMenuSub
                  open={attachmentSubmenuId === "workspace-tabs"}
                  onOpenChange={(nextOpen) => {
                    setAttachmentSubmenuId(nextOpen ? "workspace-tabs" : null);
                  }}
                >
                  <AppMenuSubTrigger
                    className="lyra-agents-composer-attach-menu-item lyra-agents-composer-attach-submenu-trigger"
                    onFocus={() => setAttachmentSubmenuId("workspace-tabs")}
                    onMouseEnter={() => setAttachmentSubmenuId("workspace-tabs")}
                    onPointerMove={() => setAttachmentSubmenuId("workspace-tabs")}
                  >
                    <ComposerAttachMenuLeadingIcon>
                      <LayoutGrid size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
                    </ComposerAttachMenuLeadingIcon>
                    <span className="lyra-app-menu-item-label">{t("lyra-agents-composer.attachWorkspaceTab")}</span>
                  </AppMenuSubTrigger>
                  <AppMenuSubContent
                    className="lyra-agents-composer-attach-submenu"
                    sideOffset={4}
                    alignOffset={-4}
                  >
                    {workspaceTabs.map((tab) => (
                      <AppMenuItem
                        key={tab.id}
                        className="lyra-agents-composer-attach-menu-item lyra-agents-composer-attach-menu-entry"
                        onSelect={() => {
                          insertWorkspaceTabCitation(tab);
                        }}
                      >
                        <WorkspaceTabAttachMenuIcon tab={tab} />
                        <span className="lyra-app-menu-item-label">{tab.title.trim() || tab.displayAddress || tab.id}</span>
                      </AppMenuItem>
                    ))}
                  </AppMenuSubContent>
                </AppMenuSub>
              ) : null}
              {terminalTabs.length > 0 ? (
                <AppMenuSub
                  open={attachmentSubmenuId === "terminal-tabs"}
                  onOpenChange={(nextOpen) => {
                    setAttachmentSubmenuId(nextOpen ? "terminal-tabs" : null);
                  }}
                >
                  <AppMenuSubTrigger
                    className="lyra-agents-composer-attach-menu-item lyra-agents-composer-attach-submenu-trigger"
                    onFocus={() => setAttachmentSubmenuId("terminal-tabs")}
                    onMouseEnter={() => setAttachmentSubmenuId("terminal-tabs")}
                    onPointerMove={() => setAttachmentSubmenuId("terminal-tabs")}
                  >
                    <ComposerAttachMenuLeadingIcon>
                      <Terminal size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
                    </ComposerAttachMenuLeadingIcon>
                    <span className="lyra-app-menu-item-label">{t("lyra-agents-composer.attachTerminalTab")}</span>
                  </AppMenuSubTrigger>
                  <AppMenuSubContent
                    className="lyra-agents-composer-attach-submenu"
                    sideOffset={4}
                    alignOffset={-4}
                  >
                    {terminalTabs.map((tab) => (
                      <AppMenuItem
                        key={tab.id}
                        className="lyra-agents-composer-attach-menu-item lyra-agents-composer-attach-menu-entry"
                        onSelect={() => {
                          insertTerminalTabCitation(tab);
                        }}
                      >
                        <TerminalTabAttachMenuIcon />
                        <span className="lyra-app-menu-item-label">{tab.title.trim() || tab.id}</span>
                      </AppMenuItem>
                    ))}
                  </AppMenuSubContent>
                </AppMenuSub>
              ) : null}
              <AppMenuItem
                className="lyra-agents-composer-attach-menu-item lyra-agents-composer-attach-menu-entry"
                onSelect={() => {
                  void captureAttachment(onCaptureWorkspaceScreenshot);
                }}
              >
                <ComposerAttachMenuLeadingIcon>
                  <Camera size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
                </ComposerAttachMenuLeadingIcon>
                <span className="lyra-app-menu-item-label">{t("lyra-agents-composer.attachWorkspaceScreenshot")}</span>
              </AppMenuItem>
              <AppMenuItem
                className="lyra-agents-composer-attach-menu-item lyra-agents-composer-attach-menu-entry"
                onSelect={() => {
                  void captureAttachment(onCaptureWindowScreenshot);
                }}
              >
                <ComposerAttachMenuLeadingIcon>
                  <Monitor size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
                </ComposerAttachMenuLeadingIcon>
                <span className="lyra-app-menu-item-label">{t("lyra-agents-composer.attachWindowScreenshot")}</span>
              </AppMenuItem>
            </AppMenuContent>
          </div>
        </AppMenu>
        {showComposerControlGroup ? (
          <div className="lyra-agents-composer-model-controls">
            {modelControls !== null && modelControls !== undefined && modelPickerOptions.length > 0 ? (
              <AppModelMenu
                ariaLabel={t("lyra-agents-composer.modelControls")}
                {...(hideModelLabel
                  ? {}
                  : { triggerLabel: (
                    selectedModel === null ? undefined : composerModelTriggerLabel(selectedModel)
                  ) })}
                className={hideModelLabel
                  ? "lyra-agents-composer-model-picker lyra-agents-composer-toolbar-icon-only"
                  : "lyra-agents-composer-model-picker"}
                contentClassName="lyra-agents-composer-select-content"
                options={modelPickerOptions}
                groups={modelPickerGroups}
                side="top"
                value={selectedModel?.id ?? ""}
                onModelChange={(modelId) => {
                  void modelControls.switchModel(modelId);
                }}
                optionSubmenus={showReasoningEffort ? [{
                  id: "reasoning",
                  ariaLabel: t("lyra-agents-composer.reasoningEffort"),
                  label: t("lyra-agents-composer.reasoningEffort"),
                  value: reasoningEffortValue,
                  options: reasoningEffortOptions,
                  disabled: modelControls.isSwitching,
                  onValueChange: (nextValue: string) => {
                    void modelControls.updateReasoningEffort(nextValue);
                  }
                }] : []}
                onOptionSubmenuSelect={onOptionSubmenuSelect}
                submenus={modelParameterSubmenus}
                disabled={modelControls.isSwitching}
              />
            ) : null}
            {modelPickerOptions.length === 0 && openModelSettingsHandler !== undefined ? (
              <AppButton variant="ghost" size="sm"
                type="button"
                className={hideModelLabel
                  ? "lyra-agents-composer-model-settings-button lyra-agents-composer-toolbar-icon-only"
                  : "lyra-agents-composer-model-settings-button"}
                aria-label={t("lyra-agents-composer.configureModel")}
                title={t("lyra-agents-composer.configureModel")}
                onClick={() => {
                  void openModelSettingsHandler();
                }}
              >
                <CircleAlert size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
                <span>{t("lyra-agents-composer.configureModel")}</span>
              </AppButton>
            ) : null}
            {permissionModeControls !== null && permissionModeControls !== undefined ? (
              <AppSelect<PermissionPickerValue>
                className={hidePermissionLabel
                  ? "lyra-agents-composer-permission-mode-picker lyra-agents-composer-toolbar-icon-only"
                  : "lyra-agents-composer-permission-mode-picker"}
                contentClassName="lyra-agents-composer-select-content"
                ariaLabel={t("lyra-agents-composer.permissionMode")}
                value={permissionModeControls.currentMode}
                placeholder={selectedPermissionModeOption?.label ?? t("lyra-agents-composer.permissionModeApproval")}
                options={permissionModeOptions}
                disabled={permissionModeControls.isSwitching}
                dataAttributes={{
                  "data-permission-mode": permissionModeControls.currentMode
                }}
                onValueChange={(nextMode) => {
                  if (nextMode === "approval" || nextMode === "full_auto" || nextMode === "autonomous") {
                    void permissionModeControls.switchMode(nextMode);
                  }
                }}
              />
            ) : null}
            {modeSlot}
          </div>
        ) : null}
        <div className="lyra-agents-composer-primary-actions">
          <AppButton variant="ghost" size="sm"
            type={primaryActionMode === "send" ? "submit" : "button"}
            className="lyra-agents-composer-send"
            data-mode={primaryActionMode}
            disabled={primaryActionMode === "pause" ? cancelBusy : primaryActionMode === "send" ? !canSend : false}
            aria-busy={primaryActionMode === "sending" ? "true" : undefined}
            aria-label={primaryActionLabel}
            title={primaryActionLabel}
            onClick={primaryActionMode === "pause"
              ? () => void cancelTurn()
              : undefined}
          >
            {primaryActionMode === "sending" || primaryActionMode === "pause" ? (
              <span className="lyra-agents-composer-send-logo" style={SEND_LOGO_STYLE} aria-hidden="true" />
            ) : (
              <ArrowUp size={TOOLBAR_ICON_SIZE} strokeWidth={TOOLBAR_ICON_STROKE_WIDTH} />
            )}
          </AppButton>
        </div>
      </div>
    </form>
  );
}
