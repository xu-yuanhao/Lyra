import { msg, useLocale } from "./locale";
import { Hint } from "./hint";
import {
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export function DialogHeading({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  useLocale();
  return (
    <DialogHeader>
      <div className="flex items-center justify-between gap-2">
        <DialogTitle>{title}</DialogTitle>
        <Hint label={msg("close")}>
          <DialogClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={msg("close")}
              />
            }
          >
            <X />
          </DialogClose>
        </Hint>
      </div>
      {description && <DialogDescription>{description}</DialogDescription>}
    </DialogHeader>
  );
}
