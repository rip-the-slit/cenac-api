import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const browsers = {
  chrome: {
    windowsPath: ["Google", "Chrome", "Application", "chrome.exe"],
    macPath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    command: "google-chrome",
    windowFlag: "--new-window",
  },
  edge: {
    windowsPath: ["Microsoft", "Edge", "Application", "msedge.exe"],
    macPath: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    command: "microsoft-edge",
    windowFlag: "--new-window",
  },
  firefox: {
    windowsPath: ["Mozilla Firefox", "firefox.exe"],
    macPath: "/Applications/Firefox.app/Contents/MacOS/firefox",
    command: "firefox",
    windowFlag: "-new-window",
  },
};

function browserPath(browser) {
  if (process.platform === "win32") {
    const roots = [process.env.LOCALAPPDATA, process.env.ProgramFiles, process.env["ProgramFiles(x86)"]];
    return roots.filter(Boolean)
      .map((root) => path.join(root, ...browser.windowsPath))
      .find(existsSync) ?? browser.windowsPath[browser.windowsPath.length - 1];
  }
  return process.platform === "darwin" ? browser.macPath : browser.command;
}

function launch(executable, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export default async function openUrl(url) {
  const selected = process.env.CENAC_BROWSER?.trim().toLowerCase();
  const candidates = selected ? [selected] : Object.keys(browsers);
  for (const name of candidates) {
    if (!Object.prototype.hasOwnProperty.call(browsers, name)) break;
    const browser = browsers[name];
    const executable = (selected && process.env.CENAC_BROWSER_PATH)
      || (name === "chrome" && process.env.CENAC_CHROME_PATH)
      || browserPath(browser);
    try {
      await launch(executable, [browser.windowFlag, url]);
      return;
    } catch (error) {
      if (selected) {
        console.warn(`No se pudo abrir ${name}. Abra ${url} manualmente. ${error.message}`);
        return;
      }
    }
  }
  console.warn(`No se pudo abrir un navegador. Abra ${url} manualmente.`);
}
