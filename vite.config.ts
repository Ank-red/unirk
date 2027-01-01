import { createAppDefines, readmeAssetsPlugin } from "@ankred/toolkit-dev/vite";
import { beerCssFontSanitizerPlugin } from "@ankred/toolkit-ui/vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import packageJson from "./package.json" with { type: "json" };

export default defineConfig({
  css: {
    transformer: "lightningcss",
  },
  plugins: [
    readmeAssetsPlugin({ rootDir: import.meta.dirname }),
    beerCssFontSanitizerPlugin(),
    svelte(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "icons/icon.svg",
        "icons/icon-maskable.svg",
        "icons/apple-touch-icon.png",
      ],
      manifest: {
        name: "UNIRK — ローカルファースト個人管理",
        short_name: "UNIRK",
        description:
          "あらゆる個人情報を一元管理するローカルファースト・ライフ＆タスク管理 PWA",
        theme_color: "#3b5ba9",
        background_color: "#141316",
        display: "standalone",
        display_override: ["window-controls-overlay", "standalone"],
        lang: "ja",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "/icons/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
          {
            src: "/icons/apple-touch-icon.png",
            sizes: "180x180",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icons/icon-maskable.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "maskable",
          },
        ],
        screenshots: [
          {
            src: "screenshots/wide.png",
            sizes: "1280x720",
            type: "image/png",
            form_factor: "wide",
            label: "UNIRK のダッシュボード（PC）",
          },
          {
            src: "screenshots/narrow.png",
            sizes: "720x1280",
            type: "image/png",
            form_factor: "narrow",
            label: "UNIRK のダッシュボード（スマホ）",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  define: createAppDefines({
    packageJson,
    cwd: import.meta.dirname,
    includeChangelog: true,
    changelogFormat: "releases",
    includeReadme: true,
    rewriteReadmeRelativeLinks: true,
  }),
  server: {
    port: 5173,
  },
});
