import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "opsbridge-local-example",
      configureServer(server) {
        // Each new demo gets a 503, then a 200 on the next check.
        for (const code of [503, 200]) {
          server.middlewares.use(
            "/__example/checkout/" + code,
            (_, response) => {
              response.writeHead(code, { "Cache-Control": "no-store" });
              response.end(code === 503 ? "Example outage" : "Recovered");
            },
          );
        }
      },
    },
  ],
  test: { environment: "jsdom" },
});
