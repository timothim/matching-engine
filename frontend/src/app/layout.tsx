import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trading Engine | Order Book Demo",
  description: "High-performance limit order book and matching engine demo",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
