"use strict";

/**
 * Registro MCP orientado a UI/chat: escribe .editcore/mcp.json
 * Soporta multi-servidor stdio + http/sse.
 */

const fs = require("node:fs");
const path = require("node:path");
const { listConfiguredServers, listTools } = require("./mcp-bridge");

function projectMcpPath(projectRoot) {
  return path.join(String(projectRoot || ""), ".editcore", "mcp.json");
}

function readProjectMcp(projectRoot) {
  const file = projectMcpPath(projectRoot);
  if (!fs.existsSync(file)) {
    return { enabled: true, servers: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object") return { enabled: true, servers: [] };
    return {
      enabled: parsed.enabled !== false,
      servers: Array.isArray(parsed.servers) ? parsed.servers : [],
      note: parsed.note || "",
    };
  } catch {
    return { enabled: true, servers: [] };
  }
}

function writeProjectMcp(projectRoot, config) {
  const file = projectMcpPath(projectRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = {
    enabled: config.enabled !== false,
    updatedAt: new Date().toISOString(),
    note: config.note || "MCP del proyecto (EDITCOREAI). Multi-servidor stdio/http.",
    servers: Array.isArray(config.servers) ? config.servers : [],
  };
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return { file, config: next };
}

function buildMcpServerEntry(input = {}) {
  const name = String(input.name || input.id || "").trim().slice(0, 64);
  const transport = String(input.transport || "stdio").toLowerCase();
  if (!name) throw new Error("MCP requiere name.");
  if (!["stdio", "http", "sse"].includes(transport)) {
    throw new Error("transport debe ser stdio|http|sse.");
  }

  const id = String(input.id || name).trim().replace(/\s+/g, "-").toLowerCase();
  const allowedTools = Array.isArray(input.allowedTools) && input.allowedTools.length
    ? input.allowedTools.map(String)
    : ["*"];
  const enabled = input.enabled !== false;
  if (transport === "stdio") {
    const command = String(input.command || "").trim();
    if (!command) throw new Error("stdio requiere command (node/npx/npm o binario del proyecto).");
    return {
      id,
      name,
      transport: "stdio",
      command,
      args: Array.isArray(input.args) ? input.args.map(String) : [],
      cwd: String(input.cwd || ".").trim() || ".",
      env: input.env && typeof input.env === "object" ? input.env : {},
      enabled,
      allowedTools,
    };
  }
  const url = String(input.url || "").trim();
  if (!/^https?:\/\//i.test(url)) throw new Error("http/sse requiere url http(s).");
  return {
    id,
    name,
    transport,
    url,
    headers: input.headers && typeof input.headers === "object" ? input.headers : {},
    enabled,
    allowedTools,
  };
}

function registerMcpServer(projectRoot, input = {}) {
  const root = String(projectRoot || "").trim();
  if (!root) throw new Error("projectRoot requerido.");
  const entry = buildMcpServerEntry(input);
  const { id, name } = entry;

  const current = readProjectMcp(root);
  const servers = current.servers.filter(
    (s) => String(s.id || "").toLowerCase() !== id && String(s.name || "").toLowerCase() !== name.toLowerCase(),
  );
  servers.push(entry);
  const written = writeProjectMcp(root, {
    enabled: true,
    servers: servers.slice(0, 12),
    note: "Registrado desde EDITCOREAI (multi-servidor).",
  });
  return { ...entry, configPath: written.file, serverCount: servers.length };
}

function removeMcpServer(projectRoot, idOrName = "") {
  const root = String(projectRoot || "").trim();
  const key = String(idOrName || "").trim().toLowerCase();
  const current = readProjectMcp(root);
  if (!key) {
    writeProjectMcp(root, { ...current, servers: [] });
    return { ok: true, remaining: 0 };
  }
  const next = current.servers.filter(
    (s) => String(s.id || "").toLowerCase() !== key && String(s.name || "").toLowerCase() !== key,
  );
  if (next.length === current.servers.length) throw new Error("Servidor MCP no encontrado.");
  writeProjectMcp(root, { ...current, servers: next });
  return { ok: true, remaining: next.length };
}

function mcpHealth(projectRoot, { userDataPath = "" } = {}) {
  const listed = listConfiguredServers(projectRoot, { userDataPath });
  return {
    ok: true,
    ready: listed.available === true,
    executionEnabled: listed.available === true,
    idle: listed.idle === true,
    message: listed.message,
    configPath: listed.configPath,
    scope: listed.scope,
    serverCount: (listed.servers || []).length,
    servers: (listed.servers || []).map((s) => ({
      id: s.id,
      name: s.name,
      transport: s.transport,
      url: s.url || "",
      runnable: s.runnable === true,
      allowedTools: s.allowedTools,
    })),
  };
}

async function mcpStatusWithTools(projectRoot, options = {}) {
  const health = mcpHealth(projectRoot, options);
  if (!health.ready) return { ...health, tools: [] };
  const tools = await listTools(projectRoot, options);
  return {
    ...health,
    tools: Array.isArray(tools.tools) ? tools.tools.slice(0, 80) : [],
  };
}

// ── Registro GLOBAL (panel de Conectores) ─────────────────────
// Los conectores del panel viven en la config global del usuario
// (userData/mcp.json), no en un proyecto: lo que Luis conecta ahi
// lo sigue a todos sus proyectos. El puente (mcp-bridge) ya lee
// esa config como respaldo cuando el proyecto no define la suya.

const { ensureGlobalMcpConfig, normalizeServers } = require("./mcp-bridge");

function globalMcpPath(userDataPath) {
  return path.join(String(userDataPath || ""), "mcp.json");
}

function readGlobalMcp(userDataPath) {
  const { file, config } = ensureGlobalMcpConfig(userDataPath);
  return {
    file,
    config: {
      enabled: config.enabled !== false,
      auto: config.auto !== false,
      note: config.note || "",
      servers: Array.isArray(config.servers) ? config.servers : [],
    },
  };
}

function writeGlobalMcp(userDataPath, config) {
  const file = globalMcpPath(userDataPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = {
    enabled: config.enabled !== false,
    auto: config.auto !== false,
    updatedAt: new Date().toISOString(),
    note: config.note || "EDITCOREAI gestiona MCP en esta config global. Anade servers aqui o en Conexiones. Los procesos solo arrancan cuando el agente necesita una tool MCP.",
    servers: Array.isArray(config.servers) ? config.servers : [],
  };
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return { file, config: next };
}

function registerGlobalMcpServer(userDataPath, input = {}) {
  const root = String(userDataPath || "").trim();
  if (!root) throw new Error("userDataPath requerido.");
  const entry = buildMcpServerEntry(input);
  const current = readGlobalMcp(root);
  const servers = current.config.servers.filter(
    (s) => String(s.id || "").toLowerCase() !== entry.id && String(s.name || "").toLowerCase() !== entry.name.toLowerCase(),
  );
  servers.push(entry);
  const written = writeGlobalMcp(root, { ...current.config, servers: servers.slice(0, 24) });
  return { ...entry, configPath: written.file, serverCount: servers.length };
}

function findGlobalServer(servers, idOrName) {
  const key = String(idOrName || "").trim().toLowerCase();
  return servers.findIndex(
    (s) => String(s.id || "").toLowerCase() === key || String(s.name || "").toLowerCase() === key,
  );
}

function removeGlobalMcpServer(userDataPath, idOrName = "") {
  const current = readGlobalMcp(userDataPath);
  const idx = findGlobalServer(current.config.servers, idOrName);
  if (idx < 0) throw new Error("Servidor MCP no encontrado.");
  const servers = current.config.servers.filter((_, i) => i !== idx);
  writeGlobalMcp(userDataPath, { ...current.config, servers });
  return { ok: true, remaining: servers.length };
}

function setGlobalMcpServerEnabled(userDataPath, idOrName = "", enabled = true) {
  const current = readGlobalMcp(userDataPath);
  const idx = findGlobalServer(current.config.servers, idOrName);
  if (idx < 0) throw new Error("Servidor MCP no encontrado.");
  const servers = current.config.servers.slice();
  servers[idx] = { ...servers[idx], enabled: enabled === true };
  writeGlobalMcp(userDataPath, { ...current.config, servers });
  return { ok: true, id: servers[idx].id, enabled: servers[idx].enabled };
}

function listGlobalMcpServers(userDataPath) {
  const { file, config } = readGlobalMcp(userDataPath);
  const servers = normalizeServers(config, userDataPath);
  return {
    ok: true,
    configPath: file,
    enabled: config.enabled,
    servers: servers.map((s) => ({
      id: s.id,
      name: s.name,
      transport: s.transport,
      command: s.command || "",
      args: s.args || [],
      url: s.url || "",
      enabled: s.enabled !== false,
      disabled: s.disabled === true,
      runnable: s.runnable === true,
      allowedTools: s.allowedTools,
      // Las llaves (env/headers) jamas viajan al panel: solo si tiene.
      hasSecrets: Boolean(
        (s.env && Object.keys(s.env).length) || (s.headers && Object.keys(s.headers).length),
      ),
    })),
  };
}

module.exports = {
  projectMcpPath,
  readProjectMcp,
  writeProjectMcp,
  buildMcpServerEntry,
  registerMcpServer,
  removeMcpServer,
  mcpHealth,
  mcpStatusWithTools,
  globalMcpPath,
  readGlobalMcp,
  writeGlobalMcp,
  registerGlobalMcpServer,
  removeGlobalMcpServer,
  setGlobalMcpServerEnabled,
  listGlobalMcpServers,
};
