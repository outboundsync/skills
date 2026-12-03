// The Claude Code plugin (.claude-plugin/) installs this repo root: every
// skill under skills/ plus the hosted MCP server. Checked only when the
// marketplace manifest exists, so skill-only fixtures skip it.
const MARKETPLACE = '.claude-plugin/marketplace.json';
const PLUGIN = '.claude-plugin/plugin.json';
const MCP_URL = 'https://mcp.outboundsync.com/mcp';
const AUTH_HEADER = 'Bearer ${OUTBOUNDSYNC_API_KEY}';
// Codex reads .codex-plugin/plugin.json first. It ignores `headers` on plugin MCP
// servers, so the key comes from bearer_token_env_var instead.
const CODEX_PLUGIN = '.codex-plugin/plugin.json';
const KEY_ENV_VAR = 'OUTBOUNDSYNC_API_KEY';

function parse(model, file, out) {
  const raw = model.text(file);
  if (raw === null) {
    out.push({ file, line: 0, msg: `${file} is missing` });
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    out.push({ file, line: 0, msg: `invalid JSON: ${err.message}` });
    return null;
  }
}

export default {
  id: 'plugin-manifest',
  docRef: 'CONTRIBUTING.md#claude-code-plugin',
  description: 'The Claude Code and Codex plugins list one root plugin, match each other, point at the hosted MCP with an env-var key, and pin no version.',
  check(model) {
    if (!model.exists(MARKETPLACE)) return [];
    const out = [];
    const marketplace = parse(model, MARKETPLACE, out);
    const plugin = parse(model, PLUGIN, out);
    if (!marketplace || !plugin) return out;

    const entries = Array.isArray(marketplace.plugins) ? marketplace.plugins : [];
    if (entries.length !== 1) out.push({ file: MARKETPLACE, line: 0, msg: `expected exactly one plugin entry, found ${entries.length}` });
    const entry = entries[0] ?? {};
    if (entry.source !== './') out.push({ file: MARKETPLACE, line: 0, msg: `plugin source must be "./" (the repo root, so skills/ is the pack itself), got ${JSON.stringify(entry.source)}` });
    if (entry.name !== plugin.name) out.push({ file: MARKETPLACE, line: 0, msg: `plugin entry name ${JSON.stringify(entry.name)} must match ${PLUGIN} name ${JSON.stringify(plugin.name)}` });

    // A pinned version freezes installs until someone bumps it by hand; with no
    // version, Claude Code tracks the commit, like `npx skills add`.
    if ('version' in plugin) out.push({ file: PLUGIN, line: 0, msg: 'do not set "version"; installs track the commit SHA (see CONTRIBUTING.md)' });
    if ('version' in entry) out.push({ file: MARKETPLACE, line: 0, msg: 'do not set "version" on the plugin entry; installs track the commit SHA (see CONTRIBUTING.md)' });

    const server = plugin.mcpServers?.outboundsync;
    if (!server) {
      out.push({ file: PLUGIN, line: 0, msg: 'mcpServers.outboundsync is missing' });
    } else {
      if (server.type !== 'http') out.push({ file: PLUGIN, line: 0, msg: `mcpServers.outboundsync.type must be "http", got ${JSON.stringify(server.type)}` });
      if (server.url !== MCP_URL) out.push({ file: PLUGIN, line: 0, msg: `mcpServers.outboundsync.url must be ${MCP_URL}` });
      if (server.headers?.Authorization !== AUTH_HEADER) {
        out.push({ file: PLUGIN, line: 0, msg: `mcpServers.outboundsync Authorization header must be exactly "${AUTH_HEADER}" (never a literal key)` });
      }
    }

    if (model.exists(CODEX_PLUGIN)) {
      const codex = parse(model, CODEX_PLUGIN, out);
      if (codex) {
        if (codex.name !== plugin.name) out.push({ file: CODEX_PLUGIN, line: 0, msg: `name ${JSON.stringify(codex.name)} must match ${PLUGIN} name ${JSON.stringify(plugin.name)}` });
        if ('version' in codex) out.push({ file: CODEX_PLUGIN, line: 0, msg: 'do not set "version"; installs track the commit (see CONTRIBUTING.md)' });
        if (codex.skills !== './skills/') out.push({ file: CODEX_PLUGIN, line: 0, msg: `skills must be "./skills/", got ${JSON.stringify(codex.skills)}` });
        const cs = codex.mcpServers?.outboundsync;
        if (!cs) {
          out.push({ file: CODEX_PLUGIN, line: 0, msg: 'mcpServers.outboundsync is missing' });
        } else {
          if (cs.url !== MCP_URL) out.push({ file: CODEX_PLUGIN, line: 0, msg: `mcpServers.outboundsync.url must be ${MCP_URL}` });
          if (cs.bearer_token_env_var !== KEY_ENV_VAR) out.push({ file: CODEX_PLUGIN, line: 0, msg: `mcpServers.outboundsync.bearer_token_env_var must be "${KEY_ENV_VAR}"` });
          for (const key of ['headers', 'http_headers', 'env_http_headers']) {
            if (key in cs) out.push({ file: CODEX_PLUGIN, line: 0, msg: `mcpServers.outboundsync must not set "${key}"; use bearer_token_env_var (never a literal key)` });
          }
        }
      }
    }
    return out;
  },
};
