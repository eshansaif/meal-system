import type { MetadataRoute } from "next";

/**
 * Web app manifest — this is what lets a phone offer "Install app": the name,
 * the home-screen icon (the company logo) and the standalone, app-like window.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Smile Food Products — Meal & Cost Management",
    short_name: "Smile Meals",
    description: "Confirm your daily lunch, see your meal calendar, bills and payments.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#215BE7",
    lang: "en",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ],
    shortcuts: [
      { name: "Today's meal", short_name: "Today", url: "/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Meal calendar", short_name: "Calendar", url: "/my-calendar", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] }
    ]
  };
}
