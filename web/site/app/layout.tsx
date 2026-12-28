import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  metadataBase: new URL("https://lyra.ltd"),
  title: { default: "Lyra Desktop Agent", template: "%s · Lyra" },
  applicationName: "Lyra",
  icons: { icon: "/lyra-mark.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      {/* Extensions can set root attributes before React attaches. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
