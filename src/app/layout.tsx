import type { Metadata } from "next";
import { Barlow, Barlow_Condensed, Big_Shoulders } from "next/font/google";
import "./globals.css";

const display = Big_Shoulders({
  subsets: ["latin"],
  weight: ["600", "800", "900"],
  variable: "--font-display",
});
const body = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
});
const label = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600"],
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
    <html lang="en">
      <body className={`${display.variable} ${body.variable} ${label.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
