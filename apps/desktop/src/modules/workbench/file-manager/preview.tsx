import { useEffect, useState } from "react";

export const FileManagerImagePreview = ({
  src,
  className
}: {
  readonly src: string | null;
  readonly className?: string;
}) => {
  const [hasError, setHasError] = useState(false);
  useEffect(() => {
    setHasError(false);
  }, [src]);
  return src === null || hasError ? null : (
    <img className={className} src={src} alt="" draggable={false} onError={() => setHasError(true)} />
  );
};
