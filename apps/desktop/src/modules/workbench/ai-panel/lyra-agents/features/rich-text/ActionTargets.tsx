import type { ReactNode, SyntheticEvent } from "react";

import type { AgentImageAttachment, ToolActionTarget } from "../../core/types";
import type { DataProviderValue } from "../../data/DataProvider";
import { AppButton } from "@renderer/ui/components";
import { t } from "@workbench/i18n";
import { type ActionTarget } from "./action-targets-model";
import {
  useActionTargetButton,
  useActionTargetRows,
  useActionTextSegments,
  useClickableImageModel
} from "./use-action-targets";
import { useSecretTargetActions } from "./use-secret-target-actions";

export {
  classifyActionTarget,
  imageAttachmentFromDataUrl,
  imagePreviewSource,
  imagePreviewSourceFromSource,
  isFileOpenTarget,
  isImageFileReference,
  isLocalFileReference,
  isProbablyTruncatedFileReference,
  splitActionText,
  type ActionTarget
} from "./action-targets-model";

export function ActionText({ text }: { readonly text: string }) {
  const segments = useActionTextSegments(text);
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === "text") {
          return <span key={index}>{segment.text}</span>;
        }
        const { target } = segment;
        return (
          <AppButton variant="ghost" size="sm"
            key={index}
            type="button"
            className={`lyra-agents-action-text-link action-text-link-${target.kind}`}
            title={target.value}
            onClick={segment.open}
          >
            {target.label}
          </AppButton>
        );
      })}
    </>
  );
}

export function ActionTargetButton({
  target,
  className,
  children
}: {
  readonly target: ActionTarget;
  readonly className?: string | undefined;
  readonly children?: ReactNode;
}) {
  const { open, revealedValue, label } = useActionTargetButton(target);
  return (
    <AppButton variant="ghost" size="sm"
      type="button"
      className={className ?? `lyra-agents-action-text-link action-text-link-${target.kind}`}
      title={target.value}
      onClick={open}
    >
      {revealedValue ?? children ?? label}
    </AppButton>
  );
}

export function ActionTargetList({
  targets,
  className
}: {
  readonly targets: readonly ToolActionTarget[] | undefined;
  readonly className?: string | undefined;
}) {
  const { rows, revealSensitiveValueToUser } = useActionTargetRows(targets);
  if (rows.length === 0) return null;
  return (
    <div className={className ?? "lyra-agents-tool-action-targets"}>
      {rows.map(({ target, open }) => {
        if (target.kind === "secret") {
          return (
            <SecretActionTargetButton
              key={`${target.kind}:${target.value}`}
              target={target}
              revealSensitiveValueToUser={revealSensitiveValueToUser}
            />
          );
        }
        return (
          <AppButton variant="ghost" size="sm"
            key={`${target.kind}:${target.value}`}
            type="button"
            className={`lyra-agents-action-text-link action-text-link-${target.kind}`}
            title={target.value}
            onClick={open}
          >
            {target.label}
          </AppButton>
        );
      })}
    </div>
  );
}

function SecretActionTargetButton({
  target,
  revealSensitiveValueToUser
}: {
  readonly target: ToolActionTarget;
  readonly revealSensitiveValueToUser: DataProviderValue["revealSensitiveValueToUser"];
}) {
  const ref = target.secretRef;
  const { revealedValue, busy, copied, reveal, copy } = useSecretTargetActions(ref, revealSensitiveValueToUser);

  return (
    <span className="action-text-secret">
      <AppButton variant="ghost" size="sm"
        type="button"
        className="lyra-agents-action-text-link lyra-agents-action-text-link-secret"
        title={target.value}
        onClick={revealedValue === null ? reveal : copy}
        disabled={busy || ref === undefined}
      >
        {revealedValue === null
          ? (busy ? "Loading..." : target.label)
          : (copied ? "Copied" : revealedValue)}
      </AppButton>
    </span>
  );
}

export function AdaptiveImageLayers({
  src,
  alt,
  onLoad,
  framed = true
}: {
  readonly src: string;
  readonly alt: string;
  readonly onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  readonly framed?: boolean;
}) {
  const photo = (
    <img
      className="lyra-agents-adaptive-image-photo"
      src={src}
      alt={alt}
      decoding="async"
      loading="lazy"
      referrerPolicy="no-referrer"
      onLoad={onLoad}
    />
  );
  if (!framed) {
    return photo;
  }
  return (
    <>
      <span className="lyra-agents-adaptive-image-fill" aria-hidden="true">
        <img
          src={src}
          alt=""
          decoding="async"
          loading="lazy"
          referrerPolicy="no-referrer"
          // Lowercase on purpose: React 18 renders unknown camelCase props
          // with a dev warning, and the HTML attribute is case-insensitive.
          {...{ fetchpriority: "low" }}
        />
      </span>
      {photo}
    </>
  );
}

export function ClickableImage({
  src,
  alt,
  image,
  className,
  allowTargetFallback = true
}: {
  readonly src: string | undefined;
  readonly alt?: string | null | undefined;
  readonly image?: AgentImageAttachment | null | undefined;
  readonly className?: string | undefined;
  readonly allowTargetFallback?: boolean | undefined;
}) {
  const model = useClickableImageModel(src, alt, image, allowTargetFallback);
  return model === null ? null : <ClickableImageView {...model} alt={alt} className={className} />;
}

function ClickableImageView({ displaySrc, onOpen, alt, className }: {
  readonly displaySrc: string | undefined;
  readonly onOpen: (() => void) | null;
  readonly alt: string | null | undefined;
  readonly className: string | undefined;
}) {
  if (displaySrc === undefined) {
    return (
      <AppButton variant="ghost" size="sm"
        type="button"
        className={["lyra-agents-action-image-button", "lyra-agents-action-image-placeholder", className]
          .filter(Boolean)
          .join(" ")}
        title={t("tool.openImageInWorkbench")}
        onClick={onOpen ?? undefined}
      >
        <span className="lyra-agents-action-image-placeholder-label">
          {alt ?? t("tool.imageAttachment")}
        </span>
      </AppButton>
    );
  }

  if (onOpen === null) {
    if (className === undefined) {
      return <img src={displaySrc} alt={alt ?? ""} />;
    }
    return (
      <span className={className}>
        <img src={displaySrc} alt={alt ?? ""} />
      </span>
    );
  }

  return (
    <AppButton variant="ghost" size="sm"
      type="button"
      className={["lyra-agents-action-image-button", "lyra-agents-adaptive-image", className].filter(Boolean).join(" ")}
      title={t("tool.openImageInWorkbench")}
      onClick={onOpen}
    >
      <AdaptiveImageLayers src={displaySrc} alt={alt ?? ""} />
    </AppButton>
  );
}
