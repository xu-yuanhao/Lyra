import {
  useLayoutEffect,
  useRef,
  type ReactNode
} from "react";

import { AppButton } from "@renderer/ui/components";
import { t } from "@workbench/i18n";
import { AdaptiveImageLayers } from "../rich-text/ActionTargets";
import {
  aspectKindFromSize,
  figureCopy,
  isBannerImage,
  mediaCardColumnCount,
  type MediaImage,
  type MediaToken,
  type ResolvedMediaSegment
} from "./layout";
import {
  useAdaptiveImageModel,
  useChatMediaLayout,
  useMediaStackModel
} from "./use-media-view";

export { displaySrcForMediaImage, mediaImageFromAttachment } from "./use-media-view";

export function AdaptiveImage(props: {
  readonly image: MediaImage;
  readonly group?: readonly MediaImage[];
  readonly index?: number;
  readonly className?: string;
  readonly presentation?: "frame" | "natural";
  readonly fill?: boolean;
  readonly containerWidth?: number;
  readonly onDimensions?: (id: string, width: number, height: number) => void;
}) {
  const { displaySrc, framed, classes, canOpen, handleLoad, open } = useAdaptiveImageModel(props);
  const { image } = props;

  const imageNode = displaySrc === undefined
    ? (
        <span className="lyra-agents-action-image-placeholder-label">
          {image.alt ?? t("tool.imageAttachment")}
        </span>
      )
    : (
        <AdaptiveImageLayers
          src={displaySrc}
          alt={image.alt ?? ""}
          framed={framed}
          onLoad={handleLoad}
        />
      );

  if (!canOpen) {
    if (displaySrc === undefined) {
      return null;
    }
    return (
      <span className={classes}>
        {imageNode}
      </span>
    );
  }

  return (
    <AppButton
      variant="ghost"
      type="button"
      className={`${classes}${displaySrc === undefined ? " lyra-agents-action-image-placeholder" : ""}`}
      title={t("tool.openImageInWorkbench")}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        open();
      }}
    >
      {imageNode}
    </AppButton>
  );
}

export function SideFlow({
  text,
  image,
  order,
  group,
  index = 0,
  presentation = "natural",
  wrap = false,
  columnPair = false,
  fill = false,
  containerWidth = 720,
  renderText,
  onDimensions
}: {
  readonly text: string;
  readonly image: MediaImage;
  readonly order: "text-image" | "image-text";
  readonly group?: readonly MediaImage[];
  readonly index?: number;
  readonly presentation?: "frame" | "natural";
  readonly wrap?: boolean;
  readonly columnPair?: boolean;
  readonly fill?: boolean;
  readonly containerWidth?: number;
  readonly renderText: (text: string) => ReactNode;
  readonly onDimensions?: (id: string, width: number, height: number) => void;
}) {
  const kind = aspectKindFromSize(image.intrinsicWidth, image.intrinsicHeight);
  const banner = presentation === "natural" && (kind === "ultraWide" || isBannerImage(image));
  const caption = image.alt !== undefined && image.alt.length > 0 && image.alt !== text.trim()
    ? <figcaption>{image.alt}</figcaption>
    : null;
  const textNode = text.trim().length === 0
    ? null
    : <div className="lyra-agents-side-flow-text">{renderText(text)}</div>;
  const mediaNode = (
    <div className="lyra-agents-side-flow-media">
      <AdaptiveImage
        image={image}
        group={group ?? [image]}
        index={index}
        presentation={presentation}
        fill={fill}
        containerWidth={containerWidth}
        {...(onDimensions === undefined ? {} : { onDimensions })}
      />
    </div>
  );
  return (
    <figure className={[
      "lyra-agents-side-flow",
      `lyra-agents-side-flow-${order}`,
      presentation === "natural" ? "is-natural" : "",
      banner ? "is-banner" : "",
      wrap ? "is-wrap" : "",
      columnPair ? "is-column-pair" : ""
    ].filter((value) => value.length > 0).join(" ")}>
      {order === "text-image" ? textNode : null}
      {mediaNode}
      {order === "image-text" ? textNode : null}
      {caption}
    </figure>
  );
}

export function MediaStack({
  images,
  onDimensions
}: {
  readonly images: readonly MediaImage[];
  readonly onDimensions?: (id: string, width: number, height: number) => void;
}) {
  const { renderedLayers, count, open } = useMediaStackModel(images);

  return (
    <AppButton
      variant="ghost"
      type="button"
      className="lyra-agents-action-image-button lyra-agents-media-stack"
      title={t("tool.openImageInWorkbench")}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        open();
      }}
    >
      {renderedLayers.map((layer) => (
        <span
          key={layer.id}
          className={`lyra-agents-media-stack-layer lyra-agents-media-stack-layer-${layer.depth}`}
        >
          {layer.src === undefined ? null : (
            <img
              src={layer.src}
              alt=""
              decoding="async"
              loading="lazy"
              referrerPolicy="no-referrer"
              onLoad={(event) => {
                const node = event.currentTarget;
                onDimensions?.(layer.id, node.naturalWidth, node.naturalHeight);
              }}
            />
          )}
        </span>
      ))}
      <span className="lyra-agents-media-stack-count">{count}</span>
    </AppButton>
  );
}

const renderSegment = (
  segment: ResolvedMediaSegment,
  renderText: (segment: Extract<ResolvedMediaSegment, { type: "text" } | { type: "side-flow" }>) => ReactNode,
  onDimensions: (id: string, width: number, height: number) => void,
  presentation: "frame" | "natural",
  fill = false,
  containerWidth = 720
): ReactNode => {
  switch (segment.type) {
    case "text":
      return (
        <div key={segment.id} className="lyra-agents-media-text">
          {renderText(segment)}
        </div>
      );
    case "single":
      return (
        <figure key={segment.id} className="lyra-agents-message-image lyra-agents-message-image-agent">
          <AdaptiveImage
            image={segment.image}
            group={segment.group}
            index={segment.index}
            presentation={presentation}
            fill={fill}
            containerWidth={containerWidth}
            onDimensions={onDimensions}
          />
          {segment.image.alt !== undefined && segment.image.alt.length > 0 ? (
            <figcaption>{segment.image.alt}</figcaption>
          ) : null}
        </figure>
      );
    case "side-flow": {
      const copy = figureCopy(segment);
      return (
        <SideFlow
          key={segment.id}
          text={copy}
          image={segment.image}
          order={segment.order}
          group={segment.group}
          presentation={presentation}
          wrap={segment.wrap}
          columnPair={segment.columnPair}
          fill={fill}
          containerWidth={containerWidth}
          renderText={() => renderText({ ...segment, text: copy })}
          onDimensions={onDimensions}
        />
      );
    }
    case "stack":
      return (
        <MediaStack
          key={segment.id}
          images={segment.images}
          onDimensions={onDimensions}
        />
      );
    default:
      return null;
  }
};

function MediaCards({
  count,
  slotRatio,
  children
}: {
  readonly count: number;
  readonly slotRatio?: { readonly width: number; readonly height: number };
  readonly children: ReactNode;
}) {
  const nodeRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (node === null) {
      return;
    }
    const apply = () => {
      const cols = mediaCardColumnCount(node.clientWidth, count);
      const template = `repeat(${cols}, minmax(0, 1fr))`;
      if (node.style.gridTemplateColumns !== template) {
        node.style.gridTemplateColumns = template;
      }
      if (slotRatio === undefined) {
        return;
      }
      const ratio = `${slotRatio.width} / ${slotRatio.height}`;
      if (node.style.getPropertyValue("--lyra-agents-image-slot-ratio") !== ratio) {
        node.style.setProperty("--lyra-agents-image-slot-ratio", ratio);
      }
    };
    apply();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, [count, slotRatio]);

  return (
    <div ref={nodeRef} className="lyra-agents-media-cards">
      {children}
    </div>
  );
}

export function ChatMediaLayout({
  tokens,
  renderText
}: {
  readonly tokens: readonly MediaToken[];
  readonly renderText: (
    segment: Extract<ResolvedMediaSegment, { type: "text" } | { type: "side-flow" }>
  ) => ReactNode;
}) {
  const { rootRef, containerWidth, runs, onDimensions } = useChatMediaLayout(tokens);

  return (
    <div ref={rootRef} className="lyra-agents-media-layout">
      {runs.map((run) => {
        if (run.type === "cards") {
          return (
            <MediaCards
              key={run.id}
              count={run.segments.length}
              {...(run.slotRatio === undefined ? {} : { slotRatio: run.slotRatio })}
            >
              {run.segments.map((segment) => renderSegment(
                segment,
                renderText,
                onDimensions,
                "frame",
                false,
                containerWidth
              ))}
            </MediaCards>
          );
        }
        if (run.type === "figure-row") {
          const group = run.segments.map((segment) => segment.image);
          return (
            <div
              key={run.id}
              className={`lyra-agents-figure-row ${run.segments.length === 1 ? "is-single" : "is-multi"}`}
            >
              {run.segments.map((segment, index) => {
                if (segment.type !== "side-flow") {
                  return renderSegment(
                    { ...segment, group, index },
                    renderText,
                    onDimensions,
                    "natural",
                    false,
                    containerWidth
                  );
                }
                const copy = figureCopy(segment);
                return (
                  <SideFlow
                    key={segment.id}
                    text={copy}
                    image={segment.image}
                    order={run.segments.length > 1 ? "image-text" : segment.order}
                    group={group}
                    index={index}
                    presentation="natural"
                    wrap={false}
                    columnPair={run.segments.length === 1 && segment.columnPair}
                    fill={false}
                    containerWidth={containerWidth}
                    renderText={() => renderText({ ...segment, text: copy })}
                    onDimensions={onDimensions}
                  />
                );
              })}
            </div>
          );
        }
        return renderSegment(run.segment, renderText, onDimensions, "natural", false, containerWidth);
      })}
    </div>
  );
}
