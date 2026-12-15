#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { BraveManager } from "./brave-manager.js";

const manager = new BraveManager();

const server = new McpServer({
  name: "brave-browser-mcp",
  version: "1.0.0",
});

function textResult(data) {
  return {
    content: [
      {
        type: "text",
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(err) {
  return {
    content: [
      {
        type: "text",
        text: `Error: ${err instanceof Error ? err.message : String(err)}`,
      },
    ],
    isError: true,
  };
}

server.tool(
  "brave_launch",
  "Launch Brave Browser or connect to an existing Brave instance via CDP.",
  {
    cdpUrl: z.string().optional().describe("Existing Brave CDP URL (default: http://127.0.0.1:9222)"),
    headless: z.boolean().optional().describe("Run Brave in headless mode (default: false)"),
    forceLaunch: z.boolean().optional().describe("Force launching a new Brave instance instead of connecting to existing CDP"),
  },
  async ({ cdpUrl, headless, forceLaunch }) => {
    try {
      const page = await manager.ensureConnected({ cdpUrl, headless, forceLaunch });
      return textResult({
        status: "connected",
        mode: manager.isConnectedExternally ? "attached_cdp" : "launched",
        url: page.url(),
        title: await page.title(),
      });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_navigate",
  "Navigate the active Brave tab to a URL.",
  {
    url: z.string().describe("Target URL (e.g. https://example.com)"),
    waitUntil: z
      .enum(["load", "domcontentloaded", "networkidle0", "networkidle2"])
      .optional()
      .describe("When to consider navigation finished (default: domcontentloaded)"),
  },
  async ({ url, waitUntil = "domcontentloaded" }) => {
    try {
      const page = await manager.getActivePage();
      await page.goto(url, { waitUntil, timeout: 30000 });
      return textResult({
        url: page.url(),
        title: await page.title(),
      });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_back",
  "Go back in browser history on the active tab.",
  {},
  async () => {
    try {
      const page = await manager.getActivePage();
      await page.goBack({ waitUntil: "domcontentloaded", timeout: 15000 });
      return textResult({ url: page.url(), title: await page.title() });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_forward",
  "Go forward in browser history on the active tab.",
  {},
  async () => {
    try {
      const page = await manager.getActivePage();
      await page.goForward({ waitUntil: "domcontentloaded", timeout: 15000 });
      return textResult({ url: page.url(), title: await page.title() });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_reload",
  "Reload the active Brave tab.",
  {},
  async () => {
    try {
      const page = await manager.getActivePage();
      await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
      return textResult({ url: page.url(), title: await page.title() });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_list_tabs",
  "List all open tabs in Brave with their index, title, URL, and active status.",
  {},
  async () => {
    try {
      const pages = await manager.getPages();
      const active = await manager.getActivePage();
      const tabs = await Promise.all(
        pages.map(async (p, index) => ({
          index,
          active: p === active,
          url: p.url(),
          title: await p.title().catch(() => ""),
        }))
      );
      return textResult({ tabs });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_new_tab",
  "Open a new tab in Brave and optionally navigate to a URL.",
  {
    url: z.string().optional().describe("Optional URL to open in the new tab"),
  },
  async ({ url }) => {
    try {
      const page = await manager.newTab(url);
      return textResult({
        url: page.url(),
        title: await page.title(),
      });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_switch_tab",
  "Switch the active tab by its index (from brave_list_tabs).",
  {
    index: z.number().int().min(0).describe("Zero-based tab index"),
  },
  async ({ index }) => {
    try {
      const page = await manager.switchTab(index);
      return textResult({
        index,
        url: page.url(),
        title: await page.title(),
      });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_close_tab",
  "Close a tab by index (defaults to the active tab).",
  {
    index: z.number().int().min(0).optional().describe("Zero-based tab index to close"),
  },
  async ({ index }) => {
    try {
      await manager.closeTab(index);
      return textResult({ closed: true });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_click",
  "Click an element by CSS selector or by x/y viewport coordinates.",
  {
    selector: z.string().optional().describe("CSS selector of the element to click"),
    x: z.number().optional().describe("X coordinate in viewport"),
    y: z.number().optional().describe("Y coordinate in viewport"),
  },
  async ({ selector, x, y }) => {
    try {
      const page = await manager.getActivePage();
      if (selector) {
        await page.waitForSelector(selector, { visible: true, timeout: 10000 });
        await page.click(selector);
        return textResult({ clicked: selector });
      }
      if (typeof x === "number" && typeof y === "number") {
        await page.mouse.click(x, y);
        return textResult({ clickedAt: { x, y } });
      }
      throw new Error("Provide either 'selector' or both 'x' and 'y' coordinates.");
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_type",
  "Type text into an input element matched by CSS selector.",
  {
    selector: z.string().describe("CSS selector of the input/textarea"),
    text: z.string().describe("Text to type"),
    clear: z.boolean().optional().describe("Clear existing value before typing (default: false)"),
    pressEnter: z.boolean().optional().describe("Press Enter after typing (default: false)"),
    delay: z.number().int().min(0).optional().describe("Delay between keystrokes in ms (default: 10)"),
  },
  async ({ selector, text, clear = false, pressEnter = false, delay = 10 }) => {
    try {
      const page = await manager.getActivePage();
      await page.waitForSelector(selector, { visible: true, timeout: 10000 });
      if (clear) {
        await page.$eval(selector, (el) => {
          el.value = "";
          el.dispatchEvent(new Event("input", { bubbles: true }));
        });
      }
      await page.type(selector, text, { delay });
      if (pressEnter) {
        await page.keyboard.press("Enter");
      }
      return textResult({ typedInto: selector, pressEnter });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_press_key",
  "Press a keyboard key (e.g. Enter, Escape, Tab, Backspace, ArrowDown).",
  {
    key: z.string().describe("Key name supported by Puppeteer KeyInput"),
  },
  async ({ key }) => {
    try {
      const page = await manager.getActivePage();
      await page.keyboard.press(key);
      return textResult({ pressed: key });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_scroll",
  "Scroll the active page up, down, to top, or to bottom.",
  {
    direction: z.enum(["up", "down", "top", "bottom"]).describe("Scroll direction"),
    amount: z.number().int().positive().optional().describe("Pixels to scroll for up/down (default: 600)"),
  },
  async ({ direction, amount = 600 }) => {
    try {
      const page = await manager.getActivePage();
      const position = await page.evaluate(
        (dir, px) => {
          if (dir === "top") window.scrollTo({ top: 0, behavior: "instant" });
          else if (dir === "bottom") window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" });
          else if (dir === "up") window.scrollBy({ top: -px, behavior: "instant" });
          else window.scrollBy({ top: px, behavior: "instant" });
          return { scrollX: window.scrollX, scrollY: window.scrollY };
        },
        direction,
        amount
      );
      return textResult({ scrolled: direction, ...position });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_wait_for",
  "Wait for a CSS selector to appear or wait for a duration in milliseconds.",
  {
    selector: z.string().optional().describe("CSS selector to wait for"),
    ms: z.number().int().min(0).max(30000).optional().describe("Milliseconds to wait"),
    timeout: z.number().int().positive().optional().describe("Selector timeout in ms (default: 10000)"),
  },
  async ({ selector, ms, timeout = 10000 }) => {
    try {
      const page = await manager.getActivePage();
      if (selector) {
        await page.waitForSelector(selector, { visible: true, timeout });
        return textResult({ found: selector });
      }
      if (typeof ms === "number") {
        await new Promise((r) => setTimeout(r, ms));
        return textResult({ waitedMs: ms });
      }
      throw new Error("Provide either 'selector' or 'ms'.");
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_screenshot",
  "Capture a PNG screenshot of the active tab or a specific element.",
  {
    fullPage: z.boolean().optional().describe("Capture full scrollable page (default: false)"),
    selector: z.string().optional().describe("Optional CSS selector to screenshot a specific element"),
  },
  async ({ fullPage = false, selector }) => {
    try {
      const page = await manager.getActivePage();
      let base64;
      if (selector) {
        const el = await page.waitForSelector(selector, { visible: true, timeout: 10000 });
        base64 = await el.screenshot({ encoding: "base64" });
      } else {
        base64 = await page.screenshot({ encoding: "base64", fullPage });
      }
      return {
        content: [
          {
            type: "image",
            data: base64,
            mimeType: "image/png",
          },
          {
            type: "text",
            text: JSON.stringify({ url: page.url(), title: await page.title() }),
          },
        ],
      };
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_get_content",
  "Get the active page URL, title, visible text, and interactive elements (links, buttons, inputs).",
  {
    maxTextLength: z.number().int().min(500).max(50000).optional().describe("Max characters of visible text (default: 8000)"),
    includeInteractive: z.boolean().optional().describe("Include interactive elements list (default: true)"),
  },
  async ({ maxTextLength = 8000, includeInteractive = true }) => {
    try {
      const page = await manager.getActivePage();
      const data = await page.evaluate(
        (maxLen, withInteractive) => {
          const text = (document.body?.innerText || "").trim().slice(0, maxLen);
          let interactive = [];
          if (withInteractive) {
            const nodes = Array.from(
              document.querySelectorAll("a[href], button, input, select, textarea, [role='button']")
            ).slice(0, 80);
            interactive = nodes.map((el) => {
              const tag = el.tagName.toLowerCase();
              const id = el.id ? `#${el.id}` : "";
              const name = el.getAttribute("name") ? `[name="${el.getAttribute("name")}"]` : "";
              const type = el.getAttribute("type") ? `[type="${el.getAttribute("type")}"]` : "";
              const aria = el.getAttribute("aria-label") || "";
              const label = (el.innerText || el.value || aria || el.getAttribute("placeholder") || "")
                .trim()
                .replace(/\s+/g, " ")
                .slice(0, 80);
              return {
                tag,
                selectorHint: id || `${tag}${name}${type}`,
                label,
                href: tag === "a" ? el.getAttribute("href") : undefined,
              };
            });
          }
          return {
            url: location.href,
            title: document.title,
            text,
            interactive,
          };
        },
        maxTextLength,
        includeInteractive
      );
      return textResult(data);
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_evaluate",
  "Evaluate a JavaScript expression in the active page context and return the JSON-serializable result.",
  {
    script: z.string().describe("JavaScript expression or IIFE to run in the page"),
  },
  async ({ script }) => {
    try {
      const page = await manager.getActivePage();
      const result = await page.evaluate((code) => {
        // eslint-disable-next-line no-eval
        return eval(code);
      }, script);
      return textResult({ result });
    } catch (err) {
      return errorResult(err);
    }
  }
);

server.tool(
  "brave_close",
  "Close the launched Brave browser or disconnect from an externally attached Brave CDP session.",
  {},
  async () => {
    try {
      await manager.closeBrowser();
      return textResult({ closed: true });
    } catch (err) {
      return errorResult(err);
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.on("SIGINT", async () => {
    await manager.closeBrowser().catch(() => {});
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("Fatal MCP server error:", err);
  process.exit(1);
});
