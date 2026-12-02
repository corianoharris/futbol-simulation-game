import type { Metadata } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";

// Broadcast look: condensed display type for scores and labels, Inter for reading text
const display = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  variable: "--font-display",
});
const body = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
});
const label = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-label",
});

export const metadata: Metadata = {
  title: "Matchday 18 · FLBK vs DOM",
  description: "A live football match simulation: Fallbrook Athletic vs Dominion City.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // Font variables go on <html> so the :root tokens in globals.css (which reference them) resolve
    <html lang="en" className={`${display.variable} ${body.variable} ${label.variable}`}>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
