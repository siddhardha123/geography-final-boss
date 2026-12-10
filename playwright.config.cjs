const { defineConfig } = require("@playwright/test");

const port = 8123;
const baseURL = "http://127.0.0.1:" + port;

module.exports = defineConfig({
  testDir: "./tests",
  use: {
    baseURL,
    viewport: { width: 1440, height: 1000 },
    colorScheme: "light",
    reducedMotion: "reduce",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: "python3 -m http.server " + port + " --bind 127.0.0.1",
    url: baseURL,
    timeout: 10_000,
  },
});
