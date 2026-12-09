import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Documents QSE",
  description: "Documents du système de management, éditables en ligne",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
