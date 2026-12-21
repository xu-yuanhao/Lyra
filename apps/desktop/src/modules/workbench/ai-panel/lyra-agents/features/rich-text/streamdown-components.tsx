/**
 * Streamdown component overrides for Lyra.
 *
 * Ports the link click classification, image safety + local path rewriting, and
 * inline code click behavior from the old markdown-it/LyraDocument path to
 * streamdown's `components` prop. These overrides ensure the unified streamdown
 * renderer preserves Lyra's interaction semantics (open links in workbench,
 * classify file paths, rewrite local images, block unsafe image sources).
 */

import {
  Children,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode
} from "react";

import { classifyActionTarget } from "./ActionTargets";
import { AdaptiveImage } from "../media";
import { imageAttachmentFromSrc } from "../media/layout";
import { WebsiteLinkIcon } from "../chat/page-citation-tab-icon";
import { websiteLinkLabel } from "../chat/web-link-display";
import { isSafeMarkdownImageSrc, rewriteLocalImagePath } from "./streamdown-image-model";

// ---- Declarative link component ----

const isWhitespaceNode = (node: ReactNode): boolean =>
  typeof node === "string" && node.trim().length === 0;

const isImageElement = (node: ReactNode): boolean => {
  if (!isValidElement(node)) {
    return false;
  }
  const element = node as ReactElement<{
    src?: unknown;
    image?: { src?: unknown };
    node?: { tagName?: string };
  }>;
  if (element.type === "img") {
    return true;
  }
  if (typeof element.props.src === "string" && element.props.src.length > 0) {
    return true;
  }
  if (typeof element.props.image?.src === "string") {
    return true;
  }
  const tag = element.props.node?.tagName;
  return tag === "img" || tag === "IMG";
};

const isImageOnlyContent = (children: ReactNode): boolean => {
  const nodes = Children.toArray(children).filter((child) => !isWhitespaceNode(child));
  return nodes.length > 0 && nodes.every(isImageElement);
};

/**
 * Website text links use the shared inline-resource chip. Linked images stay
 * images: click already opens the workbench viewer, so a globe chip would lie.
 */
export function LyraLink({
  children,
  className,
  href = "",
  node: _node,
  ...props
}: ComponentProps<"a"> & { readonly node?: unknown }) {
  const target = classifyActionTarget(href);
  const isWebsite = target?.kind === "url" && /^https?:\/\//iu.test(target.value);
  if (isImageOnlyContent(children)) {
    return <>{children}</>;
  }
  const classes = [
    "lyra-agents-md-link",
    isWebsite ? "lyra-agents-md-url-link" : "",
    isWebsite ? "lyra-agents-inline-resource" : "",
    className
  ].filter(Boolean).join(" ");

  return (
    <a
      {...props}
      className={classes}
      href={href}
      title={isWebsite ? target.value : props.title}
      data-web-link-url={isWebsite ? target.value : undefined}
    >
      {isWebsite ? (
        <>
          <WebsiteLinkIcon pageUrl={target.value} />
          <span className="lyra-agents-citation-chip-preview-wrap">
            <span className="lyra-agents-citation-chip-preview">{websiteLinkLabel(target.value)}</span>
          </span>
        </>
      ) : children}
    </a>
  );
}

// ---- Exported components map ----

/**
 * Image component: rewrites local file paths to lyra-file:// and blocks
 * unsafe image sources (same logic as the old markdown-it image rule).
 */
export function LyraImage(props: ComponentProps<"img"> & {
  readonly node?: unknown;
}) {
  const { node: _node, src = "", alt } = props;
  if (!isSafeMarkdownImageSrc(src)) {
    return <span className="lyra-agents-md-blocked-image" />;
  }
  const rewritten = rewriteLocalImagePath(src);
  const label = typeof alt === "string" ? alt : "";
  return (
    <AdaptiveImage
      image={{
        id: `md-inline:${src}`,
        src: rewritten,
        ...(label.length > 0 ? { alt: label } : {}),
        attachment: imageAttachmentFromSrc(`md-inline:${src}`, src, label)
      }}
    />
  );
}
