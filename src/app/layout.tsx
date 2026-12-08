import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Aplica la paleta guardada antes del primer pintado (F4-01), sin recargar.
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("devpulse-theme");var ok=["default","oceano","bosque","violeta","ambar"];if(t&&ok.indexOf(t)!==-1){document.documentElement.dataset.theme=t;}}catch(e){}})();`;

export const metadata: Metadata = {
  title: {
    default: "DevPulse",
    template: "%s · DevPulse",
  },
  description:
    "Inteligencia y detección de cambios sobre el ecosistema de herramientas de desarrollo con IA.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      data-theme="default"
      lang="es"
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
