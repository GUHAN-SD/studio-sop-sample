import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "Studio SOP Tools",
  description: "Studio SOP Tools: function-wise photo & video management, low-resolution conversion, Google Drive integration, and client selection & review.",
  manifest: "/manifest.webmanifest",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#C48A5A" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var m=localStorage.getItem("studio_crm_color_mode")||localStorage.getItem("studio_crm_mode")||(localStorage.getItem("studio_crm_dark")==="1"?"dark":"light");if(m==="dark"){document.documentElement.setAttribute("data-mode","dark");document.documentElement.classList.add("dark");}else{document.documentElement.setAttribute("data-mode","light");}}catch(e){}`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=JetBrains+Mono:wght@500;600&family=Noto+Sans+Tamil:wght@400;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
