const fs = require("fs");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..");
const envPath = path.join(projectRoot, ".env");
const configPath = path.join(projectRoot, "config.js");

if (!fs.existsSync(envPath)) {
  console.error("Missing .env file. Create it from .env.example.");
  process.exit(1);
}

let apiKey = "";
const envText = fs.readFileSync(envPath, "utf8");

for (const line of envText.split(/\r?\n/)) {
  const match = line.match(/^\s*OPENROUTER_API_KEY\s*=\s*(.*)\s*$/);
  if (match) {
    apiKey = match[1].trim().replace(/^(['"])(.*)\1$/, "$2");
    break;
  }
}

if (!apiKey) {
  console.error("Missing OPENROUTER_API_KEY in .env.");
  process.exit(1);
}

const escapedKey = JSON.stringify(apiKey);
fs.writeFileSync(configPath, `window.APP_CONFIG = { OPENROUTER_API_KEY: ${escapedKey} };\n`);
console.log("Generated config.js from .env.");
