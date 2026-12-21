import type { ImageViewerAppState, ImageViewerModel } from "./types";

export const createImageViewportActions = ({ instanceId, view }: ImageViewerAppState, model: ImageViewerModel) => ({
  openPrevious: () => void model.openAdjacent(instanceId, -1),
  openNext: () => void model.openAdjacent(instanceId, 1),
  zoomOut: () => model.setViewport(instanceId, { zoom: view.zoom * 0.8 }),
  zoomIn: () => model.setViewport(instanceId, { zoom: view.zoom * 1.25 }),
  actualSize: () => model.setViewport(instanceId, { zoom: 1, offsetX: 0, offsetY: 0 }),
  rotateLeft: () => model.setViewport(instanceId, { rotation: view.rotation - 90 }),
  rotateRight: () => model.setViewport(instanceId, { rotation: view.rotation + 90 }),
  reset: () => model.resetViewport(instanceId),
  cycleBackground: () => model.setViewport(instanceId, {
    background: view.background === "checkerboard" ? "dark" : view.background === "dark" ? "light" : "checkerboard"
  })
});
