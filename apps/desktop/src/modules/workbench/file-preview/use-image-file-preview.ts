import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { filePreviewUrl } from "./kinds";

export const useImageFilePreview = (filePath: string, contentType?: string) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef({ zoom: 1, offsetX: 0, offsetY: 0 });
  const dragRef = useRef<{
    readonly x: number;
    readonly y: number;
    readonly offsetX: number;
    readonly offsetY: number;
  } | null>(null);
  const [view, setView] = useState(viewRef.current);
  const src = filePreviewUrl(filePath, contentType);

  useEffect(() => {
    viewRef.current = { zoom: 1, offsetX: 0, offsetY: 0 };
    setView(viewRef.current);
  }, [filePath]);

  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) {
      return undefined;
    }
    const handleWheel = (event: WheelEvent): void => {
      const current = viewRef.current;
      event.preventDefault();
      event.stopPropagation();
      const nextZoom = Math.max(
        0.02,
        Math.min(64, current.zoom * Math.exp(Math.max(-120, Math.min(120, -event.deltaY)) * 0.002))
      );
      const factor = nextZoom / current.zoom;
      const rect = stage.getBoundingClientRect();
      const anchorX = event.clientX - rect.left - rect.width / 2;
      const anchorY = event.clientY - rect.top - rect.height / 2;
      const next = {
        zoom: nextZoom,
        offsetX: anchorX - (anchorX - current.offsetX) * factor,
        offsetY: anchorY - (anchorY - current.offsetY) * factor
      };
      viewRef.current = next;
      setView(next);
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      stage.removeEventListener("wheel", handleWheel);
    };
  }, [filePath]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      offsetX: viewRef.current.offsetX,
      offsetY: viewRef.current.offsetY
    };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const start = dragRef.current;
    if (start === null) {
      return;
    }
    event.preventDefault();
    const next = {
      ...viewRef.current,
      offsetX: start.offsetX + event.clientX - start.x,
      offsetY: start.offsetY + event.clientY - start.y
    };
    viewRef.current = next;
    setView(next);
  };
  const onPointerEnd = (): void => {
    dragRef.current = null;
  };

  return { stageRef, view, src, onPointerDown, onPointerMove, onPointerEnd };
};
