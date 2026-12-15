import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(__dirname, "..", "src", "index.js");

async function run() {
  const transport = new StdioClientTransport({
    command: "node",
    args: [serverPath],
    env: { ...process.env, BRAVE_HEADLESS: "true" },
  });

  const client = new Client(
    { name: "brave-mcp-smoke-test", version: "1.0.0" },
    { capabilities: {} }
  );

  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    console.log(`Registered tools (${tools.length}):`, tools.map((t) => t.name).join(", "));
    assert.ok(tools.some((t) => t.name === "brave_navigate"), "brave_navigate should be registered");

    const launchRes = await client.callTool({
      name: "brave_launch",
      arguments: { headless: true, forceLaunch: true },
    });
    assert.ok(!launchRes.isError, `brave_launch failed: ${JSON.stringify(launchRes)}`);
    console.log("brave_launch:", launchRes.content[0].text);

    const html = `<!doctype html><html><head><title>Brave MCP Test</title></head><body><h1>Hello Brave</h1><button id="btn" onclick="document.body.dataset.clicked='yes'">Click Me</button></body></html>`;
    const navRes = await client.callTool({
      name: "brave_navigate",
      arguments: { url: `data:text/html,${encodeURIComponent(html)}` },
    });
    assert.ok(!navRes.isError, `brave_navigate failed: ${JSON.stringify(navRes)}`);
    const navJson = JSON.parse(navRes.content[0].text);
    assert.equal(navJson.title, "Brave MCP Test");

    const clickRes = await client.callTool({
      name: "brave_click",
      arguments: { selector: "#btn" },
    });
    assert.ok(!clickRes.isError, `brave_click failed: ${JSON.stringify(clickRes)}`);

    const evalRes = await client.callTool({
      name: "brave_evaluate",
      arguments: { script: "document.body.dataset.clicked" },
    });
    assert.equal(JSON.parse(evalRes.content[0].text).result, "yes");

    const contentRes = await client.callTool({
      name: "brave_get_content",
      arguments: {},
    });
    const contentJson = JSON.parse(contentRes.content[0].text);
    assert.ok(contentJson.text.includes("Hello Brave"));
    assert.ok(contentJson.interactive.some((el) => el.selectorHint === "#btn"));

    const shotRes = await client.callTool({
      name: "brave_screenshot",
      arguments: {},
    });
    assert.equal(shotRes.content[0].type, "image");
    assert.equal(shotRes.content[0].mimeType, "image/png");
    assert.ok(shotRes.content[0].data.length > 100);

    const closeRes = await client.callTool({
      name: "brave_close",
      arguments: {},
    });
    assert.ok(!closeRes.isError);
    console.log("All Brave MCP smoke tests PASSED!");
  } finally {
    await client.close();
  }
}

run().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});
