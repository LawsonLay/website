// @ts-check
import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";

import cloudflare from "@astrojs/cloudflare";

// https://astro.build/config
export default defineConfig({
  site: "https://example.com",
  integrations: [mdx(), react(), sitemap()],
  session: {
    driver: "memory",
  },
  build: {
    inlineStylesheets: "always",
  },
  adapter: cloudflare({
    imageService: "passthrough",
    platformProxy: {
      enabled: true,
    },
  }),
  vite: {
    plugins: [
      {
        name: "cloudflare-react-dom-server-edge",
        config(_, { command }) {
          if (command === "build") {
            return {
              resolve: {
                alias: {
                  "react-dom/server": "react-dom/server.edge",
                },
              },
            };
          }
        },
      },
    ],
  },
});
