import { AppButton, AppErrorState, AppLoadingState, AppToolbarButton } from "@renderer/ui/components";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  PaintBucket,
  RefreshCcw,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut
} from "@lyra/icons";
import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useRef,
  useState,
  type SyntheticEvent as ReactSyntheticEvent
} from "react";

import type { ImageViewerOpenResult } from "../../../shared/image-viewer";
import type { ImageViewerSurfaceProps } from "./surface-types";
import { useImageSourceStatus } from "./use-image-source-status";
import { useImageOpen } from "./use-image-open";
import { useImageWheelZoom } from "./use-image-wheel-zoom";
import { useImagePan } from "./use-image-pan";
import { createImageViewportActions } from "./viewport-actions";
import { useImageFit } from "./use-image-fit";
import { useImageTileCanvas } from "./use-image-tile-canvas";
import type { ImageViewerAppState, ImageViewerLabels, ImageViewerModel } from "./types";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";
import { FilePreviewModeButton } from "../file-preview/view-mode-button";
import { FilePreviewSplit } from "../file-preview/split-pane";
import { useImageSourceEditor } from "./use-image-source-editor";
import { useImageViewerState } from "./use-image-viewer-state";
import { t } from "@workbench/i18n";

export type { ImageViewerSurfaceProps } from "./surface-types";

const FileEditorSurfaceLazy = lazy(async () => {
  const module = await import("../file-editor/view");
  return { default: module.FileEditorSurface };
});


type TileCanvasProps = {
  readonly openResult: ImageViewerOpenResult;
  readonly viewport: ImageViewerAppState["view"];
  readonly progressLabel: string | undefined;
  readonly readTile: ImageViewerModel["readTile"];
  readonly labels: ImageViewerLabels;
};

const ImageViewerTitlebarBridge = ({
  title,
  filePath,
  labels,
  actions,
  metadata,
  canGoAdjacent,
  fitToViewport,
  cycleBackground
}: {
  readonly title: string;
  readonly filePath: string;
  readonly labels: ImageViewerLabels;
  readonly actions: {
    readonly openPrevious: () => void;
    readonly openNext: () => void;
    readonly zoomOut: () => void;
    readonly zoomIn: () => void;
    readonly actualSize: () => void;
    readonly rotateLeft: () => void;
    readonly rotateRight: () => void;
    readonly reset: () => void;
  };
  readonly metadata: string;
  readonly canGoAdjacent: boolean;
  readonly fitToViewport: () => boolean;
  readonly cycleBackground: () => void;
}) => {
  const contribution = useMemo(
    () => ({
      ariaLabel: title,
      content: (
        <>
          {metadata.length === 0 ? null : (
            <span className="lyra-titlebar-context-chip">{metadata}</span>
          )}
          <div className="lyra-titlebar-context-controls">
            <FilePreviewModeButton filePath={filePath} />
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.previous}
              disabled={!canGoAdjacent}
              onClick={actions.openPrevious}
            >
              <ChevronLeft size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.next}
              disabled={!canGoAdjacent}
              onClick={actions.openNext}
            >
              <ChevronRight size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.zoomOut}
              onClick={actions.zoomOut}
            >
              <ZoomOut size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.zoomIn}
              onClick={actions.zoomIn}
            >
              <ZoomIn size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-text-button"
              aria-label={labels.actualSize}
              label={labels.actualSize}
              onClick={actions.actualSize}
            />
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.fit}
              onClick={fitToViewport}
            >
              <Maximize2 size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.rotateLeft}
              onClick={actions.rotateLeft}
            >
              <RotateCcw size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.rotateRight}
              onClick={actions.rotateRight}
            >
              <RotateCw size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.reset}
              onClick={actions.reset}
            >
              <RefreshCcw size={15} />
            </AppToolbarButton>
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.background}
              onClick={cycleBackground}
            >
              <PaintBucket size={15} />
            </AppToolbarButton>
          </div>
        </>
      )
    }),
    [actions, canGoAdjacent, cycleBackground, filePath, fitToViewport, labels, metadata, title]
  );
  useWorkbenchTitlebarContribution(contribution);
  return null;
};

type LoadingOverlayProps = {
  readonly labels: ImageViewerSurfaceProps["labels"];
  readonly progressLabel?: string | undefined;
};

const ImageViewerLoadingOverlay = ({ labels, progressLabel }: LoadingOverlayProps) => (
  <section className="lyra-image-viewer-loading-flow lyra-image-viewer-loading-overlay" aria-label="image-viewer-loading">
    <div className="lyra-image-viewer-loading-ribbons" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
    <AppLoadingState
      className="lyra-image-viewer-loading-copy"
      title={labels.loading}
      description={progressLabel}
    />
  </section>
);

const ImageViewerTileCanvas = ({ openResult, viewport, progressLabel, readTile, labels }: TileCanvasProps) => {
  const { canvasRef, failed, hasRenderedTile } = useImageTileCanvas(openResult, viewport, readTile);

  if (failed) {
    return (
      <img
        className="lyra-image-viewer-source"
        src={openResult.sourceUrl}
        width={openResult.width || undefined}
        height={openResult.height || undefined}
        alt=""
        draggable={false}
      />
    );
  }

  return (
    <>
    <canvas
      ref={canvasRef}
      className="lyra-image-viewer-canvas"
      style={{
        transform: `rotate(${viewport.rotation}deg)`,
        transformOrigin: "center"
      }}
    />
      {hasRenderedTile ? null : (
        <ImageViewerLoadingOverlay
          labels={labels}
          progressLabel={progressLabel}
        />
      )}
    </>
  );
};

export const ImageViewerSurface = ({
  state: stateProp,
  labels,
  model,
  themeSignature,
  contributeTitlebar = true,
  fileEditorModel,
  fileEditorLabels
}: ImageViewerSurfaceProps) => {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const { instanceId, state, previewLayout, canGoAdjacent, openResult, body, openSessionId, progressLabel, tileProgressLabel, importMeterWidth } =
    useImageViewerState(stateProp, model);
  const { isVector, metadata, sourceId: sourcePaintId, sourceUrl, pendingSourceUrl, canShowOriginal, useNativeTiles, sourceImagePending, sourceImageFailed,
    width: openWidth, height: openHeight, markLoaded, markFailed, reset } =
    useImageSourceStatus(state?.filePath, openResult);
  const sourceEditor = useImageSourceEditor(state?.instanceId, isVector, fileEditorModel, fileEditorLabels);

  const onSourceImageLoad = useCallback((event: ReactSyntheticEvent<HTMLImageElement>): void => {
    markLoaded(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
  }, [markLoaded]);

  const { retryOpen, retrySource } = useImageOpen(instanceId, state, model, reset);

  const fitToViewport = useImageFit(bodyRef, sourcePaintId, instanceId, openWidth, openHeight, model);

  useImageWheelZoom(bodyRef, state, openSessionId, model);
  const { onPointerDown, onPointerMove, onPointerEnd } = useImagePan(state, model.setViewport);

  if (state === null) {
    return (
      <section className="lyra-image-viewer-surface" aria-label="image-viewer-surface">
        <ImageViewerLoadingOverlay labels={labels} />
      </section>
    );
  }

  const viewportActions = createImageViewportActions(state, model);

  const renderBody = () => {
    const sourceClassName = isVector
      ? "lyra-image-viewer-source lyra-image-viewer-source-vector"
      : "lyra-image-viewer-source";
    const sourceWidth = isVector ? undefined : openWidth || undefined;
    const sourceHeight = isVector ? undefined : openHeight || undefined;
    if (body.kind === "loading") {
      if (pendingSourceUrl.length > 0) {
        return (
          <div
            ref={bodyRef}
            className={`lyra-image-viewer-stage lyra-image-viewer-stage-${state.view.background}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
          >
            <img
              className={sourceClassName}
              src={pendingSourceUrl}
              width={sourceWidth}
              height={sourceHeight}
              alt=""
              draggable={false}
              onLoad={onSourceImageLoad}
              onError={markFailed}
              style={{
                transform: `translate(${state.view.offsetX}px, ${state.view.offsetY}px) scale(${state.view.zoom}) rotate(${state.view.rotation}deg)`
              }}
            />
          </div>
        );
      }
      return (
        <section className="lyra-image-viewer-loading-flow" aria-label="image-viewer-loading">
          <div className="lyra-image-viewer-loading-ribbons" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <AppLoadingState
            className="lyra-image-viewer-loading-copy"
            title={labels.loading}
            description={progressLabel}
          />
        </section>
      );
    }
    if (body.kind === "error") {
      return (
        <AppErrorState
          className="lyra-image-viewer-empty"
          title={body.message ?? labels.unsupported}
          actions={(
            <AppButton
              type="button"
              variant="outline"
              size="sm"
              onClick={retryOpen}
            >
              {labels.retry}
            </AppButton>
          )}
        />
      );
    }

    return (
      <div
        ref={bodyRef}
        className={`lyra-image-viewer-stage lyra-image-viewer-stage-${state.view.background}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {useNativeTiles ? (
          <ImageViewerTileCanvas
            openResult={body.openResult}
            viewport={state.view}
            progressLabel={tileProgressLabel}
            readTile={model.readTile}
            labels={labels}
          />
        ) : (
          <img
            className={sourceClassName}
            src={sourceUrl}
            width={sourceWidth}
            height={sourceHeight}
            alt=""
            draggable={false}
            onLoad={onSourceImageLoad}
            onError={markFailed}
            style={{
              transform: `translate(${state.view.offsetX}px, ${state.view.offsetY}px) scale(${state.view.zoom}) rotate(${state.view.rotation}deg)`
            }}
          />
        )}
        {sourceImagePending ? (
          <ImageViewerLoadingOverlay labels={labels} progressLabel={progressLabel} />
        ) : null}
        {sourceImageFailed ? (
          <AppErrorState
            className="lyra-image-viewer-empty lyra-image-viewer-stage-message"
            title={labels.unavailable}
            actions={(
              <AppButton
                type="button"
                variant="outline"
                size="sm"
                onClick={retrySource}
              >
                {labels.retry}
              </AppButton>
            )}
          />
        ) : null}
        {importMeterWidth !== null ? (
          <div className="lyra-image-viewer-import-overlay" aria-label="image-viewer-import-progress">
            <div className="lyra-image-viewer-import-meter">
              <span
                style={{
                  inlineSize: importMeterWidth
                }}
              />
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <section className="lyra-image-viewer-surface" aria-label="image-viewer-surface">
      {contributeTitlebar ? (
        <ImageViewerTitlebarBridge
          title={state.title}
          filePath={state.filePath}
          labels={labels}
          actions={viewportActions}
          metadata={metadata}
          canGoAdjacent={canGoAdjacent}
          fitToViewport={fitToViewport}
          cycleBackground={viewportActions.cycleBackground}
        />
      ) : null}
      <FilePreviewSplit
        layout={previewLayout}
        source={
          sourceEditor !== null ? (
            sourceEditor.state === null ? (
              <AppLoadingState density="compact" title={labels.loading} />
            ) : (
            <Suspense fallback={<AppLoadingState density="compact" title={labels.loading} />}>
              <FileEditorSurfaceLazy
                state={sourceEditor.state}
                labels={sourceEditor.labels}
                themeSignature={themeSignature}
                model={sourceEditor.model}
                contributeTitlebar={false}
                previewEnabled={false}
              />
            </Suspense>
            )
          ) : (
            <div className="lyra-image-viewer-source-pane">
              {canShowOriginal ? (
                <img
                  className="lyra-image-viewer-source-original"
                  src={sourceUrl}
                  alt=""
                  draggable={false}
                />
              ) : (
                <AppLoadingState density="compact" title={labels.loading} />
              )}
            </div>
          )
        }
        preview={renderBody()}
        resizerLabel={t("editor.viewMode")}
      />
      <footer className="lyra-image-viewer-status">
        <span>{useNativeTiles ? labels.nativeTiles : labels.sourceOnly}</span>
        <div className="lyra-image-viewer-status-zoom">
          <AppToolbarButton
            type="button"
            className="lyra-image-viewer-status-zoom-button"
            aria-label={labels.zoomOut}
            onClick={viewportActions.zoomOut}
          >
            <ZoomOut size={14} />
          </AppToolbarButton>
          <span>{Math.round(state.view.zoom * 100)}%</span>
          <AppToolbarButton
            type="button"
            className="lyra-image-viewer-status-zoom-button"
            aria-label={labels.zoomIn}
            onClick={viewportActions.zoomIn}
          >
            <ZoomIn size={14} />
          </AppToolbarButton>
          <AppToolbarButton
            type="button"
            className="lyra-image-viewer-status-zoom-button"
            aria-label={labels.fit}
            onClick={() => {
              fitToViewport();
            }}
          >
            <Maximize2 size={14} />
          </AppToolbarButton>
        </div>
      </footer>
    </section>
  );
};
