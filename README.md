# brave-browser-mcp

A lightweight **Model Context Protocol (MCP)** server for remote controlling **Brave Browser** over the Chrome DevTools Protocol (CDP) using `puppeteer-core`.

## Highlights

- **18 MCP Tools** for navigation, tab management, DOM interaction, screenshots, content extraction, and JavaScript evaluation.
- **Zero Chromium Download:** Uses `puppeteer-core` and connects directly to your installed Brave Browser.
- **Cross-Platform Auto-Detection:** Automatically locates Brave on Windows, macOS, and Linux (or via `BRAVE_PATH`).
- **Flexible Connection Modes:**
  - **Live Browser Attach (`DevToolsActivePort`):** Automatically detects Brave's built-in remote debugging (`brave://inspect/#remote-debugging`) via `DevToolsActivePort`.
  - **CDP HTTP Endpoint:** Connects to `http://127.0.0.1:9222` (or custom `BRAVE_CDP_URL`) when Brave is started with `--remote-debugging-port=9222`.
  - **Auto-Launch:** Launches Brave on-demand with a dedicated persistent profile (`~/.brave-mcp-profile`) so it does not conflict with your main Brave window.

## Available Tools

### Connection & Navigation
- `brave_launch` — Launch Brave or attach to an active Brave CDP session.
- `brave_navigate` — Navigate the active tab to a URL.
- `brave_back` — Go back in browser history.
- `brave_forward` — Go forward in browser history.
- `brave_reload` — Reload the active tab.
- `brave_close` — Close the launched browser or disconnect from an attached session.

### Tab Management
- `brave_list_tabs` — List open tabs with index, title, URL, and active state.
- `brave_new_tab` — Open a new tab and optionally navigate to a URL.
- `brave_switch_tab` — Switch active tab by zero-based index.
- `brave_close_tab` — Close a tab by index (defaults to the active tab).

### Interaction
- `brave_click` — Click an element by CSS selector or viewport `x`/`y` coordinates.
- `brave_type` — Type text into an input/textarea matched by CSS selector (supports `clear` and `pressEnter`).
- `brave_press_key` — Press a keyboard key (e.g. `Enter`, `Escape`, `Tab`, `ArrowDown`).
- `brave_scroll` — Scroll `up`, `down`, `top`, or `bottom`.
- `brave_wait_for` — Wait for a CSS selector to become visible or wait for a duration in milliseconds.

### Inspection & Evaluation
- `brave_screenshot` — Capture a PNG screenshot (viewport, full page, or specific element).
- `brave_get_content` — Extract page URL, title, visible text, and a list of interactive elements (`a`, `button`, `input`, `select`, `textarea`).
- `brave_evaluate` — Evaluate a JavaScript expression in the active page context.

## Installation

```bash
git clone https://github.com/ayubii2/brave-browser-mcp.git
cd brave-browser-mcp
npm install
```

## MCP Client Configuration

Add `brave-browser` to your MCP client configuration (e.g. `mcp_config.json`):

```json
{
  "mcpServers": {
    "brave-browser": {
      "command": "node",
      "args": [
        "<path-to-repo>/brave-browser-mcp/src/index.js"
      ]
    }
  }
}
```

## Connection Modes

1. **Auto-Launch (Default):** On first tool call, if no debuggable Brave instance is detected, the server launches Brave using `~/.brave-mcp-profile`.
2. **Attach to Live Brave (Built-in Remote Debugging):** Enable remote debugging in Brave at `brave://inspect/#remote-debugging` (`DevToolsActivePort` is detected automatically).
3. **Attach via `--remote-debugging-port`:** On Windows, you can use `launch-brave-cdp.bat` or start Brave with `--remote-debugging-port=9222`.

## Environment Variables (Optional)

| Variable | Description | Default |
| --- | --- | --- |
| `BRAVE_PATH` | Custom path to the Brave executable | Auto-detected |
| `BRAVE_CDP_URL` | CDP HTTP endpoint URL | `http://127.0.0.1:9222` |
| `BRAVE_USER_DATA_DIR` | User data directory for auto-launched Brave | `~/.brave-mcp-profile` |
| `BRAVE_HEADLESS` | Set to `"true"` to run headless | `"false"` |

## Testing

```bash
npm test
```

## License

[MIT](LICENSE)
