import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/Toast";
import PwaRegister from "@/components/PwaRegister";
import InstallPrompt from "@/components/InstallPrompt";

// Self-hosted at build time: no extra request to Google Fonts, no render-blocking CSS import.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Meal & Cost Management System",
  description: "Office Employee Meal & Cost Management System",
  applicationName: "Smile Meals",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Smile Meals", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }]
  }
};

export const viewport: Viewport = {
  themeColor: "#215BE7",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

// Captures the browser's "install" event the moment it fires, even before React has loaded,
// so the install banner can still use it.
const EARLY_INSTALL_CAPTURE = `window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__smileInstallEvent=e;});`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY_INSTALL_CAPTURE }} />
      </head>
      <body className="min-h-screen">
        <ToastProvider>{children}</ToastProvider>
        <PwaRegister />
        <InstallPrompt />
      </body>
    </html>
  );
}
