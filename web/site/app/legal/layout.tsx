import type { Metadata } from "next";
import "./legal.css";

export const metadata: Metadata = {
  title: {
    default: "Legal",
    template: "%s — Lyra Legal",
  },
  description:
    "Lyra terms, privacy policy, provider register, third-party notices, and legal version history.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function LegalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
