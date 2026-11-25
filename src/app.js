import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { configDotenv } from "dotenv";
import router from "./routes/index.js";
import getRelativeFilePath from "./config/getRelativeFilePath.js";
import db from "./config/db.js";
import seedPeriodData from "./config/seedPeriodData.js";

configDotenv({ quiet: true });
const isTesting = process.env.NODE_ENV === "test";
const PORT = 3000;
const app = express();
const notFoundHandler = (req, res) => {
  res.status(404).json({ error: "Ruta no encontrada" });
};

function launchChrome(url) {
  let chrome = process.env.CENAC_CHROME_PATH;
  if (!chrome && process.platform === "win32") {
    const roots = [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env["ProgramFiles(x86)"]];
    chrome = roots.filter(Boolean)
      .map((root) => path.join(root, "Google", "Chrome", "Application", "chrome.exe"))
      .find((candidate) => fs.existsSync(candidate)) || "chrome.exe";
  }
  chrome ||= process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : "google-chrome";
  const browser = spawn(chrome, ["--new-window", url], { detached: true, stdio: "ignore" });
  browser.once("error", (error) => {
    console.warn(`No se pudo abrir Google Chrome. Abra ${url} manualmente. ${error.message}`);
  });
  browser.unref();
}

app.use(express.json());
app.use("/api", router, notFoundHandler);
app.use("/", express.static(getRelativeFilePath(import.meta.url, "../public")));

app.get("/*", (req, res) => {
  res.sendFile(getRelativeFilePath(import.meta.url, "../public/index.html"));
});

app.use(notFoundHandler);
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
});

if (!isTesting) {
  db.transaction(() => seedPeriodData());
  const server = app.listen(PORT, () => {
    const url = `http://localhost:${PORT}/`;
    console.log(`Cenac JGR se inició en ${url}`);
    launchChrome(url);
  });
  server.on("error", (error) => {
    console.error(`No se logró iniciar Cenac JGR: ${error.message}`);
    db.close();
    process.exitCode = 1;
  });
  server.once("close", () => db.close());
  process.once("SIGINT", () => server.close());
  process.once("SIGTERM", () => server.close());
}

export default app;
