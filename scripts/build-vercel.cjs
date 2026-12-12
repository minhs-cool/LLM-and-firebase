const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "dist");
const apiKey = process.env.OPENROUTER_API_KEY?.trim();

if (!apiKey) {
  throw new Error("Missing OPENROUTER_API_KEY environment variable.");
}

fs.mkdirSync(output, { recursive: true });

for (const file of ["index.html", "styles.css", "script.js", "theme.js"]) {
  fs.copyFileSync(
    path.join(root, file),
    path.join(output, file)
  );
}

fs.writeFileSync(
  path.join(output, "config.js"),
  `window.APP_CONFIG = ${JSON.stringify({
    OPENROUTER_API_KEY: apiKey
  })};\n`
);

console.log("Built website in dist/");
