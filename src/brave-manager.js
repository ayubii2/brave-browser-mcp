import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

const DEFAULT_CDP_URL = process.env.BRAVE_CDP_URL || "http://127.0.0.1:9222";
const DEFAULT_USER_DATA_DIR =
  process.env.BRAVE_USER_DATA_DIR ||
  path.join(os.homedir(), ".brave-mcp-profile");

/**
 * Locate the Brave Browser executable across Windows, macOS, and Linux.
 */
export function findBraveExecutable() {
  if (process.env.BRAVE_PATH && fs.existsSync(process.env.BRAVE_PATH)) {
    return process.env.BRAVE_PATH;
  }

  const platform = process.platform;
  const candidates = [];

  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || "";
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 =
      process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    candidates.push(
      path.join(programFiles, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      path.join(localAppData, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      path.join(programFilesX86, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      path.join(os.homedir(), "Applications", "Brave Browser.app", "Contents", "MacOS", "Brave Browser")
    );
  } else {
    candidates.push(
      "/usr/bin/brave-browser",
      "/usr/bin/brave",
      "/snap/bin/brave",
      "/usr/local/bin/brave-browser"
    );
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Brave executable not found. Set BRAVE_PATH environment variable to your brave.exe / brave binary. Checked: ${candidates.join(", ")}`
  );
}

/**
 * Check if a TCP port on 127.0.0.1 is open.
 */
function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: Number(port) });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(400);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

/**
 * Locate an active DevToolsActivePort WebSocket endpoint from Brave User Data.
 */
async function findDevToolsWebSocketEndpoint() {
  const candidates = [];
  if (process.env.BRAVE_USER_DATA_DIR) {
    candidates.push(path.join(process.env.BRAVE_USER_DATA_DIR, "DevToolsActivePort"));
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    candidates.push(
      path.join(process.env.LOCALAPPDATA, "BraveSoftware", "Brave-Browser", "User Data", "DevToolsActivePort")
    );
  } else if (process.platform === "darwin") {
    candidates.push(
      path.join(os.homedir(), "Library", "Application Support", "BraveSoftware", "Brave-Browser", "DevToolsActivePort")
    );
  } else {
    candidates.push(
      path.join(os.homedir(), ".config", "BraveSoftware", "Brave-Browser", "DevToolsActivePort")
    );
  }

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (lines.length >= 2 && /^\d+$/.test(lines[0]) && lines[1].startsWith("/devtools/")) {
      const port = Number(lines[0]);
      if (await isPortOpen(port)) {
        return `ws://127.0.0.1:${port}${lines[1]}`;
      }
    }
  }
  return null;
}

/**
 * Check whether an existing Brave CDP endpoint is reachable.
 */
async function isCdpReachable(cdpUrl) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    const res = await fetch(`${cdpUrl.replace(/\/$/, "")}/json/version`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export class BraveManager {
  constructor() {
    /** @type {import("puppeteer-core").Browser | null} */
    this.browser = null;
    /** @type {import("puppeteer-core").Page | null} */
    this.activePage = null;
    this.isConnectedExternally = false;
  }

  /**
   * Ensure a connected Brave browser and return the active page.
   */
  async ensureConnected(options = {}) {
    if (this.browser && this.browser.connected) {
      return await this.getActivePage();
    }

    const cdpUrl = options.cdpUrl || DEFAULT_CDP_URL;
    if (!options.forceLaunch) {
      const wsEndpoint = await findDevToolsWebSocketEndpoint();
      if (wsEndpoint) {
        this.browser = await puppeteer.connect({
          browserWSEndpoint: wsEndpoint,
          defaultViewport: null,
        });
        this.isConnectedExternally = true;
        this._attachDisconnectListener();
        return await this.getActivePage();
      }
      if (await isCdpReachable(cdpUrl)) {
        this.browser = await puppeteer.connect({
          browserURL: cdpUrl,
          defaultViewport: null,
        });
        this.isConnectedExternally = true;
        this._attachDisconnectListener();
        return await this.getActivePage();
      }
    }

    const executablePath = options.executablePath || findBraveExecutable();
    const userDataDir = options.userDataDir || DEFAULT_USER_DATA_DIR;
    const headless = options.headless ?? (process.env.BRAVE_HEADLESS === "true");

    this.browser = await puppeteer.launch({
      executablePath,
      headless,
      userDataDir,
      defaultViewport: null,
      args: [
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-blink-features=AutomationControlled",
        ...(options.port ? [`--remote-debugging-port=${options.port}`] : []),
      ],
    });
    this.isConnectedExternally = false;
    this._attachDisconnectListener();
    return await this.getActivePage();
  }

  _attachDisconnectListener() {
    if (!this.browser) return;
    this.browser.on("disconnected", () => {
      this.browser = null;
      this.activePage = null;
      this.isConnectedExternally = false;
    });
  }

  async getPages() {
    if (!this.browser || !this.browser.connected) {
      await this.ensureConnected();
    }
    return await this.browser.pages();
  }

  async getActivePage() {
    if (!this.browser || !this.browser.connected) {
      await this.ensureConnected();
    }

    if (this.activePage && !this.activePage.isClosed()) {
      return this.activePage;
    }

    const pages = await this.browser.pages();
    if (pages.length > 0) {
      this.activePage = pages[pages.length - 1];
      return this.activePage;
    }

    this.activePage = await this.browser.newPage();
    return this.activePage;
  }

  async newTab(url) {
    await this.ensureConnected();
    const page = await this.browser.newPage();
    this.activePage = page;
    if (url) {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    }
    return page;
  }

  async switchTab(index) {
    const pages = await this.getPages();
    if (index < 0 || index >= pages.length) {
      throw new Error(`Invalid tab index ${index}. Open tabs: 0..${pages.length - 1}`);
    }
    this.activePage = pages[index];
    await this.activePage.bringToFront();
    return this.activePage;
  }

  async closeTab(index) {
    const pages = await this.getPages();
    const targetIndex = index ?? pages.indexOf(await this.getActivePage());
    if (targetIndex < 0 || targetIndex >= pages.length) {
      throw new Error(`Invalid tab index ${targetIndex}.`);
    }
    const target = pages[targetIndex];
    await target.close();
    if (this.activePage === target) {
      this.activePage = null;
    }
  }

  async closeBrowser() {
    if (!this.browser) return;
    if (this.isConnectedExternally) {
      await this.browser.disconnect();
    } else {
      await this.browser.close();
    }
    this.browser = null;
    this.activePage = null;
    this.isConnectedExternally = false;
  }
}
