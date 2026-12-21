import { useState } from "react";

export const useComposerAttachmentRequest = () => {
  const [attachmentBusy, setAttachmentBusy] = useState(false);

  const requestAttachment = async <T>(
    request: (() => Promise<T | null>) | undefined,
    onAttachment: (attachment: T) => void,
    onComplete: () => void
  ) => {
    if (request === undefined) return;
    setAttachmentBusy(true);
    try {
      const attachment = await request();
      if (attachment !== null) onAttachment(attachment);
      onComplete();
    } finally {
      setAttachmentBusy(false);
    }
  };

  return { attachmentBusy, requestAttachment };
};
