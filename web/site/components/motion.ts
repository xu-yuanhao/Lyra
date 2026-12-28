"use client";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
gsap.registerPlugin(useGSAP, ScrollTrigger, ScrollToPlugin);
export { gsap, useGSAP };

export function useSiteMotion(scope: React.RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const root = scope.current!;
      const media = gsap.matchMedia();
      media.add("(prefers-reduced-motion: no-preference)", () => {
        for (const block of root.querySelectorAll(
          ".overview,.task,.columns,.settings,.lagoon,.questions,.downloads",
        )) {
          const parts = block.querySelectorAll(
            ":scope > h1,:scope > h2,:scope > p,:scope > article,:scope > div,:scope > ul",
          );
          gsap
            .timeline({
              scrollTrigger: { trigger: block, start: "top 94%", once: true },
            })
            .from(parts, {
              y: 18,
              opacity: 0,
              duration: 0.52,
              stagger: 0.065,
              ease: "power2.out",
              clearProps: "transform,opacity",
            });
        }
        const links = root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]');
        function follow(e: MouseEvent) {
          if (
            e.metaKey ||
            e.ctrlKey ||
            e.altKey ||
            e.shiftKey ||
            e.button !== 0
          )
            return;
          const id = (e.currentTarget as HTMLAnchorElement).hash;
          const target = document.getElementById(id.slice(1));
          if (!target) return;
          e.preventDefault();
          gsap.to(window, {
            scrollTo: {
              y: target,
              offsetY:
                id === "#session"
                  ? 0
                  : root.querySelector("header")!.clientHeight,
              autoKill: true,
            },
            overwrite: "auto",
            duration: 0.72,
            ease: "power3.inOut",
            onComplete: () => {
              if (location.hash !== id)
                history.pushState(history.state, "", id);
              target.tabIndex = -1;
              target.focus({ preventScroll: true });
            },
          });
        }
        links.forEach((a) => a.addEventListener("click", follow));
        return () => {
          links.forEach((a) => a.removeEventListener("click", follow));
          gsap.killTweensOf(window, "scrollTo");
        };
      });
      return () => media.revert();
    },
    { scope },
  );
}
