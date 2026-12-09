import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "vietnamese"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TikTok Live Analytics Studio",
  description: "Hệ thống phân tích TikTok Live, theo dõi đại gia đập quà realtime và lọc khách hàng tiềm năng.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('tt_studio_theme');if(t==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-[#f4f7fb] text-slate-900 font-sans selection:bg-[#fe2c55]/20 selection:text-slate-900">
        {children}
      </body>
    </html>
  );
}
