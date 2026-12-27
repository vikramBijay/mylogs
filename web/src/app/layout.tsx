import type { Metadata, Viewport } from "next";
import "@fontsource-variable/cormorant-garamond";
import "@fontsource-variable/cormorant-garamond/wght-italic.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/plus-jakarta-sans";
import { AmbientBackdrop } from "@/components/layout/AmbientBackdrop";
import { ServiceWorkerRegistrar } from "@/components/layout/ServiceWorkerRegistrar";
import { TopNav } from "@/components/layout/TopNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "MYLOG",
  description: "Private photo memories and focused deep work.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#06090f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased" suppressHydrationWarning>
        <ServiceWorkerRegistrar />
        <AmbientBackdrop />
        <div className="relative z-10 flex min-h-dvh flex-col">
          <main className="flex flex-1 flex-col">{children}</main>
          <TopNav />
        </div>
      </body>
    </html>
  );
}
