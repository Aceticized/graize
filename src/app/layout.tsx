import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito } from "next/font/google";

import "./globals.css";

const fredoka = Fredoka({
  variable: "--font-fredoka",
  subsets: ["latin"],
  display: "swap",
});

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Graize — Learn and play together!",
    template: "%s · Graize",
  },
  description:
    "Graize is a bright, friendly place for kids to build real DeepSeek AI agents that use their Calendar, Notes, Clock, and Messages, join classes, chat privately with friends, plan their days, and write notes.",
};

export const viewport: Viewport = {
  themeColor: "#fff8ec",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${nunito.variable} ${fredoka.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
