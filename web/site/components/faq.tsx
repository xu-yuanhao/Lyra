"use client";
import {
  GlassAccordion,
  GlassAccordionItem,
  GlassAccordionList,
  GlassAccordionContent,
  GlassAccordionTrigger,
  GlassAccordionClose,
} from "./liquid-glass/glass-accordion";
export default function Questions({
  items,
  close,
}: {
  items: string[][];
  close: string;
}) {
  return (
    <GlassAccordion className="flex min-h-[34rem] max-w-xl items-center justify-center gap-4 px-4 sm:gap-6">
      <GlassAccordionList>
        {items.map(([title, body]) => (
          <GlassAccordionItem key={title} value={title}>
            <GlassAccordionTrigger>{title}</GlassAccordionTrigger>
            <GlassAccordionContent>
              <p>
                <strong>{title}</strong> {body}
              </p>
            </GlassAccordionContent>
          </GlassAccordionItem>
        ))}
      </GlassAccordionList>
      <GlassAccordionClose
        aria-label={close}
        className="absolute end-4 top-4"
      />
    </GlassAccordion>
  );
}
