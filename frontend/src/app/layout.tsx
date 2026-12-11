import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VaaniGuard — Real-Time Voice AI & Eval Console",
  description: "Multilingual Hinglish/English Voice AI Agent with Browser Silero VAD & Latency Waterfall",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
