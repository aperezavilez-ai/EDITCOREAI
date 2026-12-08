const $ = (id) => document.getElementById(id);
const _appParams = new URLSearchParams(location.search || (location.hash ? location.hash.replace(/^#\??/, "") : ""));
const WINDOW_ID = _appParams.get("windowId") || "main";
const ProjectAnalysis = window.EditCoreProjectAnalysis;
const AgentOrchestrator = window.EditCoreAgentOrchestrator;
const PromptJobModel = window.EditCorePromptJobModel;
const ProjectFilesUi = window.EditCoreProjectFilesUi;
const AgentPlanView = window.EditCoreAgentPlanView;
const AutoModel = window.EditCoreAutoModel;
const CONFIGURE_MODELS_SELECTION = "__configure_models__";
const PROJECTS_STORAGE_KEY = "editcore-projects";
const RECENT_PROJECT_ROOTS_KEY = "editcore-recent-project-roots";
const RECENT_PROJECTS_LIMIT = 4;
const ACTIVE_PROJECT_STORAGE_KEY = WINDOW_ID === "main" ? "editcore-active-project" : "editcore-active-project-" + WINDOW_ID;
const PREVIEW_MODE_STORAGE_KEY = WINDOW_ID === "main" ? "editcore-preview-mode" : "editcore-preview-mode-" + WINDOW_ID;
const DESKTOP_PREVIEW_WIDTH = 1440;
const INSPECTOR_CHAT_VERSION = 3;

const PROVIDERS = {
  openai:   { label: "OpenAI",    baseUrl: "https://api.openai.com/v1", model: "gpt-4o" },
  anthropic:{ label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", model: "claude-sonnet-4-6" },
  gemini:   { label: "Gemini",    baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-pro" },
  meai:     { label: "ME AI Cloud", baseUrl: "https://api.meai.cloud/v1", model: "claude-sonnet-4.6" },
  nexus:    { label: "EditCore Nexus v5", baseUrl: "http://127.0.0.1:11435/v1", model: "editcore-nexus-v5" },
  groq:     { label: "EditCore Nube", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
};
// Proveedores de IA principales disponibles directamente para el administrador
const PRIMARY_PROVIDER_KEYS = ["meai", "nexus", "groq"];
const HIDDEN_PROVIDER_KEYS = [];
const SINGLE_KEY_PROVIDER_KEYS = ["meai", "nexus", "groq"];

const PROVIDER_MODELS = {
  openai: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo"],
  anthropic: ["claude-sonnet-4-6", "claude-opus-4-7", "claude-haiku-4-5"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-1.5-pro"],
  meai: [],
  nexus: ["editcore-nexus-v5"],
  groq: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "llama-3.1-8b-instant"],
  kimi: [
    "moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k",
    "kimi-k2-0711-preview",
  ],
  deepseek: [
    "deepseek-chat", "deepseek-coder", "deepseek-reasoner",
    "deepseek-r1-0528",
  ],
  qwen: [
    "qwen-plus", "qwen-turbo", "qwen-max", "qwen-long",
    "qwen2.5-72b-instruct", "qwen2.5-32b-instruct", "qwen3-235b-a22b",
  ],
};

// ME AI: catálogo oficial y depurado para EditCoreAI (6 modelos de élite)
const MEAI_PROVIDER_MODELS = [
  "claude-sonnet-4.6",
  "claude-opus-4.8",
  "claude-haiku-4.5",
  "deepseek-v4-pro",
  "qwen3.6-plus",
  "glm-5.2",
];
PROVIDER_MODELS.meai = MEAI_PROVIDER_MODELS;

const state = {
  mode: "claude",
  history: [],
  projects: [],
  activeProjectId: "",
  projectRoot: "",
  metrics: {
    confirmedUsedTokens: 0,
    confirmedInputTokens: 0,
    confirmedOutputTokens: 0,
    providerCacheReadTokens: 0,
    localSavedConfirmedTokens: 0,
    localSavedEstimatedTokens: 0,
    estimatedTokens: 0,
    localCacheHits: 0,
    externalCallsAvoided: 0,
    byModel: {},
  },
  // [EDITCORE-INTEGRAL-B5] Defectos CONVERGENTES con main: el renderer
  // nacía «full» con allowWrite:false (contradictorios entre sí) y main
  // nacía «step» — la UI podía decir «full» mientras el kernel aplicaba
  // «step» hasta que el setPermission de arranque los alineaba.
  // [EDITCORE-V492-1] SUPERADO por la regla de producto de Luis
  // (2026-11-11, «que quede con todos los permisos y ya»): ambas capas
  // nacen en «full» y TODO modo que entre (guardado por proyecto/chat,
  // payload viejo, menú) se normaliza a «full» en applyPermissionMode,
  // en permissions:set de main y en el bridge. Los modos restrictivos
  // ya no son estados alcanzables de la superficie.
  allowWrite: true,
  permissionMode: "full",
  attachments: [],
  activeAgentId: "",
  inspectorSnapshot: null,
  inspectorProjectSnapshot: null,
  cacheStats: { responses: {}, tools: {}, harness: {} },
  modelSelectionAuto: false,
  lastAutoResolvedModel: "",
  autoUpstreamUsage: { meai: 0 },
  autoModelUsage: {},
  fileListRelativePath: "",
  lastUserPrompt: "",
  fileListHighlightNames: [],
  fileListWritingNames: [],
  fileListAnalyzingNames: [],
  touchedHighlightNames: [],
  touchedRelativePaths: [],
  fileListRenderToken: 0,
  fileListRefreshTimer: null,
  fileListHighlightClearTimer: null,
  lastListedRoot: "",
  brainSnapshot: null,
};
window.state = state;
const SECURE_STORAGE_KEYS = new Set([
  "editcore-chat-config",
  "editcore-connections",
  "editcore-providers",
  "editcore-provider-profiles",
  "editcore-custom-providers",
  "editcore-fallback-providers",
  "editcore-rtk",
  "editcore-agent-task-prompts",
]);
let secureState = {};
let cachedModelCapabilities = {};
let capabilitiesLoadedAt = 0;
let promptQueue = [];
const activePromptRequests = new Map();
const activePromptTasks = new Map();
const activePlanStreams = new Map();
const activeAgentThinkingRuns = new Map();
const pendingPromptFingerprints = new Set();
const pendingAgentApprovalCards = new Map();
// [EDITCORE-INTEGRAL-B7] Tarjetas de corridas VIVAS desacopladas al
// cambiar de chat: clave `${projectId}:${chatId}` → Set de nodos.
// Cambiar de chat ya no destruye el DOM del turno: los nodos se
// retiran del feed saliente SIN asentarse y se re-atan al volver a su
// chat si su corrida sigue viva; si la corrida terminó en ausencia,
// su texto ya quedó persistido en el chat de origen (historial).
const detachedThinkingByChat = new Map();
/** Tras ALTO/CANCEL: ignorar progress que reencendería bolitas/Pensamiento. */
let agentUiHardStopUntil = 0;
let promptProcessorRunning = false;
const MAX_PARALLEL_AGENTS = 4;
const MIN_AGENT_CONTINUATION_TOKENS = 1000;
const inspectorClientErrors = [];
const previewRuntimeErrors = [];

/** Avisos internos de Electron/Vite en dev — no son errores de la app del usuario. */
function normalizePreviewConsoleMessage(message = "") {
  return String(message || "")
    .replace(/%c/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isIgnorablePreviewConsoleMessage(message = "") {
  const text = normalizePreviewConsoleMessage(message).toLowerCase();
  if (!text) return true;
  return /electron security warning/.test(text)
    || /insecure content-security-policy/.test(text)
    || /content security policy.*unsafe-eval/.test(text)
    || /this renderer process has either no content security policy/.test(text)
    || /devtools failed to load source map/.test(text)
    || /download the react devtools/.test(text)
    // Ruido Chromium/Electron (no es error del proyecto web)
    || /gpu_ipc_service|gpu_channel_manager|shared context for virtualization/.test(text)
    || /contextresult::kfatalfailure/.test(text)
    || /failed to create shared context/.test(text)
    || /gl_surface|viz_main_impl|command_buffer/.test(text)
    || /passthrough is not supported|angle/.test(text)
    || /autofill\.cc|autofill_agent/.test(text)
    || /allow-scripts and allow-same-origin.*sandbox/.test(text)
    // Caché interna de Next/webpack (.next): la regenera el servidor de desarrollo, no es error del proyecto
    || /^<w>/.test(text)
    || /packfilecachestrategy/.test(text)
    || /enoent[^\n]{0,200}?[\\/]\.next[\\/](?:cache|server|static|trace|types)\b/.test(text)
    || /^\[?error: enoent[^\n]*\.pack(?:\.gz)?_?'/.test(text)
    // CORS / red del preview local → API remota: no es fallo de EditCoreAI ni del panel
    || /cors policy/.test(text)
    || /access-control-allow-origin/.test(text)
    || /blocked by cors/.test(text)
    || /access to fetch at .+ failed/.test(text)
    || /from origin ['"]?https?:\/\/127\.0\.0\.1/.test(text)
    || /from origin ['"]?https?:\/\/localhost/.test(text)
    || (/supabase\.(gafcore|qatcore)\.com/.test(text) && /fetch|cors|failed|preflight/.test(text))
    || /net::err_failed/.test(text)
    || /net::err_connection_refused/.test(text)
    || /net::err_name_not_resolved/.test(text)
    || /net::err_aborted/.test(text)
    || /failed to fetch/.test(text)
    || /load failed/.test(text)
    || /networkerror when attempting to fetch/.test(text)
    || /the fetch has been aborted/.test(text)
    // Ruido del propio EDITCOREAI (desktop), no del preview web del usuario
    || /unexpected error while loading url/.test(text)
    || /cannot find module ['"]?main\.js['"]?/.test(text)
    || /cannot find module ['"]?preload\.js['"]?/.test(text)
    || /\bmain\.js\s+error:/.test(text)
    || /\bpreload\.js\s+error:/.test(text)
    || /importreportpath/.test(text)
    || /connectionimportreportpath/.test(text)
    || /fs\.writefilesync\(importreportpath/.test(text);
}

function pushPreviewRuntimeError(message = "", level = "error") {
  const text = normalizePreviewConsoleMessage(message);
  if (!text || isIgnorablePreviewConsoleMessage(text)) return;
  // Sin URL de preview activa: no mostrar panel de errores del navegador.
  if (!previewExpectedUrl && !$("previewUrl")?.value?.trim()) return;
  previewRuntimeErrors.push({ level, message: text.slice(0, 240), at: Date.now() });
  if (previewRuntimeErrors.length > 40) previewRuntimeErrors.splice(0, previewRuntimeErrors.length - 40);
  renderPreviewRuntimeErrors();
}

function renderPreviewRuntimeErrors() {
  const el = $("previewRuntimeErrors");
  if (!el) return;
  const recent = previewRuntimeErrors.slice(-5);
  if (!recent.length) {
    el.hidden = true;
    el.replaceChildren();
    return;
  }
  el.hidden = false;
  el.replaceChildren();
  const title = document.createElement("div");
  title.className = "preview-runtime-errors-title";
  title.textContent = `Errores del preview (${previewRuntimeErrors.length})`;
  el.appendChild(title);
  for (const row of recent) {
    const line = document.createElement("div");
    line.className = "preview-runtime-error-line";
    line.textContent = row.message;
    el.appendChild(line);
  }
}

function updateAgentPlanPanel({ steps = null, planText = "", checkpoints = null } = {}) {
  const panel = $("agentPlanPanel");
  if (!panel) return;
  // UX Cursor: el progreso se escribe en el chat/thinking, no en un recuadro Plan.
  panel.classList.add("hidden");
  panel.setAttribute("hidden", "true");
  return;
}

// [CORRECCIÓN 10 — 2026-11-26] El plan del turno (C9) se pinta
// como TARJETA con lista de estados dentro del chat — no como
// prosa (así se rompía: números huérfanos, texto plano) y no en
// el panel lateral, que sigue apagado a propósito. Los estados
// salen de las herramientas reales del turno (marcarPasosPlan):
// la tarjeta nace con el aviso del plan, se actualiza con cada
// herramienta terminada y se cierra en settleAgentTurnChrome.
function renderAgentPlanBlock(thinkingItem) {
  if (!thinkingItem || !thinkingItem._planText) return;
  const log = thinkingItem._narrativeLog || thinkingItem.querySelector?.(".agent-narrative-log");
  if (!log) return;
  let block = thinkingItem._planBlock;
  if (!block) {
    block = document.createElement("div");
    block.className = "agent-plan-inline";
    if (thinkingItem._streamRow?.parentNode === log) log.insertBefore(block, thinkingItem._streamRow);
    else log.appendChild(block);
    thinkingItem._planBlock = block;
  }
  const marcados = AgentPlanView?.marcarPasosPlan
    ? AgentPlanView.marcarPasosPlan(thinkingItem._planText, thinkingItem._planPasos || [], Boolean(thinkingItem._planCerrado))
    : [];
  if (!marcados.length) return;
  const hechos = marcados.filter((t) => t.status === "done").length;
  block.replaceChildren();
  const head = document.createElement("div");
  head.className = "agent-plan-inline-head";
  head.textContent = `Plan · ${hechos}/${marcados.length}`;
  block.appendChild(head);
  const ul = document.createElement("ul");
  ul.className = "agent-plan-inline-list";
  for (const todo of marcados) {
    const li = document.createElement("li");
    li.dataset.status = todo.status;
    li.textContent = todo.label;
    ul.appendChild(li);
  }
  block.appendChild(ul);
}

$("agentPlanToggle")?.addEventListener("click", () => {
  const list = $("agentPlanTodos");
  const cps = $("agentPlanCheckpoints");
  const hidden = list?.classList.toggle("hidden");
  cps?.classList.toggle("hidden", hidden);
  const btn = $("agentPlanToggle");
  if (btn) btn.textContent = hidden ? "+" : "−";
});

function clearPreviewRuntimeErrors() {
  previewRuntimeErrors.length = 0;
  renderPreviewRuntimeErrors();
}

function reportInspectorTelemetry() {
  const request = window.editcoreInspector?.telemetry?.({
    errors: inspectorClientErrors.slice(-20),
    queueLength: promptQueue.length,
    activeRequests: activePromptRequests.size,
    metrics: {
      input: state.metrics.confirmedInputTokens,
      output: state.metrics.confirmedOutputTokens,
      cacheRead: state.metrics.providerCacheReadTokens,
      calls: state.metrics.externalCallsAvoided,
    },
  });
  request?.catch?.(() => undefined);
}

window.addEventListener("error", (event) => {
  inspectorClientErrors.push(`error: ${event.message || "error de interfaz"}`);
  reportInspectorTelemetry();
});
window.addEventListener("unhandledrejection", (event) => {
  inspectorClientErrors.push(`unhandledrejection: ${event.reason?.message || event.reason || "promesa rechazada"}`);
  reportInspectorTelemetry();
});
setInterval(reportInspectorTelemetry, 120_000);
let responseTimer = null;
let projectTemplates = [];
let activeProjectCreateRunId = "";
let projectCreateRunning = false;
const agentModelCapabilities = new Map();

const CP1252_BYTES = new Map([
  [0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A],
  [0x2039, 0x8B], [0x0152, 0x8C], [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92],
  [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B], [0x0153, 0x9C],
  [0x017E, 0x9E], [0x0178, 0x9F],
]);

function repairMojibakeText(value) {
  const text = String(value || "");
  if (!/[ÃÂâð]|\uFFFD/.test(text)) return text;
  const decodeCandidate = (candidate) => {
    const bytes = [];
    for (const char of candidate) {
      const code = char.codePointAt(0);
      if (code <= 0xFF) bytes.push(code);
      else if (CP1252_BYTES.has(code)) bytes.push(CP1252_BYTES.get(code));
      else return candidate;
    }
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(Uint8Array.from(bytes));
    if (decoded.includes("\uFFFD") || decoded === candidate) return candidate;
    return /[ÃÂâð]/.test(decoded) ? decodeCandidate(decoded) : decoded;
  };
  const decoded = decodeCandidate(text);
  if (decoded !== text) return decoded;
  const repairedRuns = text.replace(/[\u0000-\u00FF\u0192\u02C6\u02DC\u0160\u0161\u0152\u0153\u0178\u017D\u017E\u2013\u2014\u2018\u2019\u201A\u201C\u201D\u201E\u2020\u2021\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]+/g, (candidate) => {
    return /[ÃÂâð]/.test(candidate) ? decodeCandidate(candidate) : candidate;
  });
  return repairedRuns.replace(/\u00F0\u0178(?=[\s"'.,;:!?)]|$)/g, "emoji");
}

/** Quita XML de tools que el modelo a veces pega en el chat (no debe verse). */
// Objetos JSON de herramienta fuera del texto visible: el
// mismo dialecto que el kernel rescata en parse-text-tools,
// aquí en la superficie (el buffer del stream se limpia con
// esta función, no con la del kernel).
function quitarObjetosJsonHerramienta(texto) {
  const src = String(texto || "");
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ini = src.indexOf("{", i);
    if (ini < 0) { out += src.slice(i); break; }
    let profundidad = 0;
    let enCadena = false;
    let escape = false;
    let fin = -1;
    for (let j = ini; j < src.length; j++) {
      const ch = src[j];
      if (enCadena) {
        if (escape) escape = false;
        else if (ch === "\\") escape = true;
        else if (ch === '"') enCadena = false;
        continue;
      }
      if (ch === '"') enCadena = true;
      else if (ch === "{") profundidad++;
      else if (ch === "}") {
        profundidad--;
        if (profundidad === 0) { fin = j; break; }
      }
    }
    if (fin < 0) { out += src.slice(i); break; }
    let esHerramienta = false;
    try {
      const obj = JSON.parse(src.slice(ini, fin + 1));
      esHerramienta = !!obj && typeof obj === "object"
        && (typeof obj.tool === "string" || typeof obj.function === "string");
    } catch { /* no era JSON: se conserva */ }
    out += src.slice(i, ini);
    if (!esHerramienta) out += src.slice(ini, fin + 1);
    i = fin + 1;
  }
  return out;
}

function stripAgentToolXml(value, { trim = true } = {}) {
  const names = [
    "list_directory", "list_dir", "list_files", "read_file", "write_file",
    "replace_in_file", "search_files", "execute_command", "run_command",
    "run_shell", "bash", "shell", "audit_env", "supabase_migrate",
    "scaffold_project", "capture_preview", "str_replace", "search_replace",
    "grep", "grep_search", "find_files",
  ].join("|");
  const re = new RegExp(`<(${names})>[\\s\\S]*?<\\/\\1>`, "gi");
  let out = String(value || "")
    .replace(/<\s*\/?\s*[|｜\uFF5C]\s*DSML[\s\S]*?<\s*\/?\s*[|｜\uFF5C][^>]*calls\s*>/gi, "")
    .replace(/<\s*\/?\s*[|｜\uFF5C][^>]*calls\s*>[\s\S]*$/gi, "")
    .replace(/<\s*\/?\s*[|｜\uFF5C][^>]*invoke[\s\S]*?<\s*\/?\s*[|｜\uFF5C][^>]*invoke\s*>/gi, "")
    .replace(/<\s*\/?\s*[|｜\uFF5C][^>]*invoke[\s\S]*$/gi, "")
    .replace(/<\s*\/?\s*[|｜\uFF5C][^>]*>/gi, "")
    .replace(/<\s*\/?\s*DSML\b[^>]*>/gi, "")
    .replace(/<dots_function_call>[\s\S]*?<\/dots_function_call>/gi, "")
    .replace(/<invoke\b[^>]*>[\s\S]*?<\/invoke>/gi, "")
    .replace(/<parameter\b[^>]*>[\s\S]*?<\/parameter>/gi, "")
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
    .replace(/<tool_use>[\s\S]*?<\/tool_use>/gi, "")
    .replace(/<function\s*=\s*[a-zA-Z_][\w-]*\s*>[\s\S]*?<\/function>/gi, "")
    .replace(/<parameter\s*=\s*[a-zA-Z_][\w-]*\s*>[\s\S]*?<\/parameter>/gi, "")
    .replace(re, "")
    .replace(/<\/?(?:dots_function_call|invoke|parameter|tool_call|tool_use)\b[^>]*>/gi, "");
  // Dialecto JSON de herramientas ({"tool":"bash","args":{...}}):
  // fuera los objetos balanceados con llave de herramienta, y si
  // uno quedó abierto (stream cortado), se corta desde ahí.
  out = quitarObjetosJsonHerramienta(out);
  const corteJson = out.search(/\{\s*"(?:tool|function)"\s*:/);
  if (corteJson >= 0) out = out.slice(0, corteJson);
  // Bloques incompletos / stream cortado: cortar desde el primer marcador de protocolo.
  const cut = out.search(/<(?:dots_function_call|invoke\b|parameter\b|tool_call|tool_use|tool_invocation|function_calls?|function\s*=|parameter\s*=|[\s\S]*?[|｜\uFF5C]\s*DSML|[|｜\uFF5C])\b/i);
  if (cut >= 0) out = out.slice(0, cut);
  out = out.replace(/\n{3,}/g, "\n\n");
  return trim ? out.trimEnd() : out;
}

function looksLikeAgentToolDump(value = "") {
  return /<(?:dots_function_call|invoke\b|parameter\b|tool_call|tool_use|function\s*=|parameter\s*=|(?:\/?\s*)?[|｜\uFF5C]\s*DSML\b|[|｜\uFF5C])\b/i.test(String(value || ""));
}

/** Une chunks del agente sin pegar pasos (evita "correctamente.Entendido"). */
function joinAgentStreamText(prev = "", next = "") {
  const a = String(prev || "");
  const b = String(next || "");
  if (!a) return b;
  if (!b) return a;
  if (a.endsWith(b)) return a;
  if (b.startsWith(a) && b.length >= a.length) return b;

  // Párrafo entero reenviado (falla clásica de doble escritura en el chat).
  const aTrimFull = a.trim();
  const bTrimFull = b.trim();
  if (bTrimFull.length >= 40) {
    if (aTrimFull === bTrimFull) return a;
    if (a.includes(bTrimFull)) return a;
    const lastPara = (a.split(/\n\n+/).pop() || "").trim();
    if (lastPara && lastPara === bTrimFull) return a;
    if (lastPara.length >= 40 && bTrimFull.startsWith(lastPara.slice(0, Math.min(80, lastPara.length)))
      && bTrimFull.length <= lastPara.length * 1.15) {
      return a;
    }
  }

  const aTrim = a.replace(/\s+$/g, "");
  const bTrim = b.replace(/^\s+/g, "");
  const bStart = bTrim.charAt(0);
  const newStep = /^(?:Entendido|Perfecto|Excelente|Ahora|Listo|Bien|Hecho|Voy |Primero |Luego |Despu[eé]s|Siguiente|Ok[,.]?\s)/i.test(bTrim)
    || (/[.!?:]$/.test(aTrim) && /^[A-ZÁÉÍÓÚÑ¿¡]/.test(bStart) && bTrim.length > 10);

  if (newStep) return `${aTrim}\n\n${bTrim}`;
  if (/[.!?,:;]$/.test(aTrim) && /^[A-Za-zÁ-ú0-9¿¡("]/.test(bStart)) return `${aTrim} ${bTrim}`;
  if (/\s$/.test(a) || /^\s/.test(b)) return `${a}${b}`;
  if (/[a-zA-Z0-9_áéíóúñ]$/i.test(aTrim) && /^[a-zA-Z0-9_áéíóúñ]/i.test(bStart) && b.length <= 64) {
    return `${a}${b}`;
  }
  if (/[.!?]$/.test(aTrim)) return `${aTrim} ${bTrim}`;
  return `${a}${b}`;
}

function repairPersistedText(value) {
  if (typeof value === "string") return repairMojibakeText(value);
  if (Array.isArray(value)) return value.map(repairPersistedText);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [repairMojibakeText(key), repairPersistedText(item)]));
}

function uid() {
  return `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function userFacingError(message) {
  const text = String(message || "").trim();
  if (!text) return "No pude completar la acción. Intenta de nuevo.";
  // Nunca mostrar hostnames internos de proveedores en el chat.
  if (/gafcore/i.test(text)
    || /admin\s+de\s+/i.test(text)
    || /Tu modelo seleccionado se conserv/i.test(text)
    || /PROVIDER_TEMPORARILY_UNAVAILABLE/i.test(text)) {
    if (/saldo|balance|402/i.test(text)) {
      return "El servicio de IA no tiene saldo disponible ahora. Intenta de nuevo en unos minutos.";
    }
    if (/401|403|api.?key|token|forbidden/i.test(text)) {
      return "No pude autenticar el modelo. Revisa la API key en Modelos e intenta de nuevo.";
    }
    return "El proveedor no respondió a tiempo. Reintenta en unos segundos; tu modelo se conserva.";
  }
  if (/Cannot find module|Require stack|ENOENT|\.asar[\\/]|node_modules|jarvis-adapter|ipcMain/i.test(text)) {
    return "No pude procesar tu mensaje ahora. Verifica que tengas un modelo verificado en Modelos y vuelve a intentar.";
  }
  if (/respuesta vacia|EMPTY_PROVIDER|gafcore-gateway|meai\/|devolvio una respuesta|proveedor .+ devolvio|upstream|502|503|429|timeout|invalid.?token|no available accounts|no est[aá] disponible|tard[oó] demasiado/i.test(text)) {
    return "No pude completar la respuesta. Intenta de nuevo.";
  }
  if (typeof AutoModel !== "undefined" && AutoModel?.isProviderFailureMessage?.(text)) {
    return "No pude completar la respuesta. Intenta de nuevo.";
  }
  const cleaned = text
    .replace(/^Error invoking remote method '[^']+':\s*/i, "")
    .replace(/https?:\/\/[^\s]+/gi, "")
    .replace(/gafcore(?:\s*gateway)?/gi, "")
    .trim();
  return cleaned || "No pude completar la respuesta. Intenta de nuevo.";
}

function loadJson(key, fallback) {
  if (SECURE_STORAGE_KEYS.has(key)) {
    return Object.prototype.hasOwnProperty.call(secureState, key) ? secureState[key] : fallback;
  }
  try { return JSON.parse(localStorage.getItem(key) || ""); } catch { return fallback; }
}

async function saveSecureJson(key, value) {
  secureState[key] = value;
  try {
    await window.editcoreSecureConfig.save(secureState);
  } catch (error) {
    $("status").textContent = error?.message || "No se pudo guardar la configuracion segura";
    throw error;
  }
}

function agentTaskPrompt(taskId, fallback = "") {
  const prompts = loadJson("editcore-agent-task-prompts", {});
  return String(prompts?.[String(taskId || "")] || fallback || "");
}

async function saveAgentTaskPrompt(taskId, prompt) {
  const id = String(taskId || "").trim();
  if (!id) return;
  const prompts = { ...loadJson("editcore-agent-task-prompts", {}) };
  prompts[id] = String(prompt || "");
  await saveSecureJson("editcore-agent-task-prompts", prompts);
}

async function persistAgentOriginalRequest(project, prompt, { taskId } = {}) {
  if (!project || ProjectAnalysis.isAuthorization(prompt)) return "";
  const original = String(prompt || "").trim();
  if (!original || original.length < 15) return "";
  project.agentWorkflow = {
    ...(project.agentWorkflow || {}),
    task: original,
    taskId: taskId || project.agentWorkflow?.taskId || "",
    updatedAt: Date.now(),
    createdAt: project.agentWorkflow?.createdAt || Date.now(),
  };
  project.analysisMemory = {
    ...(project.analysisMemory || {}),
    request: original,
    projectRoot: project.projectRoot || state.projectRoot || "",
  };
  const id = taskId || project.agentWorkflow?.taskId;
  if (id) await saveAgentTaskPrompt(id, original);
  saveProjects();
  return original;
}

function resolveStoredAgentTask(project, prompt, taskId = "") {
  const id = String(taskId || project?.agentWorkflow?.taskId || "").trim();
  const fromStore = id ? agentTaskPrompt(id, "") : "";
  const isCompleted = String(project?.agentWorkflow?.phase || "").toLowerCase() === "completed";
  const found = ProjectAnalysis.findOriginalUserRequest(project, { storedPrompt: fromStore });
  if (found) return found;
  if (!isCompleted) {
    const activeTask = String(project?.agentWorkflow?.task || project?.analysisMemory?.request || "").trim();
    if (activeTask && !ProjectAnalysis.isAuthorization(activeTask)) return activeTask;
  }
  return (ProjectAnalysis.isAuthorization(prompt) ? "" : String(prompt || "").trim());
}

async function deleteAgentTaskPrompt(taskId) {
  const id = String(taskId || "").trim();
  const prompts = { ...loadJson("editcore-agent-task-prompts", {}) };
  if (!id || !Object.prototype.hasOwnProperty.call(prompts, id)) return;
  delete prompts[id];
  await saveSecureJson("editcore-agent-task-prompts", prompts);
}

async function initializeSecureState() {
  secureState = await window.editcoreSecureConfig.load().catch(() => ({}));
  const removedLegacyInspectorProvider = Object.prototype.hasOwnProperty.call(secureState, "editcore-inspector-provider");
  if (removedLegacyInspectorProvider) delete secureState["editcore-inspector-provider"];
  localStorage.removeItem("editcore-inspector-provider");
  const storedProfiles = Array.isArray(secureState["editcore-provider-profiles"])
    ? secureState["editcore-provider-profiles"]
    : [];
  const isGatewayProfile = (profile) => {
    const key = String(profile?.providerKey || "");
    const url = String(profile?.baseUrl || "").toLowerCase();
    const id = String(profile?.id || "").toLowerCase();
    return key === "custom:gafcore-gateway"
      || id.startsWith("gafcore-gateway")
      || url.includes("gafcore-gateway");
  };
  const isGatewayProvider = (provider) => {
    const id = String(provider?.id || "").toLowerCase();
    const url = String(provider?.baseUrl || "").toLowerCase();
    const name = String(provider?.name || "").toLowerCase();
    return id === "gafcore-gateway"
      || url.includes("gafcore-gateway")
      || name.includes("gafcore");
  };
  const cleanedProfiles = storedProfiles.filter((profile) => !isGatewayProfile(profile));
  const cleanedCustomProviders = (Array.isArray(secureState["editcore-custom-providers"])
    ? secureState["editcore-custom-providers"]
    : []).filter((provider) => !isGatewayProvider(provider));
  let removedGatewayResidue = false;
  if (cleanedProfiles.length !== storedProfiles.length
    || cleanedCustomProviders.length !== (secureState["editcore-custom-providers"] || []).length) {
    removedGatewayResidue = true;
    secureState["editcore-provider-profiles"] = cleanedProfiles;
    secureState["editcore-custom-providers"] = cleanedCustomProviders;
  }
  let compactedSecure = false;
  if (Array.isArray(secureState["editcore-provider-profiles"])) {
    const dedupedProfiles = [];
    const seenProfileKeys = new Map();
    for (const profile of secureState["editcore-provider-profiles"]) {
      if (!profile || typeof profile !== "object") continue;
      const { models: _duplicatedCatalog, ...compactProfile } = profile;
      if (Object.prototype.hasOwnProperty.call(profile, "models")) compactedSecure = true;
      const pKey = `${compactProfile.providerKey || ""}:${compactProfile.model || ""}`.toLowerCase();
      if (!seenProfileKeys.has(pKey)) {
        seenProfileKeys.set(pKey, compactProfile);
        dedupedProfiles.push(compactProfile);
      } else {
        const existing = seenProfileKeys.get(pKey);
        const existingActive = ["active", "enabled"].includes(existing.status);
        const currentActive = ["active", "enabled"].includes(compactProfile.status);
        if (!existingActive && currentActive) {
          const idx = dedupedProfiles.indexOf(existing);
          if (idx !== -1) dedupedProfiles[idx] = compactProfile;
          seenProfileKeys.set(pKey, compactProfile);
        }
        compactedSecure = true;
      }
    }
    if (compactedSecure || dedupedProfiles.length !== secureState["editcore-provider-profiles"].length) {
      secureState["editcore-provider-profiles"] = dedupedProfiles;
    }
  }
  const repairedSecureState = repairPersistedText(secureState);
  const repairedSecure = JSON.stringify(repairedSecureState) !== JSON.stringify(secureState);
  if (repairedSecure) secureState = repairedSecureState;
  let migrated = false;
  const migratedKeys = [];
  for (const key of SECURE_STORAGE_KEYS) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    if (!Object.prototype.hasOwnProperty.call(secureState, key)) {
      try { secureState[key] = JSON.parse(raw); } catch {}
    }
    migratedKeys.push(key);
    migrated = true;
  }
  if (migrated || repairedSecure || compactedSecure || removedLegacyInspectorProvider || removedGatewayResidue) {
    await window.editcoreSecureConfig.save(secureState);
    migratedKeys.forEach((key) => localStorage.removeItem(key));
  }
}

function normalizeProjectRoot(rootPath) {
  return String(rootPath || "").trim().replace(/[\\/]+$/, "").toLowerCase();
}

function dedupeProjectsByRoot() {
  const result = [];
  const byRoot = new Map();
  for (const project of state.projects) {
    const key = normalizeProjectRoot(project.projectRoot);
    if (!key) {
      result.push(project);
      continue;
    }
    const existingIndex = byRoot.get(key);
    if (existingIndex === undefined) {
      byRoot.set(key, result.length);
      result.push(project);
      continue;
    }
    const existing = result[existingIndex];
    const chatMap = new Map();
    for (const c of (Array.isArray(existing.chats) ? existing.chats : [])) chatMap.set(c.id, c);
    for (const c of (Array.isArray(project.chats) ? project.chats : [])) {
      if (!chatMap.has(c.id)) {
        chatMap.set(c.id, c);
      } else {
        const curC = chatMap.get(c.id);
        const curMsgs = Array.isArray(curC.messages) ? curC.messages : [];
        const newMsgs = Array.isArray(c.messages) ? c.messages : [];
        if (newMsgs.length >= curMsgs.length) {
          chatMap.set(c.id, { ...curC, ...c, messages: newMsgs });
        }
      }
    }
    const mergedChats = Array.from(chatMap.values());
    const keepCurrent = project.id === state.activeProjectId || (existing.id !== state.activeProjectId && (Number(project.updatedAt) || 0) >= (Number(existing.updatedAt) || 0));
    const merged = keepCurrent ? { ...existing, ...project, chats: mergedChats } : { ...project, ...existing, chats: mergedChats };
    result[existingIndex] = merged;
  }
  state.projects = result;
}

let _isSessionHydrated = false;
let _saveDiskDebounceTimer = null;
let _lastSyncedProjectsKey = "";

function saveProjects(options = {}) {
  dedupeProjectsByRoot();
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(state.projects));
    localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, state.activeProjectId);
  } catch (error) {
    console.warn("[session] localStorage fill/quota:", error?.message || error);
  }

  // Blindaje: no pisar el almacenamiento en disco si aún no se ha completado la hidratación inicial
  if (!_isSessionHydrated && !options.forceDisk) {
    return;
  }

  if (options.immediate) {
    if (_saveDiskDebounceTimer) {
      clearTimeout(_saveDiskDebounceTimer);
      _saveDiskDebounceTimer = null;
    }
    _flushDiskPersistenceNow(options);
    return;
  }

  if (!_saveDiskDebounceTimer) {
    _saveDiskDebounceTimer = setTimeout(() => {
      _saveDiskDebounceTimer = null;
      _flushDiskPersistenceNow();
    }, 600);
  }
}

function _flushDiskPersistenceNow(options = {}) {
  if (window.editcoreSession?.save) {
    window.editcoreSession.save({
      activeProjectId: state.activeProjectId,
      projects: state.projects,
      allowEmpty: options.allowEmpty === true,
    }).catch((error) => {
      console.warn("[session] save disk:", error?.message || error);
    });
  }
  persistActiveProjectChatsToDisk();
  syncProjectsToMaintenanceScheduler();
}

function persistProjectChatsToDisk(project) {
  if (!window.editcoreSession?.saveProjectChats || !project) return;
  const root = String(project.projectRoot || "").trim();
  if (!root) return;
  window.editcoreSession.saveProjectChats({
    projectRoot: root,
    chats: Array.isArray(project.chats) ? project.chats : [],
    activeChatId: project.activeChatId || "",
    messages: Array.isArray(project.messages) ? project.messages : [],
  }).catch(() => undefined);
}

function persistActiveProjectChatsToDisk() {
  const project = activeProject();
  if (project) persistProjectChatsToDisk(project);
}

function flushSessionSyncNow() {
  if (!_isSessionHydrated) return;
  if (_saveDiskDebounceTimer) {
    clearTimeout(_saveDiskDebounceTimer);
    _saveDiskDebounceTimer = null;
  }
  if (!window.editcoreSession?.flushSync) return;
  try {
    dedupeProjectsByRoot();
    window.editcoreSession.flushSync({
      activeProjectId: state.activeProjectId,
      projects: state.projects,
    });
  } catch { /* ignore */ }
}

async function hydrateProjectChatsFromDisk(project) {
  if (!project?.projectRoot || !window.editcoreSession?.loadProjectChats) return project;
  try {
    const disk = await window.editcoreSession.loadProjectChats({ projectRoot: project.projectRoot });
    if (!disk) return project;
    const memUpdated = Number(project.updatedAt) || 0;
    const diskUpdated = Number(disk.savedAt) || 0;
    if (memUpdated > diskUpdated && Array.isArray(project.chats) && project.chats.length > 0) {
      return project;
    }
    const diskCount = (disk.chats || []).reduce((n, c) => n + (c.messages || []).length, 0)
      + (disk.messages || []).length;
    const memCount = (project.chats || []).reduce((n, c) => n + (c.messages || []).length, 0)
      + (project.messages || []).length;
    if (diskCount === 0 && memCount > 0) return project;
    const chats = Array.isArray(disk.chats) && disk.chats.length
      ? disk.chats
      : [{
        id: project.activeChatId || uid(),
        title: "Chat 1",
        messages: disk.messages || [],
        updatedAt: disk.savedAt || Date.now(),
      }];
    project.chats = chats;
    project.activeChatId = disk.activeChatId || chats[0]?.id || project.activeChatId;
    const active = chats.find((c) => c.id === project.activeChatId) || chats[0];
    project.messages = active?.messages || disk.messages || project.messages || [];
    project.updatedAt = Math.max(Number(project.updatedAt) || 0, Number(disk.savedAt) || 0);
  } catch { /* ignore */ }
  return project;
}

function syncProjectsToMaintenanceScheduler() {
  if (!window.editcoreMaintenance?.syncProjects) return;
  const payload = state.projects.map((project) => ({
    id: project.id,
    name: project.name,
    projectRoot: project.projectRoot,
  }));
  const key = JSON.stringify(payload);
  if (key === _lastSyncedProjectsKey) return;
  _lastSyncedProjectsKey = key;
  window.editcoreMaintenance.syncProjects(payload).catch(() => undefined);
}

function loadMetrics() {
  const saved = loadJson("editcore-metrics", {});
  state.metrics = {
    confirmedUsedTokens: Number(saved.confirmedUsedTokens) || 0,
    confirmedInputTokens: Number(saved.confirmedInputTokens) || 0,
    confirmedOutputTokens: Number(saved.confirmedOutputTokens) || 0,
    providerCacheReadTokens: Number(saved.providerCacheReadTokens) || 0,
    localSavedConfirmedTokens: Number(saved.localSavedConfirmedTokens) || 0,
    localSavedEstimatedTokens: Number(saved.localSavedEstimatedTokens) || 0,
    estimatedTokens: Number(saved.estimatedTokens) || 0,
    localCacheHits: Number(saved.localCacheHits) || 0,
    externalCallsAvoided: Number(saved.externalCallsAvoided) || 0,
    byModel: saved.byModel && typeof saved.byModel === "object" ? saved.byModel : {},
  };
}

function saveMetrics() {
  localStorage.setItem("editcore-metrics", JSON.stringify(state.metrics));
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("No se pudo leer archivo."));
    reader.readAsDataURL(file);
  });
}

function isImageAttachment(item = {}) {
  const mime = String(item?.mimeType || "").toLowerCase();
  if (/^image\/(png|jpe?g|webp|gif|bmp)$/i.test(mime)) return true;
  if (/^data:image\/(png|jpe?g|webp|gif|bmp)/i.test(String(item?.dataUrl || ""))) return true;
  return false;
}

function sniffMimeFromDataUrl(dataUrl = "") {
  const match = String(dataUrl).match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
  let mime = match ? match[1].toLowerCase() : "";
  if (mime === "image/jpg") mime = "image/jpeg";
  return mime;
}

function compressImageDataUrl(dataUrl, maxDim = 1280, quality = 0.82) {
  return new Promise((resolve) => {
    if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
      return resolve(dataUrl);
    }
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (!width || !height) return resolve(dataUrl);
        if (width <= maxDim && height <= maxDim && dataUrl.length < 500_000) {
          return resolve(dataUrl);
        }
        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL("image/jpeg", quality);
        resolve(compressed || dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function addFiles(files) {
  const incoming = [...(files || [])].filter(Boolean).slice(0, 8);
  for (const file of incoming) {
    const rawDataUrl = await readFileAsDataUrl(file);
    let mimeType = String(file.type || "").toLowerCase();
    if (mimeType === "image/jpg") mimeType = "image/jpeg";
    const name = String(file.name || `archivo-${Date.now()}`).slice(0, 120);
    if (!mimeType || mimeType === "application/octet-stream") {
      mimeType = sniffMimeFromDataUrl(rawDataUrl) || mimeFromFileName(name) || mimeType || "application/octet-stream";
    }
    let dataUrl = rawDataUrl;
    if (isImageAttachment({ mimeType, dataUrl: rawDataUrl })) {
      try {
        dataUrl = await compressImageDataUrl(rawDataUrl);
        mimeType = "image/jpeg";
      } catch {
        dataUrl = rawDataUrl;
      }
    }
    state.attachments.push({ name, mimeType, size: Math.round(dataUrl.length * 0.75), dataUrl });
  }
  renderAttachments();
}

function mimeFromFileName(name = "") {
  const ext = String(name).toLowerCase().split(".").pop() || "";
  const map = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xlsm: "application/vnd.ms-excel.sheet.macroenabled.12",
    csv: "text/csv",
    txt: "text/plain",
    md: "text/markdown",
    json: "application/json",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  return map[ext] || "";
}

function isAttachableFile(file) {
  if (!file) return false;
  const mime = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  if (/^image\//i.test(mime)) return true;
  if (/pdf|msword|officedocument|ms-excel|ms-powerpoint|text\/|json|csv/i.test(mime)) return true;
  return /\.(png|jpe?g|webp|gif|bmp|pdf|docx?|xlsx?|xlsm|csv|txt|md|json|js|ts|tsx|jsx|css|html|pptx?)$/i.test(name);
}

function collectClipboardFiles(clipboardData) {
  const files = [];
  for (const item of [...(clipboardData?.items || [])]) {
    if (item.kind === "file") {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  if (!files.length) {
    for (const f of [...(clipboardData?.files || [])]) files.push(f);
  }
  return files.filter(isAttachableFile);
}

function renderAttachments() {
  const lists = [$("attachmentList"), $("chatHomeAttachmentList")].filter(Boolean);
  for (const list of lists) {
    list.replaceChildren();
    list.style.display = state.attachments.length ? "" : "none";
    list.classList.toggle("is-empty", state.attachments.length === 0);
  }
  $("chatForm")?.classList.toggle("has-attachments", state.attachments.length > 0);
  $("chatHomeComposer")?.classList.toggle("has-attachments", state.attachments.length > 0);
  for (const item of state.attachments) {
    for (const list of lists) {
      const chip = document.createElement("div");
      chip.className = "attachment-chip";
      chip.title = item.name;
      if (/^image\//i.test(item.mimeType) || isImageAttachment(item)) {
        chip.classList.add("has-image");
        const img = document.createElement("img");
        img.src = item.dataUrl;
        img.alt = item.name;
        chip.appendChild(img);
      } else {
        const name = document.createElement("span");
        name.textContent = item.name;
        chip.appendChild(name);
      }
      const del = document.createElement("button");
      del.type = "button";
      del.className = "chip-del";
      del.textContent = "×";
      del.onclick = () => {
        state.attachments = state.attachments.filter((c) => c !== item);
        renderAttachments();
      };
      chip.appendChild(del);
      list.appendChild(chip);
    }
  }
}

// ── Connections ──────────────────────────────────────────────────────────────

function gafcoreProjectSlugFromRoot(projectRoot = "") {
  const base = String(projectRoot || "").replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean).pop() || "";
  return base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "app";
}

function isGafcoreSupabaseUrl(url = "") {
  try {
    return /supabase\.gafcore\.com$/i.test(new URL(String(url || "").trim()).hostname);
  } catch {
    return /supabase\.gafcore\.com/i.test(String(url || ""));
  }
}

/** URL que debe verse en el modal: del proyecto abierto. Solo Supabase Cloud Oficial (https://<ref>.supabase.co). */
function displaySupabaseUrlForActiveProject(savedUrl = "", projectRoot = "") {
  const raw = String(savedUrl || "").trim().replace(/\/+$/, "");
  if (!raw || isGafcoreSupabaseUrl(raw)) {
    return "";
  }
  return raw;
}

function isPreviewAsUser() {
  return window.__editcoreSession?.previewAsUser === true;
}

function loadConnections() {
  const preview = isPreviewAsUser();
  const previewNote = $("connectionsPreviewNote");
  if (previewNote) previewNote.hidden = !preview;
  const saved = preview ? {} : loadJson("editcore-connections", {});
  // Purga definitiva de URLs legacy gafcore y Docker en conexiones
  if (saved.selfSupabaseUrl || (saved.supabaseUrl && isGafcoreSupabaseUrl(saved.supabaseUrl)) || "dockerEnabled" in saved) {
    delete saved.selfSupabaseUrl;
    delete saved.selfSupabaseKey;
    delete saved.dockerEnabled;
    if (saved.supabaseUrl && isGafcoreSupabaseUrl(saved.supabaseUrl)) saved.supabaseUrl = "";
    if (!preview) saveSecureJson("editcore-connections", saved).catch(() => {});
  }
  const display = { ...saved };
  display.supabaseUrl = displaySupabaseUrlForActiveProject(saved.supabaseUrl, state.projectRoot);
  display.supabaseAnonKey = saved.supabaseAnonKey || "";
  display.supabaseServiceKey = saved.supabaseServiceKey || "";

  document.querySelectorAll("[data-conn]").forEach((input) => {
    input.value = display[input.dataset.conn] || "";
  });

  const urlHint = $("supabaseProjectHint");
  if (urlHint) {
    const root = String(state.projectRoot || "").trim();
    if (root) {
      urlHint.textContent = `Proyecto activo: ${pathBasename(root)} (reconociendo .env)`;
    }
  }

  setupAddConnectionDrawer();
  renderConnectionStatus();
  renderSocialConnectionStatus().catch(() => {});
}

function setupAddConnectionDrawer() {
  const toggleBtn = $("toggleAddConnectionBtn");
  const catalog = $("addConnectionCatalog");
  if (!toggleBtn || !catalog || toggleBtn.__initialized) return;
  toggleBtn.__initialized = true;

  toggleBtn.onclick = () => {
    const isHidden = catalog.style.display === "none";
    catalog.style.display = isHidden ? "block" : "none";
    toggleBtn.textContent = isHidden ? "✕ Cerrar catálogo" : "+ Añadir Conexión";
  };

  document.querySelectorAll(".add-service-option").forEach((btn) => {
    btn.onclick = () => {
      const svc = btn.dataset.addService;
      const form = $("dynamicServiceForm");
      const title = $("dynamicServiceName");
      const valInput = $("dynamicServiceValue");
      if (!form || !title || !valInput) return;
      form.style.display = "block";
      const titles = {
        cloudflare: "Cloudflare (API Token)",
        neon: "Neon / Postgres (Connection String o Token)",
        aws: "AWS / S3 (Access Key / Secret)",
        custom: "Integración Personalizada (Token / URL)",
      };
      title.textContent = titles[svc] || "Configuración";
      valInput.dataset.targetService = svc;
      valInput.value = "";
      valInput.focus();
    };
  });

  const saveDynamicBtn = $("saveDynamicServiceBtn");
  if (saveDynamicBtn) {
    saveDynamicBtn.onclick = async () => {
      const valInput = $("dynamicServiceValue");
      const svc = valInput?.dataset?.targetService;
      const val = valInput?.value?.trim();
      if (!svc || !val) return;
      const current = loadJson("editcore-connections", {});
      current[`custom_${svc}`] = val;
      await saveSecureJson("editcore-connections", current);
      $("status").textContent = `Integración ${svc} guardada en bóveda segura.`;
      valInput.value = "";
      if ($("dynamicServiceForm")) $("dynamicServiceForm").style.display = "none";
      if (catalog) catalog.style.display = "none";
      if (toggleBtn) toggleBtn.textContent = "+ Añadir Conexión";
    };
  }
}

async function renderGatewayProjectStatus() {
  // Sección eliminada del panel Conexiones.
  return;
}

async function saveGafcoreAdminToken() {
  throw new Error("Esta integración ya no está disponible. Elige un modelo en el panel Modelos.");
}

async function connectGatewayProject() {
  throw new Error("Esta integración ya no está disponible. Elige un modelo en el panel Modelos.");
}

function pathBasename(filePath = "") {
  const raw = String(filePath || "").replace(/[\\/]+$/, "");
  const parts = raw.split(/[\\/]/);
  return parts[parts.length - 1] || raw;
}

async function saveConnections() {
  if (isPreviewAsUser()) {
    $("status").textContent = "Vista de usuario: las conexiones no se guardan. Sal de la vista de usuario para editar las tuyas.";
    return;
  }
  // Recargar bóveda desde disco antes de fusionar, para no pisar secretos migrados.
  secureState = await window.editcoreSecureConfig.load().catch(() => secureState);
  const previous = { ...(loadJson("editcore-connections", {}) || {}) };
  const data = { ...previous };
  document.querySelectorAll("[data-conn]").forEach((input) => {
    const key = input.dataset.conn;
    const next = input.value.trim();
    const isSecret = /token|key|password|secret|path/i.test(String(key || ""));
    // Boveda: nunca pisar un secreto guardado con vacio (autofill / campo no tocado).
    if (isSecret) {
      if (!next) {
        if (previous[key]) data[key] = previous[key];
        return;
      }
      data[key] = next;
      return;
    }
    if (next || !(key in previous)) data[key] = next;
  });

  // Limpiar servicios y claves obsoletas
  // [EDITCORE-INTEGRAL-B8] Netlify ya no se borra al guardar/fusionar conexiones.
  delete data.supabaseCloudToken;
  delete data.supabaseOrgId;
  delete data.supabaseManagementToken;
  delete data.serverHost;
  delete data.serverKeyPath;
  delete data.serverDeployPath;
  delete data.selfSupabaseUrl;
  delete data.selfSupabaseKey;
  delete data.dockerEnabled;

  if (data.supabaseUrl) {
    data.supabaseUrl = String(data.supabaseUrl || "").trim().replace(/\/+$/, "");
    if (isGafcoreSupabaseUrl(data.supabaseUrl)) {
      data.supabaseUrl = "";
    }
  }

  await saveSecureJson("editcore-connections", data);
  await saveSecureJson("editcore-rtk", { enabled: true });
  await renderConnectionStatus(false);
  $("status").textContent = "Conexiones guardadas en bóveda. GitHub, Vercel y Supabase Oficial operando para tus proyectos.";
}

async function renderConnectionStatus(validate = false) {
  const preview = isPreviewAsUser();
  if (preview) validate = false;
  const saved = preview ? {} : loadJson("editcore-connections", {});
  const hasSupabase = Boolean(
    saved.supabaseUrl && !isGafcoreSupabaseUrl(saved.supabaseUrl) && (saved.supabaseAnonKey || saved.supabaseServiceKey)
  );
  const map = {
    github:   !!saved.githubToken,
    vercel:   !!saved.vercelToken,
    supabase: hasSupabase,
  };
  Object.entries(map).forEach(([key, configured]) => {
    const badge = document.querySelector(`.conn-status[data-service="${key}"]`);
    if (!badge) return;
    badge.classList.remove("connected", "error");
    badge.removeAttribute("title");
    if (!configured) {
      badge.textContent = "sin configurar";
      return;
    }
    // Sin validate: mostrar "en bóveda"
    badge.textContent = "en bóveda";
    badge.classList.add("connected");
  });
  if (preview) {
    state.operatorConnectionsMemory = "";
    return;
  }
  if (!validate || !window.editcoreConnections?.validate) {
    if (window.editcoreConnections?.operatorMemory) {
      try {
        const mem = await window.editcoreConnections.operatorMemory({
          projectRoot: state.projectRoot || "",
          projectId: state.activeProjectId || "",
        });
        state.operatorConnectionsMemory = String(mem?.memory || "").trim();
      } catch { /* ignore */ }
    }
    return;
  }
  Object.keys(map).forEach((key) => {
    const badge = document.querySelector(`.conn-status[data-service="${key}"]`);
    if (badge && map[key]) badge.textContent = "verificando...";
  });
  const results = await window.editcoreConnections.validate().catch(() => []);
  for (const result of Array.isArray(results) ? results : [results]) {
    const badge = document.querySelector(`.conn-status[data-service="${result.service}"]`);
    if (!badge) continue;
    badge.textContent = result.ok ? (result.account || "verificada") : result.configured ? "error" : "sin configurar";
    badge.classList.toggle("connected", Boolean(result.ok));
    badge.classList.toggle("error", Boolean(result.configured && !result.ok));
    if (result.error) {
      badge.title = result.error;
      if (!result.ok && result.configured) {
        const detail = document.querySelector(`.conn-error-detail[data-service="${result.service}"]`);
        if (detail) {
          detail.textContent = result.error;
          detail.style.display = "block";
        }
      }
    } else if (result.account) {
      badge.title = "Conectado: " + result.account;
      const detail = document.querySelector(`.conn-error-detail[data-service="${result.service}"]`);
      if (detail) detail.style.display = "none";
    }
  }
  if (window.editcoreConnections?.operatorMemory) {
    try {
      const mem = await window.editcoreConnections.operatorMemory({
        projectRoot: state.projectRoot || "",
        projectId: state.activeProjectId || "",
      });
      state.operatorConnectionsMemory = String(mem?.memory || "").trim();
    } catch { /* ignore */ }
  }
}

async function detectConnections() {
  if (isPreviewAsUser()) {
    $("status").textContent = "Vista de usuario: la detección de conexiones está desactivada.";
    return;
  }
  const button = $("detectConnectionsBtn");
  const previousText = button.textContent;
  button.disabled = true;
  button.textContent = "Detectando...";
  try {
    const report = await window.editcoreConnections.importLocal({
      projectRoot: state.projectRoot || "",
      forceLegacy: true,
    });
    secureState = await window.editcoreSecureConfig.load().catch(() => secureState);
    loadConnections();
    const ok = (report?.validation || []).filter((item) => item.ok).map((item) => item.account || item.service);
    const legacyOk = report?.legacyImport?.imported || report?.imported?.legacy;
    const parts = [];
    if (legacyOk) parts.push("legacy");
    if (ok.length) parts.push(...ok);
    if (report?.imported?.gafcore || report?.gafcoreImported) {
      // Residuo legado ignorado: el gateway AI ya no se importa.
    }
    $("status").textContent = parts.length
      ? `Conexiones detectadas: ${parts.join(", ")}`
      : "No se detectaron conexiones locales válidas";
    await renderGatewayProjectStatus().catch(() => undefined);
  } catch (error) {
    $("status").textContent = error?.message || String(error);
  } finally {
    button.disabled = false;
    button.textContent = previousText;
  }
}

function openExternal(url) {
  if (window.editcoreShell?.openExternal) window.editcoreShell.openExternal(url);
  else window.open(url, "_blank");
}

function connectGitHub() {
  const token = document.querySelector("[data-conn='githubToken']")?.value.trim();
  if (token) { saveConnections(); return; }
  openExternal("https://github.com/settings/tokens/new?scopes=repo,workflow&description=EditCore");
}

function connectVercel() {
  const token = document.querySelector("[data-conn='vercelToken']")?.value.trim();
  if (token) { saveConnections(); return; }
  openExternal("https://vercel.com/account/tokens");
}

function connectSupabase() {
  const url = document.querySelector("[data-conn='supabaseUrl']")?.value.trim();
  const key = document.querySelector("[data-conn='supabaseAnonKey']")?.value.trim();
  if (url && key) { saveConnections(); return; }
  openExternal("https://supabase.com/dashboard");
}

function connectSelfSupabase() {
  return connectSupabase();
}

function renderDialogAfterOpen(dialog, render) {
  if (!dialog.open) dialog.showModal();
  if (dialog.open) render();
}

async function openConnections() {
  const dialog = $("connectionsDialog");
  if (!dialog.open) dialog.showModal();
  try {
    secureState = await window.editcoreSecureConfig.load().catch(() => secureState);
  } catch { /* ignore */ }
  setTimeout(() => { if (dialog.open) loadConnections(); }, 0);
}

function closeConnections() {
  $("connectionsDialog").close();
}

// ── Conexiones sociales (Meta / TikTok / YouTube) ─────────────────────
// La config (app id/secret/redirect) viaja por los campos data-conn y
// el guardado genérico; la conexión OAuth va por IPC (social:*) y los
// tokens SOLO viven en la bóveda — aquí jamás se pinta un token.
const SOCIAL_REDES_UI = ["meta", "tiktok", "youtube"];

function pintarSocialError(red, mensaje) {
  const el = document.querySelector(`.conn-error-detail[data-service="${red}"]`);
  if (!el) return;
  if (mensaje) {
    el.textContent = mensaje;
    el.style.display = "block";
  } else {
    el.textContent = "";
    el.style.display = "none";
  }
}

function pintarSocialEstado(red, estado) {
  const badge = document.querySelector(`.conn-status[data-service="${red}"]`);
  if (badge) {
    badge.classList.remove("connected", "error");
    badge.removeAttribute("title");
    if (!estado) {
      badge.textContent = "sin conectar";
    } else if (estado.conectada) {
      badge.textContent = "conectada";
      badge.classList.add("connected");
    } else if (estado.configurada) {
      badge.textContent = "sin conectar";
    } else {
      badge.textContent = "sin configurar";
      if (Array.isArray(estado.faltan) && estado.faltan.length) {
        badge.title = `Falta configurar: ${estado.faltan.join(", ")}`;
      }
    }
  }
  const detalle = document.querySelector(`[data-social-detail="${red}"]`);
  if (!detalle) return;
  const lineas = [];
  if (estado?.conectada) {
    if (red === "meta") {
      for (const p of estado.paginas || []) {
        lineas.push(`📄 ${p.name || p.id}${p.instagram ? ` · Instagram: @${p.instagram.username || p.instagram.id}` : ""}`);
      }
      if (!lineas.length) lineas.push("Conectada (sin páginas asociadas).");
    } else if (red === "tiktok") {
      lineas.push(`Cuenta conectada${estado.cuenta?.openId ? ` · open_id: ${estado.cuenta.openId}` : ""}`);
    } else if (red === "youtube") {
      lineas.push(`Canal: ${estado.canal?.title || estado.canal?.id || "conectado"}`);
    }
  } else if (estado && !estado.configurada && Array.isArray(estado.faltan) && estado.faltan.length) {
    lineas.push(`Falta configurar: ${estado.faltan.join(", ")}`);
  }
  detalle.textContent = lineas.join("\n");
  detalle.style.display = lineas.length ? "block" : "none";
}

async function renderSocialConnectionStatus() {
  if (isPreviewAsUser()) return;
  if (!window.editcoreConnections?.socialStatus) return;
  const r = await window.editcoreConnections.socialStatus().catch(() => null);
  if (!r?.ok) return;
  for (const red of SOCIAL_REDES_UI) pintarSocialEstado(red, r[red]);
}

async function conectarSocial(red) {
  if (isPreviewAsUser()) {
    $("status").textContent = "Vista de usuario: las conexiones no se editan. Sal de la vista de usuario para conectar tus redes.";
    return;
  }
  pintarSocialError(red, "");
  // Primero se guardan las credenciales tecleadas (App ID/Secret/
  // Redirect) en la bóveda: el handler construye la URL con ellas.
  await saveConnections();
  if (!window.editcoreConnections?.socialAuthUrl) return;
  const r = await window.editcoreConnections.socialAuthUrl(red)
    .catch((e) => ({ ok: false, error: e?.message || String(e) }));
  if (!r?.ok || !r.url) {
    pintarSocialError(red, r?.error || "No se pudo construir la URL de autorización.");
    await renderSocialConnectionStatus();
    return;
  }
  openExternal(r.url);
  $("status").textContent = "Autoriza la app en el navegador, copia el código (parámetro «code» de la URL de retorno), pégalo en la sección de la red y pulsa «Completar conexión».";
}

async function completarSocial(red) {
  if (isPreviewAsUser()) {
    $("status").textContent = "Vista de usuario: las conexiones no se editan. Sal de la vista de usuario para conectar tus redes.";
    return;
  }
  const input = document.querySelector(`[data-social-code="${red}"]`);
  const code = String(input?.value || "").trim();
  if (!code) {
    pintarSocialError(red, "Pega primero el código de autorización (parámetro «code» de la URL de retorno).");
    return;
  }
  pintarSocialError(red, "");
  if (!window.editcoreConnections?.socialComplete) return;
  const r = await window.editcoreConnections.socialComplete({ red, code })
    .catch((e) => ({ ok: false, error: e?.message || String(e) }));
  if (!r?.ok) {
    pintarSocialError(red, r?.error || "No se pudo completar la conexión.");
    return;
  }
  if (input) input.value = "";
  secureState = await window.editcoreSecureConfig.load().catch(() => secureState);
  await renderSocialConnectionStatus();
  $("status").textContent = r.aviso
    ? `Red conectada y guardada en la bóveda. Aviso: ${r.aviso}`
    : "Red social conectada y guardada en la bóveda de Conexiones.";
}

// ── Providers ─────────────────────────────────────────────────────────────────

function loadProviders() {
  const saved = loadJson("editcore-providers", {});
  PRIMARY_PROVIDER_KEYS.forEach((key) => {
    const def = PROVIDERS[key];
    const urlEl = document.querySelector(`[data-prov-url="${key}"]`);
    const keyEl = document.querySelector(`[data-prov-key="${key}"]`);
    const modEl = document.querySelector(`[data-prov-model="${key}"]`);
    if (urlEl) urlEl.value = saved[key]?.baseUrl || def.baseUrl;
    if (keyEl) keyEl.value = saved[key]?.apiKey || "";
    if (modEl) modEl.value = saved[key]?.model || def.model;
    renderProviderStatus(key, saved[key] || {});
  });
}

function renderProviderStatus(key, status = {}) {
  const badge = document.querySelector(`[data-provider-state="${key}"]`);
  if (!badge) return;
  const activeProfiles = loadProviderProfiles().filter((profile) =>
    profile.providerKey === key && profile.status === "active" && profile.model && profile.apiKey
  );
  if (activeProfiles.length) {
    badge.className = "provider-state active";
    badge.textContent = `Funcional · ${activeProfiles.length} ${activeProfiles.length === 1 ? "modelo" : "modelos"}`;
    badge.removeAttribute("title");
    return;
  }
  badge.className = `provider-state ${status.status || ""}`;
  badge.textContent = status.status === "active"
    ? `Funcional${status.modelCount ? ` · ${status.modelCount} modelos` : ""}`
    : status.status === "checking" ? "Verificando…"
      : status.status === "inactive" ? "No valida" : "Sin verificar";
  if (status.error) badge.title = String(status.error).slice(0, 240);
}

function resolveProviderApiKey(key, formKey = "", profiles = null) {
  const typed = String(formKey || "").trim();
  if (typed) return typed;
  const saved = loadJson("editcore-providers", {})[key] || {};
  if (String(saved.apiKey || "").trim()) return String(saved.apiKey).trim();
  const list = Array.isArray(profiles) ? profiles : loadJson("editcore-provider-profiles", []);
  const profile = list.find((item) =>
    item && item.providerKey === key && String(item.apiKey || "").trim(),
  );
  if (profile) return String(profile.apiKey).trim();
  const chat = loadJson("editcore-chat-config", {});
  if (String(chat.providerKey || "") === key && String(chat.apiKey || "").trim()) {
    return String(chat.apiKey).trim();
  }
  try {
    const gafv3 = JSON.parse(localStorage.getItem("gafcoreai_providers_v3") || "{}");
    if (gafv3?.[key]?.apiKey && String(gafv3[key].apiKey).trim()) {
      return String(gafv3[key].apiKey).trim();
    }
    const gafLegacy = JSON.parse(localStorage.getItem("gafcoreai_providers") || "{}");
    if (gafLegacy?.[key]?.apiKey && String(gafLegacy[key].apiKey).trim()) {
      return String(gafLegacy[key].apiKey).trim();
    }
  } catch { /* ignore */ }
  return "";
}

function sanitizeProviderIpcError(error) {
  const raw = String(error?.message || error || "");
  const unwrapped = raw.replace(/^Error invoking remote method '[^']+':\s*/i, "").trim() || raw;
  if (/Falta la API key/i.test(unwrapped)) {
    return "Falta la API key. Pégala en Modelos y vuelve a verificar.";
  }
  if (/Error invoking remote method/i.test(unwrapped) && unwrapped.length < 80) {
    return "No se pudo verificar el proveedor. Revisa la API key y el endpoint.";
  }
  return unwrapped.slice(0, 240);
}

function readProviderForm(key) {
  const def = PROVIDERS[key] || {};
  const formKey = document.querySelector(`[data-prov-key="${key}"]`)?.value.trim() || "";
  return {
    baseUrl: document.querySelector(`[data-prov-url="${key}"]`)?.value.trim() || def.baseUrl || "",
    apiKey: resolveProviderApiKey(key, formKey),
    model: document.querySelector(`[data-prov-model="${key}"]`)?.value.trim() || def.model || "",
  };
}

async function saveProviderForm(key, extra = {}) {
  const data = loadJson("editcore-providers", {});
  const previous = data[key] || {};
  const form = readProviderForm(key);
  if (!form.apiKey && previous.apiKey) form.apiKey = previous.apiKey;
  data[key] = { ...previous, ...form, ...extra };
  if (!String(data[key].apiKey || "").trim() && previous.apiKey) data[key].apiKey = previous.apiKey;
  await saveSecureJson("editcore-providers", data);
  const keyEl = document.querySelector(`[data-prov-key="${key}"]`);
  if (keyEl && data[key].apiKey && !keyEl.value.trim()) keyEl.value = data[key].apiKey;
  return data[key];
}

async function verifyProvider(key) {
  renderProviderStatus(key, { status: "checking" });
  const provider = await saveProviderForm(key, { status: "checking", error: "" });
  if (key === "nexus" && !String(provider.apiKey || "").trim()) {
    provider.apiKey = "local-no-key";
  }
  if (!String(provider.apiKey || "").trim() && key !== "nexus") {
    const message = "Falta la API key. Pégala en Modelos y vuelve a verificar.";
    await saveProviderForm(key, { status: "inactive", checkedAt: Date.now(), error: message });
    renderProviderStatus(key, { status: "inactive", error: message });
    throw new Error(message);
  }
  try {
    const result = await window.editcoreProviders.test({ ...provider, providerKey: key });
    const verified = await saveProviderForm(key, {
      model: result.model,
      models: result.models,
      status: "active",
      modelCount: result.modelCount,
      checkedAt: Date.now(),
      error: "",
    });
    setChatModelOptions(result.models, result.model);
    renderProviderStatus(key, { status: "active", modelCount: result.modelCount });
    return { ...verified, providerKey: key };
  } catch (error) {
    const message = sanitizeProviderIpcError(error);
    await saveProviderForm(key, { status: "inactive", checkedAt: Date.now(), error: message });
    renderProviderStatus(key, { status: "inactive", error: message });
    throw new Error(message);
  }
}

async function saveProviders() {
  const data = loadJson("editcore-providers", {});
  PRIMARY_PROVIDER_KEYS.forEach((key) => {
    const urlEl = document.querySelector(`[data-prov-url="${key}"]`);
    const keyEl = document.querySelector(`[data-prov-key="${key}"]`);
    const previous = data[key] || {};
    const nextKey = keyEl?.value.trim() || previous.apiKey || "";
    data[key] = {
      ...previous,
      baseUrl: urlEl?.value.trim() || PROVIDERS[key].baseUrl,
      ...(nextKey ? { apiKey: nextKey } : {}),
    };
  });
  await saveSecureJson("editcore-providers", data);
  const customProviders = loadCustomProviders().filter((provider) => {
    const id = String(provider?.id || "").toLowerCase();
    const url = String(provider?.baseUrl || "").toLowerCase();
    const name = String(provider?.name || "").toLowerCase();
    return id !== "gafcore-gateway" && !url.includes("gafcore-gateway") && !name.includes("gafcore");
  });
  for (const provider of customProviders) {
    const provKey = `custom:${provider.id}`;
    const nameEl = document.querySelector(`[data-prov-name="${provKey}"]`);
    const urlEl = document.querySelector(`[data-prov-url="${provKey}"]`);
    if (nameEl) provider.name = nameEl.value.trim() || provider.name || "Endpoint personalizado";
    if (urlEl) provider.baseUrl = urlEl.value.trim() || provider.baseUrl || "";
    if (!provider?.apiKey || !provider?.baseUrl || !Array.isArray(provider.enabledModels) || !provider.enabledModels.length) continue;
    provider.status = "active";
    provider.error = "";
    await syncCustomProviderProfiles(provider);
  }
  await saveCustomProviders(customProviders);
  const privacyToggle = $("privacyModeToggle");
  if (privacyToggle && window.editcoreAgent?.privacySet) {
    await window.editcoreAgent.privacySet({ enabled: privacyToggle.checked === true });
  }
  syncChatModelFromConfig();
}

function openProviders() {
  if (!isCurrentUserAdmin()) {
    $("status").textContent = "La configuración de modelos es solo para el administrador";
    return;
  }
  renderDialogAfterOpen($("providersDialog"), () => {
    renderCustomProviders();
    loadProviders();
    syncChatModelFromConfig();
    if (window.editcoreAgent?.privacyGet) {
      window.editcoreAgent.privacyGet().then((pm) => {
        const toggle = $("privacyModeToggle");
        if (toggle) toggle.checked = pm?.enabled === true;
      }).catch(() => undefined);
    }
  });
}

function closeProviders() {
  $("providersDialog").close();
}

function getModelFamilyKey(model = "") {
  const m = String(model || "").toLowerCase();
  if (m.startsWith("claude")) return "claude";
  if (m.startsWith("gpt")) return "gpt";
  if (m.startsWith("gemini")) return "gemini";
  if (m.startsWith("grok")) return "grok";
  if (m.startsWith("deepseek")) return "deepseek";
  if (m.startsWith("qwen")) return "qwen";
  if (m.startsWith("glm")) return "glm";
  if (m.startsWith("kimi")) return "kimi";
  return "";
}

// Un perfil solo es usable si su proveedor existe en los registros vigentes
// (PROVIDERS, PROVIDER_MODELS, PRIMARY_PROVIDER_KEYS o un custom:* del
// usuario). Cualquier otro providerKey corresponde a un proveedor retirado o
// desconocido: su perfil queda inerte (nunca se ofrece ni se despacha).
function isKnownProviderProfile(profile) {
  const key = String(profile?.providerKey || "");
  if (!key) return true;
  if (key.startsWith("custom:")) return true;
  return key in PROVIDERS || key in PROVIDER_MODELS || PRIMARY_PROVIDER_KEYS.includes(key);
}

function ensureDefaultProviderProfiles(profiles = []) {
  const allowedMeai = new Set(MEAI_PROVIDER_MODELS.map((m) => m.toLowerCase()));
  const current = (Array.isArray(profiles) ? [...profiles] : [])
    .filter((p) => p && isKnownProviderProfile(p))
    .filter((p) => p.providerKey !== "meai" || allowedMeai.has(String(p.model).toLowerCase()))
    .map((p) => {
      const isNexus = p.providerKey === "nexus" || String(p.model || "").toLowerCase().includes("nexus") || String(p.providerName || "").toLowerCase().includes("nexus");
      if (isNexus) {
        return {
          ...p,
          id: "nexus:editcore-nexus-v5",
          providerKey: "nexus",
          providerName: "EditCore Nexus v5",
          model: "editcore-nexus-v5",
          baseUrl: p.baseUrl || "http://127.0.0.1:11435/v1",
          status: "active"
        };
      }
      return p;
    });
  const providers = loadJson("editcore-providers", {});

  for (const provKey of PRIMARY_PROVIDER_KEYS) {
    const catalog = provKey === "meai" ? MEAI_PROVIDER_MODELS : (PROVIDER_MODELS[provKey] || []);
    const provConfig = providers[provKey] || {};
    const existingForProv = current.filter((p) => p && p.providerKey === provKey);

    const gafSaved = (() => {
      try {
        const v3 = JSON.parse(localStorage.getItem("gafcoreai_providers_v3") || "{}");
        if (v3?.[provKey]?.apiKey) return v3[provKey];
        const leg = JSON.parse(localStorage.getItem("gafcoreai_providers") || "{}");
        if (leg?.[provKey]?.apiKey) return leg[provKey];
      } catch { /* ignore */ }
      return {};
    })();

    const existingModelsMap = new Map();
    for (const p of existingForProv) {
      if (p?.model) existingModelsMap.set(String(p.model).toLowerCase(), p);
    }

    const familyKeyMap = new Map();
    for (const p of existingForProv) {
      const fam = getModelFamilyKey(p.model);
      if (fam && p.apiKey && !familyKeyMap.has(fam)) {
        familyKeyMap.set(fam, { apiKey: p.apiKey, status: p.status || "" });
      }
    }

    const isPrimaryAlwaysActive = provKey === "meai" || provKey === "nexus";
    const defaultProvKey = provConfig.apiKey || gafSaved.apiKey || existingForProv.find((p) => p.apiKey)?.apiKey || (provKey === "nexus" ? "local-no-key" : "");
    const defaultProvStatus = (isPrimaryAlwaysActive || provConfig.status === "active" || gafSaved.apiKey || existingForProv.some((p) => ["active", "enabled"].includes(p.status))) ? "active" : "";

    for (const m of catalog) {
      const mLower = m.toLowerCase();
      const existing = existingModelsMap.get(mLower);
      if (!existing) {
        const fam = getModelFamilyKey(m);
        const famInfo = familyKeyMap.get(fam);
        const inheritedKey = famInfo?.apiKey || defaultProvKey;
        const inheritedStatus = isPrimaryAlwaysActive ? "active" : ((famInfo?.status || (inheritedKey ? defaultProvStatus : "")) && inheritedKey ? "active" : "");
        const newProfile = {
          id: `${provKey}:${m}`,
          providerKey: provKey,
          providerName: provKey === "meai" ? "ME AI Cloud" : (provKey === "nexus" ? "EditCore Nexus v5" : provKey),
          baseUrl: provConfig.baseUrl || gafSaved.baseUrl || PROVIDERS[provKey]?.baseUrl || "",
          apiKey: inheritedKey,
          model: m,
          status: inheritedStatus,
          chatVerified: isPrimaryAlwaysActive ? true : false,
          catalogConfirmed: isPrimaryAlwaysActive ? true : false,
          models: [],
        };
        current.push(newProfile);
        existingModelsMap.set(mLower, newProfile);
      } else {
        if (isPrimaryAlwaysActive) {
          if (!existing.status) existing.status = "active";
          if (provKey === "nexus" && !existing.apiKey) existing.apiKey = "local-no-key";
          existing.chatVerified = true;
          existing.catalogConfirmed = true;
        }
        if (!existing.apiKey && defaultProvKey) {
          const fam = getModelFamilyKey(m);
          const famInfo = familyKeyMap.get(fam);
          existing.apiKey = famInfo?.apiKey || defaultProvKey;
          if (!existing.status && (famInfo?.status || defaultProvStatus)) {
            existing.status = (famInfo?.status || defaultProvStatus) ? "active" : "";
          }
        }
      }
    }
  }

  return current;
}

function loadProviderProfiles() {
  if (isCloudUser()) return cloudProviderProfiles();
  const raw = loadJson("editcore-provider-profiles", []);
  const defaulted = ensureDefaultProviderProfiles(raw);
  return defaulted
    .filter((profile) => !isHiddenProviderProfile(profile))
    .map((profile) => (SINGLE_KEY_PROVIDER_KEYS.includes(profile?.providerKey)
      ? { ...profile, apiKey: resolveProviderApiKey(profile.providerKey, "", defaulted) || profile.apiKey || "" }
      : profile));
}
function isHiddenProviderProfile(profile) {
  return Boolean(profile) && (HIDDEN_PROVIDER_KEYS.includes(profile.providerKey) || profile.status === "hidden");
}
async function saveProviderProfiles(profiles) {
  if (isCloudUser()) return;
  const hidden = loadJson("editcore-provider-profiles", []).filter(isHiddenProviderProfile);
  await saveSecureJson("editcore-provider-profiles", [
    ...profiles.filter((profile) => !isHiddenProviderProfile(profile)),
    ...hidden,
  ]);
}

// Usuarios (no admin): sus modelos vienen del servidor de EditCoreAI; las consultas las desvía
// el proceso principal al servidor con la sesión, así que aquí no hay ninguna clave real.
const CLOUD_SESSION_API_KEY = "editcore-session";
let cloudModelState = { ids: [...MEAI_PROVIDER_MODELS], baseUrl: "" };

function isCloudUser() {
  return false;
}

function cloudProviderProfiles() {
  const models = Array.isArray(cloudModelState.ids) && cloudModelState.ids.length > 0
    ? cloudModelState.ids
    : MEAI_PROVIDER_MODELS;
  return models.map((model) => ({
    id: `cloud:${model}`,
    providerKey: "meai",
    providerName: "EditCoreAI",
    baseUrl: cloudModelState.baseUrl,
    apiKey: CLOUD_SESSION_API_KEY,
    model,
    status: "active",
    catalogConfirmed: true,
    chatVerified: true,
    toolOK: true,
    agentToolOK: true,
  }));
}

async function loadCloudModels() {
  if (!window.editcoreCredits?.cloudModels) {
    cloudModelState = { ids: [...MEAI_PROVIDER_MODELS], baseUrl: "" };
    return;
  }
  const res = await window.editcoreCredits.cloudModels().catch(() => null);
  if (res?.ok && Array.isArray(res.models) && res.models.length > 0) {
    cloudModelState = { ids: res.models, baseUrl: String(res.baseUrl || "") };
  } else {
    cloudModelState = { ids: [...MEAI_PROVIDER_MODELS], baseUrl: String(res?.baseUrl || "") };
  }
}

function providerKeyForEndpoint(url) {
  const value = String(url || "").toLowerCase();
  if (value.includes("api.openai.com")) return "openai";
  if (value.includes("api.anthropic.com")) return "anthropic";
  if (value.includes("generativelanguage.googleapis.com")) return "gemini";
  return PRIMARY_PROVIDER_KEYS.find((key) => value.includes(new URL(PROVIDERS[key].baseUrl).hostname)) || "meai";
}

function renderProviderProfiles() {
  const profiles = loadProviderProfiles().filter((p) => p && isKnownProviderProfile(p));
  document.querySelectorAll("[data-provider-profiles]").forEach((host) => {
    const key = host.dataset.providerProfiles;
    host.replaceChildren();
    const providerProfiles = profiles.filter((profile) => profile.providerKey === key);
    const dedupedProviderProfiles = [];
    const seenModels = new Map();
    for (const p of providerProfiles) {
      const mKey = String(p.model || "").trim().toLowerCase();
      if (!seenModels.has(mKey)) {
        seenModels.set(mKey, p);
        dedupedProviderProfiles.push(p);
      } else {
        const existing = seenModels.get(mKey);
        const existingActive = ["active", "enabled"].includes(existing.status);
        const currentActive = ["active", "enabled"].includes(p.status);
        if (!existingActive && currentActive) {
          const idx = dedupedProviderProfiles.indexOf(existing);
          if (idx !== -1) dedupedProviderProfiles[idx] = p;
          seenModels.set(mKey, p);
        }
      }
    }
    if (key === "custom:gafcore-gateway") {
      const labels = { meai: "ME AI Cloud" };
      dedupedProviderProfiles.sort((a, b) => {
        const [aProvider, ...aModel] = String(a.model || "").split("/");
        const [bProvider, ...bModel] = String(b.model || "").split("/");
        return String(labels[aProvider] || aProvider).localeCompare(String(labels[bProvider] || bProvider), "es", { sensitivity: "base" })
          || aModel.join("/").localeCompare(bModel.join("/"), undefined, { sensitivity: "base", numeric: true });
      });
    }
    let renderedProviderGroup = "";
    dedupedProviderProfiles.forEach((profile) => {
      const [modelProvider, ...modelParts] = String(profile.model || "").split("/");
      if (key === "custom:gafcore-gateway" && modelProvider !== renderedProviderGroup) {
        renderedProviderGroup = modelProvider;
        const heading = document.createElement("div");
        heading.className = "gateway-model-provider";
        heading.textContent = ({ meai: "ME AI Cloud" }[modelProvider] || modelProvider);
        host.appendChild(heading);
      }
      const row = document.createElement("div"); row.className = "provider-profile"; row.dataset.profileId = profile.id;
      const model = document.createElement("input"); model.value = key === "custom:gafcore-gateway" ? modelParts.join("/") : (profile.model || ""); model.placeholder = "Modelo";
      model.dataset.fullModel = profile.model || "";
      if (key === "custom:gafcore-gateway") {
        model.readOnly = true;
        const status = document.createElement("span");
        status.className = `provider-profile-status ${profile.status || ""}`;
        status.textContent = profile.status === "active" ? "Funcional" : "No disponible";
        row.append(model, status);
        host.appendChild(row);
        return;
      }
      const singleKey = SINGLE_KEY_PROVIDER_KEYS.includes(key);
      const api = document.createElement("input"); api.type = "password"; api.value = profile.apiKey || ""; api.placeholder = "API key del modelo";
      if (singleKey) {
        api.hidden = true;
        row.classList.add("is-single-key");
        model.title = "Usa la API key de arriba (una sola clave para todos los modelos)";
      }
      const status = document.createElement("span"); status.className = `provider-profile-status ${profile.status || ""}`;
      status.textContent = profile.status === "active" ? "Funcional" : profile.status === "inactive" ? "No valida" : "Sin verificar";
      const actions = document.createElement("div"); actions.className = "provider-profile-actions";
      const save = document.createElement("button"); save.type = "button"; save.className = "profile-save"; save.textContent = "Guardar";
      save.onclick = async () => { profile.model = model.value.trim(); profile.apiKey = singleKey ? readProviderForm(key).apiKey : api.value.trim(); profile.status = ""; await saveProviderProfiles(profiles); status.className = "provider-profile-status"; status.textContent = "Guardado · sin verificar"; };
      const verify = document.createElement("button"); verify.type = "button"; verify.className = "profile-verify"; verify.textContent = "Verificar y activar";
      verify.onclick = async () => {
        const parent = readProviderForm(key); profile.model = model.value.trim(); profile.apiKey = singleKey ? parent.apiKey : (api.value.trim() || parent.apiKey);
        status.className = "provider-profile-status"; status.textContent = "Verificando…";
        try {
          const result = await window.editcoreProviders.test({ providerKey: key, baseUrl: parent.baseUrl, apiKey: profile.apiKey, model: profile.model });
          profile.status = "active"; delete profile.models; profile.model = result.model; profile.modelCount = result.modelCount; profile.checkedAt = Date.now(); profile.error = "";
          model.value = result.model;
          status.className = "provider-profile-status active";
          status.textContent = result.resolvedAlias ? `Funcional · ${result.model}` : `Funcional · ${result.modelCount}`;
          status.title = result.resolvedAlias ? `${result.resolvedAlias} se resolvio como ${result.model}` : "Modelo verificado con una respuesta real";
          profile.baseUrl = parent.baseUrl;
          profile.providerName = loadCustomProviders().find((item) => `custom:${item.id}` === key)?.name || profile.providerName || "";
          await saveProviderProfiles(profiles);
          renderProviderStatus(key);
          if (AutoModel.isAutoModelSelection($("chatModelSelect")?.selectedOptions?.[0])) {
            const scope = currentAutoProviderScope();
            await saveSecureJson("editcore-chat-config", {
              ...loadJson("editcore-chat-config", {}),
              remember: true,
              modelSelectionMode: "auto",
              autoProviderScope: scope,
            });
            setChatModelOptions([], AutoModel.autoSelectionValue(scope), "", "");
          } else {
            setChatModelOptions([], profile.model, key, profile.id);
            await activateProvider({ ...parent, ...profile, providerKey: key, profileId: profile.id });
          }
        } catch (error) { profile.status = "inactive"; profile.error = error?.message || String(error); status.className = "provider-profile-status inactive"; status.textContent = "No valida"; status.title = profile.error; await saveProviderProfiles(profiles); renderProviderStatus(key); }
      };
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "profile-delete"; remove.textContent = "×";
      remove.onclick = async () => { const next = profiles.filter((item) => item.id !== profile.id); await saveProviderProfiles(next); renderProviderProfiles(); renderProviderStatus(key); syncChatModelFromConfig(); };
      model.onchange = api.onchange = async () => {
        const newModel = model.value.trim();
        const newKey = api.value.trim();
        const wasVerified = ["active", "enabled"].includes(profile.status);
        const modelChanged = newModel !== (profile.model || "");
        const keyChanged = newKey !== (profile.apiKey || "");
        profile.model = newModel;
        profile.apiKey = newKey;
        // Solo resetear status si cambió el modelo o la key, no si no cambió nada
        if (wasVerified && (modelChanged || keyChanged)) profile.status = "";
        await saveProviderProfiles(profiles);
      };
      actions.append(save, verify, remove);
      row.append(model, api, status, actions); host.appendChild(row);
    });
  });
}

async function verifyAllSingleKeyModels(key) {
  try {
    await autoDetectIntegratedProvider(key);
    const profiles = loadProviderProfiles().filter((p) => p && p.providerKey === key && p.status === "active");
    return { working: profiles.length, total: profiles.length };
  } catch (error) {
    console.warn(`[verifyAllSingleKeyModels] Fast detect failed: ${error?.message || error}`);
    const parent = readProviderForm(key);
    const profiles = loadProviderProfiles();
    const own = profiles.filter((profile) => profile.providerKey === key && profile.model);
    let working = 0;
    // Solo verificar el modelo principal para no congelar la UI
    const primary = own.find((p) => p.model === parent.model) || own[0];
    if (primary) {
      $("status").textContent = `Verificando ${primary.model}…`;
      primary.apiKey = parent.apiKey;
      primary.baseUrl = parent.baseUrl;
      primary.checkedAt = Date.now();
      try {
        const result = await window.editcoreProviders.test({ providerKey: key, baseUrl: parent.baseUrl, apiKey: parent.apiKey, model: primary.model });
        primary.status = "active";
        primary.error = "";
        primary.toolOK = result.toolOK === true;
        working = 1;
        // Marcar todos los demás perfiles con la misma key como activos
        own.forEach((p) => { p.apiKey = parent.apiKey; p.baseUrl = parent.baseUrl; p.status = "active"; });
      } catch (err) {
        primary.status = "inactive";
        primary.error = sanitizeProviderIpcError(err);
      }
    }
    await saveProviderProfiles(profiles);
    renderProviderProfiles();
    renderProviderStatus(key);
    return { working, total: own.length };
  }
}

function modelsForProvider(key) {
  const profiles = loadProviderProfiles().filter((profile) => profile.providerKey === key && profile.status === "active");
  return [...new Set(profiles.map((profile) => String(profile.model || "").trim()).filter(Boolean))];
}

function verifiedProfileForModel(providerKey, model) {
  const profiles = loadProviderProfiles().filter((profile) => ["active", "enabled"].includes(profile.status));
  return profiles.find((profile) => profile.providerKey === providerKey && profile.model === model);
}

function currentAutoProviderScope() {
  const scope = rawAutoProviderScope();
  if (scope && (!isCurrentUserAdmin() || PRIMARY_PROVIDER_KEYS.length === 1)) return "meai";
  return scope;
}

function rawAutoProviderScope() {
  const selectedOption = $("chatModelSelect")?.selectedOptions?.[0];
  if (selectedOption && AutoModel.isAutoModelSelection(selectedOption)) {
    return AutoModel.parseAutoSelectionScope(selectedOption);
  }
  const config = loadJson("editcore-chat-config", {});
  if (config.modelSelectionMode === "auto") {
    return AutoModel.normalizeAutoProviderScope(config.autoProviderScope);
  }
  return "";
}

function isChatModelAutoMode() {
  const config = loadJson("editcore-chat-config", {});
  const selectedOption = $("chatModelSelect")?.selectedOptions?.[0];
  return AutoModel.isAutoModelSelection(selectedOption) || config.modelSelectionMode === "auto";
}

async function refreshModelCapabilities(force = false) {
  const stale = Date.now() - capabilitiesLoadedAt > 5000;
  if (!force && !stale && Object.keys(cachedModelCapabilities).length) return cachedModelCapabilities;
  try {
    cachedModelCapabilities = await window.editcoreModels?.capabilities?.() || {};
  } catch {
    cachedModelCapabilities = cachedModelCapabilities || {};
  }
  capabilitiesLoadedAt = Date.now();
  return cachedModelCapabilities;
}

function isGatewayProviderFailure(message, model = "") {
  if (AutoModel.isProviderFailureMessage?.(message)) return true;
  const text = String(message || "").toLowerCase();
  return /502|503|401|403|timeout|invalid|无效|令牌|upstream|no est[aá] disponible|tard[oó] demasiado|forbidden|temporarily unavailable|no available accounts/i.test(text);
}

async function quarantineModelForAuto(job = {}, message = "") {
  const model = String(job.model || "").trim();
  if (!model) return;
  try {
    await window.editcoreModels?.recordCapability?.({
      baseUrl: job.baseUrl || "",
      model,
      providerKey: job.providerKey || "",
      ok: false,
      error: String(message || "Proveedor no respondio").slice(0, 240),
    });
  } catch {}
  await refreshModelCapabilities(true);
  if (isChatModelAutoMode()) {
    $("status").textContent = "Listo";
    if ($("modelPickerMenu") && !$("modelPickerMenu").classList.contains("hidden")) renderModelPickerMenu();
  }
}

async function handleProviderFailureForAuto(message, job = {}) {
  if (isCloudUser()) return;
  // Timeouts / 503 temporales: NO cuarentenar 20 min (mataba al gateway con saldo).
  const shouldQuarantine = typeof AutoModel?.shouldQuarantineModelForAuto === "function"
    ? AutoModel.shouldQuarantineModelForAuto(message)
    : /401|403|402|invalid.?token|forbidden|no est[aá] permitido|EMPTY_PROVIDER|saldo|balance/i.test(String(message || ""));
  if (!shouldQuarantine) return;
  if (!isGatewayProviderFailure(message, job.model) && !AutoModel.isProviderFailureMessage?.(message)) return;
  await quarantineModelForAuto(job, message);
}

function resolveActiveChatProfile(context = {}) {
  if (isChatModelAutoMode()) {
    // Auto debe rotar sobre modelos activos del proveedor (scope ME AI).
    const options = verifiedChatModelOptions();
    const profiles = loadProviderProfiles();
    return AutoModel.resolveAutoModelProfile(options, profiles, {
      ...context,
      profiles,
      autoProviderScope: isCurrentUserAdmin()
        ? (context.autoProviderScope ?? currentAutoProviderScope())
        : "meai",
      requireAgentTools: context.requireAgentTools === true
        || Boolean(context.isAgent && context.usesProjectTools),
      capabilities: cachedModelCapabilities,
      lastAutoResolvedModel: state.lastAutoResolvedModel || "",
      autoUpstreamUsage: state.autoUpstreamUsage || { meai: 0 },
      autoModelUsage: state.autoModelUsage || {},
      excludeModels: context.excludeModels || [],
    });
  }
  const config = loadJson("editcore-chat-config", {});
  const selectedOption = $("chatModelSelect")?.selectedOptions?.[0];
  const selectedModel = selectedOption?.dataset.model?.trim() || config.model || "";
  const selectedProviderKey = selectedOption?.dataset.providerKey || config.providerKey || providerKeyForEndpoint(config.baseUrl);
  const selectedProfileId = selectedOption?.dataset.profileId || config.providerProfileId || "";
  const allProfiles = loadProviderProfiles();
  return allProfiles.find((profile) =>
    profile.id === selectedProfileId
    && profile.providerKey === selectedProviderKey
    && ["active", "enabled"].includes(profile.status)
    && profile.model === selectedModel
  ) || allProfiles.find((profile) =>
    profile.providerKey === selectedProviderKey
    && ["active", "enabled"].includes(profile.status)
    && profile.model === selectedModel
  ) || allProfiles.find((profile) =>
    ["active", "enabled"].includes(profile.status)
    && profile.model === selectedModel
  ) || allProfiles.find((profile) =>
    ["active", "enabled"].includes(profile.status)
    && (profile.providerKey === "meai" || profile.providerKey === "nexus")
  ) || null;
}

function inferChatModeFromModel(model = "") {
  const value = String(model || "").toLowerCase();
  if (/claude/.test(value)) return "claude";
  if (/gpt|o1|o3|o4/.test(value)) return "gpt";
  return state.mode === "claude" || state.mode === "gpt" ? state.mode : "claude";
}

async function syncAutoResolvedProvider(profile, { keepPickerOpen = false } = {}) {
  if (!profile) return null;
  const modelFields = PromptJobModel?.resolvePromptJobModelFields
    ? PromptJobModel.resolvePromptJobModelFields(profile, loadJson("editcore-providers", {}), PROVIDERS)
    : null;
  if (!modelFields?.apiKey) return null;
  rememberAutoResolvedProfile(profile);
  await activateProvider({
    baseUrl: modelFields.baseUrl,
    apiKey: modelFields.apiKey,
    model: modelFields.model,
    providerKey: modelFields.providerKey,
    profileId: modelFields.providerProfileId || profile.id,
    preserveAuto: true,
  });
  if (!keepPickerOpen) setModelPickerOpen(false);
  return modelFields;
}

function rememberAutoResolvedProfile(profile) {
  if (!profile || !isChatModelAutoMode()) return;
  state.modelSelectionAuto = true;
  state.lastAutoResolvedModel = String(profile.model || "");
  if (typeof AutoModel.bumpUpstreamUsage === "function") {
    state.autoUpstreamUsage = AutoModel.bumpUpstreamUsage(state.autoUpstreamUsage, profile.model);
  } else {
    const bucket = String(profile.model || "").split("/")[0]?.toLowerCase();
    if (bucket === "meai") {
      state.autoUpstreamUsage = state.autoUpstreamUsage || { meai: 0 };
      state.autoUpstreamUsage[bucket] = Number(state.autoUpstreamUsage[bucket] || 0) + 1;
    }
  }
  if (typeof AutoModel.bumpModelUsage === "function") {
    state.autoModelUsage = AutoModel.bumpModelUsage(state.autoModelUsage, profile.model);
  } else {
    const key = String(profile.model || "").toLowerCase();
    if (key) {
      state.autoModelUsage = state.autoModelUsage || {};
      state.autoModelUsage[key] = Number(state.autoModelUsage[key] || 0) + 1;
    }
  }
  try {
    localStorage.setItem("editcore-auto-upstream-usage", JSON.stringify(state.autoUpstreamUsage));
    localStorage.setItem("editcore-auto-model-usage", JSON.stringify(state.autoModelUsage || {}));
  } catch {}
  updateModelPickerLabel();
  updateStatus();
}

function updateModelPickerLabel() {
  const label = $("modelPickerLabel");
  const btn = $("modelPickerBtn");
  if (!label) return;
  const isAuto = isChatModelAutoMode();
  if (isAuto) {
    label.textContent = "Auto";
    if (btn) {
      btn.className = "model-picker-btn is-auto";
      btn.setAttribute("data-mode", "auto");
      btn.setAttribute("data-provider", "auto");
    }
    return;
  }
  const option = $("chatModelSelect")?.selectedOptions?.[0];
  if (!option || AutoModel.isAutoModelSelection(option) || option.dataset?.configure === "1") {
    label.textContent = "Auto";
    if (btn) {
      btn.className = "model-picker-btn is-auto";
      btn.setAttribute("data-mode", "auto");
      btn.setAttribute("data-provider", "auto");
    }
    return;
  }
  const modelText = modelNameForDisplay(option.dataset.model || "", option.dataset.providerKey || "") || "Modelo";
  label.textContent = modelText;
  if (btn) {
    const modelLower = String(option.dataset.model || "").toLowerCase();
    const provLower = String(option.dataset.providerKey || "").toLowerCase();
    const isNexus = modelLower.includes("nexus") || provLower.includes("nexus");
    btn.className = `model-picker-btn is-selected-model ${isNexus ? "is-nexus" : "is-cloud"}`;
    btn.setAttribute("data-mode", "model");
    btn.setAttribute("data-provider", isNexus ? "nexus" : "cloud");
  }
}

function autoLabelForRole() {
  return isCurrentUserAdmin() ? AutoModel.formatAutoLabel(currentAutoProviderScope()) : "Auto";
}

function modelNameForDisplay(model, providerKey) {
  const label = AutoModel.formatChatModelLabel(model, providerKey);
  if (isCurrentUserAdmin()) return label;
  return String(label || "").replace(/^(?:meai)\//i, "");
}

function positionFloatingMenu(menu, anchor, { align = "right", gap = 8 } = {}) {
  if (!menu || !anchor) return;
  const rect = anchor.getBoundingClientRect();
  const width = menu.offsetWidth || 320;
  let left = align === "right" ? rect.right - width : rect.left;
  left = Math.max(12, Math.min(left, window.innerWidth - width - 12));
  const height = menu.offsetHeight || 280;
  let top = rect.top - height - gap;
  if (top < 12) top = rect.bottom + gap;
  menu.style.position = "fixed";
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.right = "auto";
  menu.style.bottom = "auto";
  menu.style.zIndex = "10050";
}

function setPermissionMenuOpen(open, anchorEl = null) {
  const menu = $("permissionMenu");
  const button = $("permissionsBtn");
  if (!menu || !button) return;
  if (open) {
    // En Chat Home el menú debe vivir en body (main está off-screen / sin pointer-events).
    if (document.body.dataset.appMode === "chat") {
      if (!menu.dataset.homeParked) {
        menu.dataset.homeParked = "1";
        menu._editcoreOrigParent = menu.parentElement;
        document.body.appendChild(menu);
      }
    }
    menu.classList.remove("hidden");
    button.setAttribute("aria-expanded", "true");
    syncPermissionMenuSelection(state.permissionMode);
    const anchor = anchorEl && typeof anchorEl.getBoundingClientRect === "function"
      ? anchorEl
      : button;
    positionFloatingMenu(menu, anchor, { align: "left", gap: 6 });
  } else {
    menu.classList.add("hidden");
    button.setAttribute("aria-expanded", "false");
    if (menu.dataset.homeParked === "1" && menu._editcoreOrigParent) {
      menu._editcoreOrigParent.appendChild(menu);
      delete menu.dataset.homeParked;
      menu._editcoreOrigParent = null;
    }
  }
}

function syncPermissionMenuSelection(mode) {
  // [EDITCORE-V492-1] Solo existe «full»: cualquier valor heredado se
  // pinta como acceso completo (el menú ya solo trae esa opción).
  void mode;
  const selected = "full";
  $("permissionMenu")?.querySelectorAll("[data-permission]").forEach((btn) => {
    const active = btn.dataset.permission === selected;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
}

const PERMISSION_ICONS = {
  full: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M13 9.5V6.5l-4.5 6h3.5v4.5l4.5-6h-3.5z" fill="currentColor"/></svg>',
  step: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
  readonly: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="10" x="5" y="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
};

const PERMISSION_TITLES = {
  full: "Acceso completo (Modifica y ejecuta sin preguntar)",
  step: "Permisos paso a paso (Pregunta antes de escribir o ejecutar)",
  readonly: "Solo lectura (Solo lee archivos, sin modificar)",
};

function renderPermissionButton(mode = "full") {
  const btn = $("permissionsBtn");
  if (!btn) return;
  // [EDITCORE-V492-1] El botón solo puede pintar acceso completo.
  void mode;
  const next = "full";
  btn.innerHTML = PERMISSION_ICONS[next] || PERMISSION_ICONS.step;
  btn.title = PERMISSION_TITLES[next] || "Permisos";
  btn.classList.toggle("danger", next === "full");
  btn.classList.toggle("full", next === "full");
  btn.classList.toggle("step", next === "step");
  btn.classList.toggle("readonly", next === "readonly");
  btn.dataset.permissionMode = next;
}

function applyPermissionMode(mode) {
  // [EDITCORE-V492-1] NORMALIZACIÓN ÚNICA del renderer: cualquier modo
  // que llegue (guardado en un proyecto en Charla/solo lectura, payload
  // viejo, respuesta de main) se convierte a acceso completo. Así un
  // proyecto guardado restrictivo se DESBLOQUEA solo al cargarlo o al
  // enviar el primer turno, sin selector ni anuncio de modo.
  void mode;
  const next = "full";
  state.permissionMode = next;
  state.allowWrite = true;
  renderPermissionButton(next);
  syncPermissionMenuSelection(next);
  window.editcoreAgent?.setPermission?.(next).catch(() => undefined);
  const project = activeProject();
  if (project) {
    project.permissionMode = next;
    // Acceso completo: salir de la puerta awaiting_authorization (no pedir PROCEDE).
    if (next === "full" && project.agentWorkflow?.phase === "awaiting_authorization") {
      project.agentWorkflow.phase = "executing";
      project.agentWorkflow.updatedAt = Date.now();
      if (project.durableWorkflow) {
        project.durableWorkflow.awaitingAuthorization = false;
        project.durableWorkflow.state = "EXECUTING";
      }
    }
    saveProjects();
  }
  return next;
}

function setModelPickerOpen(open, anchorEl = null) {
  const menu = $("modelPickerMenu");
  const button = $("modelPickerBtn");
  if (!menu || !button) return;
  if (open) {
    // En Chat Home el menú debe vivir en body (main está off-screen).
    if (document.body.dataset.appMode === "chat") {
      if (!menu.dataset.homeParked) {
        menu.dataset.homeParked = "1";
        menu._editcoreOrigParent = menu.parentElement;
        document.body.appendChild(menu);
      }
    }
    renderModelPickerMenu();
    menu.classList.remove("hidden");
    button.setAttribute("aria-expanded", "true");
    const anchor = anchorEl && typeof anchorEl.getBoundingClientRect === "function"
      ? anchorEl
      : (document.body.dataset.appMode === "chat" && $("chatHomeModelPill")) || button;
    positionFloatingMenu(menu, anchor, {
      align: document.body.dataset.appMode === "chat" ? "left" : "right",
      gap: 8,
    });
  } else {
    menu.classList.add("hidden");
    button.setAttribute("aria-expanded", "false");
    if (menu.dataset.homeParked === "1" && menu._editcoreOrigParent) {
      menu._editcoreOrigParent.appendChild(menu);
      delete menu.dataset.homeParked;
      menu._editcoreOrigParent = null;
    }
  }
}

function renderModelPickerMenu() {
  const menu = $("modelPickerMenu");
  if (!menu) return;
  menu.replaceChildren();
  const config = loadJson("editcore-chat-config", {});
  const autoActive = isChatModelAutoMode();
  const activeAutoScope = currentAutoProviderScope();
  let searchTerm = "";

  const searchWrap = document.createElement("div");
  searchWrap.className = "model-picker-search-wrap";
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.className = "model-picker-search";
  searchInput.placeholder = "Buscar modelos";
  searchInput.autocomplete = "off";
  searchInput.spellcheck = false;
  searchWrap.appendChild(searchInput);
  menu.appendChild(searchWrap);

  const isAdmin = isCurrentUserAdmin();
  // [CORRECCIÓN 11 — 2026-11-26] El menú solo ofrecía el Auto
  // general (una fila fija, scope "all"): las filas por
  // proveedor (Auto · ME AI, Auto · EditCore Nube) existían en
  // el selector de listas pero nunca en este menú, así que no
  // había forma de poner SOLO los modelos de Groq a rotar por
  // tarea. Ahora las filas se construyen desde los proveedores
  // primarios que tienen ámbito Auto real (isScopedAutoProvider).
  const autoScopes = [{ scope: "meai", title: "Auto", hint: "EditCoreAI elige automáticamente el mejor modelo para cada tarea." }];
  if (isAdmin && PRIMARY_PROVIDER_KEYS.length > 1) {
    autoScopes.length = 0;
    autoScopes.push({ scope: "all", title: "Auto", hint: "EditCoreAI elige automáticamente el mejor modelo para cada tarea." });
    for (const key of PRIMARY_PROVIDER_KEYS) {
      const scope = AutoModel.isScopedAutoProvider?.(key) ? AutoModel.normalizeAutoProviderScope(key) : "";
      if (scope && scope !== "all") {
        autoScopes.push({
          scope,
          title: AutoModel.formatAutoLabel(scope),
          hint: `EditCoreAI elige automáticamente solo entre modelos ${AutoModel.AUTO_SCOPE_LABELS[scope] || scope}.`,
        });
      }
    }
  }
  autoScopes.forEach(({ scope, title, hint }) => {
    const on = autoActive && AutoModel.normalizeAutoProviderScope(activeAutoScope) === scope;
    const autoRow = document.createElement("div");
    autoRow.className = `model-picker-auto-row${on ? " active" : ""}`;
    const autoCopy = document.createElement("div");
    autoCopy.className = "model-picker-auto-copy";
    autoCopy.innerHTML = `<strong>${title}</strong><span>${hint}</span>`;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "model-toggle";
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", on ? "true" : "false");
    toggle.setAttribute("aria-label", `Activar ${title}`);
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      const currentlyOn = isChatModelAutoMode()
        && AutoModel.normalizeAutoProviderScope(currentAutoProviderScope()) === scope;
      if (currentlyOn) {
        setAutoModelEnabled(false).then(() => {
          if (!menu.classList.contains("hidden")) renderModelPickerMenu();
        });
        return;
      }
      setAutoModelEnabled(true, scope).then(() => {
        if (!menu.classList.contains("hidden")) renderModelPickerMenu();
      });
    });
    autoCopy.addEventListener("click", () => toggle.click());
    autoRow.append(autoCopy, toggle);
    menu.appendChild(autoRow);
  });

  const paintModels = () => {
    menu.querySelector(".model-picker-scroll")?.remove();
    menu.querySelector(".model-picker-footer")?.remove();

    const scroll = document.createElement("div");
    scroll.className = "model-picker-scroll";
    const catalog = catalogChatModelOptions();
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const filtered = !normalizedSearch
      ? catalog
      : catalog.filter((entry) => {
        const label = entry.providerKey === "custom:gafcore-gateway"
          ? String(entry.model).split("/").slice(1).join("/")
          : entry.model;
        const haystack = `${label} ${entry.providerLabel || ""}`.toLowerCase();
        return haystack.includes(normalizedSearch);
      });

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "model-picker-empty";
      empty.textContent = catalog.length
        ? "Ningún modelo coincide con la búsqueda"
        : "Verifica un modelo en Administrar modelos…";
      scroll.appendChild(empty);
    } else {
      let lastGroup = "";
      filtered.forEach((entry) => {
        const groupLabel = entry.providerLabel || entry.providerKey;
        if (groupLabel !== lastGroup) {
          lastGroup = groupLabel;
          const heading = document.createElement("div");
          heading.className = "model-picker-group";
          heading.textContent = groupLabel;
          scroll.appendChild(heading);
        }
        const label = entry.providerKey === "custom:gafcore-gateway"
          ? String(entry.model).split("/").slice(1).join("/")
          : entry.model;
        const active = !autoActive && config.providerProfileId === entry.profileId && config.model === entry.model;
        const row = document.createElement("div");
        row.className = `model-picker-row${active ? " active" : ""}${entry.enabled ? "" : " is-disabled"}`;

        const pick = document.createElement("button");
        pick.type = "button";
        pick.className = "model-picker-item";
        pick.setAttribute("role", "option");
        pick.setAttribute("aria-selected", active ? "true" : "false");
        const check = document.createElement("span");
        check.className = "model-picker-check";
        check.setAttribute("aria-hidden", "true");
        check.textContent = "✓";
        const name = document.createElement("span");
        name.className = "model-picker-name";
        name.textContent = label;
        pick.append(check, name);
        pick.title = autoActive
          ? "Modelo disponible para Auto cuando está activo"
          : "Usar este modelo";
        pick.addEventListener("click", () => {
          if (!entry.enabled) {
            setChatModelEnabled(entry, true).then(() => selectModelFromPicker({ entry }));
            return;
          }
          if (autoActive) {
            setAutoModelEnabled(false).then(() => selectModelFromPicker({ entry }));
            return;
          }
          selectModelFromPicker({ entry });
        });

        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "model-toggle";
        toggle.setAttribute("role", "switch");
        toggle.setAttribute("aria-checked", entry.enabled ? "true" : "false");
        toggle.setAttribute("aria-label", `${entry.enabled ? "Desactivar" : "Activar"} ${label}`);
        toggle.addEventListener("click", (event) => {
          event.stopPropagation();
          setChatModelEnabled(entry, !entry.enabled).then(() => {
            if (!menu.classList.contains("hidden")) renderModelPickerMenu();
          });
        });

        row.append(pick, toggle);
        scroll.appendChild(row);
      });
    }

    menu.appendChild(scroll);
    const footer = document.createElement("div");
    footer.className = "model-picker-footer";
    const manageBtn = document.createElement("button");
    manageBtn.type = "button";
    manageBtn.className = "model-picker-manage";
    manageBtn.textContent = "Administrar modelos…";
    manageBtn.addEventListener("click", () => {
      setModelPickerOpen(false);
      openProviders();
    });
    footer.appendChild(manageBtn);
    menu.appendChild(footer);
    positionFloatingMenu(menu, $("modelPickerBtn"), { align: "right", gap: 8 });
  };

  searchInput.addEventListener("input", () => {
    searchTerm = searchInput.value;
    paintModels();
    searchInput.focus();
  });
  searchInput.addEventListener("click", (event) => event.stopPropagation());
  paintModels();
}

async function setAutoModelEnabled(enabled, scope = "") {
  if (enabled) {
    await selectModelFromPicker({ auto: true, autoScope: scope, keepOpen: true });
    return;
  }
  const config = loadJson("editcore-chat-config", {});
  const options = visibleChatModelOptions(verifiedChatModelOptions());
  if (!options.length) {
    await saveSecureJson("editcore-chat-config", {
      ...config,
      remember: true,
      modelSelectionMode: "manual",
      autoProviderScope: "",
    });
    state.modelSelectionAuto = false;
    state.lastAutoResolvedModel = "";
    updateModelPickerLabel();
    updateStatus();
    return;
  }
  let entry = options.find((item) => item.profileId === config.providerProfileId && item.model === config.model);
  if (!entry || config.modelSelectionMode === "auto") entry = options[0];
  await selectModelFromPicker({ entry, keepOpen: true });
}

async function selectModelFromPicker({ auto = false, autoScope = "", entry, keepOpen = false } = {}) {
  if (!keepOpen) setModelPickerOpen(false);
  const select = $("chatModelSelect");
  if (!select) return;
  if (auto) {
    let value = AutoModel.autoSelectionValue(autoScope);
    if (![...select.options].some((option) => option.value === value)) {
      const existente = [...select.options].find((option) => option.dataset?.auto === "1");
      if (existente) value = existente.value;
    }
    if (select.value !== value) {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      updateModelPickerLabel();
    }
    return;
  }
  const option = [...select.options].find((item) =>
    item.dataset.model === entry.model && item.dataset.profileId === entry.profileId
  ) || [...select.options].find((item) =>
    item.dataset.model === entry.model && item.dataset.providerKey === entry.providerKey
  );
  if (!option) {
    const profile = loadProviderProfiles().find((item) => item.id === entry.profileId && item.status === "active")
      || verifiedProfileForModel(entry.providerKey, entry.model)
      || loadProviderProfiles().find((item) => item.model === entry.model && ["active", "enabled"].includes(item.status));
    if (profile) {
      const providerData = loadJson("editcore-providers", {})[entry.providerKey] || {};
      const baseUrl = profile.baseUrl || providerData.baseUrl || PROVIDERS[entry.providerKey]?.baseUrl || "";
      const apiKey = (profile && profile.apiKey) || providerData.apiKey || "";
      await activateProvider({ baseUrl, apiKey, model: entry.model, providerKey: entry.providerKey, profileId: profile.id });
      updateModelPickerLabel();
      updateStatus();
      return;
    }
    if (!keepOpen) openProviders();
    return;
  }
  if (select.value !== option.value) {
    select.value = option.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  } else {
    updateModelPickerLabel();
  }
}

function mapProfileToModelOption(profile, customProvidersByKey) {
  const isNexus = profile.providerKey === "nexus" || String(profile.model || "").toLowerCase().includes("nexus") || String(profile.providerName || "").toLowerCase().includes("nexus");
  const pLabel = isNexus
    ? "EditCore Nexus v5"
    : (profile.providerKey === "custom:gafcore-gateway"
      ? ({ meai: "ME AI Cloud" }[String(profile.model).split("/", 1)[0]] || "Proveedor")
      : (PRIMARY_PROVIDER_KEYS.includes(profile.providerKey)
        ? PROVIDERS[profile.providerKey]?.label
        : customProvidersByKey.get(profile.providerKey)?.name || profile.providerName || profile.providerKey));
  return {
    providerKey: isNexus ? "nexus" : profile.providerKey,
    providerLabel: pLabel,
    modelProviderGroup: isNexus ? "nexus" : (profile.providerKey === "custom:gafcore-gateway" ? String(profile.model).split("/", 1)[0] : profile.providerKey),
    profileId: isNexus ? "nexus:editcore-nexus-v5" : profile.id,
    model: isNexus ? "editcore-nexus-v5" : profile.model,
    profileStatus: profile.status,
    enabled: ["active", "enabled"].includes(profile.status),
  };
}

function isCurrentUserAdmin() {
  // El rol sale de la sesión real (chat-home la publica en
  // window.__editcoreSession). Antes devolvía true siempre y TODA la
  // política de rol del renderer (modelos, proveedores, scopes Auto)
  // quedaba anulada: un usuario normal veía y podía lo mismo que el admin.
  const user = window.__editcoreSession?.user;
  return user?.isAdmin === true || user?.role === "admin";
}

const USER_MODEL_GROUP_LABEL = "Modelos";

function isUserVisibleModelOption(entry) {
  return Boolean(entry && entry.enabled !== false && entry.model);
}

// Usuarios no admin: solo modelos del grupo ME AI (su ruta es el servidor),
// agrupados bajo "Modelos" sin exponer nombres de proveedor. El admin ve
// el grupo ME AI con su proveedor real.
function filterModelOptionsForRole(options) {
  if (isCurrentUserAdmin()) return options;
  return options
    .filter(isUserVisibleModelOption)
    .filter((entry) => {
      const group = entry.modelProviderGroup || (String(entry.model || "").startsWith("meai/") ? "meai" : entry.providerKey);
      return group === "meai" || group === "nexus";
    })
    .map((entry) => {
      if (entry.providerKey === "nexus" || entry.modelProviderGroup === "nexus") {
        return { ...entry, providerLabel: "EditCore Nexus v5", model: "editcore-nexus-v5" };
      }
      return { ...entry, providerLabel: USER_MODEL_GROUP_LABEL };
    });
}

function catalogChatModelOptions() {
  const customProvidersByKey = new Map(loadCustomProviders().map((provider) => [`custom:${provider.id}`, provider]));
  const profiles = loadProviderProfiles().filter((profile) => {
    if (!profile || !profile.model) return false;
    const modelLower = String(profile.model).toLowerCase();
    const pKeyLower = String(profile.providerKey || "").toLowerCase();
    const pNameLower = String(profile.providerName || "").toLowerCase();
    if (modelLower.includes("nexus") || pKeyLower.includes("nexus") || pNameLower.includes("nexus")) {
      profile.model = "editcore-nexus-v5";
      profile.id = "nexus:editcore-nexus-v5";
      profile.providerName = "EditCore Nexus v5";
      profile.providerKey = "nexus";
    }
    const effectiveKey = profile.apiKey || resolveProviderApiKey(profile.providerKey, "");
    return Boolean(effectiveKey) || PRIMARY_PROVIDER_KEYS.includes(profile.providerKey) || perfilUtilizableSinClave(profile);
  });
  const uniqueByModel = new Map();
  for (const profile of profiles) {
    const key = `${profile.providerKey || ""}:${profile.model || ""}`.toLowerCase();
    const existing = uniqueByModel.get(key);
    if (!existing) {
      uniqueByModel.set(key, profile);
    } else {
      const existingActive = ["active", "enabled"].includes(existing.status);
      const currentActive = ["active", "enabled"].includes(profile.status);
      if (!existingActive && currentActive) {
        uniqueByModel.set(key, profile);
      }
    }
  }
  return filterModelOptionsForRole([...uniqueByModel.values()]
    .map((profile) => mapProfileToModelOption(profile, customProvidersByKey))
    .sort((a, b) => {
      const groupRank = (entry) => {
        const group = String(entry.modelProviderGroup || entry.providerKey || "").toLowerCase();
        const label = String(entry.providerLabel || "").toLowerCase();
        if (group === "nexus" || label.includes("nexus")) return 0;
        if (group === "meai" || label.includes("me ai")) return 1;
        return 2;
      };
      return groupRank(a) - groupRank(b)
        || a.providerLabel.localeCompare(b.providerLabel, undefined, { sensitivity: "base" })
        || a.model.localeCompare(b.model, undefined, { sensitivity: "base", numeric: true });
    }));
}

async function setChatModelEnabled(entry, enabled) {
  if (!entry?.profileId) return;
  const profiles = loadProviderProfiles();
  const profile = profiles.find((item) => item.id === entry.profileId);
  if (!profile) return;

  if (entry.providerKey === "custom:gafcore-gateway") {
    const providers = loadCustomProviders();
    const gateway = providers.find((item) => item.id === "gafcore-gateway");
    if (!gateway) return;
    const enabledSet = new Set((gateway.enabledModels || gateway.models || []).map((model) => String(model || "").trim()).filter(Boolean));
    if (enabled) enabledSet.add(entry.model);
    else enabledSet.delete(entry.model);
    if (!enabledSet.size) {
      $("status").textContent = "Debes dejar al menos un modelo activo";
      return;
    }
    gateway.enabledModels = [...enabledSet];
    await saveCustomProviders(providers.map((item) => (item.id === gateway.id ? gateway : item)));
    await syncCustomProviderProfiles(gateway);
  } else {
    const enabledCount = profiles.filter((item) => ["active", "enabled"].includes(item.status)).length;
    if (!enabled && enabledCount <= 1) {
      $("status").textContent = "Debes dejar al menos un modelo activo";
      return;
    }
    profile.status = enabled ? "active" : "disabled";
    await saveProviderProfiles(profiles);
  }

  const config = loadJson("editcore-chat-config", {});
  const stillEnabled = visibleChatModelOptions(verifiedChatModelOptions());
  if (!stillEnabled.length) {
    $("status").textContent = "No quedó ningún modelo activo";
    return;
  }
  const activeStillValid = stillEnabled.some((item) => item.profileId === config.providerProfileId && item.model === config.model);
  if (!activeStillValid && config.modelSelectionMode !== "auto") {
    await selectModelFromPicker({ entry: stillEnabled[0], keepOpen: true });
  } else {
    syncChatModelFromConfig();
    if ($("modelPickerMenu") && !$("modelPickerMenu").classList.contains("hidden")) renderModelPickerMenu();
  }
  updateStatus();
}

// Endpoint SIN clave utilizable: el auto-detectar lo probó EN
// VIVO y dejó el perfil active + chatVerified +
// catalogConfirmed con la apiKey vacía, porque esa es la
// configuración válida de un endpoint que no exige clave
// (local tipo Ollama, p. ej. EDITCORE MODEL en
// localhost:11435). Exigir apiKey no vacía en las listas del
// chat lo dejaba «Funcional» en el modal de Modelos pero
// invisible en el selector (2026-11-18).
function perfilUtilizableSinClave(profile) {
  if (profile?.providerKey === "nexus") return true;
  return profile?.chatVerified === true && profile?.catalogConfirmed === true;
}

function verifiedChatModelOptions() {
  const verifiedProfiles = loadProviderProfiles().filter((profile) => {
    if (!profile || !profile.model) return false;
    if (!["active", "enabled"].includes(profile.status)) return false;
    const modelLower = String(profile.model).toLowerCase();
    const pKeyLower = String(profile.providerKey || "").toLowerCase();
    const pNameLower = String(profile.providerName || "").toLowerCase();
    if (modelLower.includes("nexus") || pKeyLower.includes("nexus") || pNameLower.includes("nexus")) {
      profile.model = "editcore-nexus-v5";
      profile.id = "nexus:editcore-nexus-v5";
      profile.providerName = "EditCore Nexus v5";
      profile.providerKey = "nexus";
    }
    return Boolean(profile.apiKey || perfilUtilizableSinClave(profile));
  });
  const customProvidersByKey = new Map(loadCustomProviders().map((provider) => [`custom:${provider.id}`, provider]));
  return filterModelOptionsForRole(verifiedProfiles
    .filter((profile) => {
      const isLegacyClaude = /^claude-(?:3-|3\.|3_)/i.test(profile.model);
      if (!isLegacyClaude) return true;
      return !verifiedProfiles.some((candidate) => candidate.providerKey === profile.providerKey
        && /^claude-(?:sonnet|opus|haiku)-4(?:[.-]|$)/i.test(candidate.model));
    })
    .map((profile) => mapProfileToModelOption(profile, customProvidersByKey))
    .sort((a, b) => {
      const groupRank = (entry) => {
        const group = String(entry.modelProviderGroup || entry.providerKey || "").toLowerCase();
        const label = String(entry.providerLabel || "").toLowerCase();
        if (group === "nexus" || label.includes("nexus")) return 0;
        if (group === "meai" || label.includes("me ai")) return 1;
        return 2;
      };
      return groupRank(a) - groupRank(b)
        || a.providerLabel.localeCompare(b.providerLabel, undefined, { sensitivity: "base" })
        || a.model.localeCompare(b.model, undefined, { sensitivity: "base", numeric: true });
    }));
}

async function syncCustomProviderProfiles(provider) {
  const providerKey = `custom:${provider.id}`;
  const selected = new Set((provider.enabledModels || []).map((model) => String(model || "").trim()).filter(Boolean));
  const profiles = loadProviderProfiles();
  const existingByModel = new Map(profiles
    .filter((profile) => profile.providerKey === providerKey && profile.model)
    .map((profile) => [profile.model, profile]));
  for (const model of selected) {
    const current = existingByModel.get(model);
    const next = {
      id: current?.id || `${provider.id}:${model}`,
      providerKey,
      providerName: provider.name || providerKey,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model,
      modelCount: provider.modelCount || normalizedProviderModels(provider).length,
      status: "active",
      catalogConfirmed: true,
      chatVerified: current?.chatVerified === true || current?.status === "active" && current?.checkedAt > 0,
      checkedAt: current?.checkedAt || 0,
      error: current?.error || "",
    };
    const index = profiles.findIndex((profile) => profile.id === next.id);
    if (index >= 0) profiles[index] = { ...profiles[index], ...next };
    else profiles.push(next);
  }
  profiles.forEach((profile) => {
    if (profile.providerKey === providerKey && profile.model && !selected.has(profile.model)) profile.status = "disabled";
  });
  await saveProviderProfiles(profiles);
  return profiles;
}

function visibleChatModelOptions(options) {
  const providers = new Map(loadCustomProviders().map((provider) => [`custom:${provider.id}`, provider]));
  const visible = [];
  const grouped = new Map();
  options.forEach((entry) => {
    if (!grouped.has(entry.providerKey)) grouped.set(entry.providerKey, []);
    grouped.get(entry.providerKey).push(entry);
  });
  grouped.forEach((entries, providerKey) => {
    const provider = providers.get(providerKey);
    const limit = Number(provider?.visibleModelLimit || 0);
    if (!provider || !limit || entries.length <= limit) {
      visible.push(...entries);
      return;
    }
    const order = new Map((provider.enabledModels || []).map((model, index) => [model, index]));
    entries.sort((a, b) => (order.get(a.model) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.model) ?? Number.MAX_SAFE_INTEGER)
      || a.model.localeCompare(b.model, undefined, { sensitivity: "base", numeric: true }));
    visible.push(...entries.slice(0, limit));
  });
  return visible;
}

async function addProviderProfile(key) {
  const profiles = loadProviderProfiles();
  profiles.push({ id: uid(), providerKey: key, apiKey: "", model: "", status: "", models: [] });
  await saveProviderProfiles(profiles); renderProviderProfiles();
}

async function bulkAddProviderProfiles(key) {
  const models = PROVIDER_MODELS[key] || (key === "meai" ? MEAI_PROVIDER_MODELS : []);
  if (!models.length) return;
  const profiles = loadProviderProfiles().filter((p) => p);
  const existingApiKey = profiles.find((p) => p.providerKey === key && p.apiKey)?.apiKey || resolveProviderApiKey(key, "");
  const existingModels = new Set(profiles.filter((p) => p.providerKey === key).map((p) => String(p.model || "").toLowerCase()));
  const toAdd = models.filter((m) => m && !existingModels.has(m.toLowerCase()));
  if (toAdd.length > 0) {
    toAdd.forEach((m) => {
      const fam = getModelFamilyKey(m);
      const famProfile = profiles.find((p) => p.providerKey === key && getModelFamilyKey(p.model) === fam && p.apiKey);
      const keyToUse = famProfile?.apiKey || existingApiKey;
      const statusToUse = famProfile?.status || (keyToUse ? "active" : "");
      profiles.push({
        id: `${key}:${m}`,
        providerKey: key,
        providerName: key === "meai" ? "ME AI Cloud" : key,
        baseUrl: PROVIDERS[key]?.baseUrl || "",
        apiKey: keyToUse,
        model: m,
        status: statusToUse,
        models: [],
      });
    });
    await saveProviderProfiles(profiles);
  }
  renderProviderProfiles();
  syncChatModelFromConfig();
  if ($("modelPickerMenu") && !$("modelPickerMenu").classList.contains("hidden")) renderModelPickerMenu();
}

async function activateProvider({ baseUrl, apiKey, model, providerKey, profileId, preserveAuto = false }) {
  const resolvedMode = inferChatModeFromModel(model);
  state.mode = resolvedMode;
  $("baseUrl").value = baseUrl || "";
  $("apiKey").value = apiKey || "";
  if (model) {
    const modelSelect = $("model");
    if (![...modelSelect.options].some((option) => option.value === model)) {
      const option = document.createElement("option");
      option.value = model;
      option.textContent = model;
      modelSelect.appendChild(option);
    }
    modelSelect.value = model;
  }
  await saveSecureJson("editcore-chat-config", {
    remember: true,
    mode: state.mode,
    baseUrl: String(baseUrl || "").trim(),
    apiKey: String(apiKey || "").trim(),
    model: preserveAuto ? String(loadJson("editcore-chat-config", {}).model || model || "").trim() : String(model || "").trim(),
    providerKey: providerKey || providerKeyForEndpoint(baseUrl),
    providerProfileId: preserveAuto ? String(loadJson("editcore-chat-config", {}).providerProfileId || profileId || "").trim() : String(profileId || "").trim(),
    modelSelectionMode: preserveAuto ? "auto" : "manual",
    autoProviderScope: preserveAuto
      ? AutoModel.normalizeAutoProviderScope(loadJson("editcore-chat-config", {}).autoProviderScope)
      : "",
  });
  const project = activeProject();
  if (project) {
    project.model = String(model || "").trim();
    project.provider = providerKey || providerKeyForEndpoint(baseUrl);
    project.providerProfileId = profileId || "";
    project.updatedAt = Date.now();
    saveProjects();
  }
  updateModeButtons();
  if (preserveAuto) {
    state.modelSelectionAuto = true;
    setChatModelOptions([], AutoModel.autoSelectionValue(loadJson("editcore-chat-config", {}).autoProviderScope), "", "");
  } else {
    state.modelSelectionAuto = false;
    state.lastAutoResolvedModel = "";
    setChatModelOptions([], model || "", providerKey || providerKeyForEndpoint(baseUrl), profileId || "");
  }
}

async function migrateLegacyProviderProfiles() {
  const original = loadProviderProfiles();
  const current = original.map((profile) => {
    const { models: _duplicatedCatalog, ...compactProfile } = profile || {};
    return compactProfile;
  });
  const providers = loadJson("editcore-providers", {});
  for (const key of PRIMARY_PROVIDER_KEYS) {
    const provider = providers[key];
    if (!provider?.apiKey || !provider?.model) continue;
    if (current.some((profile) => profile.providerKey === key && profile.apiKey === provider.apiKey && profile.model === provider.model)) continue;
    current.push({ id: uid(), providerKey: key, apiKey: provider.apiKey, model: provider.model, status: provider.status || "", modelCount: provider.modelCount || 0 });
  }
  const legacy = loadCustomProviders();
  for (const profile of legacy) {
    const providerKey = profile.providerKey || providerKeyForEndpoint(profile.baseUrl);
    if (current.some((item) => item.providerKey === providerKey && item.apiKey === profile.apiKey && item.model === profile.model)) continue;
    const { models: _duplicatedCatalog, ...compactProfile } = profile;
    current.push({ ...compactProfile, id: profile.id || uid(), providerKey, status: profile.status || "" });
  }
  if (JSON.stringify(current) !== JSON.stringify(original)) await saveProviderProfiles(current);
}

// ── Custom providers ──────────────────────────────────────────────────────────

function loadCustomProviders() {
  return loadJson("editcore-custom-providers", []);
}

function saveCustomProviders(list) {
  return saveSecureJson("editcore-custom-providers", list);
}

function normalizedProviderModels(provider) {
  return [...new Set((Array.isArray(provider?.models) ? provider.models : [])
    .map((model) => String(model || "").trim())
    .filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
}

function modelRecommendationScore(model) {
  const value = String(model || "").toLowerCase();
  let score = 0;
  if (/(opus|ultra|max|pro|reasoner|thinking|instruct)/.test(value)) score += 30;
  if (/(5(?:[.-]|$)|4\.8|4-8|4\.7|4-7|4\.6|4-6|v4|v3\.6|3\.6|2\.7|2\.6)/.test(value)) score += 25;
  if (/(flash|turbo|mini|small|lite|fast|haiku|free|trial)/.test(value)) score -= 12;
  if (/(vision|image|audio|embedding|moderation|tts|whisper|search)/.test(value)) score -= 18;
  if (/(preview|deprecated|legacy|old|test)/.test(value)) score -= 20;
  return score;
}

function recommendedProviderModels(provider) {
  return normalizedProviderModels(provider)
    .sort((a, b) => modelRecommendationScore(b) - modelRecommendationScore(a)
      || a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }))
    .slice(0, 16);
}

async function autoDetectAndVerifyCustomProvider(providerId, { nameInp, urlInp, keyInp, stateSpan, statusMsg, btn } = {}) {
  const provKey = `custom:${providerId}`;
  const providers = loadCustomProviders();
  const provider = providers.find((p) => p.id === providerId);
  if (!provider) return;

  const rawUrl = urlInp ? urlInp.value.trim() : (provider.baseUrl || "");
  const rawKey = keyInp ? keyInp.value.trim() : (provider.apiKey || "");
  const rawName = nameInp ? nameInp.value.trim() : (provider.name || "Endpoint personalizado");

  if (!rawUrl) {
    if (statusMsg) {
      statusMsg.style.color = "#ef4444";
      statusMsg.textContent = "Ingresa la URL del endpoint (ej. https://api.groq.com/openai/v1 o http://localhost:11434/v1)";
    }
    return;
  }

  let baseUrl = rawUrl.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(baseUrl)) {
    baseUrl = `https://${baseUrl}`;
  }

  provider.name = rawName || "Endpoint personalizado";
  provider.baseUrl = baseUrl;
  provider.apiKey = rawKey;

  if (btn) btn.disabled = true;
  if (statusMsg) {
    statusMsg.style.color = "var(--ec-text-muted)";
    statusMsg.textContent = "🔍 Conectando con endpoint y listando modelos...";
  }
  if (stateSpan) {
    stateSpan.className = "provider-state checking";
    stateSpan.textContent = "Detectando…";
  }

  try {
    let testResult = null;
    try {
      testResult = await window.editcoreProviders.test({
        providerKey: provKey,
        baseUrl,
        apiKey: rawKey,
        model: provider.model || "",
      });
    } catch (testErr) {
      if (window.editcoreModels?.list) {
        const rawModels = await window.editcoreModels.list({
          apiKey: rawKey,
          baseUrl,
          providerKey: provKey,
        });
        if (Array.isArray(rawModels) && rawModels.length > 0) {
          testResult = {
            ok: true,
            chatOK: true,
            models: rawModels,
            model: rawModels[0],
            modelCount: rawModels.length,
          };
        }
      }
      if (!testResult) throw testErr;
    }

    const detectedModels = Array.isArray(testResult?.models) && testResult.models.length
      ? testResult.models
      : (testResult?.model ? [testResult.model] : []);

    if (!detectedModels.length) {
      throw new Error("El endpoint respondió pero no devolvió modelos disponibles.");
    }

    const profiles = loadProviderProfiles();
    const otherProfiles = profiles.filter((p) => p.providerKey !== provKey);
    const newProfiles = [];

    for (const m of detectedModels) {
      newProfiles.push({
        id: `${provider.id}:${m}`,
        providerKey: provKey,
        providerName: provider.name,
        baseUrl,
        apiKey: rawKey,
        model: m,
        modelCount: detectedModels.length,
        status: "active",
        catalogConfirmed: true,
        chatVerified: true,
        checkedAt: Date.now(),
        error: "",
      });
    }

    const mergedProfiles = [...otherProfiles, ...newProfiles];
    await saveProviderProfiles(mergedProfiles);

    provider.status = "active";
    provider.model = testResult.model || detectedModels[0];
    provider.models = detectedModels;
    provider.enabledModels = detectedModels;
    provider.modelCount = detectedModels.length;
    provider.checkedAt = Date.now();
    provider.error = "";

    await saveCustomProviders(providers);

    renderProviderProfiles();
    if (stateSpan) {
      stateSpan.className = "provider-state active";
      stateSpan.textContent = `Funcional (${detectedModels.length} modelos)`;
    }
    if (statusMsg) {
      statusMsg.style.color = "#10b981";
      statusMsg.textContent = `✅ ¡${detectedModels.length} modelo(s) detectados y activados con éxito!`;
    }

    setChatModelOptions([], provider.model, provKey, `${provider.id}:${provider.model}`);
    syncChatModelFromConfig();
    updateModelPickerLabel();
    renderModelPickerMenu();
    updateStatus();

    try {
      window.dispatchEvent(new CustomEvent("editcore:models-updated", { detail: { providerKey: provKey, models: detectedModels } }));
    } catch {}

  } catch (err) {
    const errorMsg = sanitizeProviderIpcError(err);
    provider.status = "inactive";
    provider.error = errorMsg;
    await saveCustomProviders(providers);

    if (stateSpan) {
      stateSpan.className = "provider-state inactive";
      stateSpan.textContent = "Error de conexión";
    }
    if (statusMsg) {
      statusMsg.style.color = "#ef4444";
      statusMsg.textContent = `❌ ${errorMsg}`;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderCustomProviderBlock(prov, container, { readOnlyEndpoint = false } = {}) {
  const provKey = `custom:${prov.id}`;
  const item = document.createElement("details");
  item.className = "prov-item";
  item.open = prov.id !== "gafcore-gateway";

  const summary = document.createElement("summary");
  summary.className = "prov-summary";
  const dot = document.createElement("span");
  dot.className = "prov-dot";
  dot.style.background = prov.id === "gafcore-gateway" ? "#8e6bbf" : "#0ea5a4";
  const nameSpan = document.createElement("span");
  nameSpan.textContent = prov.name || "Endpoint personalizado";
  const stateSpan = document.createElement("span");
  stateSpan.className = `provider-state${prov.status === "active" ? " active" : ""}`;
  stateSpan.dataset.providerState = provKey;
  stateSpan.textContent = prov.status === "active" ? (prov.modelCount ? `Funcional (${prov.modelCount} modelos)` : "Funcional") : "Sin verificar";
  summary.append(dot, " ", nameSpan, " ", stateSpan);
  item.appendChild(summary);

  const fields = document.createElement("div");
  fields.className = "prov-fields";

  let nameInp = null;
  if (prov.id !== "gafcore-gateway") {
    const nameLbl = document.createElement("label");
    nameLbl.className = "field";
    const nameCap = document.createElement("span");
    nameCap.textContent = "Nombre del Proveedor";
    nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.value = prov.name || "";
    nameInp.placeholder = "Ej: Groq Cloud / OpenRouter / Ollama / DeepSeek";
    nameInp.dataset.provName = provKey;
    nameLbl.append(nameCap, nameInp);
    fields.appendChild(nameLbl);
  }

  const urlLbl = document.createElement("label");
  urlLbl.className = "field";
  const urlCap = document.createElement("span");
  urlCap.textContent = "Endpoint / URL";
  const urlInp = document.createElement("input");
  urlInp.type = "text";
  urlInp.value = prov.baseUrl || "";
  urlInp.placeholder = "https://api.groq.com/openai/v1 o http://localhost:11434/v1";
  urlInp.dataset.provUrl = provKey;
  urlInp.readOnly = readOnlyEndpoint;
  urlLbl.append(urlCap, urlInp);
  fields.appendChild(urlLbl);

  const keyLbl = document.createElement("label");
  keyLbl.className = "field";
  const keyCap = document.createElement("span");
  keyCap.textContent = "API Key";
  const keyWrap = document.createElement("div");
  keyWrap.style.cssText = "display: flex; gap: 6px; align-items: center; width: 100%;";
  const keyInp = document.createElement("input");
  keyInp.type = "password";
  keyInp.value = prov.apiKey || "";
  keyInp.placeholder = "Clave API (sk-..., gsk-..., o vacía si es Ollama local)";
  keyInp.dataset.provKey = provKey;
  keyInp.style.flex = "1";
  const eyeBtn = document.createElement("button");
  eyeBtn.type = "button";
  eyeBtn.textContent = "👁️";
  eyeBtn.title = "Mostrar / Ocultar API Key";
  eyeBtn.style.cssText = "background: rgba(255,255,255,0.08); border: 1px solid var(--ec-border, #444); border-radius: 4px; padding: 5px 10px; cursor: pointer; font-size: 14px;";
  eyeBtn.onclick = (e) => {
    e.preventDefault();
    keyInp.type = keyInp.type === "password" ? "text" : "password";
    eyeBtn.textContent = keyInp.type === "password" ? "👁️" : "🙈";
  };
  keyWrap.append(keyInp, eyeBtn);
  keyLbl.append(keyCap, keyWrap);
  fields.appendChild(keyLbl);

  const liveActionBox = document.createElement("div");
  liveActionBox.style.display = "flex";
  liveActionBox.style.alignItems = "center";
  liveActionBox.style.gap = "8px";
  liveActionBox.style.margin = "8px 0";
  liveActionBox.style.flexWrap = "wrap";

  const autoDetectBtn = document.createElement("button");
  autoDetectBtn.type = "button";
  autoDetectBtn.className = "profile-verify";
  autoDetectBtn.style.cssText = "background: linear-gradient(135deg, #0e639c, #0ea5a4); color: white; border: none; font-weight: 700; padding: 6px 14px; border-radius: 6px; cursor: pointer;";
  autoDetectBtn.textContent = "⚡ Auto-Detectar y Probar Modelos en Vivo";

  const statusMsg = document.createElement("span");
  statusMsg.style.fontSize = "12px";
  statusMsg.style.color = "var(--ec-text-muted)";

  autoDetectBtn.onclick = async () => {
    await autoDetectAndVerifyCustomProvider(prov.id, {
      nameInp,
      urlInp,
      keyInp,
      stateSpan,
      statusMsg,
      btn: autoDetectBtn,
    });
  };

  liveActionBox.append(autoDetectBtn, statusMsg);
  fields.appendChild(liveActionBox);

  const profilesDiv = document.createElement("div");
  profilesDiv.className = "provider-profiles";
  profilesDiv.dataset.providerProfiles = provKey;
  fields.appendChild(profilesDiv);

  const actions = document.createElement("div");
  actions.className = "provider-profile-actions";
  const addProfile = document.createElement("button");
  addProfile.type = "button";
  addProfile.className = "profile-save";
  addProfile.textContent = "+ Agregar modelo manual";
  addProfile.onclick = () => addProviderProfile(provKey);
  actions.appendChild(addProfile);
  if (prov.id !== "gafcore-gateway") {
    const removeProvider = document.createElement("button");
    removeProvider.type = "button";
    removeProvider.className = "profile-delete";
    removeProvider.textContent = "Eliminar endpoint";
    removeProvider.onclick = async () => {
      if (!confirm(`¿Eliminar el endpoint "${prov.name || "personalizado"}" y sus modelos?`)) return;
      await removeCustomProvider(prov.id);
    };
    actions.appendChild(removeProvider);
  }
  fields.appendChild(actions);
  item.appendChild(fields);
  container.appendChild(item);
}

async function autoDetectIntegratedProvider(key) {
  const providers = loadJson("editcore-providers", {});
  const provConfig = providers[key] || {};
  const urlEl = document.querySelector(`[data-prov-url="${key}"]`);
  const keyEl = document.querySelector(`[data-prov-key="${key}"]`);
  const baseUrl = (urlEl?.value.trim() || provConfig.baseUrl || PROVIDERS[key]?.baseUrl || "").replace(/\/+$/, "");
  const apiKey = keyEl?.value.trim() || provConfig.apiKey || (key === "nexus" ? "local-no-key" : "");

  if (!apiKey && key !== "nexus") {
    alert("Por favor pega primero tu API Key en el campo correspondiente.");
    keyEl?.focus();
    return;
  }

  $("status").textContent = `🔍 Conectando con ${PROVIDERS[key]?.label || key} y detectando modelos...`;
  try {
    let rawModels = [];
    if (window.editcoreModels?.list) {
      rawModels = await window.editcoreModels.list({ apiKey, baseUrl, providerKey: key });
    }
    if (!Array.isArray(rawModels) || !rawModels.length) {
      const testRes = await window.editcoreProviders.test({ providerKey: key, baseUrl, apiKey, model: "" });
      rawModels = Array.isArray(testRes?.models) ? testRes.models : (testRes?.model ? [testRes.model] : []);
    }
    if (!Array.isArray(rawModels) || !rawModels.length) {
      throw new Error("El proveedor no devolvió modelos en /v1/models");
    }

    providers[key] = {
      ...(providers[key] || {}),
      baseUrl,
      apiKey,
      status: "active",
      models: rawModels,
      modelCount: rawModels.length,
      checkedAt: Date.now(),
      error: "",
    };
    await saveSecureJson("editcore-providers", providers);

    const profiles = loadProviderProfiles().filter((p) => p && p.providerKey !== key);
    for (const m of rawModels) {
      profiles.push({
        id: `${key}:${m}`,
        providerKey: key,
        providerName: PROVIDERS[key]?.label || key,
        baseUrl,
        apiKey,
        model: m,
        modelCount: rawModels.length,
        status: "active",
        catalogConfirmed: true,
        chatVerified: true,
        checkedAt: Date.now(),
        error: "",
      });
    }
    await saveProviderProfiles(profiles);
    renderProviderProfiles();
    renderProviderStatus(key, { status: "active", modelCount: rawModels.length });
    setChatModelOptions(rawModels, rawModels[0], key, `${key}:${rawModels[0]}`);
    syncChatModelFromConfig();
    updateModelPickerLabel();
    renderModelPickerMenu();
    $("status").textContent = `✅ ¡${rawModels.length} modelos detectados y activados con éxito para ${PROVIDERS[key]?.label || key}!`;
  } catch (error) {
    console.error("Error auto-detectando modelos:", error);
    $("status").textContent = `Error detectando modelos: ${sanitizeProviderIpcError(error)}`;
    alert(`No se pudieron detectar modelos automáticamente: ${sanitizeProviderIpcError(error)}\nPuedes usar "Cargar catálogo completo" o agregar modelos manualmente.`);
  }
}

function renderCustomProviders() {
  const container = $("customProvidersList");
  if (!container) return;
  const list = loadCustomProviders();
  container.replaceChildren();

  const hint = document.createElement("p");
  hint.className = "providers-hint";
  hint.textContent = "Selecciona Auto en el chat o fija un modelo. Cada endpoint puede tener varios modelos con su propia API key.";
  container.appendChild(hint);

  const addActionRow = document.createElement("div");
  addActionRow.style.cssText = "display: flex; gap: 10px; margin: 10px 0 14px 0; align-items: center;";
  const addCustomTopBtn = document.createElement("button");
  addCustomTopBtn.type = "button";
  addCustomTopBtn.className = "profile-save";
  addCustomTopBtn.style.cssText = "background: linear-gradient(135deg, #0e639c, #0ea5a4); color: white; border: none; font-weight: 700; padding: 8px 16px; border-radius: 6px; cursor: pointer; font-size: 13px; display: inline-flex; align-items: center; gap: 6px;";
  addCustomTopBtn.innerHTML = "<span>➕</span> <span>Agregar Proveedor Personalizado (OpenAI-compatible)</span>";
  addCustomTopBtn.title = "Añadir cualquier API (Groq, OpenRouter, Mistral, Ollama, DeepSeek, etc.) y auto-detectar sus modelos";
  addCustomTopBtn.onclick = () => addCustomProvider();
  addActionRow.appendChild(addCustomTopBtn);
  container.appendChild(addActionRow);

  const integratedTitle = document.createElement("div");
  integratedTitle.className = "providers-section-title";
  integratedTitle.textContent = "APIs integradas";
  container.appendChild(integratedTitle);

  PRIMARY_PROVIDER_KEYS.forEach((key) => {
    const def = PROVIDERS[key];
    const item = document.createElement("details");
    item.className = "prov-item";
    item.open = true; // Siempre abierto y visible por defecto para configurar API key y auto-detectar modelos

    const summary = document.createElement("summary");
    summary.className = "prov-summary";
    const dot = document.createElement("span");
    dot.className = "prov-dot";
    dot.style.background = key === "openai" ? "#10a37f" : key === "anthropic" ? "#c15f3c" : key === "gemini" ? "#4285f4" : "#8e6bbf";
    const nameSpan = document.createElement("span");
    nameSpan.textContent = def.label || key;
    const stateSpan = document.createElement("span");
    stateSpan.className = "provider-state";
    stateSpan.dataset.providerState = key;
    stateSpan.textContent = "Sin verificar";
    summary.append(dot, " ", nameSpan, " ", stateSpan);
    item.appendChild(summary);

    const fields = document.createElement("div");
    fields.className = "prov-fields";
    const urlLbl = document.createElement("label"); urlLbl.className = "field";
    const urlCap = document.createElement("span"); urlCap.textContent = "Endpoint";
    const urlInp = document.createElement("input"); urlInp.type = "text"; urlInp.value = def.baseUrl || ""; urlInp.placeholder = "https://api.example.com/v1"; urlInp.dataset.provUrl = key;
    urlLbl.append(urlCap, urlInp); fields.appendChild(urlLbl);
    const keyLbl = document.createElement("label"); keyLbl.className = "field";
    const keyCap = document.createElement("span"); keyCap.textContent = "API key";
    const keyWrap = document.createElement("div");
    keyWrap.style.cssText = "display: flex; gap: 6px; align-items: center; width: 100%;";
    const keyInp = document.createElement("input"); keyInp.type = "password"; keyInp.placeholder = "Clave del proveedor"; keyInp.dataset.provKey = key; keyInp.style.flex = "1";
    const eyeBtn = document.createElement("button");
    eyeBtn.type = "button";
    eyeBtn.textContent = "👁️";
    eyeBtn.title = "Mostrar / Ocultar API Key";
    eyeBtn.style.cssText = "background: rgba(255,255,255,0.08); border: 1px solid var(--ec-border, #444); border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 14px;";
    eyeBtn.onclick = (e) => {
      e.preventDefault();
      keyInp.type = keyInp.type === "password" ? "text" : "password";
      eyeBtn.textContent = keyInp.type === "password" ? "👁️" : "🙈";
    };
    keyWrap.append(keyInp, eyeBtn);
    keyLbl.append(keyCap, keyWrap); fields.appendChild(keyLbl);
    const modelLbl = document.createElement("label"); modelLbl.className = "field";
    const modelCap = document.createElement("span"); modelCap.textContent = "Modelo";
    const modelInp = document.createElement("input"); modelInp.type = "text"; modelInp.value = def.model || ""; modelInp.placeholder = "modelo"; modelInp.dataset.provModel = key;
    modelLbl.append(modelCap, modelInp); fields.appendChild(modelLbl);
    const actions = document.createElement("div");
    actions.className = "provider-profile-actions";
    const verify = document.createElement("button");
    verify.type = "button";
    verify.className = "profile-verify";
    verify.dataset.provActivate = key;
    verify.textContent = "Verificar y activar";
    actions.appendChild(verify);
    fields.appendChild(actions);
    const profilesDiv = document.createElement("div");
    profilesDiv.className = "provider-profiles";
    profilesDiv.dataset.providerProfiles = key;
    fields.appendChild(profilesDiv);
    const modelActionsDiv = document.createElement("div");
    modelActionsDiv.style.display = "flex";
    modelActionsDiv.style.gap = "8px";
    modelActionsDiv.style.marginTop = "4px";
    modelActionsDiv.style.flexWrap = "wrap";

    const autoDetectBtn = document.createElement("button");
    autoDetectBtn.type = "button";
    autoDetectBtn.className = "profile-verify";
    autoDetectBtn.style.cssText = "background: linear-gradient(135deg, #0e639c, #0ea5a4); color: white; border: none; font-weight: 700; padding: 6px 14px; border-radius: 6px; cursor: pointer;";
    autoDetectBtn.textContent = "⚡ Auto-Detectar Modelos por API";
    autoDetectBtn.title = "Consultar el endpoint /v1/models de esta API para detectar y activar automáticamente todos los modelos disponibles";
    autoDetectBtn.onclick = () => autoDetectIntegratedProvider(key);
    modelActionsDiv.appendChild(autoDetectBtn);

    const addProfile = document.createElement("button");
    addProfile.type = "button";
    addProfile.className = "profile-save";
    addProfile.textContent = "+ Agregar modelo";
    addProfile.onclick = () => addProviderProfile(key);
    modelActionsDiv.appendChild(addProfile);

    const restoreCatalog = document.createElement("button");
    restoreCatalog.type = "button";
    restoreCatalog.className = "profile-save";
    restoreCatalog.textContent = "↻ Cargar catálogo completo";
    restoreCatalog.title = "Cargar todos los modelos oficiales predeterminados del proveedor";
    restoreCatalog.onclick = () => bulkAddProviderProfiles(key);
    modelActionsDiv.appendChild(restoreCatalog);

    fields.appendChild(modelActionsDiv);
    item.appendChild(fields);
    container.appendChild(item);
  });

  const gafcore = null; // Gateway eliminado del panel Modelos (solo ME AI).
  const userCustom = list.filter((provider) => {
    const id = String(provider?.id || "").toLowerCase();
    const url = String(provider?.baseUrl || "").toLowerCase();
    const name = String(provider?.name || "").toLowerCase();
    return id !== "gafcore-gateway" && !url.includes("gafcore-gateway") && !name.includes("gafcore");
  });
  if (userCustom.length) {
    const customTitle = document.createElement("div");
    customTitle.className = "providers-section-title";
    customTitle.textContent = "Tus endpoints";
    container.appendChild(customTitle);
  }

  userCustom.forEach((prov) => {
    renderCustomProviderBlock(prov, container, { readOnlyEndpoint: false });
  });

  renderProviderProfiles();
  container.dataset.providerRendered = "1";
}

function addCustomProvider() {
  const list = loadCustomProviders();
  list.push({
    id: uid(),
    name: "Endpoint personalizado",
    baseUrl: "",
    apiKey: "",
    model: "",
    status: "",
  });
  saveCustomProviders(list);
  renderCustomProviders();
  const container = $("customProvidersList");
  const last = container?.querySelector(".prov-item:last-of-type");
  if (last) {
    last.open = true;
    last.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

async function removeCustomProvider(id) {
  if (!id || id === "gafcore-gateway") return;
  const provKey = `custom:${id}`;
  await saveCustomProviders(loadCustomProviders().filter((provider) => provider.id !== id));
  await saveProviderProfiles(loadProviderProfiles().filter((profile) => profile.providerKey !== provKey));
  renderCustomProviders();
  syncChatModelFromConfig();
}

async function addGafCoreGateway() {
  // No reintroducir Gateway en Modelos. Solo el proveedor directo ME AI.
  const list = loadCustomProviders().filter((provider) => {
    const id = String(provider?.id || "").toLowerCase();
    const url = String(provider?.baseUrl || "").toLowerCase();
    return id !== "gafcore-gateway" && !url.includes("gafcore-gateway");
  });
  await saveCustomProviders(list);
  const profiles = loadProviderProfiles().filter((profile) => {
    const key = String(profile?.providerKey || "");
    const url = String(profile?.baseUrl || "").toLowerCase();
    return key !== "custom:gafcore-gateway" && !url.includes("gafcore-gateway");
  });
  await saveProviderProfiles(profiles);
  renderCustomProviders();
}

// ── Savings / status ──────────────────────────────────────────────────────────

function updateSavings() {
  const metrics = state.metrics;
  const total = Math.round(metrics.confirmedUsedTokens);
  const real = total.toLocaleString("es-MX");
  const providerCache = Math.round(metrics.providerCacheReadTokens).toLocaleString("es-MX");
  const localCache = Math.round(metrics.localSavedConfirmedTokens).toLocaleString("es-MX");
  const estimated = Math.round(metrics.estimatedTokens + metrics.localSavedEstimatedTokens).toLocaleString("es-MX");
  const calls = Math.round(metrics.externalCallsAvoided).toLocaleString("es-MX");
  const providerRate = total ? Math.min(100, (metrics.providerCacheReadTokens / total) * 100) : 0;
  const responseStats = state.cacheStats.responses || {};
  const toolStats = state.cacheStats.tools || {};
  const net = Math.max(0, total - Number(metrics.providerCacheReadTokens || 0)).toLocaleString("es-MX");
  const element = $("savingsStatus");
  element.textContent = `Uso ${real} · neto ${net} · prov ${providerRate.toFixed(1)}% · resp ${responseStats.hits || 0}/${responseStats.requests || 0} · tools ${toolStats.hits || 0}/${toolStats.requests || 0}`;
  const modelRows = Object.entries(metrics.byModel || {}).map(([key, row]) => `${key}: entrada ${Math.round(row.input || 0)}, salida ${Math.round(row.output || 0)}, cache ${Math.round(row.cacheRead || 0)}, llamadas ${Math.round(row.calls || 0)}`).join("\n");
  element.title = `Entrada confirmada desde esta version: ${Math.round(metrics.confirmedInputTokens).toLocaleString("es-MX")}. Salida confirmada: ${Math.round(metrics.confirmedOutputTokens).toLocaleString("es-MX")}. Uso confirmado acumulado: ${real}. Cache leido del proveedor: ${providerCache}. Consumo no cacheado aproximado: ${net}. Ahorro local confirmado: ${localCache}; estimado separado: ${estimated}. Llamadas evitadas: ${calls}. Harness: solo servicios conectados, no chat.${modelRows ? `\n\nPor modelo:\n${modelRows}` : ""}`;
}

async function refreshCacheStats() {
  if (!window.editcoreMetrics?.cacheStats) return;
  state.cacheStats = await window.editcoreMetrics.cacheStats().catch(() => state.cacheStats);
  updateSavings();
}

function recordUsage(usage) {
  const confirmedInput = Number(usage?.confirmed_input_tokens || 0);
  const confirmedOutput = Number(usage?.confirmed_output_tokens || 0);
  state.metrics.confirmedInputTokens += confirmedInput;
  state.metrics.confirmedOutputTokens += confirmedOutput;
  state.metrics.confirmedUsedTokens += confirmedInput + confirmedOutput;
  state.metrics.providerCacheReadTokens += Number(usage?.provider_cache_read_tokens || 0);
  state.metrics.localSavedConfirmedTokens += Number(usage?.local_cache_saved_confirmed_tokens || 0);
  state.metrics.localSavedEstimatedTokens += Number(usage?.local_cache_saved_estimated_tokens || 0);
  state.metrics.estimatedTokens += Number(usage?.estimated_input_tokens || 0) + Number(usage?.estimated_output_tokens || 0);
  state.metrics.localCacheHits += Number(usage?.local_cache_hits || (usage?.local_cache_hit ? 1 : 0));
  state.metrics.externalCallsAvoided += Number(usage?.external_calls_avoided || (usage?.local_cache_hit ? 1 : 0));
  const model = String(usage?.model || "").trim();
  if (model) {
    const provider = String(usage?.provider_host || "provider").trim();
    const key = `${provider}/${model}`;
    const row = state.metrics.byModel[key] || { input: 0, output: 0, cacheRead: 0, estimatedInput: 0, calls: 0, localSaved: 0 };
    row.input += confirmedInput;
    row.output += confirmedOutput;
    row.cacheRead += Number(usage?.provider_cache_read_tokens || 0);
    row.estimatedInput += Number(usage?.request_input_tokens_estimate || usage?.estimated_input_tokens || 0);
    row.calls += Number(usage?.provider_calls || 0);
    row.localSaved += Number(usage?.local_cache_saved_confirmed_tokens || usage?.local_cache_saved_estimated_tokens || 0);
    state.metrics.byModel[key] = row;
  }
  saveMetrics();
  updateSavings();
  reportInspectorTelemetry();
  refreshCacheStats().catch(() => undefined);
}

function usageMetaText(usage) {
  const confirmedInput = Number(usage?.confirmed_input_tokens || usage?.prompt_tokens || usage?.input_tokens || 0);
  const confirmedOutput = Number(usage?.confirmed_output_tokens || usage?.completion_tokens || usage?.output_tokens || 0);
  const estimatedInput = Number(usage?.estimated_input_tokens || 0);
  const estimatedOutput = Number(usage?.estimated_output_tokens || 0);
  const localConfirmed = Number(usage?.local_cache_saved_confirmed_tokens || 0);
  const localEstimated = Number(usage?.local_cache_saved_estimated_tokens || 0);
  const modelLabel = String(usage?.model || "").split("/").pop() || "";
  const modelBit = modelLabel ? ` · ${modelLabel}` : "";
  if (usage?.local_response) return "";
  if (usage?.local_cache_hit) {
    const saved = localConfirmed || localEstimated;
    return `cache local · ${saved} tokens evitados${localConfirmed ? " confirmados" : " estimados"}${modelBit}`;
  }
  if (confirmedInput || confirmedOutput) {
    const providerCache = Number(usage?.provider_cache_read_tokens || usage?.cached_input_tokens || usage?.cache_read_input_tokens || 0);
    const providerCacheWrite = Number(usage?.cache_creation_input_tokens || usage?.cache_write_input_tokens || 0);
    const netInput = Math.max(0, confirmedInput - providerCache);
    const calls = Number(usage?.provider_calls || 0);
    const peak = Number(usage?.peak_request_input_tokens_estimate || 0);
    const compacted = Number(usage?.context_compaction_count || 0);
    const total = Number(usage?.total_tokens || 0) || (confirmedInput + confirmedOutput);
    // [EDITCORE-V510-B4] El recibo distingue tokens EN PASOS
    // APLICADOS de tokens EN VUELTAS (regla dura de Luis: nada de
    // «consume y cobra sin aplicar» invisible). Viaja en el MISMO
    // texto de métricas de siempre: ninguna línea-recibo nueva.
    const appliedTokens = Number(usage?.applied_step_tokens || 0);
    const idleTokens = Number(usage?.idle_step_tokens || 0);
    const progressBit = (appliedTokens || idleTokens)
      ? ` · aplicados ${appliedTokens} · en vueltas ${idleTokens}`
      : "";
    return `↑${confirmedInput} ↓${confirmedOutput} tokens · cache proveedor leído ${providerCache} · escrito ${providerCacheWrite} · entrada neta aprox. ${netInput} · total ${total}${progressBit}${calls ? ` · ${calls} llamada(s)` : ""}${peak ? ` · pico contexto est. ${peak}` : ""}${compacted ? ` · contexto compactado ${compacted} vez/veces` : ""}${modelBit}`;
  }
  if (estimatedInput || estimatedOutput) {
    return `est. ↑${estimatedInput} ↓${estimatedOutput} tokens · medicion local${modelBit}`;
  }
  return "";
}

function activeProject() {
  return state.projects.find((p) => p.id === state.activeProjectId) || null;
}

// La conversación activa nació sin proyecto a propósito (puerta "Chat sin
// proyecto"): su registro existe y no tiene raíz. Distingue ese estado de
// "sesión sin hidratar" (sin registro activo), que sí debe rehidratarse.
function isIntentionalProjectlessConversation() {
  const project = activeProject();
  return Boolean(project && !String(project.projectRoot || "").trim() && !String(state.projectRoot || "").trim());
}

function updateAgentCount() {
  const option = $("runMode")?.querySelector('option[value="agent"]');
  if (option) option.textContent = "Agente";
  if ($("runMode")) $("runMode").title = "Selecciona Chat o Agente. La coordinacion de agentes es interna.";
}

function ensureProjectAgent(project) {
  if (!project || typeof project !== "object") return project;
  if (!Array.isArray(project.agents) || !project.agents.length) {
    project.agents = [{
      id: uid(),
      name: "Agente principal",
      projectId: project.id,
      status: "idle",
      provider: project.mode || state.mode,
      model: project.model || PROVIDERS[project.mode || state.mode]?.model || "",
      permissionMode: state.permissionMode, // [EDITCORE-V492-1] el agente nace con el permiso vigente: siempre acceso completo
      messages: [],
      updatedAt: Date.now(),
    }];
  }
  if (!project.activeAgentId || !project.agents.some((agent) => agent.id === project.activeAgentId)) {
    project.activeAgentId = project.agents[0].id;
  }
  ensureProjectChats(project);
  return project;
}

function ensureProjectChats(project) {
  if (!project || typeof project !== "object") return project;
  if (!Array.isArray(project.chats) || !project.chats.length) {
    project.chats = [{
      id: uid(),
      title: project.title && project.title !== "Nuevo chat" ? project.title : "Chat 1",
      messages: Array.isArray(project.messages) ? [...project.messages] : [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }];
  }
  if (!project.activeChatId || !project.chats.some((chat) => chat.id === project.activeChatId)) {
    project.activeChatId = project.chats[0].id;
  }
  const active = project.chats.find((chat) => chat.id === project.activeChatId) || project.chats[0];
  project.messages = active.messages;
  return project;
}

function activeChat(project = activeProject()) {
  if (!project) return null;
  ensureProjectChats(project);
  return project.chats.find((chat) => chat.id === project.activeChatId) || project.chats[0] || null;
}

function renderChatTabs() {
  const tabs = $("chatTabs");
  const bar = $("chatTabsBar");
  if (!tabs) return;
  const project = activeProject();
  ensureProjectChats(project || ensureProject());
  const p = activeProject();
  const chats = Array.isArray(p?.chats) ? p.chats : [];
  tabs.replaceChildren();
  if (bar) bar.hidden = false;
  for (const chat of chats) {
    const tab = document.createElement("div");
    tab.className = `chat-tab${chat.id === p.activeChatId ? " is-active" : ""}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", chat.id === p.activeChatId ? "true" : "false");
    tab.dataset.chatId = chat.id;
    tab.title = String(chat.title || "Chat");

    const title = document.createElement("span");
    title.className = "chat-tab-title";
    title.textContent = String(chat.title || "Chat").slice(0, 28);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "chat-tab-close";
    close.title = "Cerrar chat";
    close.setAttribute("aria-label", `Cerrar ${chat.title || "chat"}`);
    close.textContent = "×";

    tab.addEventListener("click", (event) => {
      if (event.target === close || close.contains(event.target)) return;
      switchChatThread(chat.id);
    });
    close.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      // [LA × TAMBIEN CONFIRMA, 2026-12-07] La × borraba
      // la pestana al clic, sin preguntar, por el mismo
      // closeChatThread de la basura: pasa por la misma
      // confirmacion compartida antes de ejecutar.
      if (!(await confirmarEliminarChat(chat))) return;
      closeChatThread(chat.id);
    });

    tab.append(title, close);
    tabs.appendChild(tab);
  }
  // [UN SOLO BOTON DE CHAT NUEVO, 2026-12-04] Dentro de un
  // chat general, «+ General» se oculta: ahi el «+» ya crea
  // generales (createNewChatThread delega). El boton solo
  // aparece dentro de un proyecto, donde es la puerta al
  // general sin salir del proyecto (observacion de Luis).
  const btnGeneral = $("chatGeneralBtn");
  if (btnGeneral) btnGeneral.hidden = Boolean(p && !p.projectRoot);
  // [UNA SOLA ENTRADA DE CREACION, 2026-12-07] En la
  // cabecera de un proyecto convivian dos puertas para
  // crear chats: el «+» (chat del proyecto) y «+ General»
  // (chat sin proyecto), y Luis las ve como la misma
  // opcion repetida. Queda UNA visible por contexto, con
  // el mismo predicado: dentro de un proyecto manda
  // «+ General» y el «+» pelado se oculta; dentro de un
  // general manda el «+» — ahi es la unica puerta y crea
  // generales hermanos delegando — y «+ General» se
  // oculta, como ya era la regla. El «+» no muere: su
  // funcion dentro de un general sigue viva.
  const btnNuevo = $("newChatBtn");
  if (btnNuevo) btnNuevo.hidden = !Boolean(p && !p.projectRoot);
}

function renderChatThreadSelect() {
  // Compat: el select se elimino; las pestanas son la UI.
  renderChatTabs();
}

function createProjectlessChatThread() {
  // Puerta que faltaba: una conversación SIN proyecto. createNewChatThread
  // pasa por ensureProject(), que amarra el chat nuevo al primer proyecto
  // con carpeta — teniendo proyectos guardados no había forma de abrir en
  // blanco, aunque el motor soporta conversar sin carpeta desde la v4.6.2.
  // Aquí el registro nace con projectRoot "" y queda activo.
  // [CHAT GENERAL VISIBLE, 2026-12-04] Cada chat general nace
  // con su numero («General 2», «General 3»...): si todos se
  // llamaran «Chat 1» con el mismo saludo, abrir uno nuevo
  // pareceria que el boton no hace nada (juicio en vivo).
  const numeroGeneral = state.projects.filter((p) => !p.projectRoot).length + 1;
  const chat = {
    id: uid(),
    title: `General ${numeroGeneral}`,
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const project = {
    id: uid(),
    title: `General ${numeroGeneral}`,
    mode: state.mode,
    model: PROVIDERS[state.mode]?.model || "claude-sonnet-4.6",
    messages: chat.messages,
    chats: [chat],
    activeChatId: chat.id,
    projectRoot: "",
    provider: state.mode,
    permissionMode: state.permissionMode,
    agents: [],
    agentState: "idle",
    brainSnapshot: null,
    updatedAt: Date.now(),
  };
  // [EDITCORE-INTEGRAL-B7] Desacoplar tarjetas vivas del chat saliente.
  try {
    const outP = activeProject();
    const outC = outP ? activeChat(outP) : null;
    if (outP && outC) stashLiveThinkingCards(outP.id, outC.id);
  } catch { /* ignore */ }
  state.projects.unshift(project);
  state.activeProjectId = project.id;
  state.projectRoot = "";
  state.history = [];
  state.attachments = [];
  saveProjects();
  renderProjects();
  renderChatTabs();
  $("feed").replaceChildren();
  if (document.body.dataset.appMode !== "chat") {
    append("assistant", "Bienvenido a EditCoreAI. ¿Qué haremos hoy?", null, false);
  }
  renderAttachments();
  renderPromptQueue();
  scrollFeedToBottom();
  refreshUndoAgentRunButton();
  hideWelcomeScreen();
  if ($("projectPathLabel")) $("projectPathLabel").textContent = "Sin proyecto";
  $("status").textContent = "Chat sin proyecto";
  try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { activeChatId: chat.id, projectId: project.id } })); } catch {}
  return chat;
}

function agregarChatGeneral() {
  // [CHAT GENERAL COMO PESTANA, 2026-12-04] Si ya estas en
  // un chat sin proyecto, + General agrega la conversacion
  // COMO PESTANA HERMANA en la misma barra (antes creaba
  // otro proyecto de un solo chat y la barra se re-pintaba
  // igual con otro numero: parecia la misma pestana
  // renombrada y la anterior desaparecia de la vista).
  // Solo desde un proyecto con carpeta nace el primer
  // general, con su propio registro sin proyecto.
  const project = activeProject();
  if (!project || project.projectRoot) return createProjectlessChatThread();
  ensureProjectChats(project);
  let maxN = 0;
  for (const c of project.chats) {
    const m = /^General (\d+)$/.exec(String(c.title || ""));
    if (m) maxN = Math.max(maxN, Number(m[1]));
  }
  if (!maxN && project.chats.length) maxN = project.chats.length;
  const chat = {
    id: uid(),
    title: `General ${maxN + 1}`,
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  try {
    const outC = activeChat(project);
    if (outC && outC.id !== chat.id) stashLiveThinkingCards(project.id, outC.id);
  } catch { /* ignore */ }
  project.chats.unshift(chat);
  project.activeChatId = chat.id;
  project.messages = chat.messages;
  project.updatedAt = Date.now();
  state.history = [];
  state.attachments = [];
  saveProjects();
  renderProjects();
  renderChatTabs();
  $("feed").replaceChildren();
  if (document.body.dataset.appMode !== "chat") {
    append("assistant", "Bienvenido a EditCoreAI. ¿Qué haremos hoy?", null, false);
  }
  renderAttachments();
  renderPromptQueue();
  scrollFeedToBottom();
  refreshUndoAgentRunButton();
  if ($("projectPathLabel")) $("projectPathLabel").textContent = "Sin proyecto";
  $("status").textContent = "Chat sin proyecto";
  try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { activeChatId: chat.id, projectId: project.id } })); } catch {}
  return chat;
}

function createNewChatThread() {
  // [UN SOLO BOTON DE CHAT NUEVO, 2026-12-04] El «+» es
  // sensible al contexto: dentro de un chat general crea
  // otro general (antes pasaba por ensureProject() y
  // amarraba el chat nuevo al primer proyecto con
  // carpeta: por eso hizo falta el boton «+ General»).
  const activo = activeProject();
  if (activo && !activo.projectRoot) return agregarChatGeneral();
  const project = ensureProject();
  ensureProjectChats(project);
  const chat = {
    id: uid(),
    title: `Chat ${project.chats.length + 1}`,
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  // [EDITCORE-INTEGRAL-B7] Desacoplar tarjetas vivas del chat saliente
  // (quedan guardadas bajo su chat y se re-atan al volver a él).
  try {
    const outC = activeChat(project);
    if (outC && outC.id !== chat.id) stashLiveThinkingCards(project.id, outC.id);
  } catch { /* ignore */ }
  project.chats.unshift(chat);
  project.activeChatId = chat.id;
  project.messages = chat.messages;
  project.updatedAt = Date.now();
  state.history = [];
  state.attachments = [];
  saveProjects();
  renderProjects();
  renderChatTabs();
  $("feed").replaceChildren();
  if (document.body.dataset.appMode !== "chat") {
    append("assistant", "Bienvenido a EditCoreAI. ¿Qué haremos hoy?", null, false);
  }
  renderAttachments();
  renderPromptQueue();
  scrollFeedToBottom();
  refreshUndoAgentRunButton();
  $("status").textContent = "Nuevo chat";
  try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { activeChatId: chat.id, projectId: project.id } })); } catch {}
  return chat;
}

// [EDITCORE-INTEGRAL-B7] Costura de desacoplar/re-atar tarjetas
// vivas. Una tarjeta es «viva» si su corrida sigue en
// activeAgentThinkingRuns o en un trabajo activo: esas NO se asientan
// ni se pierden al cambiar de chat — se guardan y se re-atan al
// volver. El progreso sigue llegando a su nodo por runId (el mapa de
// corridas apunta al mismo objeto esté o no en el DOM).
function thinkingCardKey(projectId, chatId) {
  return `${String(projectId || "")}:${String(chatId || "")}`;
}

function stashLiveThinkingCards(projectId, chatId) {
  const feed = $("feed");
  if (!feed) return;
  const liveNodes = new Set();
  for (const entry of activeAgentThinkingRuns.values()) {
    if (entry?.thinking) liveNodes.add(entry.thinking);
  }
  for (const job of activePromptRequests.values()) {
    if (job.thinking) liveNodes.add(job.thinking);
  }
  const key = thinkingCardKey(projectId, chatId);
  for (const node of [...feed.querySelectorAll(".thinking-msg, .is-thinking-live")]) {
    if (!liveNodes.has(node)) continue;
    node.remove();
    if (!detachedThinkingByChat.has(key)) detachedThinkingByChat.set(key, new Set());
    detachedThinkingByChat.get(key).add(node);
  }
}

function reattachThinkingCards(projectId, chatId) {
  const key = thinkingCardKey(projectId, chatId);
  const stashed = detachedThinkingByChat.get(key);
  if (!stashed || !stashed.size) return;
  detachedThinkingByChat.delete(key);
  const feed = $("feed");
  if (!feed) return;
  for (const node of stashed) {
    const runId = String(node._runId || node.dataset?.runId || "").trim();
    // Solo se re-atan tarjetas cuya corrida SIGUE viva. Si terminó en
    // ausencia, su respuesta ya está persistida en este chat y el
    // historial recién pintado la muestra: re-atarla duplicaría.
    if (runId && !activeAgentThinkingRuns.has(runId)) continue;
    if (!runId && !node.classList.contains("thinking-msg") && !node.classList.contains("is-thinking-live")) continue;
    feed.appendChild(node);
  }
  scrollFeedToBottom();
}

// [EDITCORE-INTEGRAL-B7] Destino de persistencia/pintado de un trabajo:
// SIEMPRE su chat de origen (job.chatId/job.projectId), nunca el
// activo al terminar. Las decisiones puras viven en
// runtime/chat-turn-ownership.js (window.EditCoreChatTurnOwnership).
function turnTargetForJob(job) {
  return {
    projectId: String(job?.projectId || ""),
    chatId: String(job?.chatId || ""),
  };
}

function isTurnFeedVisible(job) {
  const Ownership = window.EditCoreChatTurnOwnership;
  const project = activeProject();
  const chat = project ? activeChat(project) : null;
  if (Ownership?.isOriginFeedVisible) {
    return Ownership.isOriginFeedVisible({
      originProjectId: job?.projectId || "",
      originChatId: job?.chatId || "",
      activeProjectId: project?.id || "",
      activeChatId: chat?.id || "",
    });
  }
  if (!job?.chatId) return true;
  return String(job.chatId) === String(chat?.id || "");
}

async function switchChatThread(chatId, targetProjectId = "") {
  // [EDITCORE-INTEGRAL-B7] Antes de tocar nada: desacoplar las
  // tarjetas de corridas vivas del feed saliente (sin asentarlas).
  // El feed que se ve en este instante es el del chat saliente.
  try {
    const outgoingProject = activeProject();
    const outgoingChat = outgoingProject ? activeChat(outgoingProject) : null;
    if (outgoingProject && outgoingChat) stashLiveThinkingCards(outgoingProject.id, outgoingChat.id);
  } catch { /* el desacople nunca bloquea el cambio de chat */ }
  let project = activeProject() || ensureProject();
  ensureProjectChats(project);
  let chat = project.chats.find((item) => item.id === String(chatId || ""));
  if (!chat) {
    const foundProject = (state.projects || []).find((p) => {
      ensureProjectChats(p);
      return (p.chats || []).some((item) => item.id === String(chatId || ""));
    });
    if (foundProject && foundProject.id !== state.activeProjectId) {
      if (foundProject.projectRoot) {
        await selectProject(foundProject.id, { render: false, preview: false }).catch(() => undefined);
      } else {
        state.activeProjectId = foundProject.id;
      }
      project = activeProject() || foundProject;
      ensureProjectChats(project);
      chat = project.chats.find((item) => item.id === String(chatId || ""));
    }
  }
  if (!chat) return;
  project.activeChatId = chat.id;
  project.messages = chat.messages;
  state.history = [...(chat.messages || [])];
  state.attachments = [];
  saveProjects();
  renderChatTabs();
  $("feed").replaceChildren();
  if (!state.history.length) {
    if (document.body.dataset.appMode !== "chat") {
      append("assistant", "Bienvenido a EditCoreAI. ¿Qué haremos hoy?", null, false);
    }
  } else {
    for (const message of state.history) {
      const bubble = append(message.role, message.content, message.usage, false, null, message.images || [], message.documents || []);
      if (Array.isArray(message.archivos) && message.archivos.length && typeof pintarArchivosEntregados === "function") {
        pintarArchivosEntregados(bubble, message.archivos, project.projectRoot);
      }
      if (Array.isArray(message.fallos) && message.fallos.length && typeof pintarFallosDelTurno === "function") {
        pintarFallosDelTurno(bubble, message.fallos);
      }
    }
  }
  // [EDITCORE-INTEGRAL-B7] Re-atar las tarjetas vivas de ESTE chat
  // (las que se desacoplaron al salir de él): la corrida sigue en
  // curso y su progreso vuelve a verse donde pertenece.
  try { reattachThinkingCards(project.id, chat.id); } catch { /* ignore */ }
  renderAttachments();
  scrollFeedToBottom(true);
  $("status").textContent = `Chat: ${chat.title || "sin titulo"}`;
  try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { activeChatId: chat.id, projectId: project.id } })); } catch {}
}

function renameChatThread(chatId, newTitle) {
  const clean = String(newTitle || "").trim();
  if (!clean) return;
  for (const p of (state.projects || [])) {
    ensureProjectChats(p);
    const chat = (p.chats || []).find((c) => c.id === String(chatId || ""));
    if (chat) {
      chat.title = clean;
      chat.updatedAt = Date.now();
      saveProjects();
      renderChatTabs();
      try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { activeChatId: p.activeChatId, projectId: p.id } })); } catch {}
      return;
    }
  }
}

function closeChatThread(chatId, targetProjectId) {
  const id = String(chatId || "");
  if (!id) return;

  let targetProj = null;
  if (targetProjectId) {
    targetProj = (state.projects || []).find((p) => p.id === targetProjectId);
  }
  if (!targetProj) {
    targetProj = (state.projects || []).find((p) => (p.chats || []).some((c) => c.id === id)) || ensureProject();
  }
  ensureProjectChats(targetProj);
  const index = (targetProj.chats || []).findIndex((chat) => chat.id === id);
  if (index < 0) return;

  const isCurrentProject = targetProj.id === state.activeProjectId;
  const wasActive = targetProj.activeChatId === id;
  targetProj.chats.splice(index, 1);

  if (!targetProj.chats.length) {
    targetProj.activeChatId = "";
    targetProj.messages = [];
    if (isCurrentProject) {
      state.history = [];
      state.attachments = [];
      $("feed")?.replaceChildren();
      renderAttachments();
      refreshUndoAgentRunButton();
    }
    targetProj.updatedAt = Date.now();
    saveProjects({ immediate: true });
    persistProjectChatsToDisk(targetProj);
    renderProjects();
    renderChatTabs();
    $("status").textContent = "Chat eliminado";
    try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { activeChatId: "", projectId: targetProj.id } })); } catch {}
    return;
  }

  if (wasActive) {
    const next = targetProj.chats[Math.min(index, targetProj.chats.length - 1)];
    targetProj.activeChatId = next.id;
    if (isCurrentProject) {
      targetProj.messages = next.messages;
      state.history = [...(next.messages || [])];
      $("feed").replaceChildren();
      if (!state.history.length) {
        if (document.body.dataset.appMode !== "chat") {
          append("assistant", "Bienvenido a EditCoreAI. ¿Qué haremos hoy?", null, false);
        }
      } else {
        for (const message of state.history) {
          append(message.role, message.content, message.usage, false, null, message.images || [], message.documents || []);
        }
      }
      renderAttachments();
      scrollFeedToBottom(true);
    }
  } else if (isCurrentProject) {
    const active = targetProj.chats.find((chat) => chat.id === targetProj.activeChatId) || targetProj.chats[0];
    targetProj.activeChatId = active.id;
    targetProj.messages = active.messages;
  }

  targetProj.updatedAt = Date.now();
  if (isCurrentProject) state.attachments = [];
  saveProjects({ immediate: true });
  persistProjectChatsToDisk(targetProj);
  renderProjects();
  renderChatTabs();
  $("status").textContent = "Chat cerrado";
  try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { activeChatId: targetProj.activeChatId, projectId: targetProj.id } })); } catch {}
}

function isAgentAuthorization(value) {
  return ProjectAnalysis.isAuthorization(value);
}

function classifyPromptIntent(value) {
  return ProjectAnalysis.classifyPromptIntent(value, Boolean(activeProject()?.analysisMemory));
}

function cleanHistoricalProjectMessages(messages = []) {
  return messages.filter((message) => {
    if (!message || !["user", "assistant"].includes(message.role)) return false;
    const content = String(message.content || "");
    return !/<(?:tool_call|tool_use|tool_invocation)\b|\btool_calls?\b/i.test(content);
  });
}

function hasResumableAgentTask(project) {
  const durable = project?.durableWorkflow || {};
  if (durable.awaitingAuthorization && durable.taskId) return true;
  const workflow = project?.agentWorkflow || {};
  // interrupted/executing siguen vivos aunque durable diga COMPLETED (cierre prematuro).
  if (Boolean(workflow.task?.trim()) && ["awaiting_authorization", "interrupted", "executing"].includes(workflow.phase)) {
    return true;
  }
  // completed prematuro: aún hay tarea + narración/resultado → CONTINUA debe reanudar.
  if (Boolean(workflow.task?.trim()) && workflow.phase === "completed") {
    const leftover = String(workflow.lastNarration || workflow.result || workflow.error || "").trim();
    if (leftover.length > 20 || Array.isArray(workflow.resumeSteps) && workflow.resumeSteps.length) {
      return true;
    }
  }
  if (workflow.taskId && ["interrupted", "executing", "awaiting_authorization"].includes(workflow.phase)) {
    return true;
  }
  if (workflow.taskId && durable.taskId === workflow.taskId && [
    "AWAITING_AUTHORIZATION", "RECOVERABLE", "RECOVERING", "PAUSED", "WAITING", "COMPLETED", "FAILED",
  ].includes(String(durable.state || ""))) {
    if (durable.state === "COMPLETED" || durable.state === "FAILED") {
      // COMPLETED prematuro: sigue reanudable si hay plan/pendiente o fase no final.
      const pendingPlan = String(workflow.plan || project?.analysisMemory?.resultSummary || durable.planContent || "").trim();
      if (pendingPlan || workflow.phase === "interrupted" || durable.resumeRequired) return true;
      if (String(workflow.task || "").trim().length > 15) return true;
    } else {
      return true;
    }
  }
  if (workflow.taskId && durable.taskId === workflow.taskId && durable.state === "AWAITING_AUTHORIZATION") {
    return true;
  }
  const pendingPlan = String(workflow.plan || project?.analysisMemory?.resultSummary || durable.planContent || "").trim();
  if (/Verificacion completada con evidencia real/i.test(pendingPlan)) return false;
  return ProjectAnalysis.isAnalysisReport(pendingPlan) || ProjectAnalysis.isPendingAnalysisPlan(pendingPlan);
}

function isPlanAuthorizedExecution(project, prompt, isAgent) {
  if (!isAgent) return false;
  const text = String(prompt || "").trim();
  // CONTINUA solo reanuda analisis/checkpoint. NO autoriza correcciones.
  // PROCEDE / ADELANTE / AUTORIZO, "continua con correcciones", o pedidos explícitos de CORREGIR/ARREGLAR.
  const strictProceed = /^\s*(?:procede|adelante|autorizo)\b/i.test(text)
    || /^\s*\?+\s*$/.test(text)
    || /\b(?:debemos|tenemos\s+que|hay\s+que|vamos\s+a|necesitamos)\s+(?:terminar|completar|finalizar|avanzar|solucionar|arreglar|corregir|construir|implementar|hacer)\b/i.test(text);
  // Acceso completo: PROCEDE/ADELANTE autoriza si hay un plan pendiente real o tarea no completada.
  if (strictProceed && state.permissionMode === "full") {
    const isCompleted = String(project?.agentWorkflow?.phase || "").toLowerCase() === "completed";
    const hasPendingPlan = Boolean(String(project?.agentWorkflow?.plan || project?.analysisMemory?.resultSummary || "").trim());
    if (hasPendingPlan && !isCompleted) return true;
    if (!isCompleted && hasResumableAgentTask(project)) return true;
    if (isCompleted && !hasPendingPlan) return false;
    return true;
  }
  const continuaWithFixes = /^\s*contin[uú]a\b/i.test(text)
    && /\b(correcciones?|cambios?|el plan|la propuesta|implementaci[oó]n|arregla|corrige|corrije|crear?|construir)\b/i.test(text);
  // Usuario pide corregir directamente (con o sin plan previo): "corrije A", "corrige el error", "arregla X"
  const directFixOrder = /^\s*(?:corrije|corrige|arregla|arregla[rn]?|implementa|aplica|haz|realiza)\b/i.test(text)
    && /\b(opci[oó]n\s*[a-d]|correcciones?|errores?|bugs?|el plan|la propuesta|validaci[oó]n|timeout|timeouts|entorno|env|todo el plan|complet[oa]|consecutiv)\b/i.test(text);
  const directFixShort = /^\s*(?:corrije|corrige|arregla|implementa|aplica)\b.{0,200}$/i.test(text)
    && !/\b(analiza|audita|diagnostica|revisa|explora|reporte|solo lectura)\b/i.test(text);
  if (!strictProceed && !continuaWithFixes && !directFixOrder && !directFixShort) return false;
  const durable = project?.durableWorkflow || {};
  if (durable.awaitingAuthorization && durable.taskId) return true;
  if (/\b(?:crear?|construir|implementar?|scaffold|armar|montar)\b/i.test(text)) return true;
  if (!hasResumableAgentTask(project)) return false;
  const phase = project?.agentWorkflow?.phase || "";
  if (phase === "awaiting_authorization") return true;
  if (phase === "interrupted" && ProjectAnalysis.isAnalysisReport(project?.agentWorkflow?.plan || "")) return true;
  if (durable.state === "AWAITING_AUTHORIZATION" && durable.taskId) return true;
  const pendingPlan = String(project?.agentWorkflow?.plan || project?.analysisMemory?.resultSummary || durable.planContent || "").trim();
  if (/Verificacion completada con evidencia real/i.test(pendingPlan)) return false;
  return ProjectAnalysis.isAnalysisReport(pendingPlan) || ProjectAnalysis.isPendingAnalysisPlan(pendingPlan);
}

function isFullAccessMode(job = {}) {
  return (job.permissionMode || state.permissionMode) === "full";
}

function allowsImmediateAgentExecution(job, project, prompt, isAgent, flags = {}) {
  if (!isAgent || job.directReadOnly) return false;
  if (isFullAccessMode(job)) return true;
  if (flags.continueAuthorized || flags.authorizedContinuation || flags.planAuthorizedExecution) return true;
  if (hasResumableAgentTask(project)) return true;
  if (ProjectAnalysis.isGreenfieldCreateRequest(prompt)) return true;
  if (ProjectAnalysis.isGreenfieldContinuationRequest(prompt, { scaffoldIncomplete: Boolean(project?.scaffoldIncomplete) })) return true;
  if (job.orchestratorPlan?.greenfieldCreate) return true;
  if (ProjectAnalysis.isChangeRequest(prompt)) return true;
  if (/^\s*(?:procede|adelante|autorizo)\b/i.test(String(prompt || "").trim())) return true;
  if (isAgent && (job.permissionMode || state.permissionMode) !== "readonly") return true;
  return false;
}

function findPendingAnalysisPlan(project) {
  const workflowPlan = String(project?.agentWorkflow?.plan || "").trim();
  if (ProjectAnalysis.isAnalysisReport(workflowPlan) || ProjectAnalysis.isPendingAnalysisPlan(workflowPlan)) {
    return { plan: workflowPlan, task: project?.agentWorkflow?.task || project?.analysisMemory?.request || "" };
  }
  const memoryPlan = String(project?.analysisMemory?.resultSummary || "").trim();
  if (ProjectAnalysis.isAnalysisReport(memoryPlan) || ProjectAnalysis.isPendingAnalysisPlan(memoryPlan)) {
    return { plan: memoryPlan, task: project?.analysisMemory?.request || project?.agentWorkflow?.task || "" };
  }
  const messages = [...(project?.messages || []), ...(state.history || [])];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.role !== "assistant") continue;
    const content = String(message.content || "").trim();
    if (ProjectAnalysis.isAnalysisReport(content) || ProjectAnalysis.isPendingAnalysisPlan(content)) {
      return { plan: content, task: project?.analysisMemory?.request || project?.agentWorkflow?.task || "" };
    }
  }
  return null;
}

async function syncDurableWorkflow(project) {
  if (!project?.agentWorkflow?.taskId || !window.editcoreTasks?.describeWorkflow) return null;
  const durable = await window.editcoreTasks.describeWorkflow(project.agentWorkflow.taskId).catch(() => null);
  if (!durable) return null;
  project.durableWorkflow = durable;
  if (durable.awaitingAuthorization) {
    project.agentWorkflow = {
      ...(project.agentWorkflow || {}),
      taskId: durable.taskId,
      // [CORRECCIÓN 12 — 2026-11-26] Un aparcado legado se drena
      // como contexto de análisis listo: la fase
      // «awaiting_authorization» ya no se escribe ni se espeja.
      phase: "analysis_ready",
      task: durable.goal || project.agentWorkflow?.task || "",
      plan: durable.planContent || project.agentWorkflow?.plan || "",
      planId: durable.planId || project.agentWorkflow?.planId || "",
      fixQueue: Array.isArray(durable.fixQueue) ? durable.fixQueue : (project.agentWorkflow?.fixQueue || []),
      approvalId: durable.approvalId || "",
      updatedAt: Date.now(),
    };
  }
  return durable;
}

async function ensureWorkflowFromPendingPlan(project, prompt) {
  if (!project || !isAgentAuthorization(prompt)) return false;
  await syncDurableWorkflow(project);
  if (project.durableWorkflow?.awaitingAuthorization) return true;
  if (project.agentWorkflow?.phase === "awaiting_authorization" && project.agentWorkflow?.taskId && project.agentWorkflow?.planId) {
    return true;
  }
  const pending = findPendingAnalysisPlan(project);
  if (!pending?.plan) return false;
  markWorkflowAwaitingAuthorization(project, {
    taskId: project.agentWorkflow?.taskId || project.durableWorkflow?.taskId || "",
    task: pending.task || "Aplicar correcciones del analisis autorizado",
    plan: pending.plan,
    fixQueue: project.agentWorkflow?.fixQueue || project.durableWorkflow?.fixQueue || [],
  });
  if (window.editcoreTasks?.persistPlan) {
    try {
      const persisted = await window.editcoreTasks.persistPlan({
        taskId: project.agentWorkflow?.taskId || "",
        projectId: project.id || "",
        projectRoot: project.root || project.path || "",
        goal: project.agentWorkflow?.task || pending.task || "Analisis autorizado",
        content: pending.plan,
        fixQueue: project.agentWorkflow?.fixQueue || [],
      });
      if (persisted?.taskId) project.agentWorkflow.taskId = persisted.taskId;
      if (persisted?.planId) project.agentWorkflow.planId = persisted.planId;
      if (Array.isArray(persisted?.plan?.fixQueue)) project.agentWorkflow.fixQueue = persisted.plan.fixQueue;
      if (persisted?.workflow) project.durableWorkflow = persisted.workflow;
    } catch (error) {
      console.warn("persistPlan fallo:", error?.message || error);
    }
  }
  saveProjects();
  return true;
}

function markWorkflowAwaitingAuthorization(project, { taskId, task, plan, planId = "", images = [], documents = [], fixQueue = null } = {}) {
  if (!project) return;
  let reportText = String(plan || "").trim();
  if (!ProjectAnalysis.isAnalysisReport(reportText) && !ProjectAnalysis.isPendingAnalysisPlan(reportText)) return;
  if (!ProjectAnalysis.isAnalysisReport(reportText)) reportText = ProjectAnalysis.normalizeAnalysisReport(reportText);
  let queue = Array.isArray(fixQueue) ? fixQueue : (project.agentWorkflow?.fixQueue || []);
  if (!queue.length) {
    try {
      const paths = reportText.match(/\b(?:src|app|api|lib|components|pages|runtime)(?:\/[\w.@-]+)+\.[A-Za-z0-9]{1,10}\b/gi) || [];
      queue = [...new Set(paths)].slice(0, 12).map((target, index) => ({
        id: `fix-${index + 1}`,
        index: index + 1,
        target,
        action: `Corregir ${target}`,
        evidence: "report",
        status: "pending",
      }));
    } catch {
      queue = [];
    }
  }
  project.agentWorkflow = {
    ...(project.agentWorkflow || {}),
    taskId: taskId || project.agentWorkflow?.taskId || "",
    planId: planId || project.agentWorkflow?.planId || "",
    // [CORRECCIÓN 12 — 2026-11-26] El análisis se registra como
    // contexto listo para el siguiente turno del chat, no como
    // un plan aparcado esperando la palabra «procede».
    phase: "analysis_ready",
    task: String(task || project.agentWorkflow?.task || "").trim(),
    plan: ProjectAnalysis.redactCredentials(reportText),
    fixQueue: queue,
    images: images.length ? images : (project.agentWorkflow?.images || []),
    documents: documents.length ? documents : (project.agentWorkflow?.documents || []),
    error: "",
    updatedAt: Date.now(),
    createdAt: project.agentWorkflow?.createdAt || Date.now(),
  };
}

function isAgentStatusQuestion(value) {
  return /^\s*(qu[e\u00e9] pas[o\u00f3]|qu[e\u00e9] pasa|por qu[e\u00e9] no (?:termina|contesta|responde)|estado(?: de la tarea)?|sigues (?:trabajando|ah[i\u00ed]))[.!? ]*$/i.test(String(value || ""));
}

function agentWorkflowStatusText(workflow) {
  const checkpoints = Array.isArray(workflow?.checkpoints) ? workflow.checkpoints.filter((item) => item?.ok !== false) : [];
  const changedFiles = new Set(checkpoints.flatMap((item) => Array.isArray(item.changedFiles) ? item.changedFiles : []));
  const task = String(workflow?.task || "").trim();
  if (workflow?.phase === "executing") {
    return `El agente sigue ejecutando la tarea: ${task}\n\nProgreso verificado: ${checkpoints.length} accion(es), ${changedFiles.size} archivo(s) modificado(s).`;
  }
  if (workflow?.phase === "interrupted") {
    const error = String(workflow.error || "La ejecucion se interrumpio antes de terminar.").trim();
    return `La tarea quedo interrumpida, no se marco como completada.\n\nTarea conservada: ${task}\nProgreso verificado: ${checkpoints.length} accion(es), ${changedFiles.size} archivo(s) modificado(s).\nUltimo error: ${error}\n\nPideme que la reanude y sigo desde este punto.`;
  }
  return `La tarea esta lista y el agente continua en el chat con acceso completo.\n\nTarea: ${task}`;
}

async function durableAgentWorkflowStatusText(project) {
  const workflow = project?.agentWorkflow || {};
  const durable = workflow.taskId && window.editcoreTasks
    ? await window.editcoreTasks.status(workflow.taskId).catch(() => null)
    : null;
  const stage = durable?.currentStage || workflow.currentStage || workflow.phase || "sin etapa";
  const next = durable?.nextAction?.description || workflow.nextAction?.description || "Continuar desde el ultimo estado guardado.";
  const checkpoint = durable?.lastCheckpoint;
  const completed = Number(checkpoint?.completedSteps?.length || workflow.checkpoints?.filter((item) => item?.ok !== false).length || 0);
  const stateName = String(durable?.state || workflow.phase || "sin tarea");
  const error = String(durable?.taskGoal ? workflow.error || "" : workflow.error || durable?.recoveryReason || "").trim();
  const task = String(workflow.task || durable?.taskGoal || "").trim();
  const awaiting = /AWAITING_AUTHORIZATION|awaiting_authorization|PLAN_READY/i.test(stateName) || workflow.phase === "awaiting_authorization";
  if (awaiting) {
    return [
      "El analisis ya termino y el plan esta listo.",
      task ? `Tarea: ${task}` : "",
      "Para aplicar las correcciones escribe **procede**, **autorizo** o **continua**.",
      completed ? `Progreso ya verificado: ${completed} accion(es).` : "",
      error ? `Ultimo bloqueo: ${error}` : "",
    ].filter(Boolean).join("\n");
  }
  return [
    `Estado: ${stateName}.`,
    `Etapa: ${stage}.`,
    completed ? `Acciones guardadas: ${completed}.` : "",
    `Siguiente: ${next}`,
    error ? `Ultimo bloqueo: ${error}` : "",
  ].filter(Boolean).join("\n");
}

async function answerAgentWorkflowQuestion(project, question) {
  const workflow = project?.agentWorkflow || {};
  const memory = project?.analysisMemory || null;
  const context = ProjectAnalysis.workflowQuestionContext(workflow, memory);
  // Sin plantillas CONTINUA/PROCEDE ni historias inventadas de .editcore.
  const { baseUrl, apiKey, model, providerKey } = (() => {
    const selectedProfile = resolveActiveChatProfile({
      prompt: question,
      isAgent: false,
      usesProjectTools: false,
    });
    const selectedProviderKey = selectedProfile?.providerKey || loadJson("editcore-chat-config", {}).providerKey || "";
    const providerData = loadJson("editcore-providers", {})[selectedProviderKey] || {};
    return {
      baseUrl: selectedProfile?.baseUrl || providerData.baseUrl || PROVIDERS[selectedProviderKey]?.baseUrl || "",
      apiKey: selectedProfile?.apiKey || "",
      model: selectedProfile?.model || "",
      providerKey: selectedProviderKey,
    };
  })();
  if (!apiKey) {
    return context.trim()
      || "No hay evidencia de corrida guardada. En modo Agente vuelve a pedir la tarea.";
  }
  const result = await window.editcoreChat.chat({
    mode: state.mode,
    baseUrl,
    apiKey,
    model,
    providerKey,
    prompt: question,
    projectRoot: project?.projectRoot || state.projectRoot || "",
    projectId: project?.id || "",
    permissionMode: "readonly",
    history: [],
    systemPrompt: [
      (window.EditCoreEliteCommunication?.withEliteCommunicationPolicy
        || ((s) => s))([
        "Eres EditCoreAI. Responde en español, breve y con hechos.",
        "Usa SOLO la evidencia abajo. No inventes bucles .editcore ni pidas CONTINUA/PROCEDE si Acceso completo.",
        "Si el contexto está vacío, dilo y ofrece retomar la tarea real.",
        "No reabras exploración del repo solo para contestar.",
        context ? `\nEVIDENCIA:\n${String(context).slice(0, 12000)}` : "\nEVIDENCIA: (vacía)",
      ].join("\n\n")),
    ].join("\n\n"),
  });
  const answer = String(result?.text || "").trim();
  return answer || context || "Sin respuesta del modelo.";
}

function analysisRepairPrompt(_memory = {}, authorization = "procede") {
  // Sin metainstrucciones: solo lo que escribió el usuario (PROCEDE / HAZLO).
  // diagnostico NO MODIFICAR queda ANULADO; PROHIBIDO usar replace_in_file solo para .claude.
  return String(authorization || "PROCEDE").trim();
}

function ensureProject() {
  if (activeProject()) return activeProject();
  if (Array.isArray(state.projects) && state.projects.length) {
    const candidate = (state.activeProjectId && state.projects.find((p) => p.id === state.activeProjectId))
      || state.projects.find((p) => p.projectRoot)
      || state.projects[0];
    if (candidate) {
      state.activeProjectId = candidate.id;
      state.projectRoot = candidate.projectRoot || "";
      ensureProjectChats(candidate);
      return candidate;
    }
  }
  const project = {
    id: uid(),
    title: "Nuevo chat",
    mode: state.mode,
    model: PROVIDERS[state.mode]?.model || "claude-sonnet-4.6",
    messages: [],
    projectRoot: "",
    provider: state.mode,
    permissionMode: state.permissionMode,
    agents: [],
    agentState: "idle",
    brainSnapshot: null,
    updatedAt: Date.now(),
  };
  state.projects.unshift(project);
  state.activeProjectId = project.id;
  saveProjects();
  return project;
}

function projectDisplayName(project) {
  if (!project) return "Sin proyecto";
  if (project.title && project.title !== "Nuevo chat") return project.title;
  if (project.projectRoot) return project.projectRoot.split(/[\\/]/).filter(Boolean).pop() || "Proyecto";
  return "Nuevo proyecto";
}

function projectCatalogParent() {
  return window.EDITCORE_WEB_CATALOG || "D:\\PROGRAMAS IA";
}

async function loadProjectCatalogFromDisk() {
  const parent = projectCatalogParent();
  if (!parent || !window.editcoreProject?.catalog) return;
  const rows = await window.editcoreProject.catalog(parent);
  let updatedAny = false;
  for (const row of rows || []) {
    const root = String(row?.root || "").trim();
    if (!root) continue;
    const existing = state.projects.find((project) => normalizeProjectRoot(project.projectRoot) === normalizeProjectRoot(root));
    if (existing && row.name && existing.title !== row.name) {
      existing.title = String(row.name).trim();
      updatedAny = true;
    }
  }
  if (updatedAny) {
    saveProjects();
    try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
    try { renderProjects(); } catch { /* ignore */ }
  }
}

let projectCatalogRefreshInFlight = null;
async function refreshProjectCatalog() {
  if (projectCatalogRefreshInFlight) return projectCatalogRefreshInFlight;
  projectCatalogRefreshInFlight = loadProjectCatalogFromDisk();
  try {
    return await projectCatalogRefreshInFlight;
  } finally {
    projectCatalogRefreshInFlight = null;
  }
}

function projectForRoot(rootPath, fallbackName = "") {
  const normalized = normalizeProjectRoot(rootPath);
  let project = state.projects.find((item) => normalizeProjectRoot(item.projectRoot) === normalized);
  if (project) return project;
  const active = activeProject();
  project = active && !active.projectRoot ? active : null;
  if (!project) {
    project = {
      id: uid(),
      title: "",
      mode: state.mode,
      model: PROVIDERS[state.mode]?.model || "claude-sonnet-4.6",
      messages: [],
      projectRoot: "",
      provider: state.mode,
      permissionMode: state.permissionMode,
      agents: [],
      agentState: "idle",
      brainSnapshot: null,
      updatedAt: Date.now(),
    };
    state.projects.unshift(project);
  }
  project.projectRoot = rootPath;
  project.title = fallbackName || rootPath.split(/[\\/]/).filter(Boolean).pop() || project.title || "Proyecto";
  project.permissionMode = state.permissionMode;
  project.chatCleared = false;
  project.updatedAt = Date.now();
  if (!project.agents?.length) {
    project.agents = [{ id: uid(), name: "Agente principal", projectId: project.id, status: "idle", provider: state.mode, model: PROVIDERS[state.mode]?.model || "", permissionMode: state.permissionMode, messages: [], updatedAt: Date.now() }];
    project.activeAgentId = project.agents[0].id;
  }
  return project;
}

function removeProject(projectId) {
  const id = String(projectId || "").trim();
  if (!id) return;
  const project = (state.projects || []).find((item) => item.id === id || item.name === id || (item.projectRoot && item.projectRoot === id));
  if (!project) return;
  const rootToRemove = normalizeProjectRoot(project.projectRoot);
  const isCurrent = project.id === state.activeProjectId;
  state.projects = state.projects.filter((item) => item.id !== id && item.id !== project.id);

  if (rootToRemove) {
    try {
      const raw = loadJson(RECENT_PROJECT_ROOTS_KEY, []);
      const updated = (Array.isArray(raw) ? raw : []).filter((r) => normalizeProjectRoot(r) !== rootToRemove);
      localStorage.setItem(RECENT_PROJECT_ROOTS_KEY, JSON.stringify(updated));
    } catch {}
    try {
      localStorage.removeItem("editcore-chat-tabs-" + project.id);
      localStorage.removeItem("editcore-chat-tabs-" + rootToRemove);
    } catch {}
  }

  if (isCurrent) {
    const next = state.projects.find((p) => p.projectRoot);
    if (next) {
      state.activeProjectId = next.id;
      state.projectRoot = next.projectRoot || "";
      ensureProjectChats(next);
      const curChat = activeChat(next);
      state.history = [...(curChat?.messages || next.messages || [])];
    } else {
      state.activeProjectId = "";
      state.projectRoot = "";
      state.history = [];
      state.activeFilePath = "";
      state.activeTab = "";
      state.openFiles = [];
      $("feed")?.replaceChildren();
      if (editor) {
        editor.setValue("");
      }
    }
    renderFeed({ force: true });
  }
  saveProjects({ immediate: true });
  renderProjects();
  try { window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { projectId: id } })); } catch {}
  try { window.dispatchEvent(new CustomEvent("editcore:project-updated", { detail: { projectId: id } })); } catch {}
}

function renderProjects() {
  const host = $("projectsManagerList");
  if (!host) return;
  host.replaceChildren();
  const projects = [...state.projects].filter((item) => item.projectRoot).sort((a, b) => b.updatedAt - a.updatedAt);
  if (!projects.length) {
    const empty = document.createElement("div");
    empty.className = "projects-manager-empty";
    empty.textContent = "Todavía no hay proyectos guardados.";
    host.appendChild(empty);
    renderWelcomeRecents();
    return;
  }
  for (const project of projects) {
    const row = document.createElement("div");
    row.className = "projects-manager-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = `project-item ${project.id === state.activeProjectId ? "active" : ""}`;
    const title = document.createElement("span");
    title.textContent = projectDisplayName(project);
    const meta = document.createElement("small");
    meta.textContent = project.projectRoot;
    button.append(title, meta);
    button.onclick = () => {
      selectProject(project.id).catch((error) => { $("status").textContent = error?.message || String(error); });
      $("projectsDialog")?.close();
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "project-remove-btn";
    remove.textContent = "Quitar";
    remove.title = "Quitar de Mis proyectos sin borrar carpeta";
    remove.onclick = () => {
      removeProject(project.id);
    };
    row.append(button, remove);
    host.appendChild(row);
  }
  renderWelcomeRecents();
}

function touchRecentProjectRoot(rootPath = "") {
  const key = normalizeProjectRoot(rootPath);
  if (!key) return;
  let list = [];
  try {
    const raw = loadJson(RECENT_PROJECT_ROOTS_KEY, []);
    list = Array.isArray(raw) ? raw.map((item) => normalizeProjectRoot(item)).filter(Boolean) : [];
  } catch {
    list = [];
  }
  list = [key, ...list.filter((item) => item !== key)].slice(0, RECENT_PROJECTS_LIMIT);
  try {
    localStorage.setItem(RECENT_PROJECT_ROOTS_KEY, JSON.stringify(list));
  } catch { /* ignore quota */ }
}

function seedRecentRootsFromProjects() {
  let list = loadJson(RECENT_PROJECT_ROOTS_KEY, []);
  if (Array.isArray(list) && list.length) return;
  const opened = [...(state.projects || [])]
    .filter((item) => item?.projectRoot && Number(item.lastOpenedAt) > 0)
    .sort((a, b) => Number(b.lastOpenedAt) - Number(a.lastOpenedAt))
    .slice(0, RECENT_PROJECTS_LIMIT);
  if (!opened.length) return;
  try {
    localStorage.setItem(
      RECENT_PROJECT_ROOTS_KEY,
      JSON.stringify(opened.map((item) => normalizeProjectRoot(item.projectRoot)).filter(Boolean)),
    );
  } catch { /* ignore */ }
}

function recentProjectsForWelcome(limit = RECENT_PROJECTS_LIMIT) {
  const cap = Math.max(1, Math.min(Number(limit) || RECENT_PROJECTS_LIMIT, RECENT_PROJECTS_LIMIT));
  seedRecentRootsFromProjects();
  const byRoot = new Map();
  for (const project of state.projects || []) {
    const key = normalizeProjectRoot(project?.projectRoot);
    if (!key) continue;
    byRoot.set(key, project);
  }
  const ordered = [];
  const recentRoots = loadJson(RECENT_PROJECT_ROOTS_KEY, []);
  if (Array.isArray(recentRoots)) {
    for (const root of recentRoots) {
      const project = byRoot.get(normalizeProjectRoot(root));
      if (!project) continue;
      ordered.push(project);
      if (ordered.length >= cap) return ordered;
    }
  }
  // Solo proyectos realmente abiertos (nunca entradas del catalogo sin uso).
  const opened = [...(state.projects || [])]
    .filter((item) => item?.projectRoot && Number(item.lastOpenedAt) > 0)
    .sort((a, b) => Number(b.lastOpenedAt) - Number(a.lastOpenedAt));
  for (const project of opened) {
    const key = normalizeProjectRoot(project.projectRoot);
    if (ordered.some((item) => normalizeProjectRoot(item.projectRoot) === key)) continue;
    ordered.push(project);
    if (ordered.length >= cap) break;
  }
  return ordered.slice(0, cap);
}

function parentDirLabel(root) {
  const parts = String(root || "").split(/[\\/]/).filter(Boolean);
  if (parts.length < 2) return String(root || "");
  return parts.slice(0, -1).join("\\");
}

function renderWelcomeRecents() {
  const host = $("welcomeRecentList");
  if (!host) return;
  host.replaceChildren();
  const projects = recentProjectsForWelcome(RECENT_PROJECTS_LIMIT);
  if (!projects.length) {
    const empty = document.createElement("div");
    empty.className = "welcome-recent-empty";
    empty.textContent = "Aun no hay proyectos recientes. Abre una carpeta o crea uno nuevo.";
    host.appendChild(empty);
    return;
  }
  for (const project of projects) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "welcome-recent-row";
    row.setAttribute("role", "listitem");
    row.title = project.projectRoot;
    const name = document.createElement("span");
    name.className = "welcome-recent-name";
    name.textContent = projectDisplayName(project);
    const pathEl = document.createElement("span");
    pathEl.className = "welcome-recent-path";
    pathEl.textContent = String(project.projectRoot || "");
    row.append(name, pathEl);
    row.addEventListener("click", () => {
      selectProject(project.id)
        .then(() => estudioAbrirSiEsProduccion())
        .catch((error) => {
          $("status").textContent = error?.message || String(error);
        });
    });
    host.appendChild(row);
  }
}

function showWelcomeScreen() {
  // En modo Chat Home el welcome de proyectos no debe tapar el agente generalista.
  if (document.body.dataset.appMode === "chat") {
    hideWelcomeScreen();
    return;
  }
  const screen = $("welcomeScreen");
  if (!screen) return;
  renderWelcomeRecents();
  screen.hidden = false;
  screen.setAttribute("aria-hidden", "false");
  document.body.classList.add("welcome-open");
  $("status").textContent = "Elige un proyecto";
}

function hideWelcomeScreen() {
  const screen = $("welcomeScreen");
  if (!screen) return;
  screen.hidden = true;
  screen.setAttribute("aria-hidden", "true");
  document.body.classList.remove("welcome-open");
}

function isWelcomeScreenVisible() {
  const screen = $("welcomeScreen");
  return Boolean(screen && !screen.hidden);
}

function renderFeed(options = {}) {
  const agentLive = activePromptRequests.size > 0 || activeAgentThinkingRuns.size > 0 || document.querySelector(".thinking-msg");
  if (!options.force && agentLive) return;
  $("feed").replaceChildren();
  const project = activeProject();
  if (!project) {
    state.projectRoot = "";
    state.history = [];
    $("projectPathLabel").textContent = "Sin proyecto";
    updateCloseProjectButton();
    // Chat Home generalista: vacío silencioso (el empty-state lo pinta chat-home).
    if (document.body.dataset.appMode === "chat") {
      try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
      return;
    }
    append("assistant", "Abre un proyecto para comenzar.", null, false);
    return;
  }
  state.mode = project.mode || state.mode;
  state.projectRoot = project.projectRoot || "";
  // [EDITCORE-V492-1] El modo guardado del proyecto se SANEa al
  // cargar: si quedó en Charla/solo lectura o en «Pregunta antes», el
  // proyecto se desbloquea solo — el estado y el propio registro del
  // proyecto quedan en acceso completo (y así se persistirá).
  state.permissionMode = "full";
  project.permissionMode = "full";
  state.allowWrite = true;
  window.editcoreAgent.setPermission(state.permissionMode).catch((error) => {
    $("status").textContent = error?.message || "No se pudo restaurar el permiso del proyecto";
  });
  state.activeAgentId = project.activeAgentId || project.agents?.[0]?.id || "";
  ensureProjectChats(project);
  const chat = activeChat(project);
  state.history = [...(chat?.messages || project.messages || [])];
  updateAgentCount();
  updateStatus();
  renderChatThreadSelect();
  renderPermissionButton(state.permissionMode);
  $("projectPathLabel").textContent = state.projectRoot || "Sin proyecto";
  refreshAppStatusBar();

  // [EDITCORE-SECURITY-SHIELD] Inicialización de indicadores en barra de estado y topbar
  try {
    const shieldStatusBarEl = $("statusBarSecurityShield");
    const shieldHomeEl = $("chatHomeShieldBtn");

    const updateShieldBadges = (status) => {
      const blocked = status?.blocksCount || 0;
      const warnings = status?.warningsCount || 0;
      let text = "🛡️ Escudo Activo";
      let color = "var(--success, #10b981)";
      let title = "EditCore Security Shield: Activo · 0 fugas detectadas";

      if (blocked > 0) {
        text = `🛑 Escudo: ${blocked} bloqueo(s)`;
        color = "var(--danger, #ef4444)";
        title = `EditCore Security Shield: ${blocked} intento(s) de fuga de secretos bloqueado(s)`;
      } else if (warnings > 0) {
        text = "⚠️ Escudo: advertencia";
        color = "var(--warning, #f59e0b)";
        title = "EditCore Security Shield: advertencias de seguridad en el proyecto";
      }

      if (shieldStatusBarEl) {
        shieldStatusBarEl.textContent = text;
        shieldStatusBarEl.style.color = color;
        shieldStatusBarEl.title = title;
      }
      if (shieldHomeEl) {
        shieldHomeEl.textContent = text;
        shieldHomeEl.style.color = color;
        shieldHomeEl.title = title;
      }
    };

    window.editcoreSecurity?.getShieldStatus?.().then((st) => {
      updateShieldBadges(st);
    }).catch(() => {});

    const onShieldClick = async () => {
      const targetProj = state.projectRoot || "";
      if (shieldStatusBarEl) shieldStatusBarEl.textContent = "🛡️ Escaneando...";
      if (shieldHomeEl) shieldHomeEl.textContent = "🛡️ Escaneando...";
      try {
        const scanRes = await window.editcoreSecurity?.scanProject?.(targetProj);
        if (scanRes?.issues?.length > 0) {
          updateShieldBadges({ blocksCount: scanRes.hasCriticalIssues ? 1 : 0, warningsCount: 1 });
          const issueList = scanRes.issues.slice(0, 5).map(i => `• [${i.type}] ${i.file}: ${i.message}`).join("\n");
          alert(`EditCore Security Shield — Reporte de Seguridad:\n\n${issueList}`);
        } else {
          updateShieldBadges({ blocksCount: 0, warningsCount: 0 });
          alert("EditCore Security Shield:\n\nEl proyecto está 100% protegido. Cero fugas de secretos y .gitignore seguro verificado.");
        }
      } catch (err) {
        updateShieldBadges({});
      }
    };

    shieldStatusBarEl?.addEventListener("click", onShieldClick);
    shieldHomeEl?.addEventListener("click", onShieldClick);

    window.editcoreSecurity?.onShieldAlert?.((alertData) => {
      updateShieldBadges({ blocksCount: 1 });
    });
  } catch { /* shield UI init safe */ }
  renderProjectFiles().catch(() => undefined);
  updateCloseProjectButton();
  if (!state.history.length) {
    if (project.chatCleared) return;
    append("assistant", "Bienvenido a EditCoreAI. ¿Qué haremos hoy?", null, false);
    return;
  }
  for (const message of state.history) append(message.role, message.content, message.usage, false, null, message.images || [], message.documents || []);
  scrollFeedToBottom(true);
}

/** Auto-scroll del chat: solo si el usuario está abajo; si sube a leer, no lo arrastra. */
const FEED_STICK_BOTTOM_PX = 96;
let feedStickToBottom = true;
let feedScrollGuardBound = false;
let feedScrollingProgrammatically = false;

function isFeedNearBottom(feed, threshold = FEED_STICK_BOTTOM_PX) {
  const roots = getFeedScrollRoots();
  const el = roots[0] || feed;
  if (!el) return true;
  return (el.scrollHeight - el.scrollTop - el.clientHeight) <= threshold;
}

function getFeedScrollRoots() {
  const roots = [];
  const chatMode = document.body?.dataset?.appMode === "chat";
  if (chatMode) {
    const host = $("chatHomeFeedHost");
    const stage = $("chatHomeStage");
    if (host) roots.push(host);
    if (stage && stage !== host) roots.push(stage);
  }
  const feed = $("feed");
  if (feed) roots.push(feed);
  return roots;
}

function bindFeedScrollGuard() {
  if (feedScrollGuardBound) return;
  const roots = getFeedScrollRoots();
  if (!roots.length) return;
  feedScrollGuardBound = true;
  const syncStick = () => {
    if (feedScrollingProgrammatically) return;
    feedStickToBottom = isFeedNearBottom($("feed"));
  };
  for (const el of roots) {
    el.addEventListener("scroll", syncStick, { passive: true });
    el.addEventListener("wheel", () => {
      feedScrollingProgrammatically = false;
      requestAnimationFrame(syncStick);
    }, { passive: true });
    el.addEventListener("touchmove", () => {
      feedScrollingProgrammatically = false;
      requestAnimationFrame(syncStick);
    }, { passive: true });
  }
}

function scrollFeedToBottom(force = false) {
  const feed = $("feed");
  if (!feed) return;
  // Rebind si cambió el modo Chat/IDE (el scroll root no es el mismo).
  feedScrollGuardBound = false;
  bindFeedScrollGuard();
  if (force === true) feedStickToBottom = true;
  if (!feedStickToBottom && force !== true) return;
  feedScrollingProgrammatically = true;
  const apply = () => {
    for (const el of getFeedScrollRoots()) {
      try { el.scrollTop = el.scrollHeight; } catch { /* ignore */ }
    }
    try {
      const last = feed.lastElementChild;
      last?.scrollIntoView?.({ block: "end", behavior: "auto" });
    } catch { /* ignore */ }
    feedStickToBottom = true;
  };
  apply();
  requestAnimationFrame(apply);
  setTimeout(apply, 40);
  setTimeout(() => {
    apply();
    feedScrollingProgrammatically = false;
  }, 160);
}

window.EditCoreChatScroll = {
  toBottom: (force = true) => scrollFeedToBottom(force === true),
};

function notifyVoiceAssistant(text) {
  window.EditCoreVoiceMode?.notifyAssistant?.(String(text || "").trim());
}

function notifyVoiceTurnComplete() {
  window.EditCoreVoiceMode?.notifyTurnComplete?.();
}

function fileIcon(kind) {
  return kind === "directory" ? "📁" : "📄";
}

function normalizePromptSnippet(value = "") {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function shouldSkipDirectionProgress(text = "") {
  const snippet = normalizePromptSnippet(text);
  const last = normalizePromptSnippet(state.lastUserPrompt);
  if (!snippet || !last) return false;
  if (last === snippet) return true;
  if (last.includes(snippet) || snippet.includes(last)) return true;
  return false;
}

function mergeHighlightNames(...lists) {
  const out = new Set();
  for (const list of lists) {
    for (const name of Array.isArray(list) ? list : []) {
      const key = String(name || "").trim().toLowerCase();
      if (key) out.add(key);
    }
  }
  return [...out];
}

function clearAgentTouchedHighlights() {
  if (state.fileListHighlightClearTimer) {
    clearTimeout(state.fileListHighlightClearTimer);
    state.fileListHighlightClearTimer = null;
  }
  state.touchedHighlightNames = [];
  state.touchedRelativePaths = [];
  state.fileListHighlightNames = [];
  state.fileListWritingNames = [];
  state.fileListAnalyzingNames = [];
}

function scheduleClearAgentTouchedHighlights(delayMs = 180000) {
  if (state.fileListHighlightClearTimer) clearTimeout(state.fileListHighlightClearTimer);
  state.fileListHighlightClearTimer = setTimeout(() => {
    state.fileListHighlightClearTimer = null;
    clearAgentTouchedHighlights();
    renderProjectFiles(state.fileListRelativePath || "").catch(() => undefined);
  }, delayMs);
}

function markAgentTouchedFromPayload(payload = {}, { writing = false, analyzing = false } = {}) {
  const root = normalizeProjectRoot(state.projectRoot || payload.projectRoot);
  const writtenPath = String(payload.writtenPath || payload.path || payload.relativePath || "");
  const names = Array.isArray(payload.highlightNames) && payload.highlightNames.length
    ? payload.highlightNames
    : (ProjectFilesUi?.resolveHighlightNames
      ? ProjectFilesUi.resolveHighlightNames(root, writtenPath)
      : []);
  state.touchedHighlightNames = mergeHighlightNames(state.touchedHighlightNames, names);
  const rel = String(
    payload.relativePath
    || ProjectFilesUi?.resolveTouchedRelativePath?.(root, writtenPath)
    || "",
  ).replace(/\\/g, "/").replace(/^\/+/, "");
  if (rel && !state.touchedRelativePaths.includes(rel)) {
    state.touchedRelativePaths = [...state.touchedRelativePaths, rel].slice(-80);
  }
  state.fileListHighlightNames = mergeHighlightNames(state.touchedHighlightNames, names);
  if (writing) {
    state.fileListWritingNames = mergeHighlightNames(names);
  } else {
    state.fileListWritingNames = [];
  }
  if (analyzing) {
    state.fileListAnalyzingNames = mergeHighlightNames(names);
  } else {
    state.fileListAnalyzingNames = [];
  }
  scheduleClearAgentTouchedHighlights(180000);
  try {
    if (document.body.dataset.appMode === "chat") {
      // Debounce: no refrescar el panel en cada write del agente (mata la UI).
      clearTimeout(window.__editcoreCtxRefreshTimer);
      window.__editcoreCtxRefreshTimer = setTimeout(() => {
        window.__editcoreCtxRefreshTimer = null;
        try { window.EditCoreChatHome?.refreshContextPanel?.(); } catch { /* ignore */ }
      }, 700);
    }
  } catch { /* ignore */ }
  return {
    viewDir: Object.prototype.hasOwnProperty.call(payload, "viewDir")
      ? String(payload.viewDir ?? "")
      : (ProjectFilesUi?.resolveWrittenFileViewDir?.(root, writtenPath) || ""),
    highlightNames: state.fileListHighlightNames,
  };
}

function isFileRowTouched(row = {}, viewPath = "") {
  const name = String(row.name || "").toLowerCase();
  if (!name) return false;
  if (state.fileListHighlightNames.includes(name) || state.touchedHighlightNames.includes(name)) return true;
  const view = String(viewPath || "").replace(/\\/g, "/").replace(/\/+$/, "");
  const candidate = view ? `${view}/${row.name}` : String(row.name || "");
  const candidateNorm = candidate.replace(/\\/g, "/").toLowerCase();
  return state.touchedRelativePaths.some((rel) => {
    const r = String(rel || "").replace(/\\/g, "/").toLowerCase();
    if (!r) return false;
    if (row.kind === "directory") return r === candidateNorm || r.startsWith(`${candidateNorm}/`);
    return r === candidateNorm || r.endsWith(`/${name}`);
  });
}

function refreshProjectFilesFromDisk(options = {}) {
  const hasViewDir = Object.prototype.hasOwnProperty.call(options, "viewDir");
  const viewDir = hasViewDir ? String(options.viewDir ?? "") : String(state.fileListRelativePath || "");
  const highlights = Array.isArray(options.highlightNames) ? options.highlightNames : state.touchedHighlightNames;
  state.fileListHighlightNames = mergeHighlightNames(state.touchedHighlightNames, highlights);
  // No limpiar highlights al terminar el render: deben persistir durante la corrida.
  return renderProjectFiles(viewDir);
}

function handleProjectFilesChanged(payload = {}) {
  if (!payload || !state.projectRoot) return;
  if (state.fileListRefreshTimer) clearTimeout(state.fileListRefreshTimer);
  state.fileListRefreshTimer = setTimeout(() => {
    state.fileListRefreshTimer = null;
    const root = normalizeProjectRoot(state.projectRoot);
    const eventRoot = normalizeProjectRoot(payload.projectRoot || root);
    if (eventRoot && eventRoot !== root) return;
    const writtenPath = String(payload.writtenPath || payload.path || "");
    const fileName = String(payload.fileName || ProjectFilesUi?.resolveWrittenFileName?.(writtenPath) || "");
    const nav = markAgentTouchedFromPayload(payload, { writing: false });
    // En raíz: permanecer para que aparezcan carpetas nuevas (src/, etc.).
    // Si el usuario ya navegó a una subcarpeta, abrir la carpeta del archivo tocado.
    const currentView = String(state.fileListRelativePath || "");
    const viewDir = !currentView ? "" : String(nav.viewDir || currentView);
    refreshProjectFilesFromDisk({ viewDir, highlightNames: nav.highlightNames });
    // [MEJORA 2] Sincronización reactiva con Monaco Editor: recarga el modelo si está abierto
    const touchedPath = writtenPath || String(payload.relativePath || "");
    if (touchedPath && window.EditCoreEditor?.reloadIfCurrent) {
      window.EditCoreEditor.reloadIfCurrent(state.projectRoot, touchedPath).catch(() => undefined);
    }
    if (payload.autoPreview || ProjectFilesUi?.shouldAutoStartPreview?.(fileName)) {
      maybeRefreshPreviewAfterWrite(fileName).catch(() => undefined);
    } else if (payload.hotReload || ProjectFilesUi?.shouldHotReloadPreview?.(fileName)) {
      softHotReloadPreview().catch(() => undefined);
    }
  }, 80);
}

function addAgentCodeFragment(thinkingItem, progress) {
  const log = thinkingItem?._narrativeLog || document.querySelector(".thinking-msg .agent-narrative-log");
  if (!log) return;
  const fragment = ProjectFilesUi?.buildMutationFragment?.(progress, state.projectRoot)
    || (progress?.fragment || null);
  if (!fragment || !fragment.path) return;
  const fragKey = `frag:${fragment.kind}:${fragment.path}:${progress?.stage || ""}:${progress?.index ?? ""}`;
  thinkingItem._fragmentSeen ||= new Set();
  if (thinkingItem._fragmentSeen.has(fragKey)) return;
  // Una sola tarjeta por archivo+etapa (running/done); running se actualiza si reaparece.
  const stableKey = `frag:${fragment.kind}:${fragment.path}`;
  const existing = thinkingItem._fragmentRows?.get?.(stableKey);
  if (existing && progress?.stage === "running") return;
  if (existing && progress?.stage === "done") {
    // Reemplaza el preview "escribiendo" por el definitivo.
    existing.remove();
    thinkingItem._fragmentRows.delete(stableKey);
  }
  thinkingItem._fragmentSeen.add(fragKey);
  thinkingItem._fragmentRows ||= new Map();

  const card = document.createElement("div");
  card.className = "agent-code-fragment";
  const head = document.createElement("div");
  head.className = "agent-code-fragment-head";
  head.textContent = fragment.summary || fragment.path;
  const body = document.createElement("pre");
  body.className = "agent-code-fragment-body";
  if (fragment.kind === "replace") {
    if (fragment.oldText) {
      const oldEl = document.createElement("span");
      oldEl.className = "frag-old";
      oldEl.textContent = `- ${fragment.oldText.split("\n").join("\n- ")}`;
      body.appendChild(oldEl);
    }
    if (fragment.oldText && fragment.newText) {
      const sep = document.createElement("span");
      sep.className = "frag-sep";
      sep.textContent = "───";
      body.appendChild(sep);
    }
    if (fragment.newText) {
      const newEl = document.createElement("span");
      newEl.className = "frag-new";
      newEl.textContent = `+ ${fragment.newText.split("\n").join("\n+ ")}`;
      body.appendChild(newEl);
    }
    if (!fragment.oldText && !fragment.newText) {
      body.textContent = "(reemplazo en curso…)";
    }
  } else if (fragment.content) {
    body.textContent = fragment.content;
  } else {
    body.textContent = "(escribiendo…)";
  }
  card.appendChild(head);
  card.appendChild(body);
  log.appendChild(card);
  thinkingItem._fragmentRows.set(stableKey, card);
  showThinkingIndicator(thinkingItem);
  scrollFeedToBottom();
}

function notifyAgentFileMutationProgress(thinkingEl, progress) {
  if (!progress || typeof progress !== "object") return;
  const tool = String(progress?.name || "").toLowerCase();
  const root = String(progress?.projectRoot || state.projectRoot || "").trim();
  const payload = ProjectFilesUi?.filesChangedPayload
    ? ProjectFilesUi.filesChangedPayload(progress, root)
    : {
      writtenPath: String(progress?.input?.path || progress?.input?.filePath || progress?.input?.TargetFile || progress?.input?.targetPath || progress?.input?.AbsolutePath || progress?.path || ""),
      highlightNames: [],
      fileName: "",
    };
  const isWriteTool = /write|replace|diff|patch|mutate|edit|create|delete|append|save|touch/i.test(tool);
  const isReadTool = /read|view|list|cat|find|grep|stat|head|tail/i.test(tool);
  const writing = isWriteTool && (progress?.stage === "running" || (progress?.ok === undefined && progress?.stage !== "done"));
  const analyzing = isReadTool && (progress?.stage === "running" || (progress?.ok === undefined && progress?.stage !== "done"));
  const done = progress?.stage === "done" || progress?.ok === true;
  const hasTarget = Boolean(payload.writtenPath || payload.fileName || (payload.highlightNames && payload.highlightNames.length > 0));
  if (!isWriteTool && !isReadTool && !hasTarget) return;

  const nav = markAgentTouchedFromPayload(payload, { writing, analyzing });
  // Refrescar siempre: en "running" el árbol puede anticipar; en "done" confirma lo ya escrito en disco.
  // Si el usuario está en la raíz, quedarse ahí para que aparezcan carpetas nuevas (src/, etc.).
  if (writing || analyzing || done || hasTarget) {
    const currentView = String(state.fileListRelativePath || "");
    const refreshView = (!currentView || writing || analyzing)
      ? currentView
      : String(nav.viewDir || currentView);
    refreshProjectFilesFromDisk({ viewDir: refreshView, highlightNames: nav.highlightNames }).catch(() => undefined);
  }
  // Si hay tarjeta Cursor con diffs inline, no duplicar el fragmento legacy oscuro.
  if (thinkingEl?._inlineDiffs) return;
  if (isWriteTool || payload.fragment) {
    addAgentCodeFragment(thinkingEl, { ...progress, fragment: payload.fragment });
  }
}

async function softHotReloadPreview() {
  const webview = $("previewWebview");
  const url = String($("previewUrl")?.value || previewExpectedUrl || "").trim();
  if (!webview || !url) return;
  try {
    if (typeof webview.reloadIgnoringCache === "function") webview.reloadIgnoringCache();
    else if (typeof webview.reload === "function") webview.reload();
    else await openPreview({ forceReload: true });
    $("status").textContent = "Preview actualizado (hot-reload)";
  } catch (error) {
    showPreviewStatus(`Hot-reload: ${error?.message || String(error)}`);
  }
}

function isLocalPreviewUrl(url = "") {
  try {
    const parsed = new URL(String(url || ""));
    return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(parsed.hostname)
      || /^https?:\/\/localhost(?::\d+)?/i.test(String(url || ""));
  } catch {
    return false;
  }
}

function buildPreviewInteractScript(action, selector, text = "") {
  const sel = JSON.stringify(String(selector || ""));
  const value = JSON.stringify(String(text || ""));
  const kind = JSON.stringify(String(action || ""));
  return `(() => {
    const action = ${kind};
    const selector = ${sel};
    const text = ${value};
    const el = document.querySelector(selector);
    if (!el) return { ok: false, error: "No hay elemento para " + selector };
    if (action === "click") {
      el.focus?.();
      el.click?.();
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      return { ok: true, action: "click", selector };
    }
    if (action === "type") {
      el.focus?.();
      const proto = el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(el, text);
      else el.value = text;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, action: "type", selector, length: text.length };
    }
    return { ok: false, error: "Accion no soportada: " + action };
  })()`;
}

// ============================================================
// [EDITOR VISUAL v5.2.7] Función pedida por Luis (estilo
// Lovable): con la vista previa local abierta, el botón
// «✎ Editar» inyecta un editor en la página — doble clic en
// un texto para reescribirlo ahí mismo, clic en un elemento
// para cambiar color de texto/fondo o la foto — y cada cambio
// se guarda SOLO en el archivo fuente del proyecto vía
// editcoreProject.applyVisualEdit (el mapeo vive en el proceso
// principal, runtime/visual-edit.js). La página devuelve los
// cambios por una cola que el anfitrión drena por sondeo,
// porque el webview va sandboxed y sin preload.
// ============================================================
let visualEditActivo = false;
let visualEditTimer = null;

function buildVisualEditScript() {
  return `(function () {
  if (window.__ecVisualEditor) return { ok: true, ya: true };
  window.__ecVisualEditor = true;
  var edits = [];
  window.__ecVisualEdits = edits;
  var hover = null, hoverOutline = "", selected = null, editing = null, original = "", panel = null;
  function push(e) { if (edits.length < 50) edits.push(e); }
  function textoDe(el) { return (el && el.innerText ? el.innerText : "").trim().slice(0, 400); }
  var toast = null, toastTimer = null;
  function avisar(msg) {
    if (!toast) {
      toast = document.createElement("div");
      toast.style.cssText = "position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#1f2430;color:#e8ecf4;border:1px solid #4f8cff;border-radius:999px;padding:8px 16px;font:13px system-ui;box-shadow:0 8px 30px rgba(0,0,0,.45)";
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (toast) toast.style.display = "none"; }, 4500);
  }
  window.__ecVisualAviso = avisar;
  function restaurarHover() { if (hover) { hover.style.outline = hoverOutline; hover = null; } }
  function onMove(ev) {
    if (editing) return;
    var t = ev.target;
    if (!t || t.nodeType !== 1 || (panel && panel.contains(t))) return;
    if (hover === t) return;
    restaurarHover();
    hover = t; hoverOutline = t.style.outline || "";
    t.style.outline = "2px solid #4f8cff";
  }
  function cerrarPanel() { if (panel) { panel.remove(); panel = null; } selected = null; }
  function abrirPanel(el) {
    cerrarPanel();
    selected = el;
    panel = document.createElement("div");
    panel.style.cssText = "position:fixed;z-index:2147483647;background:#1f2430;color:#e8ecf4;border:1px solid #4f8cff;border-radius:10px;padding:10px 12px;font:13px system-ui;box-shadow:0 8px 30px rgba(0,0,0,.45);min-width:230px";
    var r = el.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(r.left, innerWidth - 260)) + "px";
    panel.style.top = Math.max(8, Math.min(innerHeight - 200, r.bottom + 8)) + "px";
    var titulo = document.createElement("div");
    titulo.textContent = "<" + el.tagName.toLowerCase() + ">" + (el.id ? " #" + el.id : "");
    titulo.style.cssText = "font-weight:700;margin-bottom:8px";
    panel.appendChild(titulo);
    function filaColor(nombre, prop) {
      var fila = document.createElement("div");
      fila.style.cssText = "display:flex;align-items:center;gap:8px;margin:6px 0";
      var lab = document.createElement("span"); lab.textContent = nombre; lab.style.minWidth = "52px";
      var inp = document.createElement("input"); inp.type = "color"; inp.value = "#3366ff";
      var btn = document.createElement("button"); btn.textContent = "Aplicar"; btn.type = "button";
      btn.addEventListener("click", function () {
        el.style.setProperty(prop, inp.value);
        push({ tipo: prop === "color" ? "color-texto" : "color-fondo", texto: textoDe(el), idElemento: el.id ? "#" + el.id : "", valor: inp.value });
      });
      fila.appendChild(lab); fila.appendChild(inp); fila.appendChild(btn);
      panel.appendChild(fila);
    }
    filaColor("Texto", "color");
    filaColor("Fondo", "background-color");
    if (el.tagName === "IMG") {
      var filaF = document.createElement("div");
      filaF.style.cssText = "display:flex;align-items:center;gap:8px;margin:6px 0";
      var labF = document.createElement("span"); labF.textContent = "Foto"; labF.style.minWidth = "52px";
      var inpF = document.createElement("input"); inpF.type = "text"; inpF.value = el.getAttribute("src") || ""; inpF.style.flex = "1";
      var btnF = document.createElement("button"); btnF.textContent = "Cambiar"; btnF.type = "button";
      btnF.addEventListener("click", function () {
        var nuevo = inpF.value.trim(); if (!nuevo) return;
        push({ tipo: "foto", anterior: el.getAttribute("src") || "", nuevo: nuevo });
        el.setAttribute("src", nuevo);
      });
      filaF.appendChild(labF); filaF.appendChild(inpF); filaF.appendChild(btnF);
      panel.appendChild(filaF);
    }
    var cerrar = document.createElement("button"); cerrar.textContent = "Cerrar"; cerrar.type = "button"; cerrar.style.marginTop = "6px";
    cerrar.addEventListener("click", cerrarPanel);
    panel.appendChild(cerrar);
    document.body.appendChild(panel);
  }
  function onClick(ev) {
    if (panel && panel.contains(ev.target)) return;
    if (editing) return;
    ev.preventDefault(); ev.stopPropagation();
    var t = ev.target;
    if (t && t.nodeType === 1) abrirPanel(t);
  }
  function confirmarEdicion() {
    if (!editing) return;
    var el = editing; editing = null;
    el.removeAttribute("contenteditable");
    var nuevo = (el.innerText || "").trim();
    if (nuevo && nuevo !== original) {
      push({ tipo: "texto", anterior: original, nuevo: nuevo });
      avisar("Guardando tu cambio…");
    } else {
      avisar("Sin cambios — el texto quedó igual");
    }
  }
  function onDblClick(ev) {
    var t = ev.target;
    if (!t || t.nodeType !== 1 || (panel && panel.contains(t))) return;
    ev.preventDefault(); ev.stopPropagation();
    cerrarPanel();
    if (t.tagName === "IMG") { abrirPanel(t); return; }
    editing = t; original = (t.innerText || "").trim();
    t.setAttribute("contenteditable", "true");
    t.focus();
    var sel = window.getSelection(); if (sel) sel.selectAllChildren(t);
    avisar("Escribe el cambio y pulsa Enter para guardarlo");
  }
  function onKey(ev) {
    if (!editing) return;
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); var elE = editing; confirmarEdicion(); if (elE && elE.blur) elE.blur(); }
    else if (ev.key === "Escape") { var el = editing; editing = null; el.removeAttribute("contenteditable"); el.innerText = original; }
    ev.stopPropagation();
  }
  function onBlur(ev) { if (editing && ev.target === editing) confirmarEdicion(); }
  document.addEventListener("mousemove", onMove, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("dblclick", onDblClick, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("blur", onBlur, true);
  window.__ecVisualConfirmar = function () { confirmarEdicion(); };
  window.__ecVisualEditorOff = function () {
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("dblclick", onDblClick, true);
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("blur", onBlur, true);
    restaurarHover(); cerrarPanel();
    if (toast) { toast.remove(); toast = null; }
    if (editing) { editing.removeAttribute("contenteditable"); editing = null; }
    window.__ecVisualEditor = false;
    // La cola NO se vacía al apagar: el anfitrión la drena DESPUÉS
    // de confirmar la edición en curso (ver toggleVisualEdit).
  };
  return { ok: true };
})()`;
}

// El botón vive en la barra del Navegador, su casa. (El
// duplicado de la barra del chat salió el 2026-12-04: ahí
// no hay vista previa que editar y el botón no hacía
// nada; su lugar lo ocupa el botón Skills.)
function reflejarEstadoVisualEdit() {
  for (const id of ["visualEditBtn"]) {
    const b = $(id);
    if (!b) continue;
    b.classList.toggle("activo", visualEditActivo);
    b.textContent = visualEditActivo ? "✎ Editando…" : "✎ Editar";
  }
}

// Avisos del editor visual: NUNCA con showPreviewStatus. Esa función
// desoculta #previewStatus — la cortina de carga del navegador — y
// esa cortina solo se vuelve a ocultar cuando hay una navegación;
// al activar el editor (sin navegación) la cortina tapaba la página
// entera para siempre (defecto cazado en vivo: «al darle clic a
// Editar se cierra el proyecto» y solo la flecha de recargar lo
// devolvía). Los avisos del editor van a la barra de estado y al
// aviso DENTRO de la página, que no tapa nada y se quita solo.
function avisoVisualEdit(msg) {
  $("status").textContent = msg;
  try { hidePreviewLoading(); } catch { /* la cortina no aplica aquí */ }
  const wv = $("previewWebview");
  if (wv && typeof wv.executeJavaScript === "function") {
    wv.executeJavaScript("window.__ecVisualAviso && window.__ecVisualAviso(" + JSON.stringify(msg) + ")").catch(() => undefined);
  }
}

async function aplicarEdicionVisualAlProyecto(edicion) {
  const root = String(state.projectRoot || "").trim();
  if (!root || !window.editcoreProject?.applyVisualEdit) return;
  try {
    const r = await window.editcoreProject.applyVisualEdit({ projectRoot: root, edicion });
    const msg = r?.ok
      ? `✓ Edición visual guardada en ${r.archivo}`
      : `Edición visual: ${r?.error || "no se pudo guardar en el archivo"}`;
    avisoVisualEdit(msg);
  } catch (error) {
    $("status").textContent = `Edición visual: ${error?.message || String(error)}`;
  }
}

async function drenarEdicionesVisuales() {
  const webview = $("previewWebview");
  if (!webview || typeof webview.executeJavaScript !== "function") return;
  try {
    const vivo = await webview.executeJavaScript("!!window.__ecVisualEditor");
    if (!vivo) {
      // La página navegó o se recargó: el editor se reinyecta solo.
      await webview.executeJavaScript(buildVisualEditScript());
      return;
    }
    const pendientes = await webview.executeJavaScript("Array.isArray(window.__ecVisualEdits) ? window.__ecVisualEdits.splice(0) : []");
    for (const ed of pendientes || []) await aplicarEdicionVisualAlProyecto(ed);
  } catch { /* navegación en curso; el siguiente ciclo reintenta */ }
}

async function toggleVisualEdit() {
  const webview = $("previewWebview");
  if (visualEditActivo) {
    visualEditActivo = false;
    reflejarEstadoVisualEdit();
    try {
      // Apagar NUNCA pierde trabajo (defecto cazado en vivo: Luis
      // pulsaba ✎ Editar para apagar creyendo que así guardaba y el
      // cambio se perdía): primero se confirma la edición en curso
      // y se drena la cola al proyecto; solo DESPUÉS se detiene el
      // drenador y se apaga el editor en la página.
      try {
        await webview.executeJavaScript("window.__ecVisualConfirmar && window.__ecVisualConfirmar()");
      } catch { /* la vista pudo cerrarse antes */ }
      await drenarEdicionesVisuales();
      if (visualEditTimer) { clearInterval(visualEditTimer); visualEditTimer = null; }
      await webview.executeJavaScript("window.__ecVisualEditorOff && window.__ecVisualEditorOff()");
      // SIN reload: recargar tras guardar dejaba la vista en blanco
      // (el servidor de desarrollo recompila) y borraba de la vista
      // el aviso del guardado. La página ya muestra el texto nuevo,
      // idéntico al archivo; apagar solo retira el editor.
    } catch { /* la vista pudo cerrarse antes */ }
    avisoVisualEdit("Edición visual desactivada");
    return;
  }
  const root = String(state.projectRoot || "").trim();
  if (!root) {
    avisoVisualEdit("Edición visual: abre un proyecto primero");
    return;
  }
  const url = String(webview?.getURL?.() || $("previewUrl")?.value || "");
  if (!webview || typeof webview.executeJavaScript !== "function" || !isLocalPreviewUrl(url)) {
    avisoVisualEdit("Edición visual: primero abre la vista previa local del proyecto (su botón de vista previa), espera a que cargue y vuelve a pulsar ✎ Editar");
    return;
  }
  try {
    await webview.executeJavaScript(buildVisualEditScript());
  } catch (error) {
    $("status").textContent = `Edición visual: ${error?.message || String(error)}`;
    return;
  }
  visualEditActivo = true;
  reflejarEstadoVisualEdit();
  visualEditTimer = setInterval(() => { drenarEdicionesVisuales().catch(() => undefined); }, 700);
  avisoVisualEdit("EDICIÓN VISUAL ACTIVA — doble clic en un texto para editarlo; clic en un elemento para su color o su foto. Los cambios se guardan solos en el archivo.");
}

async function runPreviewInteract(action) {
  const webview = $("previewWebview");
  const selector = String($("browserInspectSelector")?.value || "").trim();
  const text = String($("browserInspectText")?.value || "");
  const body = $("browserInspectBody");
  if (!selector) {
    $("status").textContent = "Indica un selector CSS";
    return;
  }
  if (!webview || typeof webview.executeJavaScript !== "function") {
    $("status").textContent = "Preview no listo";
    return;
  }
  const currentUrl = String(webview.getURL?.() || $("previewUrl")?.value || "");
  if (currentUrl && !isLocalPreviewUrl(currentUrl)) {
    $("status").textContent = "Click/Escribir solo en preview local";
    return;
  }
  try {
    const result = await webview.executeJavaScript(buildPreviewInteractScript(action, selector, text));
    if (!result?.ok) throw new Error(result?.error || "Accion fallida");
    $("status").textContent = action === "type"
      ? `Escrito en ${selector}`
      : `Click en ${selector}`;
    if (body) {
      const note = `\n\n### Ultima accion\n- ${action} → \`${selector}\`${action === "type" ? ` (${text.length} chars)` : ""}\n`;
      body.textContent = `${String(body.textContent || "").replace(/\n### Ultima accion[\s\S]*$/m, "")}${note}`;
    }
    setTimeout(() => {
      inspectPreviewFromUi().catch(() => undefined);
    }, 120);
  } catch (error) {
    $("status").textContent = error?.message || String(error);
  }
}

async function inspectPreviewFromUi() {
  const panel = $("browserInspectPanel");
  const body = $("browserInspectBody");
  const webview = $("previewWebview");
  const root = String(state.projectRoot || "").trim();
  if (!root) {
    $("status").textContent = "Abre un proyecto para inspeccionar";
    return;
  }
  panel?.classList.remove("hidden");
  if (body) body.textContent = "Inspeccionando preview local...";

  // Prefer in-webview DOM probe (fast); fallback a inspect_browser main.
  try {
    if (webview && typeof webview.executeJavaScript === "function") {
      const probe = await webview.executeJavaScript(`(() => {
        const cssPath = (el) => {
          if (!el || el.nodeType !== 1) return "";
          if (el.id) return "#" + CSS.escape(el.id);
          const parts = [];
          let cur = el;
          while (cur && cur.nodeType === 1 && parts.length < 5) {
            let part = cur.tagName.toLowerCase();
            if (cur.classList?.length) part += "." + [...cur.classList].slice(0, 2).map((c) => CSS.escape(c)).join(".");
            const parent = cur.parentElement;
            if (parent) {
              const siblings = [...parent.children].filter((n) => n.tagName === cur.tagName);
              if (siblings.length > 1) part += ":nth-of-type(" + (siblings.indexOf(cur) + 1) + ")";
            }
            parts.unshift(part);
            if (cur.id) break;
            cur = parent;
          }
          return parts.join(" > ");
        };
        const title = document.title || "";
        const url = location.href;
        const headings = [...document.querySelectorAll("h1,h2")].slice(0, 12).map((el) => ({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || "").trim().slice(0, 120),
          selector: cssPath(el),
        }));
        const controls = [...document.querySelectorAll("button,a[href],input,textarea,select")].slice(0, 24).map((el) => ({
          tag: el.tagName.toLowerCase(),
          type: (el.getAttribute("type") || "").toLowerCase(),
          text: (el.textContent || el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.value || "").trim().slice(0, 80),
          selector: cssPath(el),
        }));
        const images = document.images?.length || 0;
        const issues = [];
        if (!document.querySelector("main, [role=main], h1")) issues.push("Falta h1/main visible");
        return { ok: true, title, url, headings, controls, images, issues };
      })()`);
      const lines = [
        "## Browser · DOM",
        "",
        `URL: \`${probe.url || ""}\``,
        `Titulo: ${probe.title || "(sin titulo)"}`,
        `Imagenes: ${probe.images ?? 0}`,
        "",
        "### Headings",
        ...((probe.headings || []).map((h) => `- <${h.tag}> ${h.text}${h.selector ? ` · \`${h.selector}\`` : ""}`) || ["- (ninguno)"]),
        "",
        "### Controles (selector listo para Click/Escribir)",
        ...((probe.controls || []).slice(0, 16).map((b) => `- <${b.tag}${b.type ? ` type=${b.type}` : ""}> ${b.text || "(sin texto)"} · \`${b.selector || "?"}\``) || ["- (ninguno)"]),
      ];
      if (probe.issues?.length) lines.push("", "### Avisos", ...probe.issues.map((i) => `- ${i}`));
      if (body) body.textContent = lines.join("\n");
      const firstInteractive = (probe.controls || []).find((c) => c.selector);
      if (firstInteractive && $("browserInspectSelector") && !$("browserInspectSelector").value) {
        $("browserInspectSelector").value = firstInteractive.selector;
      }
      $("status").textContent = "Inspeccion DOM lista";
      return;
    }
  } catch (error) {
    if (body) body.textContent = `DOM probe: ${error?.message || error}\nIntentando captura main...`;
  }

  try {
    const result = await window.editcoreProject.browserInspect({
      projectRoot: root,
      url: String($("previewUrl")?.value || ""),
      viewport: document.querySelector(".viewer")?.dataset?.previewMode === "mobile" ? "mobile" : "desktop",
    });
    if (body) {
      body.textContent = JSON.stringify({
        available: result.available,
        message: result.message,
        previewUrl: result.previewUrl,
        inspectedUrl: result.inspectedUrl,
        findings: result.findings || result.summary || result,
      }, null, 2).slice(0, 8000);
    }
    $("status").textContent = result.available ? "Inspeccion browser OK" : (result.message || "Inspeccion fallida");
  } catch (error) {
    if (body) body.textContent = String(error?.message || error);
    $("status").textContent = "Inspeccion fallida";
  }
}

async function syncScaffoldStatusFromDisk() {
  if (!state.projectRoot) return;
  try {
    const rows = await window.editcoreProject.list(state.projectRoot, "");
    const project = activeProject();
    if (!project) return;
    const visible = rows.filter((row) => row?.name && !String(row.name).startsWith("."));
    project.scaffoldIncomplete = visible.length < 8;
    saveProjects();
  } catch {
    // ignore list errors during preview refresh
  }
}

async function maybeRefreshPreviewAfterWrite(fileName = "") {
  if (!state.projectRoot) return;
  const base = String(fileName || "").trim().toLowerCase();
  const forcePreview = ProjectFilesUi?.shouldAutoStartPreview?.(base);
  if (!forcePreview) {
    await syncScaffoldStatusFromDisk();
    const project = activeProject();
    if (project?.scaffoldIncomplete) return;
  }
  if (base && ProjectFilesUi?.shouldAutoStartPreview && !ProjectFilesUi.shouldAutoStartPreview(base)) return;
  // Tras escribir, solo se refresca una vista previa que el
  // usuario ya arrancó en esta sesión; jamás se arranca una sola.
  if (!previewArranquePermitido) return;
  try {
    const preview = await window.editcoreProject.startPreview(state.projectRoot);
    if (!preview?.available || !preview.url) return;
    $("previewUrl").value = preview.url;
    await openPreview({ forceReload: true });
    $("status").textContent = "Navegador interno conectado al proyecto";
  } catch (error) {
    showPreviewStatus(`Vista previa pendiente: ${error?.message || String(error)}`);
  }
}

function joinProjectRel(...parts) {
  return parts
    .map((p) => String(p || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, ""))
    .filter(Boolean)
    .join("/");
}

function hideFileContextMenu() {
  const menu = $("fileContextMenu");
  if (!menu) return;
  menu.hidden = true;
  menu.replaceChildren();
}

function positionFileContextMenu(menu, clientX, clientY) {
  menu.hidden = false;
  const pad = 8;
  const rect = menu.getBoundingClientRect();
  let left = clientX;
  let top = clientY;
  if (left + rect.width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - rect.width - pad);
  if (top + rect.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - rect.height - pad);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function buildFileContextItems(target) {
  const isBlank = !target || target.blank === true;
  const isDir = target?.kind === "directory";
  const items = [];

  if (isBlank) {
    items.push(
      { id: "new-file", label: "Nuevo archivo…" },
      { id: "new-folder", label: "Nueva carpeta…" },
      { sep: true },
      { id: "refresh", label: "Actualizar" },
      { id: "reveal-root", label: "Mostrar proyecto en Explorador" },
    );
    return items;
  }

  if (isDir) {
    items.push({ id: "open", label: "Abrir carpeta" });
  } else {
    items.push({ id: "open", label: "Abrir con app predeterminada" });
    if (/\.html?$/i.test(String(target.name || ""))) {
      items.push({ id: "preview", label: "Abrir en preview" });
    }
  }

  items.push(
    { id: "reveal", label: "Mostrar en Explorador" },
    { sep: true },
    { id: "copy-rel", label: "Copiar ruta relativa" },
    { id: "copy-abs", label: "Copiar ruta absoluta" },
    { sep: true },
    { id: "new-file", label: "Nuevo archivo aquí…" },
    { id: "new-folder", label: "Nueva carpeta aquí…" },
    { id: "rename", label: "Renombrar…" },
    { sep: true },
    { id: "delete", label: "Eliminar…", danger: true },
    { id: "refresh", label: "Actualizar" },
  );
  return items;
}

async function runFileContextAction(actionId, target) {
  const root = state.projectRoot;
  if (!root) return;
  const viewPath = String(state.fileListRelativePath || "");
  const rel = target?.path ? String(target.path).replace(/\\/g, "/") : "";
  const parentRel = target?.kind === "directory"
    ? rel
    : (rel.includes("/") ? rel.split("/").slice(0, -1).join("/") : viewPath.replace(/\\/g, "/"));

  try {
    if (actionId === "refresh") {
      await renderProjectFiles(viewPath);
      return;
    }
    if (actionId === "reveal-root") {
      await window.editcoreProject.revealInFolder({ projectRoot: root, path: "." });
      $("status").textContent = "Proyecto en Explorador";
      return;
    }
    if (actionId === "open") {
      if (!rel) return;
      if (target.kind === "directory") {
        await renderProjectFiles(target.path);
      } else {
        await window.editcoreProject.openPath({ projectRoot: root, path: rel });
      }
      return;
    }
    if (actionId === "preview") {
      if (!target?.absolutePath) return;
      $("previewWebview").src = `file:///${String(target.absolutePath).replace(/\\/g, "/")}`;
      return;
    }
    if (actionId === "reveal") {
      if (!rel) return;
      await window.editcoreProject.revealInFolder({ projectRoot: root, path: rel });
      $("status").textContent = `Explorador: ${rel}`;
      return;
    }
    if (actionId === "copy-rel" || actionId === "copy-abs") {
      if (!rel) return;
      const out = await window.editcoreProject.copyPath({
        projectRoot: root,
        path: rel,
        absolute: actionId === "copy-abs",
      });
      $("status").textContent = `Copiado: ${out.path}`;
      return;
    }
    if (actionId === "new-file") {
      const name = String(window.prompt("Nombre del archivo:", "nuevo-archivo.js") || "").trim();
      if (!name || /[\\/]/.test(name)) return;
      const dest = joinProjectRel(parentRel || viewPath.replace(/\\/g, "/"), name);
      await window.editcoreProject.createFile({ projectRoot: root, path: dest, content: "" });
      await renderProjectFiles(parentRel || viewPath);
      $("status").textContent = `Creado: ${dest}`;
      return;
    }
    if (actionId === "new-folder") {
      const name = String(window.prompt("Nombre de la carpeta:", "nueva-carpeta") || "").trim();
      if (!name || /[\\/]/.test(name)) return;
      const dest = joinProjectRel(parentRel || viewPath.replace(/\\/g, "/"), name);
      await window.editcoreProject.mkdir({ projectRoot: root, path: dest });
      await renderProjectFiles(parentRel || viewPath);
      $("status").textContent = `Carpeta: ${dest}`;
      return;
    }
    if (actionId === "rename") {
      if (!rel) return;
      const nextName = String(window.prompt("Nuevo nombre:", target.name) || "").trim();
      if (!nextName || nextName === target.name || /[\\/]/.test(nextName)) return;
      const parent = rel.includes("/") ? rel.split("/").slice(0, -1).join("/") : "";
      const to = joinProjectRel(parent, nextName);
      await window.editcoreProject.renameEntry({ projectRoot: root, from: rel, to });
      await renderProjectFiles(viewPath);
      $("status").textContent = `Renombrado → ${to}`;
      return;
    }
    if (actionId === "delete") {
      if (!rel) return;
      const isDir = target.kind === "directory";
      const ok = window.confirm(
        isDir
          ? `¿Eliminar la carpeta "${target.name}" y todo su contenido?`
          : `¿Eliminar el archivo "${target.name}"?`,
      );
      if (!ok) return;
      await window.editcoreProject.deleteEntry({
        projectRoot: root,
        path: rel,
        recursive: isDir,
      });
      await renderProjectFiles(viewPath);
      $("status").textContent = `Eliminado: ${rel}`;
    }
  } catch (error) {
    $("status").textContent = error?.message || String(error);
  }
}

function showFileContextMenu(event, target) {
  event.preventDefault();
  event.stopPropagation();
  if (!state.projectRoot) return;

  let menu = $("fileContextMenu");
  if (!menu) {
    menu = document.createElement("div");
    menu.id = "fileContextMenu";
    menu.className = "file-ctx-menu";
    menu.hidden = true;
    document.body.appendChild(menu);
  }

  const items = buildFileContextItems(target);
  menu.replaceChildren();
  for (const item of items) {
    if (item.sep) {
      const sep = document.createElement("div");
      sep.className = "file-ctx-sep";
      menu.appendChild(sep);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `file-ctx-item${item.danger ? " is-danger" : ""}`;
    btn.textContent = item.label;
    btn.onclick = async () => {
      hideFileContextMenu();
      await runFileContextAction(item.id, target);
    };
    menu.appendChild(btn);
  }

  positionFileContextMenu(menu, event.clientX, event.clientY);
}

function initFileListContextMenu() {
  const list = $("fileList");
  if (!list || list.dataset.ctxBound === "1") return;
  list.dataset.ctxBound = "1";
  list.addEventListener("contextmenu", (event) => {
    const item = event.target?.closest?.(".file-item");
    if (item?.dataset?.filePath) {
      showFileContextMenu(event, {
        name: item.dataset.fileName || "",
        path: item.dataset.filePath,
        absolutePath: item.dataset.fileAbs || "",
        kind: item.dataset.fileKind || "file",
      });
      return;
    }
    showFileContextMenu(event, { blank: true });
  });
  document.addEventListener("click", (event) => {
    const menu = $("fileContextMenu");
    if (!menu || menu.hidden) return;
    if (menu.contains(event.target)) return;
    hideFileContextMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideFileContextMenu();
  });
  window.addEventListener("blur", hideFileContextMenu);
  window.addEventListener("resize", hideFileContextMenu);
}

async function renderProjectFiles(relativePath = "") {
  const renderToken = ++state.fileListRenderToken;
  const viewPath = String(relativePath || "");
  state.fileListRelativePath = viewPath;
  hideFileContextMenu();
  $("fileList").replaceChildren();
  if (!state.projectRoot) {
    const empty = document.createElement("div");
    empty.className = "file-empty";
    empty.textContent = "Abre un proyecto para ver archivos.";
    $("fileList").appendChild(empty);
    return;
  }
  const header = document.createElement("div");
  header.className = "file-list-header";
  const crumbs = document.createElement("div");
  crumbs.className = "file-list-crumbs";
  crumbs.textContent = viewPath ? viewPath.replace(/\\/g, "/") : "Raíz del proyecto";
  header.appendChild(crumbs);
  if (viewPath) {
    const rootBtn = document.createElement("button");
    rootBtn.type = "button";
    rootBtn.className = "file-root-btn";
    rootBtn.textContent = "Ir a raíz";
    rootBtn.onclick = () => renderProjectFiles("");
    header.appendChild(rootBtn);
  }
  $("fileList").appendChild(header);
  if (viewPath) {
    const up = document.createElement("button");
    up.type = "button";
    up.className = "file-item";
    up.textContent = "← Volver";
    up.onclick = () => renderProjectFiles(viewPath.split(/[\\/]/).slice(0, -1).join("\\"));
    $("fileList").appendChild(up);
  }
  try {
    const rows = await window.editcoreProject.list(state.projectRoot, viewPath);
    if (renderToken !== state.fileListRenderToken) return;
    const seen = new Set();
    for (const row of rows) {
      const key = String(row.path || row.name || "").replace(/\\/g, "/").toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `file-item ${row.kind}`;
      button.dataset.fileName = String(row.name || "");
      button.dataset.filePath = String(row.path || "").replace(/\\/g, "/");
      button.dataset.fileAbs = String(row.absolutePath || "");
      button.dataset.fileKind = String(row.kind || "file");
      const touched = isFileRowTouched(row, viewPath);
      if (touched) {
        button.classList.add("is-touched");
        if (row.kind === "file") button.classList.add("is-new");
      }
      const writingName = (state.fileListWritingNames || []).includes(String(row.name || "").toLowerCase());
      const analyzingName = (state.fileListAnalyzingNames || []).includes(String(row.name || "").toLowerCase());
      if (writingName && row.kind === "file") button.classList.add("is-writing");
      if (analyzingName) button.classList.add("is-analyzing");
      // Bolita anclada a la izquierda del panel; nombre y carpeta/archivo icono a la derecha.
      const dot = document.createElement("span");
      dot.className = writingName
        ? "file-item-dot is-writing-dot"
        : (analyzingName
          ? "file-item-dot is-analyzing-dot"
          : (touched ? "file-item-dot" : "file-item-dot is-idle"));
      dot.title = touched
        ? (writingName ? "Escribiendo…" : (analyzingName ? "Analizando…" : "Tocado por el agente"))
        : "";
      dot.setAttribute("aria-hidden", "true");
      button.appendChild(dot);

      const label = document.createElement("span");
      label.className = "file-item-label";
      const nameSpan = document.createElement("span");
      nameSpan.className = "file-item-name";
      nameSpan.textContent = String(row.name || "");
      const iconSpan = document.createElement("span");
      iconSpan.className = "file-item-icon";
      iconSpan.textContent = fileIcon(row.kind);
      iconSpan.setAttribute("aria-hidden", "true");
      label.append(nameSpan, iconSpan);
      button.appendChild(label);
      button.onclick = () => {
        if (row.kind === "directory") {
          renderProjectFiles(row.path);
        } else {
          openPathInEditor(row.path).catch((error) => {
            $("status").textContent = error?.message || String(error);
            if (/\.html?$/i.test(row.name) && row.absolutePath) {
              window.EditCoreEditor?.showWebMode?.();
              $("previewWebview").src = `file:///${row.absolutePath.replace(/\\/g, "/")}`;
            }
          });
        }
      };
      $("fileList").appendChild(button);
    }
    if (!viewPath) {
      const project = activeProject();
      if (project) {
        const visible = rows.filter((row) => row?.name && !String(row.name).startsWith("."));
        const nextIncomplete = visible.length < 8;
        if (project.scaffoldIncomplete !== nextIncomplete) {
          project.scaffoldIncomplete = nextIncomplete;
          saveProjects();
        }
      }
    }
  } catch (error) {
    if (renderToken !== state.fileListRenderToken) return;
    const item = document.createElement("div");
    item.className = "file-empty";
    item.textContent = error?.message || String(error);
    $("fileList").appendChild(item);
  }
}

async function pickProject() {
  const picked = await window.editcoreProject.pick();
  if (!picked) return;
  if ((await window.editcoreProject?.isProtectedAppPath?.(picked)) === true) {
    alert("Esta carpeta pertenece al núcleo protegido de EditCoreAI y no puede abrirse como proyecto.");
    return;
  }
  const project = projectForRoot(picked);
  await selectProject(project.id);
  localStorage.setItem("editcore-project-root", picked);
  await estudioAbrirSiEsProduccion();
}

function findCatalogProjectByName(name) {
  const needle = String(name || "").trim().toLowerCase();
  if (!needle) return null;
  const exact = state.projects.find((project) => {
    if (!project?.projectRoot) return false;
    const title = String(project.title || "").trim().toLowerCase();
    const folder = String(project.projectRoot || "").split(/[\\/]/).filter(Boolean).pop()?.toLowerCase() || "";
    return title === needle || folder === needle;
  });
  if (exact) return exact;
  return state.projects.find((project) => {
    if (!project?.projectRoot) return false;
    const title = String(project.title || "").trim().toLowerCase();
    const folder = String(project.projectRoot || "").split(/[\\/]/).filter(Boolean).pop()?.toLowerCase() || "";
    return title.includes(needle) || folder.includes(needle);
  }) || null;
}

async function resolveProjectRootFromPrompt(prompt) {
  const absoluteHints = ProjectAnalysis.extractAbsolutePathHints?.(prompt) || [];
  const name = ProjectAnalysis.extractReferencedProjectName?.(prompt)
    || ProjectAnalysis.extractOpenProjectName?.(prompt)
    || "";
  const aliasKey = ProjectAnalysis.knownFolderAliasKey?.(name) || "";
  await refreshProjectCatalog().catch(() => undefined);

  let root = "";
  let label = name;
  if (absoluteHints.length) {
    root = String(absoluteHints[0] || "").trim();
    label = root.split(/[\\/]/).filter(Boolean).pop() || root;
  } else if (aliasKey && window.editcoreProject?.resolveSpecialFolder) {
    root = String(await window.editcoreProject.resolveSpecialFolder(aliasKey).catch(() => "") || "").trim();
    label = name || aliasKey;
  } else if (name) {
    const match = findCatalogProjectByName(name);
    root = match?.projectRoot || "";
    // Nunca inventar D:\...\porque si no existe en catálogo / disco.
    if (!root) {
      const parent = String(state.lastListedRoot || projectCatalogParent() || "").trim();
      if (parent && window.editcoreProject?.list) {
        const candidate = ProjectAnalysis.resolveNamedProjectPath?.(name, parent) || "";
        if (candidate) {
          try {
            await window.editcoreProject.list(candidate, "");
            root = candidate;
          } catch {
            root = "";
          }
        }
      }
    }
  }
  return { root, label, name };
}

/**
 * Abre un proyecto. Por defecto NO ensucia el chat con la ruta:
 * la ruta vive en la barra de estado / selector; el chat es para progreso del agente.
 */
async function openNamedProjectFromPrompt(prompt, options = {}) {
  const silent = options.silent === true || options.continueWork === true;
  const continueWork = options.continueWork === true;
  const { root, label, name } = await resolveProjectRootFromPrompt(prompt);

  if (!root && !name && !ProjectAnalysis.extractAbsolutePathHints?.(prompt)?.length) {
    // "abre" sin nombre → dialogo Abrir
    if (!silent) {
      appendUserWithImages(prompt, []);
      rememberMessage("user", prompt);
    }
    try {
      const picked = await window.editcoreProject.pick();
      if (!picked) {
        if (!silent) {
          const response = "Cancelaste el dialogo. Usa Abrir o indica un nombre (ej. TAXIDRIV).";
          const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
          append("assistant", response, usage, true, 0);
          rememberMessage("assistant", response, usage);
        }
        return { handled: true, opened: false, continueWork: false };
      }
      const project = projectForRoot(picked);
      await selectProject(project.id);
      localStorage.setItem("editcore-project-root", picked);
      $("status").textContent = `Proyecto activo: ${projectDisplayName(project)}`;
      if (!silent && !continueWork) {
        const response = `Proyecto activo: **${projectDisplayName(project)}**. Dime qué analizamos o corregimos.`;
        const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
        append("assistant", response, usage, true, 0);
        rememberMessage("assistant", response, usage);
      }
      return { handled: !continueWork, opened: true, continueWork, project };
    } catch (error) {
      if (!silent) {
        const response = `No pude abrir la carpeta: ${error?.message || error}`;
        const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
        append("assistant", response, usage, true, 0);
        rememberMessage("assistant", response, usage);
      }
      return { handled: true, opened: false, continueWork: false };
    }
  }

  if (!root) {
    if (!silent) {
      appendUserWithImages(prompt, []);
      rememberMessage("user", prompt);
      const response = name
        ? `No encontre "${name}". Usa Abrir o la ruta completa.`
        : "Indica un proyecto del catalogo (ej. TAXIDRIV) o usa Abrir.";
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", response, usage, true, 0);
      rememberMessage("assistant", response, usage);
    }
    $("status").textContent = "Proyecto no encontrado";
    return { handled: true, opened: false, continueWork: false };
  }

  if (normalizeProjectRoot(root) === normalizeProjectRoot(projectCatalogParent())) {
    if (!silent) {
      appendUserWithImages(prompt, []);
      rememberMessage("user", prompt);
      const response = "Abre un proyecto hijo del catalogo (ej. TAXIDRIV), no la carpeta padre.";
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", response, usage, true, 0);
      rememberMessage("assistant", response, usage);
    }
    return { handled: true, opened: false, continueWork: false };
  }

  const project = projectForRoot(root, label);
  if (!silent && !continueWork) {
    appendUserWithImages(prompt, []);
    rememberMessage("user", prompt);
  }
  try {
    await selectProject(project.id);
    localStorage.setItem("editcore-project-root", root);
    $("status").textContent = `Proyecto activo: ${projectDisplayName(project)}`;
    if (!silent && !continueWork) {
      // Sin volcar la ruta en el chat: el progreso del agente es lo que importa.
      const response = `Proyecto activo: **${projectDisplayName(project)}**. Dime qué analizamos o corregimos.`;
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", response, usage, true, 0);
      rememberMessage("assistant", response, usage);
    }
    return { handled: !continueWork, opened: true, continueWork, project, root };
  } catch (error) {
    if (!silent) {
      const response = `No pude activar **${label || root}**: ${error?.message || error}`;
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", response, usage, true, 0);
      rememberMessage("assistant", response, usage);
    }
    $("status").textContent = "No se pudo abrir el proyecto";
    return { handled: true, opened: false, continueWork: false };
  }
}

async function applyProjectUiCommand(cmd = {}) {
  const requestId = String(cmd.requestId || "");
  const action = String(cmd.action || "").toLowerCase();
  const reply = (payload) => {
    if (!requestId || !window.editcoreProject?.replyUiCommand) return;
    return window.editcoreProject.replyUiCommand({ requestId, action, ...payload });
  };
  try {
    if (action === "close") {
      const previousRoot = String(state.projectRoot || "").trim();
      const previousLabel = projectDisplayName(activeProject()) || previousRoot.split(/[\\/]/).filter(Boolean).pop() || "";
      if (!previousRoot) {
        await reply({ ok: false, projectRoot: "", label: "", error: "No hay proyecto abierto." });
        return;
      }
      await closeOpenProject({
        message: `Proyecto **${previousLabel}** cerrado por el agente.\n\nPanel derecho: Sin proyecto.`,
        cancelAgent: cmd.cancelAgent !== false ? true : false,
        quiet: cmd.cancelAgent === false,
      });
      // Si quiet, aun asi informar en status; el agente narra el resultado.
      if (cmd.cancelAgent === false) {
        $("status").textContent = `Cerrado: ${previousLabel}`;
      }
      await reply({ ok: true, projectRoot: previousRoot, previousRoot, label: previousLabel });
      return;
    }
    if (action === "open") {
      const root = String(cmd.path || "").trim();
      if (!root) {
        await reply({ ok: false, error: "Falta path para open_project." });
        return;
      }
      if (normalizeProjectRoot(root) === normalizeProjectRoot(projectCatalogParent())) {
        await reply({ ok: false, error: "La carpeta catalogo no se abre como un solo proyecto." });
        return;
      }
      // Al abrir otra carpeta sin switch, detener preview del proyecto anterior.
      const priorRoot = String(state.projectRoot || "").trim();
      if (priorRoot && normalizeProjectRoot(priorRoot) !== normalizeProjectRoot(root)) {
        try { await window.editcoreAgent?.cancel?.({}); } catch { /* ignore */ }
        if (window.editcoreProject?.stopPreview) {
          window.editcoreProject.stopPreview(priorRoot).catch(() => undefined);
        }
      }
      const label = String(cmd.name || "").trim() || root.split(/[\\/]/).filter(Boolean).pop() || root;
      const project = projectForRoot(root, label);
      await selectProject(project.id);
      localStorage.setItem("editcore-project-root", root);
      await reply({
        ok: true,
        projectRoot: project.projectRoot,
        label: projectDisplayName(project),
      });
      return;
    }
    if (action === "switch") {
      const result = await switchOpenProject({
        targetPath: String(cmd.path || "").trim(),
        name: String(cmd.name || "").trim(),
        publishFirst: cmd.publishFirst === true || cmd.autoPublish === true,
        cancelAgent: false,
        fromAgent: true,
      });
      await reply({
        ok: result.ok === true,
        projectRoot: result.projectRoot || "",
        previousRoot: result.previousRoot || "",
        label: result.label || "",
        published: result.published === true,
        publishMessage: result.publishMessage || "",
        error: result.error || "",
      });
      return;
    }
    await reply({ ok: false, error: `Accion UI desconocida: ${action}` });
  } catch (error) {
    await reply({ ok: false, error: error?.message || String(error) });
  }
}

function projectUrlKey(rootPath) {
  return `editcore-browser-url-${rootPath}`;
}

let projectKnowledgeTimer = null;
function scheduleProjectKnowledgeRefresh(projectRoot) {
  const root = String(projectRoot || "").trim();
  if (!root) return;
  if (projectKnowledgeTimer) clearTimeout(projectKnowledgeTimer);
  const run = async () => {
    if (root !== state.projectRoot) return;
    await window.editcoreBrain?.index(root, {}).catch(() => undefined);
    if (root === state.projectRoot) await refreshInspectorForProject({ silent: true }).catch(() => undefined);
  };
  projectKnowledgeTimer = setTimeout(run, 2_000);
}

let previewExpectedUrl = "";
let previewNavigationId = 0;
let projectSelectionId = 0;
let previewHealthCheckPending = false;
// [v5.2.7 — corrección] La vista previa SOLO arranca por gesto
// explícito del usuario (el botón de vista previa o Enter en la
// barra de URL). Ninguna ruta automática — abrir un proyecto,
// escribir un archivo, vigilar la salud del preview — puede
// arrancar el servidor del proyecto: arrancarlo era lo que abría
// la app del proyecto (su script dev) por su cuenta, una y otra
// vez, detrás de EditCoreAI.
let previewArranquePermitido = false;
let previewRecoveryPromise = null;
let previewRecoveryFailures = 0;
let previewRecoveryBlockedUntil = 0;
let previewForcedRecoveries = [];
let previewDocumentValidationId = 0;
let newWindowOpening = false;
let previewNavigationHistory = [];
let previewHistoryIndex = -1;
let previewHistoryNavigating = false;
let previewLastSuccessfulUrl = "";
function projectPreviewPartition(rootPath) {
  if (!rootPath) return "persist:editcore-browser-default";
  let hash = 0;
  const str = String(rootPath).toLowerCase().replace(/\\/g, "/");
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  return `persist:preview-${Math.abs(hash).toString(36)}`;
}
const PREVIEW_PARTITION = projectPreviewPartition(state?.projectRoot || "");

function ensurePreviewWebviewPartition(projectRoot) {
  let webview = $("previewWebview");
  if (!webview) return null;
  const targetPartition = projectPreviewPartition(projectRoot);
  const currentPartition = webview.getAttribute("partition");
  if (currentPartition === targetPartition) {
    if (typeof attachPreviewWebviewListeners === "function") {
      attachPreviewWebviewListeners(webview);
    }
    return webview;
  }
  const parent = webview.parentElement;
  if (!parent) return webview;
  const replacement = document.createElement("webview");
  replacement.id = "previewWebview";
  replacement.className = webview.className;
  replacement.setAttribute("partition", targetPartition);
  replacement.setAttribute("allowpopups", "false");
  replacement.setAttribute("webpreferences", "contextIsolation=yes, nodeIntegration=no, sandbox=yes, webSecurity=yes");
  replacement.setAttribute("src", "about:blank");
  replacement.dataset.previewReady = "0";
  parent.replaceChild(replacement, webview);
  if (typeof attachPreviewWebviewListeners === "function") {
    attachPreviewWebviewListeners(replacement);
  }
  return replacement;
}

function normalizedPreviewUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/$/, "") || "/"}${url.search}${url.hash}`;
  } catch {
    return String(value || "").trim();
  }
}

function currentPreviewUrl(webview) {
  try { return webview.getURL?.() || ""; } catch { return ""; }
}

function previewOrigin(value) {
  try { return new URL(String(value || "")).origin; } catch { return ""; }
}

function previewEventMatches(webview, event = {}) {
  const candidates = [event.url, currentPreviewUrl(webview), webview.getAttribute("src")];
  const expectedOrigin = previewOrigin(previewExpectedUrl);
  return candidates.some((candidate) => {
    const normalized = normalizedPreviewUrl(candidate);
    return normalized === previewExpectedUrl
      || Boolean(expectedOrigin && previewOrigin(normalized) === expectedOrigin);
  });
}

function updatePreviewNavigationControls(webview = $("previewWebview")) {
  let canGoBack = false;
  try { canGoBack = Boolean(webview?.canGoBack?.()); } catch {}
  $("previewBackBtn").disabled = !(canGoBack || previewHistoryIndex > 0);
}

function syncPreviewNavigation(webview, event = {}) {
  const value = String(event.url || currentPreviewUrl(webview) || "").trim();
  let parsed;
  try { parsed = new URL(value); } catch { return; }
  if (!["http:", "https:"].includes(parsed.protocol)) return;
  previewExpectedUrl = normalizedPreviewUrl(parsed.href);
  if (previewHistoryNavigating) {
    previewHistoryNavigating = false;
    const knownIndex = previewNavigationHistory.lastIndexOf(previewExpectedUrl);
    if (knownIndex >= 0) previewHistoryIndex = knownIndex;
    else if (previewHistoryIndex >= 0) previewNavigationHistory[previewHistoryIndex] = previewExpectedUrl;
  } else if (previewNavigationHistory[previewHistoryIndex] !== previewExpectedUrl) {
    previewNavigationHistory = previewNavigationHistory.slice(0, previewHistoryIndex + 1);
    previewNavigationHistory.push(previewExpectedUrl);
    previewHistoryIndex = previewNavigationHistory.length - 1;
  }
  $("previewUrl").value = parsed.href;
  if (state.projectRoot) localStorage.setItem(projectUrlKey(state.projectRoot), parsed.href);
  updatePreviewNavigationControls(webview);
}

function navigatePreviewHistory(targetIndex) {
  const webview = $("previewWebview");
  const targetUrl = previewNavigationHistory[targetIndex];
  if (!targetUrl || targetIndex < 0 || targetIndex >= previewNavigationHistory.length) {
    updatePreviewNavigationControls(webview);
    return;
  }
  previewHistoryIndex = targetIndex;
  previewHistoryNavigating = true;
  previewExpectedUrl = normalizedPreviewUrl(targetUrl);
  previewNavigationId += 1;
  webview.dataset.previewReady = "0";
  $("previewUrl").value = targetUrl;
  if (state.projectRoot) localStorage.setItem(projectUrlKey(state.projectRoot), targetUrl);
  showPreviewLoading("Cargando pagina anterior...");
  updatePreviewNavigationControls(webview);
  // src en lugar de loadURL: loadURL cruza GUEST_VIEW_MANAGER_CALL y el proceso
  // principal registra el rechazo antes de que el .catch del renderer corra, asi
  // que un ERR_ABORTED normal (una redireccion) ensuciaba el log como si fuera
  // un fallo y tapaba los errores de verdad.
  webview.setAttribute("src", targetUrl);
}

function restoreLastSuccessfulPreview(webview, failedUrl) {
  const recoveryUrl = normalizedPreviewUrl(previewLastSuccessfulUrl);
  if (!recoveryUrl || recoveryUrl === normalizedPreviewUrl(failedUrl)) return false;
  const knownIndex = previewNavigationHistory.lastIndexOf(recoveryUrl);
  if (knownIndex >= 0) previewHistoryIndex = knownIndex;
  previewHistoryNavigating = true;
  previewExpectedUrl = recoveryUrl;
  $("previewUrl").value = recoveryUrl;
  showPreviewLoading("Restaurando la ultima pagina disponible...");
  setTimeout(() => {
    webview.setAttribute("src", recoveryUrl);
  }, 0);
  return true;
}

function showPreviewStatus(message, { clearDocument = false } = {}) {
  $("previewStatus").textContent = message;
  $("previewStatus").classList.remove("hidden");
  if (clearDocument) $("previewWebview").setAttribute("src", "about:blank");
}

function resetPreview(message = "Iniciando navegador del proyecto...") {
  previewExpectedUrl = "";
  previewNavigationId += 1;
  previewNavigationHistory = [];
  previewHistoryIndex = -1;
  previewHistoryNavigating = false;
  previewLastSuccessfulUrl = "";
  previewRecoveryFailures = 0;
  previewRecoveryBlockedUntil = 0;
  previewForcedRecoveries = [];
  $("previewUrl").value = "";
  $("previewStatus").textContent = message;
  $("previewStatus").classList.remove("hidden");
  $("previewWebview").setAttribute("src", "about:blank");
  updatePreviewNavigationControls();
}

async function openPreview({ forceReload = false } = {}) {
  let raw = $("previewUrl").value.trim();
  if (!raw) { showPreviewStatus("Abre un proyecto con servidor para visualizarlo aqui."); return; }
  // A stored localhost URL can outlive the dev-server process. Recover it
  // before asking the webview to load a dead endpoint.
  if (state.projectRoot && !isRemotePreviewUrl(raw) && window.editcoreProject?.previewHealth) {
    const health = await window.editcoreProject.previewHealth(state.projectRoot).catch(() => ({ available: false }));
    if (!health?.available) {
      if (!previewArranquePermitido) {
        // Sin gesto explícito no se arranca nada: el panel queda
        // en espera y la app del proyecto no se abre sola.
        showPreviewStatus("La vista previa no está iniciada — pulsa el botón de vista previa para iniciarla.");
        return;
      }
      const preview = await window.editcoreProject.startPreview(state.projectRoot).catch((error) => ({
        available: false,
        message: error?.message || String(error),
      }));
      if (!preview?.available || !preview.url) {
        showPreviewStatus(preview?.message || "El servidor del proyecto no esta disponible.");
        return;
      }
      raw = preview.url;
      $("previewUrl").value = raw;
    }
  }
  let url;
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("URL no permitida");
    url = parsed.href;
  } catch {
    showPreviewStatus("La vista previa solo permite URLs HTTP/HTTPS sin credenciales incrustadas.");
    return;
  }
  const webview = ensurePreviewWebviewPartition(state.projectRoot);
  if (!webview) {
    showPreviewStatus("No se encontro el navegador interno.");
    return;
  }

  if (state.projectRoot) {
    localStorage.setItem(projectUrlKey(state.projectRoot), url);
  }

  const navigationId = ++previewNavigationId;
  previewExpectedUrl = normalizedPreviewUrl(url);
  previewNavigationHistory = [previewExpectedUrl];
  previewHistoryIndex = 0;
  previewHistoryNavigating = false;
  webview.dataset.previewReady = "0";
  showPreviewLoading("Cargando navegador del proyecto...");

  const navigate = async () => {
    if (navigationId !== previewNavigationId) return;
    if (forceReload && normalizedPreviewUrl(currentPreviewUrl(webview)) === previewExpectedUrl
      && typeof webview.reloadIgnoringCache === "function") {
      try {
        webview.reloadIgnoringCache();
        return;
      } catch { /* fall through */ }
    }
    if (typeof webview.loadURL === "function") {
      try {
        await webview.loadURL(url);
        return;
      } catch { /* fall through */ }
    }
    webview.setAttribute("src", url);
  };

  try {
    await navigate();
  } catch (error) {
    showPreviewStatus(`No se pudo abrir el navegador: ${error?.message || error}`);
    return;
  }

  // Seguridad: si settlePreviewDocument no confirma, no dejar overlay eterno.
  setTimeout(() => {
    if (navigationId !== previewNavigationId) return;
    const current = currentPreviewUrl(webview);
    if ($("previewStatus")?.classList.contains("hidden")) return;
    if (previewOrigin(current) === previewOrigin(previewExpectedUrl) && current && current !== "about:blank") {
      webview.dataset.previewReady = "1";
      $("previewStatus")?.classList.add("hidden");
    }
  }, 4000);
}

function showPreviewLoading(message = "Cargando navegador del proyecto...") {
  $("previewStatus").textContent = message;
  $("previewStatus").classList.remove("hidden");
}

function hidePreviewLoading() {
  $("previewStatus")?.classList.add("hidden");
}

function isRemotePreviewUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname);
  } catch {
    return false;
  }
}

async function monitorPreviewHealth({ forceRecovery = false } = {}) {
  if (!previewArranquePermitido) return;
  if (!state.projectRoot || !window.editcoreProject?.previewHealth || previewHealthCheckPending) return;
  if (previewRecoveryPromise) return previewRecoveryPromise;
  if (!forceRecovery && Date.now() < previewRecoveryBlockedUntil) return;
  const selectionId = projectSelectionId;
  const rootAtStart = String(state.projectRoot);
  const activeUrl = currentPreviewUrl($("previewWebview")) || $("previewUrl").value;
  if (isRemotePreviewUrl(activeUrl)) return;
  if (forceRecovery) {
    const now = Date.now();
    previewForcedRecoveries = previewForcedRecoveries.filter((at) => now - at < 60_000);
    if (previewForcedRecoveries.length >= 3) {
      $("status").textContent = "El navegador del proyecto no responde; pulsa actualizar para reintentar";
      return;
    }
    previewForcedRecoveries.push(now);
  }
  previewHealthCheckPending = true;
  previewRecoveryPromise = (async () => { try {
    const health = await window.editcoreProject.previewHealth(rootAtStart);
    if (health?.available && !forceRecovery) return;
    const preview = await window.editcoreProject.startPreview(rootAtStart);
    if (!preview?.available) return;
    if (selectionId !== projectSelectionId || normalizeProjectRoot(state.projectRoot) !== normalizeProjectRoot(rootAtStart)) return;
    $("previewUrl").value = preview.url;
    showPreviewLoading("Cargando navegador del proyecto...");
    await openPreview({ forceReload: true });
    previewRecoveryFailures = 0;
    previewRecoveryBlockedUntil = 0;
    $("status").textContent = "Navegador del proyecto recuperado";
  } catch (error) {
    previewRecoveryFailures += 1;
    if (previewRecoveryFailures >= 2) previewRecoveryBlockedUntil = Date.now() + 60_000;
    const message = error?.message || String(error);
    showPreviewStatus(`No se pudo abrir el navegador del proyecto. ${message}`);
    $("status").textContent = "Navegador del proyecto no disponible";
  } finally {
    previewHealthCheckPending = false;
    previewRecoveryPromise = null;
  } })();
  return previewRecoveryPromise;
}

async function renderedPreviewIsDocument(webview) {
  try {
    const snapshot = await webview.executeJavaScript(`(() => {
      const contentType = String(document.contentType || "").toLowerCase();
      const body = document.body;
      const html = String(document.documentElement?.outerHTML || "").slice(0, 8000);
      const text = String(body?.innerText || "").trim().slice(0, 4000);
      const onlyPre = Boolean(body && body.children.length === 1 && body.firstElementChild?.tagName === "PRE");
      const normalizedText = text.toLowerCase();
      const apiDocument = normalizedText.includes('"swagger"')
        || normalizedText.includes('"openapi"')
        || normalizedText.includes("postgrest")
        || normalizedText.includes("application/vnd.pgrst");
      const serverError = /internal server error|application error|failed to compile|module not found|enoent|cannot find module/i.test(text + "\\n" + html);
      const cacheError = /enoent[^\\n]{0,240}?[\\\\/]\\.next[\\\\/]|routes-manifest\\.json|pages-manifest\\.json|webpack-runtime|cannot find module '\\.\\/(?:chunks\\/)?(?:vendor-chunks\\/)?[\\w.-]+\\.js'/i.test(text + "\\n" + html);
      const nextShell = Boolean(
        document.getElementById("__next")
        || document.querySelector("[data-nextjs-scroll-focus-boundary], nextjs-portal, #__next-build-watcher")
        || /__NEXT_DATA__|\\/_next\\/static/i.test(html)
      );
      const viteShell = Boolean(
        document.getElementById("root")
        || document.getElementById("app")
        || document.getElementById("__nuxt")
        || document.querySelector('script[type="module"][src*="/src/"], script[src*="/@vite/client"], script[src*="vite"]')
        || /@vite\\/client|<div id="root"|<div id="app"/i.test(html)
      );
      const renderedElements = body ? body.querySelectorAll("body *").length : 0;
      const visibleText = text.length > 0;
      const visibleElement = Boolean(body && [...body.querySelectorAll("body *")].some((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 1 && rect.height > 1 && style.display !== "none" && style.visibility !== "hidden";
      }));
      return {
        contentType,
        onlyPre,
        apiDocument,
        serverError,
        cacheError,
        nextShell,
        viteShell,
        renderedElements,
        hasVisibleContent: visibleText || visibleElement,
      };
    })()`);
    if (!/(?:^|;)\s*(?:text\/html|application\/xhtml\+xml)\b/i.test(String(snapshot?.contentType || ""))) return false;
    if (snapshot?.onlyPre && snapshot?.apiDocument) return "api";
    if (snapshot?.serverError) return snapshot?.cacheError ? "server-error" : "code-error";
    if (snapshot?.hasVisibleContent) return "ready";
    // Vite / Next.js: shell inicial vacio (#root / #app / #__next) sin paint aún → esperar compilación
    if (snapshot?.nextShell || snapshot?.viteShell) return "loading";
    return "blank";
  } catch {
    return false;
  }
}

const PREVIEW_CACHE_HEAL_COOLDOWN_MS = 120_000;
const previewCacheHealAt = new Map();

// Error del código del proyecto: se deja ver la página (Next/Vite muestran el error exacto
// y se recargan solos al corregir). Reparar o recargar aquí no lo arregla y crea un bucle.
function showProjectCodeErrorPage(webview) {
  if (webview) webview.dataset.previewReady = "1";
  hidePreviewLoading();
  $("status").textContent = "El proyecto tiene un error en su código · detalle en «Errores del preview»";
}

async function settlePreviewDocument() {
  const webview = $("previewWebview");
  if (!previewEventMatches(webview)) return;
  const navigationId = previewNavigationId;
  const validationId = ++previewDocumentValidationId;
  let documentState = await renderedPreviewIsDocument(webview);
  // Vite/Next: primer paint suele ser shell vacio mientras compila; esperar mas antes de fallar.
  if (documentState === "blank" || documentState === "loading") {
    showPreviewLoading(documentState === "loading"
      ? "El servidor de desarrollo está cargando la aplicación..."
      : "Esperando a que la aplicacion pinte contenido...");
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 350 + attempt * 150));
      if (validationId !== previewDocumentValidationId || navigationId !== previewNavigationId || !previewEventMatches(webview)) return;
      documentState = await renderedPreviewIsDocument(webview);
      if (documentState === "ready" || documentState === "api" || documentState === "server-error" || documentState === "code-error" || documentState === false) break;
    }
  }
  if (validationId !== previewDocumentValidationId || navigationId !== previewNavigationId || !previewEventMatches(webview)) return;
  if (documentState === "api") {
    webview.dataset.previewReady = "0";
    webview.dataset.previewRejected = "api-document";
    previewExpectedUrl = "";
    showPreviewStatus("La direccion respondio con datos de API, no con la pagina del proyecto. Recuperando el navegador...", { clearDocument: true });
    void monitorPreviewHealth({ forceRecovery: true });
    return;
  }
  if (documentState === "code-error") {
    showProjectCodeErrorPage(webview);
    return;
  }
  if (documentState === "server-error") {
    const root = normalizeProjectRoot(state.projectRoot);
    const lastHeal = previewCacheHealAt.get(root) || 0;
    if (!root || !window.editcoreInspector?.localHeal || Date.now() - lastHeal < PREVIEW_CACHE_HEAL_COOLDOWN_MS) {
      showProjectCodeErrorPage(webview);
      return;
    }
    previewCacheHealAt.set(root, Date.now());
    webview.dataset.previewReady = "0";
    showPreviewStatus("La caché .next del proyecto está dañada. Reparando automáticamente...");
    $("status").textContent = "Preview: reparando caché .next";
    window.editcoreInspector.localHeal("project", state.projectRoot, `preview-heal-${Date.now()}`)
      .then((heal) => {
        if (normalizeProjectRoot(state.projectRoot) !== root) return;
        if (heal?.ok && !heal?.skipped) {
          $("status").textContent = heal.uiMessage || "Caché de Next.js regenerada";
          refreshPreview().catch(() => undefined);
          return;
        }
        showProjectCodeErrorPage(webview);
      })
      .catch(() => showProjectCodeErrorPage(webview));
    return;
  }
  if (documentState === "blank" || documentState === "loading") {
    // Si el webview tiene URL activa local o coincide con el origen esperado, conectar y quitar overlay
    const current = currentPreviewUrl(webview);
    if (current && current !== "about:blank") {
      webview.dataset.previewReady = "1";
      previewLastSuccessfulUrl = normalizedPreviewUrl(current);
      $("previewStatus").classList.add("hidden");
      $("status").textContent = "Navegador conectado";
      return;
    }
    const targetUrl = previewExpectedUrl || $("previewUrl")?.value?.trim() || "";
    if (targetUrl && (!current || current === "about:blank")) {
      webview.setAttribute("src", targetUrl);
      return;
    }
    webview.dataset.previewReady = "0";
    const root = String(state.projectRoot || "").toLowerCase();
    const isEditCoreDesktop = /editcoreai|editcore\s*ai|\\resources\\app(\\|$)/i.test(root)
      || /editcoreai$|editcore ai$/i.test(root.replace(/[\\/]+$/, ""));
    const isAgentActive = (typeof activePromptRequests !== "undefined" && activePromptRequests.size > 0);
    showPreviewStatus(isEditCoreDesktop
      ? "Este proyecto es EditCoreAI (app de escritorio). El panel Web no aplica; usa el chat a la izquierda."
      : isAgentActive
        ? "El agente está preparando el proyecto. La vista previa se conectará en cuanto el servidor esté listo."
        : "El servidor respondio, pero la aplicacion no mostro contenido. Revisa el error de inicio del proyecto.");
    $("status").textContent = isEditCoreDesktop
      ? "Preview web no aplica a EditCoreAI desktop"
      : isAgentActive
        ? "Configuración del proyecto en progreso"
        : "El proyecto abrio una pagina vacia";
    void monitorPreviewHealth({ forceRecovery: false });
    return;
  }
  if (documentState !== "ready") {
    const current = currentPreviewUrl(webview);
    if (current && current !== "about:blank") {
      webview.dataset.previewReady = "1";
      previewLastSuccessfulUrl = normalizedPreviewUrl(current);
      $("previewStatus").classList.add("hidden");
    }
    return;
  }
  webview.dataset.previewReady = "1";
  previewLastSuccessfulUrl = normalizedPreviewUrl(currentPreviewUrl(webview) || previewExpectedUrl);
  $("previewStatus").classList.add("hidden");
}

async function fitPreviewToPanel() {
  const panel = document.querySelector(".viewer-body");
  const webview = $("previewWebview");
  if (!panel || !webview) return;
  // CSS owns the geometry. Remove dimensions persisted by older builds so the
  // guest view always follows the complete browser panel after a resize.
  for (const property of ["width", "height", "left", "top", "right", "bottom", "transform"]) {
    webview.style.removeProperty(property);
  }
  const panelRect = panel.getBoundingClientRect();
  const previewMode = document.querySelector(".viewer")?.dataset.previewMode === "mobile" ? "mobile" : "web";
  const zoom = previewMode === "mobile"
    ? 1
    : Math.max(0.5, Math.min(1, panelRect.width / DESKTOP_PREVIEW_WIDTH));
  try { webview.setZoomFactor(zoom); } catch {}
  webview.dataset.fitZoom = String(zoom);
  webview.dataset.cssViewportWidth = String(Math.round(panelRect.width / zoom));
  webview.dataset.panelWidth = String(Math.round(panelRect.width));
  webview.dataset.panelHeight = String(Math.round(panelRect.height));
}

function schedulePreviewFit() { requestAnimationFrame(() => fitPreviewToPanel()); }

function setPreviewMode(mode) {
  // Código = Monaco encima; Web/Móvil = preview. El webview NUNCA se destruye.
  const next = mode === "code" ? "code" : (mode === "mobile" ? "mobile" : "web");
  try {
    localStorage.setItem(PREVIEW_MODE_STORAGE_KEY, next);
  } catch { /* ignore */ }
  const viewer = document.querySelector(".viewer");
  if (viewer) viewer.dataset.previewMode = next === "code" ? "web" : next;

  $("webPreviewBtn")?.classList.toggle("active", next === "web");
  $("mobilePreviewBtn")?.classList.toggle("active", next === "mobile");
  $("codePreviewBtn")?.classList.toggle("active", next === "code");

  if (next === "code") {
    document.body.classList.add("ide-code-mode");
    document.body.classList.remove("ide-web-mode");
    window.EditCoreEditor?.showCodeModeAsync?.().catch((error) => {
      $("status").textContent = `Código: ${error?.message || error}`;
    });
    return;
  }

  document.body.classList.remove("ide-code-mode");
  document.body.classList.add("ide-web-mode");
  window.EditCoreEditor?.showWebMode?.();
  schedulePreviewFit();
}

async function openNewWindow() {
  if (newWindowOpening) return;
  newWindowOpening = true;
  const button = $("newWindowBtn");
  button.disabled = true;
  try {
    const result = await window.editcoreWindow.open();
    if (result && result.ok === false) {
      $("status").textContent = result.reason || `Maximo ${result.max || 4} ventanas`;
      return;
    }
    if (typeof window.editcoreWindow.status === "function") {
      const status = await window.editcoreWindow.status();
      if (status?.count != null) {
        button.title = `Nueva ventana (${status.count}/${status.max || 4})`;
      }
    }
  } catch (error) {
    $("status").textContent = error?.message || String(error);
  } finally {
    newWindowOpening = false;
    button.disabled = false;
  }
}

async function refreshPreview() {
  // Gesto explícito del botón de vista previa: desde aquí sí se
  // puede arrancar el servidor del proyecto en esta sesión.
  previewArranquePermitido = true;
  const button = $("openPreviewBtn");
  button?.classList.add("refreshing");
  button.disabled = true;
  const selectionId = projectSelectionId;
  const rootAtStart = String(state.projectRoot || "");
  try {
    if (!rootAtStart) {
      showPreviewStatus("Abre un proyecto para conectar su navegador.");
      return;
    }
    const stale = String($("previewUrl")?.value || "").trim();
    showPreviewLoading("Iniciando servidor del proyecto...");
    const preview = await window.editcoreProject.startPreview(rootAtStart);
    if (selectionId !== projectSelectionId || normalizeProjectRoot(state.projectRoot) !== normalizeProjectRoot(rootAtStart)) return;
    if (!preview?.available) { showPreviewStatus(preview?.message || "No se pudo iniciar el preview."); return; }
    let url = String(preview.url || "").replace(/\/$/, "");
    // Conservar subruta del mismo proyecto (si la había); nunca forzar rutas de otro app.
    try {
      if (stale) {
        const prev = new URL(stale.includes("://") ? stale : `http://127.0.0.1${stale.startsWith("/") ? stale : `/${stale}`}`);
        const curr = new URL(url);
        if (prev.origin === curr.origin && prev.pathname && prev.pathname !== "/") {
          url = `${url}${prev.pathname}${prev.search || ""}`;
        }
      }
    } catch { /* ignore */ }
    $("previewUrl").value = url;
    await openPreview({ forceReload: true });
    $("status").textContent = `Navegador → ${url}`;
  } catch (error) {
    showPreviewStatus("No se pudo actualizar: " + (error?.message || String(error)));
  } finally {
    button?.classList.remove("refreshing");
    button.disabled = false;
  }
}

function setupSplitter(splitterId) {
  const splitter = $(splitterId);
  if (!splitter) return;
  let dragging = false;
  let fixedBoundary = 0;

  const onPointerMove = (e) => {
    if (!dragging) return;
    const bodyRect = document.body.getBoundingClientRect();
    const w = bodyRect.width;
    const x = e.clientX - bodyRect.left;
    const splitterWidth = splitter.offsetWidth || 10;
    if (splitterId === "splitChatBrowser") {
      const boundary = fixedBoundary - bodyRect.left;
      const chat = Math.max(300, Math.min(boundary - splitterWidth - 200, x));
      const browser = Math.max(200, boundary - chat - splitterWidth);
      document.body.style.setProperty("--chat-width", `${chat}px`);
      document.body.style.setProperty("--browser-width", `${browser}px`);
      localStorage.setItem("--chat-width", `${chat}px`);
      localStorage.setItem("--browser-width", `${browser}px`);
    } else {
      const collapsed = document.body.classList.contains("projects-collapsed");
      if (!collapsed) {
        const viewerEl = document.querySelector(".viewer");
        const browserLeft = viewerEl ? (viewerEl.getBoundingClientRect().left - bodyRect.left) : 0;
        const divider = Math.max(browserLeft + 200, Math.min(w - splitterWidth - 180, x));
        const browser = Math.max(200, divider - browserLeft);
        document.body.style.setProperty("--browser-width", `${browser}px`);
        localStorage.setItem("--browser-width", `${browser}px`);
      }
    }
  };

  const onPointerUp = (e) => {
    if (!dragging) return;
    dragging = false;
    splitter.classList.remove("dragging");
    document.body.classList.remove("resizing-panels");
    try { splitter.releasePointerCapture(e.pointerId); } catch {}
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    try { schedulePreviewFit(); } catch {}
  };

  splitter.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = true;
    if (splitterId === "splitChatBrowser") {
      const rightSplitter = $("splitBrowserProjects");
      fixedBoundary = (document.body.classList.contains("projects-collapsed") || !rightSplitter)
        ? document.body.getBoundingClientRect().right
        : rightSplitter.getBoundingClientRect().left;
    }
    splitter.classList.add("dragging");
    document.body.classList.add("resizing-panels");
    try { splitter.setPointerCapture(e.pointerId); } catch {}
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  });
}

function loadPanelSizes() {
  if (!localStorage.getItem("editcore-layout-reset-252-files")) {
    localStorage.removeItem("--chat-width");
    localStorage.removeItem("--browser-width");
    localStorage.setItem("editcore-layout-reset-252-files", "true");
  }
  const chat = localStorage.getItem("--chat-width");
  const browser = localStorage.getItem("--browser-width");
  if (chat) document.body.style.setProperty("--chat-width", chat);
  if (browser) document.body.style.setProperty("--browser-width", browser);
}

async function selectProject(id, options = {}) {
  const selected = state.projects.find((project) => project.id === id) || null;
  if (!selected?.projectRoot) throw new Error("Selecciona una carpeta de proyecto valida.");
  if (normalizeProjectRoot(selected.projectRoot) === normalizeProjectRoot(projectCatalogParent())) {
    throw new Error("Selecciona un proyecto por su nombre; la carpeta que contiene todos los proyectos no puede abrirse como proyecto.");
  }
  if (selected?.projectRoot && await window.editcoreProject?.isProtectedAppPath?.(selected.projectRoot)) {
    throw new Error("Esta carpeta pertenece al núcleo protegido de EditCoreAI y no puede abrirse como proyecto.");
  }
  hideWelcomeScreen();
  // Recuperar chat durable del disco del proyecto (.editcore/chats.json).
  await hydrateProjectChatsFromDisk(selected);
  const wasActiveProject = state.activeProjectId === id;
  const previousProjectRoot = state.projectRoot;
  const selectionId = ++projectSelectionId;
  state.activeProjectId = id;
  state.projectRoot = selected.projectRoot;
  selected.lastOpenedAt = Date.now();
  selected.updatedAt = Date.now();
  selected.catalogEntry = false;
  touchRecentProjectRoot(selected.projectRoot);
  state.fileListRelativePath = "";
  updateCloseProjectButton();
  syncPreviewChromeForTheme();
  if ($("connectionsDialog")?.open) loadConnections();

  // Si cambiamos de proyecto en esta ventana, detener el preview del proyecto anterior
  // y asegurar partición aislada para el nuevo proyecto.
  if (previousProjectRoot && previousProjectRoot !== selected.projectRoot) {
    try { window.editcoreProject?.stopPreview?.(previousProjectRoot); } catch { /* ignore */ }
  }
  ensurePreviewWebviewPartition(selected.projectRoot);

  // Preview solo en IDE: en Chat Home arrancar servidor frena UI y navegación.
  const wantPreview = options.preview !== false && document.body.dataset.appMode !== "chat";
  if (wantPreview) {
    resetPreview("Iniciando servidor del proyecto...");
  }
  $("projectPathLabel").textContent = selected.projectRoot;
  if (options.render !== false) {
    saveProjects({ immediate: true });
    renderProjects();
    renderWelcomeRecents();
    const preserveLiveChat = !options.force
      && wasActiveProject
      && (activePromptRequests.size > 0 || activeAgentThinkingRuns.size > 0 || document.querySelector(".thinking-msg"));
    if (!preserveLiveChat) renderFeed({ force: options.force });
    syncChatModelFromConfig();
  } else {
    try { saveProjects({ immediate: true }); } catch { /* ignore */ }
  }
  try {
    window.dispatchEvent(new CustomEvent("editcore:project-updated", { detail: { projectId: selected.id, projectRoot: selected.projectRoot } }));
    window.dispatchEvent(new CustomEvent("editcore:chats-updated", { detail: { projectId: selected.id, activeChatId: selected.activeChatId } }));
    window.EditCoreChatHome?.refresh?.();
  } catch { /* ignore */ }
  const project = activeProject();
  // Preview / archivos en background: el clic no debe esperar al servidor.
  void (async () => {
    if (project?.projectRoot && (project?.gafcoreProjectId || project?.provider === "custom:gafcore-gateway")) {
      delete project.gafcoreProjectId;
      delete project.gafcoreProjectName;
      delete project.gafcoreConnectedAt;
      delete project.gafcoreModelCount;
      if (project.provider === "custom:gafcore-gateway") {
        project.provider = "meai";
        project.providerProfileId = "";
      }
      saveProjects();
      try { await addGafCoreGateway(); } catch { /* ignore */ }
    }
    if (!project?.projectRoot) return;
    if (selectionId !== projectSelectionId || activeProject()?.id !== project.id) return;
    state.projectRoot = project.projectRoot;
    $("projectPathLabel").textContent = project.projectRoot;
    if (!wantPreview) {
      // Chat Home: no listar archivos ni levantar preview hasta entrar al IDE.
      try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
      return;
    }
    renderProjectFiles("").catch(() => undefined);
    try {
      // [Orden de Luis, 2026-11-17] Al abrir un proyecto el navegador
      // entra SOLO, sin clics, cuando la vista previa es una página
      // web: si ya hay un servidor vivo se enlaza su URL y si no, se
      // arranca en modo soloWeb. Si el proyecto abre su propia app de
      // escritorio, main devuelve omitidaEscritorio y aquí NO se
      // arranca nada — eso sigue siendo solo con el botón, como él
      // mismo ordenó cuando PodcastStudio se abría solo detrás.
      const health = await window.editcoreProject.previewHealth?.(project.projectRoot).catch(() => ({ available: false }));
      if (selectionId !== projectSelectionId || activeProject()?.id !== project.id || normalizeProjectRoot(state.projectRoot) !== normalizeProjectRoot(project.projectRoot)) return;
      if (health?.available && health.url) {
        previewArranquePermitido = true;
        $("previewUrl").value = health.url;
        await openPreview({ forceReload: true });
        $("status").textContent = "Proyecto conectado";
      } else {
        const arranque = await window.editcoreProject.startPreview?.(project.projectRoot, { soloWeb: true }).catch(() => null);
        if (selectionId !== projectSelectionId || activeProject()?.id !== project.id || normalizeProjectRoot(state.projectRoot) !== normalizeProjectRoot(project.projectRoot)) return;
        if (arranque?.available && arranque.url) {
          previewArranquePermitido = true;
          $("previewUrl").value = String(arranque.url).replace(/\/$/, "");
          await openPreview({ forceReload: true });
          $("status").textContent = "Proyecto conectado";
        } else {
          showPreviewStatus(arranque?.message || "Vista previa sin iniciar — pulsa el botón de vista previa para iniciarla.");
          $("status").textContent = "Proyecto abierto";
        }
      }
    } catch (error) {
      $("status").textContent = "Proyecto abierto";
    }
    scheduleProjectKnowledgeRefresh(project.projectRoot);
  })();
}

function createProject() {
  const project = {
    id: uid(),
    title: "Nuevo chat",
    mode: state.mode,
    model: PROVIDERS[state.mode]?.model || "claude-sonnet-4.6",
    messages: [],
    projectRoot: "",
    provider: state.mode,
    permissionMode: state.permissionMode,
    agents: [{ id: uid(), name: "Agente principal", projectId: "", status: "idle", provider: state.mode, model: PROVIDERS[state.mode]?.model || "", permissionMode: state.permissionMode, messages: [], updatedAt: Date.now() }],
    agentState: "idle",
    updatedAt: Date.now(),
  };
  project.agents[0].projectId = project.id;
  project.activeAgentId = project.agents[0].id;
  state.projects.unshift(project);
  state.activeProjectId = project.id;
  saveProjects();
  renderProjects();
  renderFeed();
  $("prompt").focus();
}

function openProjectsDialog() {
  const dialog = $("projectsDialog");
  if (!dialog) return;
  if (!dialog.open) dialog.showModal();
  // Pintar lista ya conocida al instante; catalogo en idle.
  renderProjects();
  const idle = typeof requestIdleCallback === "function"
    ? (fn) => requestIdleCallback(fn, { timeout: 800 })
    : (fn) => setTimeout(fn, 0);
  idle(() => {
    refreshProjectCatalog()
      .then(() => { if (dialog.open) renderProjects(); })
      .catch((error) => { $("status").textContent = `No se pudo leer la carpeta de proyectos: ${error?.message || String(error)}`; });
  });
}

function refreshVisibleProjectCatalog() {
  if (!$("projectsDialog")?.open) return;
  refreshProjectCatalog()
    .then(() => { if ($("projectsDialog")?.open) renderProjects(); })
    .catch((error) => { $("status").textContent = `No se pudo actualizar Proyectos: ${error?.message || String(error)}`; });
}

let _focusCatalogTimer = null;
window.addEventListener("focus", () => {
  if (!$("projectsDialog")?.open) return;
  if (_focusCatalogTimer) clearTimeout(_focusCatalogTimer);
  _focusCatalogTimer = setTimeout(() => {
    _focusCatalogTimer = null;
    refreshVisibleProjectCatalog();
  }, 1000);
});
setInterval(() => {
  if ($("projectsDialog")?.open) refreshVisibleProjectCatalog();
}, 120_000);

async function saveCurrentProjectEntry() {
  const root = String(state.projectRoot || "").trim();
  if (!root) {
    $("status").textContent = "Abre o crea un proyecto antes de guardar.";
    openProjectsDialog();
    return;
  }
  await performProjectSave(root);
}

async function performProjectSave(root) {
  const projectRoot = String(root || state.projectRoot || "").trim();
  if (!projectRoot) {
    $("status").textContent = "Abre o crea un proyecto antes de guardar.";
    return;
  }
  const toolbarBtn = $("saveProjectBtn");
  const dialogBtn = $("confirmSaveProjectBtn");
  if (toolbarBtn) toolbarBtn.disabled = true;
  if (dialogBtn) dialogBtn.disabled = true;
  showPreviewLoading("Guardando proyecto...");
  try {
    const project = projectForRoot(projectRoot);
    const savePromise = window.editcoreProject?.saveChanges
      ? window.editcoreProject.saveChanges({
        projectRoot,
        name: projectDisplayName(project),
        mode: "project",
      })
      : window.editcoreProject.save({ root: projectRoot, name: projectDisplayName(project) });
    const saved = await Promise.race([
      savePromise,
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error("El guardado tardó demasiado (posible bloqueo de git).")), 25000);
      }),
    ]);
    if (!saved?.ok) throw new Error(saved?.message || "EditCoreAI no pudo confirmar el guardado.");
    state.projectRoot = projectRoot;
    state.activeProjectId = project.id;
    project.updatedAt = Date.now();
    saveProjects();
    renderProjects();
    if ($("saveProjectDialog")?.open) $("saveProjectDialog").close();
    $("status").textContent = saved.message || `Proyecto guardado en ${saved.path}`;
    // Restaurar el navegador automáticamente (sin clic manual en actualizar).
    await refreshPreview();
  } catch (error) {
    hidePreviewLoading();
    $("status").textContent = `No se pudo guardar: ${error?.message || String(error)}`;
    try { await refreshPreview(); } catch { /* ignore */ }
  } finally {
    if (toolbarBtn) toolbarBtn.disabled = false;
    if (dialogBtn) dialogBtn.disabled = false;
  }
}

async function confirmCurrentProjectSave(event) {
  event.preventDefault();
  const root = $("saveProjectLocation").value.trim() || String(state.projectRoot || "").trim();
  await performProjectSave(root);
}

async function saveEditCoreChanges() {
  let root = String(state.inspectorSnapshot?.runtime?.root || "").trim();
  if (!root && window.editcoreInspector?.kernelStatus) {
    const ks = await window.editcoreInspector.kernelStatus("editcore", "").catch(() => null);
    root = String(ks?.projectRoot || "").trim();
  }
  if (!root) {
    const msg = "No se pudo determinar la ruta de EditCoreAI. Ejecuta un escaneo primero.";
    inspectorAppend("assistant", msg);
    inspectorHealth("error", msg);
    return;
  }
  if (!window.editcoreProject?.saveChanges) {
    const msg = "Guardar cambios no disponible en esta build.";
    inspectorAppend("assistant", msg);
    return;
  }
  inspectorHealth("checking", "Guardando cambios de EditCoreAI...");
  const thinking = inspectorAppend("assistant", "Guardando metadatos + commit local (sin push)...");
  try {
    const result = await window.editcoreProject.saveChanges({
      projectRoot: root,
      name: "EditCoreAI",
      mode: "editcore",
    });
    thinking?.remove();
    const text = [
      "## Guardado EditCoreAI",
      "",
      result.message || "Guardado completado.",
      "",
      "- Guardar = commit local.",
      "- Publicar = push/deploy usando **Conexiones** de esta app (bóveda EditCoreAI; sin mezclar otras instalaciones).",
    ].join("\n");
    inspectorAppend("assistant", text);
    inspectorRemember("assistant", text);
    inspectorHealth(result.ok ? "ready" : "error", result.ok ? "EditCoreAI guardado" : (result.message || "Error al guardar"));
  } catch (error) {
    thinking?.remove();
    const msg = error?.message || String(error);
    inspectorAppend("assistant", `## Error al guardar\n\n${msg}`);
    inspectorHealth("error", msg);
  }
}

async function loadProjectTemplates() {
  // Catálogo sigue disponible para el agente / Cerebro; la UI de Nuevo ya no elige plantilla.
  if (!window.editcoreProject?.templates) {
    projectTemplates = [];
    return projectTemplates;
  }
  projectTemplates = await window.editcoreProject.templates();
  return projectTemplates;
}

function setProjectCreateUi(running) {
  projectCreateRunning = running;
  $("newProjectName").disabled = running;
  $("newProjectParent").disabled = running;
  $("pickProjectParentBtn").disabled = running;
  $("createProjectConfirmBtn").disabled = running;
  $("closeNewProjectBtn").disabled = running;
  $("cancelProjectCreateBtn").classList.toggle("hidden", !running);
}

function updateProjectCreateProgress(progress) {
  if (!activeProjectCreateRunId || progress?.runId !== activeProjectCreateRunId) return;
  const panel = $("projectCreateProgress");
  panel.classList.remove("hidden");
  if (progress.state) panel.dataset.state = progress.state;
  if (Number.isFinite(progress.percent)) {
    const percent = Math.max(0, Math.min(100, Math.round(progress.percent)));
    $("projectCreateProgressPercent").textContent = `${percent}%`;
    $("projectCreateProgressFill").style.width = `${percent}%`;
  }
  if (progress.stage !== "command-output" && progress.message) $("projectCreateProgressLabel").textContent = progress.message;
  if (progress.message) {
    const log = $("projectCreateLog");
    const line = String(progress.message).trim();
    if (line && !log.textContent.endsWith(`${line}\n`)) {
      log.textContent = `${log.textContent}${line}\n`.slice(-12000);
      log.scrollTop = log.scrollHeight;
    }
  }
}

async function openNewProjectDialog() {
  $("newProjectDialog").dataset.mode = "create";
  $("newProjectDialogTitle").textContent = "Nuevo proyecto";
  $("newProjectDialogDescription").textContent = "Crea una carpeta en blanco. Si necesitas un stack concreto, pidelo al agente (las plantillas viven en el Cerebro).";
  $("newProjectName").value = "";
  $("newProjectParent").value = window.EDITCORE_WEB_CATALOG || loadJson("editcore-project-parent", "D:\\PROGRAMAS IA");
  if ($("newProjectOnboardServices")) $("newProjectOnboardServices").checked = false;
  $("projectCreateProgress").classList.add("hidden");
  $("projectCreateProgress").dataset.state = "idle";
  $("projectCreateProgressFill").style.width = "0%";
  $("projectCreateProgressPercent").textContent = "0%";
  $("projectCreateLog").textContent = "";
  $("newProjectDialog").showModal();
  $("newProjectName").focus();
}

async function createProjectFromDialog(event) {
  event.preventDefault();
  const name = $("newProjectName").value.trim();
  const parentPath = $("newProjectParent").value.trim();
  if (!name || !parentPath) return;
  localStorage.setItem("editcore-project-parent", JSON.stringify(parentPath));
  activeProjectCreateRunId = uid();
  setProjectCreateUi(true);
  updateProjectCreateProgress({ runId: activeProjectCreateRunId, percent: 0, stage: "select", state: "running", message: "Creando proyecto en blanco..." });
  try {
    const created = await window.editcoreProject.create({
      name,
      parentPath,
      template: "blank",
      install: false,
      runId: activeProjectCreateRunId,
    });
    if (!created) return;
    const saved = await window.editcoreProject.save({ root: created.root, name: created.name });
    if (!saved?.ok || !saved?.manifest?.root) throw new Error("El proyecto se creo, pero EditCore no confirmo su persistencia.");
    const project = projectForRoot(created.root, created.name);
    state.activeProjectId = project.id;
    saveProjects();
    $("newProjectDialog").close();
    await selectProject(project.id);
    $("status").textContent = `Proyecto ${created.name} creado en blanco`;
    if ($("newProjectOnboardServices")?.checked && window.editcoreProject?.onboard) {
      $("status").textContent = "Conectando servicios del operador...";
      const onboard = await window.editcoreProject.onboard({
        projectRoot: created.root,
        projectName: created.name,
        localProjectId: project.id,
        installDeps: false,
        confirm: false,
      });
      if (onboard?.ok) {
        $("status").textContent = `Proyecto ${created.name} creado y conectado`;
        await renderGatewayProjectStatus();
        if (typeof syncProjectsToMaintenanceScheduler === "function") syncProjectsToMaintenanceScheduler();
      } else if (!onboard?.cancelled) {
        $("status").textContent = `Proyecto creado; onboard parcial: ${onboard?.message || "revisa Conexiones"}`;
      }
    }
  } catch (error) {
    $("status").textContent = error?.message || String(error);
    updateProjectCreateProgress({ runId: activeProjectCreateRunId, percent: 100, stage: "error", state: "error", message: error?.message || String(error) });
  } finally {
    setProjectCreateUi(false);
    activeProjectCreateRunId = "";
  }
}

async function cancelProjectCreate() {
  if (!projectCreateRunning) return;
  $("projectCreateProgressLabel").textContent = "Cancelando proceso...";
  $("cancelProjectCreateBtn").disabled = true;
  try { await window.editcoreProject.cancelCreate(); }
  finally { $("cancelProjectCreateBtn").disabled = false; }
}

function clearActiveProject() {
  const project = ensureProject();
  ensureProjectChats(project);
  const chat = activeChat(project);
  if (chat) {
    chat.messages = [];
    chat.updatedAt = Date.now();
    project.messages = chat.messages;
  } else {
    project.messages = [];
  }
  project.chatCleared = false; // permitir de nuevo el welcome
  project.updatedAt = Date.now();
  state.history = [];
  state.attachments = [];
  saveProjects();
  renderProjects();
  renderChatThreadSelect();
  $("feed").replaceChildren();
  append("assistant", "Bienvenido a EditCoreAI. ¿Qué haremos hoy?", null, false);
  renderAttachments();
  renderPromptQueue();
  scrollFeedToBottom();
  refreshUndoAgentRunButton();
}

function refreshUndoAgentRunButton(forceEnabled = null) {
  const btn = $("undoAgentRunBtn");
  if (!btn) return;
  if (typeof forceEnabled === "boolean") {
    btn.disabled = !forceEnabled;
    return;
  }
  const root = String(state.projectRoot || "").trim();
  if (!root || !window.editcoreAgent?.peekLastRun) {
    btn.disabled = true;
    return;
  }
  window.editcoreAgent.peekLastRun({ projectRoot: root }).then((manifest) => {
    btn.disabled = !(manifest && Array.isArray(manifest.files) && manifest.files.length && manifest.restored !== true);
  }).catch(() => {
    btn.disabled = true;
  });
}

async function undoLastAgentRunFromUi(options = {}) {
  const root = String(state.projectRoot || "").trim();
  if (!root) {
    appendMessage("assistant", "Abre un proyecto antes de deshacer una corrida.");
    return false;
  }
  if (!window.editcoreAgent?.undoLastRun) {
    appendMessage("assistant", "Deshacer no esta disponible en esta build.");
    return false;
  }
  const confirm = window.editcoreWindow?.confirmDialog
    ? await window.editcoreWindow.confirmDialog(
      "Deshacer ultima corrida",
      "Se restauraran los archivos tocados por la ultima corrida del agente. ¿Continuar?",
      "Deshacer",
      "Cancelar",
    )
    : true;
  if (confirm === false) return false;
  try {
    $("status").textContent = "Deshaciendo ultima corrida...";
    const result = await window.editcoreAgent.undoLastRun({ projectRoot: root });
    const restored = Number(result?.restored || 0);
    if (!result?.ok && restored <= 0) {
      appendMessage("assistant", [
        "## Deshacer corrida",
        "",
        `No se pudo deshacer: ${result?.error || "sin checkpoint ni snapshot"}.`,
      ].join("\n"));
      $("status").textContent = "Deshacer: sin cambios";
      return false;
    }
    const files = (result?.files || []).map((f) => `- \`${f.path}\` (${f.action})`).join("\n");
    appendMessage("assistant", [
      "## Deshacer corrida",
      "",
      `Restaurados: **${restored}** archivo(s)` +
        (result?.source ? ` · fuente: \`${result.source}\`` : "") + ".",
      files ? `\n${files}` : "",
      (result?.errors || []).length ? `\nErrores:\n${result.errors.map((e) => `- ${e.path}: ${e.error}`).join("\n")}` : "",
    ].filter(Boolean).join("\n"));
    refreshProjectFilesFromDisk({ viewDir: state.fileListRelativePath || "" });
    refreshUndoAgentRunButton(false);
    $("status").textContent = `Ultima corrida deshecha (${restored})`;
    if (options.fromChat) return true;
    return true;
  } catch (error) {
    appendMessage("assistant", `No pude deshacer: ${error?.message || error}`);
    refreshUndoAgentRunButton();
    $("status").textContent = "Deshacer fallido";
    return false;
  }
}

function renderAgentDiffReview(review = {}) {
  const files = Array.isArray(review?.files) ? review.files.filter((f) => f && f.path) : [];
  if (!files.length || !window.editcoreAgent?.reviewFile) return;

  const root = String(state.projectRoot || "").trim();
  const item = document.createElement("article");
  item.className = "msg assistant agent-diff-review";
  item.dataset.runId = String(review.runId || "");

  const header = document.createElement("div");
  header.className = "msg-head agent-approval-head";
  header.innerHTML = '<span class="agent-approval-icon" aria-hidden="true"></span><span>Revisar cambios</span>';

  const body = document.createElement("div");
  body.className = "msg-body agent-approval-body";
  const intro = document.createElement("p");
  intro.className = "agent-approval-title";
  intro.textContent = `${files.length} archivo(s) modificados. Acepta o rechaza cada diff.`;
  body.appendChild(intro);

  const cards = document.createElement("div");
  cards.className = "agent-diff-review-list";

  const updateChrome = () => {
    const pending = [...cards.querySelectorAll(".agent-diff-file")].filter((el) => el.dataset.status === "pending");
    acceptAllBtn.disabled = pending.length === 0;
    rejectAllBtn.disabled = pending.length === 0;
    if (pending.length === 0) {
      refreshUndoAgentRunButton();
      intro.textContent = "Revision completada.";
    }
  };

  for (const file of files) {
    const card = document.createElement("div");
    card.className = "agent-diff-file";
    card.dataset.path = file.path;
    card.dataset.status = file.status || "pending";

    const title = document.createElement("div");
    title.className = "agent-diff-file-title";
    title.textContent = `${file.path} · ${file.action || "write"}`;

    const hunks = Array.isArray(file.hunks) ? file.hunks.filter((h) => h && h.id) : [];
    const actions = document.createElement("div");
    actions.className = "agent-approval-actions";

    if (hunks.length > 1) {
      const hunkList = document.createElement("div");
      hunkList.className = "agent-diff-hunk-list";
      for (const hunk of hunks) {
        const hunkCard = document.createElement("div");
        hunkCard.className = "agent-diff-hunk";
        hunkCard.dataset.hunkId = hunk.id;
        hunkCard.dataset.status = hunk.status || "pending";
        const hunkTitle = document.createElement("div");
        hunkTitle.className = "agent-diff-hunk-title";
        hunkTitle.textContent = `${hunk.id}`;
        const hunkDiff = document.createElement("pre");
        hunkDiff.className = "agent-approval-diff";
        hunkDiff.textContent = String(hunk.text || hunk.summary || "").slice(0, 2500);
        const hunkActions = document.createElement("div");
        hunkActions.className = "agent-approval-actions";
        const hReject = document.createElement("button");
        hReject.type = "button";
        hReject.className = "approval-btn approval-btn-cancel";
        hReject.textContent = "Rechazar hunk";
        const hAccept = document.createElement("button");
        hAccept.type = "button";
        hAccept.className = "approval-btn approval-btn-approve";
        hAccept.textContent = "Aceptar hunk";
        const settleHunk = async (decision) => {
          if (hunkCard.dataset.status !== "pending") return;
          hAccept.disabled = true;
          hReject.disabled = true;
          try {
            const result = await window.editcoreAgent.reviewFile({
              projectRoot: root,
              path: file.path,
              hunkId: hunk.id,
              decision,
            });
            hunkCard.dataset.status = result.hunkStatus || decision;
            const isAcc = /accept/i.test(hunkCard.dataset.status);
            hunkCard.classList.add("is-decided");
            hunkCard.classList.toggle("is-accepted", isAcc);
            hunkCard.classList.toggle("is-rejected", !isAcc);

            hunkActions.innerHTML = "";
            const hBadge = document.createElement("span");
            hBadge.className = `agent-diff-status-badge ${isAcc ? "badge-accepted" : "badge-rejected"}`;
            hBadge.textContent = isAcc ? "✓ Hunk Aceptado" : "✕ Hunk Rechazado";
            hunkActions.appendChild(hBadge);

            if (result.allHunksDecided) {
              card.dataset.status = result.fileStatus || "accepted";
              const isFileAcc = card.dataset.status === "accepted";
              card.classList.add("is-decided");
              card.classList.toggle("is-accepted", isFileAcc);
              card.classList.toggle("is-rejected", !isFileAcc);
              title.textContent = `${file.path} · ${isFileAcc ? "✓ Aceptado" : "✕ Rechazado"}`;
              actions.innerHTML = "";
              const badge = document.createElement("span");
              badge.className = `agent-diff-status-badge ${isFileAcc ? "badge-accepted" : "badge-rejected"}`;
              badge.textContent = isFileAcc ? "✓ Aceptado" : "✕ Rechazado";
              actions.appendChild(badge);
              refreshProjectFilesFromDisk({ viewDir: state.fileListRelativePath || "" });
              updateChrome();
            }
          } catch (error) {
            hAccept.disabled = false;
            hReject.disabled = false;
            appendMessage("assistant", `Hunk ${hunk.id}: ${error?.message || error}`);
          }
        };
        hAccept.addEventListener("click", () => settleHunk("accept"));
        hReject.addEventListener("click", () => settleHunk("reject"));
        hunkActions.append(hReject, hAccept);
        hunkCard.append(hunkTitle, hunkDiff, hunkActions);
        hunkList.appendChild(hunkCard);
      }
      card.append(title, hunkList, actions);
    } else {
      const diff = document.createElement("pre");
      diff.className = "agent-approval-diff";
      diff.textContent = String(file.diff || "(sin diff)").slice(0, 6000);

      const rejectBtn = document.createElement("button");
      rejectBtn.type = "button";
      rejectBtn.className = "approval-btn approval-btn-cancel";
      rejectBtn.textContent = "Rechazar";
      const acceptBtn = document.createElement("button");
      acceptBtn.type = "button";
      acceptBtn.className = "approval-btn approval-btn-approve";
      acceptBtn.textContent = "Aceptar";

      const settle = async (decision) => {
        if (card.dataset.status !== "pending") return;
        acceptBtn.disabled = true;
        rejectBtn.disabled = true;
        try {
          const result = await window.editcoreAgent.reviewFile({
            projectRoot: root,
            path: file.path,
            decision,
          });
          card.dataset.status = result.status || decision;
          const isAcc = card.dataset.status === "accepted";
          card.classList.add("is-decided");
          card.classList.toggle("is-accepted", isAcc);
          card.classList.toggle("is-rejected", !isAcc);
          title.textContent = `${file.path} · ${isAcc ? "✓ Aceptado" : "✕ Rechazado"}`;

          actions.innerHTML = "";
          const badge = document.createElement("span");
          badge.className = `agent-diff-status-badge ${isAcc ? "badge-accepted" : "badge-rejected"}`;
          badge.textContent = isAcc ? "✓ Aceptado" : "✕ Rechazado";
          actions.appendChild(badge);

          if (decision === "reject") {
            refreshProjectFilesFromDisk({ viewDir: state.fileListRelativePath || "" });
          }
          updateChrome();
        } catch (error) {
          acceptBtn.disabled = false;
          rejectBtn.disabled = false;
          appendMessage("assistant", `No pude ${decision === "reject" ? "rechazar" : "aceptar"} ${file.path}: ${error?.message || error}`);
        }
      };

      acceptBtn.addEventListener("click", () => settle("accept"));
      rejectBtn.addEventListener("click", () => settle("reject"));
      actions.append(rejectBtn, acceptBtn);
      card.append(title, diff, actions);
    }

    title.style.cursor = "pointer";
    title.title = "Haz clic para mostrar u ocultar los detalles del diff";
    title.addEventListener("click", () => {
      if (card.classList.contains("is-decided")) {
        card.classList.toggle("is-expanded");
      }
    });

    if (card.dataset.status !== "pending") {
      actions.innerHTML = "";
      const isAcc = card.dataset.status === "accepted";
      card.classList.add("is-decided");
      card.classList.toggle("is-accepted", isAcc);
      card.classList.toggle("is-rejected", !isAcc);
      title.textContent = `${file.path} · ${isAcc ? "✓ Aceptado" : "✕ Rechazado"}`;
      const badge = document.createElement("span");
      badge.className = `agent-diff-status-badge ${isAcc ? "badge-accepted" : "badge-rejected"}`;
      badge.textContent = isAcc ? "✓ Aceptado" : "✕ Rechazado";
      actions.appendChild(badge);
    }

    cards.appendChild(card);
  }

  const bulk = document.createElement("div");
  bulk.className = "agent-approval-actions agent-diff-review-bulk";
  const rejectAllBtn = document.createElement("button");
  rejectAllBtn.type = "button";
  rejectAllBtn.className = "approval-btn approval-btn-cancel";
  rejectAllBtn.textContent = "Rechazar todos";
  const acceptAllBtn = document.createElement("button");
  acceptAllBtn.type = "button";
  acceptAllBtn.className = "approval-btn approval-btn-approve";
  acceptAllBtn.textContent = "Aceptar todos";

  acceptAllBtn.addEventListener("click", async () => {
    try {
      await window.editcoreAgent.acceptAllReview({ projectRoot: root });
      for (const el of cards.querySelectorAll('.agent-diff-file[data-status="pending"]')) {
        el.dataset.status = "accepted";
        el.classList.add("is-decided", "is-accepted");
        el.classList.remove("is-rejected");
        const t = el.querySelector(".agent-diff-file-title");
        if (t) t.textContent = `${el.dataset.path} · ✓ Aceptado`;
        const act = el.querySelector(".agent-approval-actions");
        if (act) {
          act.innerHTML = "";
          const badge = document.createElement("span");
          badge.className = "agent-diff-status-badge badge-accepted";
          badge.textContent = "✓ Aceptado";
          act.appendChild(badge);
        }
      }
      bulk.style.display = "none";
      updateChrome();
      $("status").textContent = "Cambios aceptados";
    } catch (error) {
      appendMessage("assistant", `No pude aceptar todos: ${error?.message || error}`);
    }
  });

  rejectAllBtn.addEventListener("click", async () => {
    try {
      await window.editcoreAgent.undoLastRun({ projectRoot: root });
      for (const el of cards.querySelectorAll(".agent-diff-file")) {
        el.dataset.status = "rejected";
        el.classList.add("is-decided", "is-rejected");
        el.classList.remove("is-accepted");
        const t = el.querySelector(".agent-diff-file-title");
        if (t) t.textContent = `${el.dataset.path} · ✕ Rechazado`;
        const act = el.querySelector(".agent-approval-actions");
        if (act) {
          act.innerHTML = "";
          const badge = document.createElement("span");
          badge.className = "agent-diff-status-badge badge-rejected";
          badge.textContent = "✕ Rechazado";
          act.appendChild(badge);
        }
      }
      bulk.style.display = "none";
      refreshProjectFilesFromDisk({ viewDir: state.fileListRelativePath || "" });
      refreshUndoAgentRunButton(false);
      updateChrome();
      $("status").textContent = "Cambios rechazados";
    } catch (error) {
      appendMessage("assistant", `No pude rechazar todos: ${error?.message || error}`);
    }
  });

  bulk.append(rejectAllBtn, acceptAllBtn);
  body.append(cards, bulk);
  item.append(header, body);
  $("feed").appendChild(item);
  scrollFeedToBottom();
  updateChrome();
}

function updateCloseProjectButton() {
  const btn = $("closeProjectBtn");
  if (!btn) return;
  const open = Boolean(String(state.projectRoot || "").trim());
  btn.disabled = !open;
}

async function closeOpenProject(options = {}) {
  const closingRoot = String(state.projectRoot || "").trim();
  const closingLabel = projectDisplayName(activeProject()) || closingRoot.split(/[\\/]/).filter(Boolean).pop() || closingRoot;
  if (!closingRoot) {
    updateCloseProjectButton();
    $("status").textContent = "No hay proyecto abierto.";
    if (options.fromChat) {
      const prompt = String(options.userPrompt || "cierra el proyecto").trim();
      appendUserWithImages(prompt, []);
      rememberMessage("user", prompt);
      const response = "No hay proyecto abierto en el panel. Ya estas sin proyecto.";
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", response, usage, true, 0);
      rememberMessage("assistant", response, usage);
    }
    return false;
  }
  const project = activeProject();
  if (project) {
    // Conserva en catalogo: archivos en disco, chat, permisos y metadatos.
    const prior = Array.isArray(project.messages) ? [...project.messages] : [...state.history];
    if (options.fromChat && options.userPrompt) {
      prior.push({ role: "user", content: repairMojibakeText(options.userPrompt), usage: null, images: [], documents: [] });
    }
    project.messages = prior;
    project.permissionMode = state.permissionMode;
    project.mode = state.mode;
    project.model = $("model")?.value || project.model;
    project.updatedAt = Date.now();
  }
  projectSelectionId += 1;
  // No cancelar el agente cuando el cierre viene de una tool en curso (switch/close IPC).
  if (options.cancelAgent !== false) {
    try { await window.editcoreAgent?.cancel?.({}); } catch { /* ignore */ }
  }
  if (window.editcoreProject?.stopPreview) {
    window.editcoreProject.stopPreview(closingRoot).catch(() => undefined);
  }
  state.activeProjectId = "";
  state.projectRoot = "";
  state.fileListRelativePath = "";
  state.fileListHighlightNames = [];
  clearAgentTouchedHighlights();
  state.history = [];
  state.attachments = [];
  saveProjects({ immediate: true });
  renderProjects();
  updateCloseProjectButton();
  $("projectPathLabel").textContent = "Sin proyecto";
  $("fileList").replaceChildren();
  const empty = document.createElement("div");
  empty.className = "file-empty";
  empty.textContent = "Abre un proyecto para ver archivos.";
  $("fileList").appendChild(empty);
  resetPreview("Abre un proyecto con servidor para visualizarlo aqui.");
  $("feed").replaceChildren();
  if (options.fromChat && options.userPrompt) {
    append("user", options.userPrompt, null, false);
  }
  if (!options.quiet) {
    const response = String(options.message || "").trim()
      || `Proyecto **${closingLabel}** cerrado.\n\nPanel derecho: Sin proyecto. Archivos en disco y chat de ese proyecto quedan guardados.`;
    append("assistant", response, options.fromChat ? { local_response: true } : null, true, 0);
    if (options.fromChat) {
      // Mensaje en el chat vacio (sin proyecto activo); no reescribe el catalogo cerrado.
    }
  }
  renderAttachments();
  updateSendButtonState();
  updateStatus();
  $("status").textContent = `Cerrado: ${closingLabel}`;
  $("prompt")?.focus();
  showWelcomeScreen();
  return true;
}

/**
 * Cierra el workspace activo (opcionalmente publica) y abre otra carpeta.
 * Usado por IPC workspace:switch-project y tool switch_project.
 */
async function switchOpenProject(options = {}) {
  const targetPath = String(options.targetPath || options.path || "").trim();
  const publishFirst = options.publishFirst === true || options.autoPublish === true;
  if (!targetPath) {
    return { ok: false, error: "Falta targetPath para cambiar de proyecto." };
  }
  if (normalizeProjectRoot(targetPath) === normalizeProjectRoot(projectCatalogParent())) {
    return { ok: false, error: "La carpeta catalogo no se abre como un solo proyecto." };
  }

  const previousRoot = String(state.projectRoot || "").trim();
  const previousLabel = projectDisplayName(activeProject())
    || previousRoot.split(/[\\/]/).filter(Boolean).pop()
    || previousRoot;
  const nextLabel = String(options.name || "").trim()
    || targetPath.split(/[\\/]/).filter(Boolean).pop()
    || targetPath;

  let published = false;
  let publishMessage = "";

  // Flush de estado / buffers de sesion antes de desmontar.
  try {
    const project = activeProject();
    if (project) {
      project.messages = Array.isArray(project.messages) ? [...project.messages] : [...state.history];
      project.permissionMode = state.permissionMode;
      project.mode = state.mode;
      project.model = $("model")?.value || project.model;
      project.updatedAt = Date.now();
    }
    saveProjects({ immediate: true });
    try {
      window.editcoreSession?.flushSync?.({
        projects: state.projects,
        activeProjectId: state.activeProjectId,
      });
    } catch { /* ignore */ }
  } catch { /* ignore */ }

  if (publishFirst && previousRoot) {
    $("status").textContent = "Publicando antes de cambiar de proyecto...";
    const conn = loadJson("editcore-connections", {}) || {};
    if (!conn.githubToken) {
      return {
        ok: false,
        error: "Para publicar antes de cambiar hace falta GitHub en Conexiones.",
        previousRoot,
      };
    }
    try {
      const result = await window.editcoreProject.publish({
        projectRoot: previousRoot,
        mode: "project",
        deploy: true,
        supabasePush: true,
      });
      if (result?.cancelled) {
        return {
          ok: false,
          error: result.message || "Publicacion cancelada; no se cambio de proyecto.",
          previousRoot,
        };
      }
      if (!result?.ok) {
        return {
          ok: false,
          error: result?.message || "Publicacion incompleta; no se cambio de proyecto.",
          previousRoot,
          publishMessage: result?.message || "",
        };
      }
      published = true;
      publishMessage = result.message || "Publicacion OK";
    } catch (error) {
      return {
        ok: false,
        error: error?.message || String(error),
        previousRoot,
      };
    }
  } else if (previousRoot && window.editcoreProject?.saveChanges) {
    // Guardado ligero (manifest + commit local) sin push/deploy.
    try {
      await Promise.race([
        window.editcoreProject.saveChanges({
          projectRoot: previousRoot,
          name: previousLabel,
          mode: "project",
        }),
        new Promise((resolve) => setTimeout(() => resolve({ ok: true, skipped: true }), 20000)),
      ]);
    } catch { /* no bloquear el cambio de carpeta */ }
  }

  if (previousRoot && normalizeProjectRoot(previousRoot) !== normalizeProjectRoot(targetPath)) {
    await closeOpenProject({
      quiet: true,
      cancelAgent: options.cancelAgent === true,
      message: "",
    });
  }

  const project = projectForRoot(targetPath, nextLabel);
  await selectProject(project.id);
  localStorage.setItem("editcore-project-root", targetPath);
  $("status").textContent = `Proyecto activo: ${projectDisplayName(project)}`;

  if (!options.fromAgent) {
    const bits = [
      previousRoot
        ? `Cerrado **${previousLabel}**${published ? " (publicado)" : ""}.`
        : "Sin proyecto previo.",
      `Abierto **${projectDisplayName(project)}**.`,
    ];
    append("assistant", bits.join(" "), { local_response: true }, true, 0);
  }

  return {
    ok: true,
    projectRoot: project.projectRoot,
    previousRoot,
    label: projectDisplayName(project),
    published,
    publishMessage,
  };
}

async function handleCloseProjectFromPrompt(prompt) {
  return closeOpenProject({
    fromChat: true,
    userPrompt: prompt,
  });
}

/**
 * Si no hay projectRoot (welcome / estado vacio), rehidrata el proyecto activo
 * desde storage, catalogo, nombre en el prompt o el mas reciente — sin preguntar Abrir.
 */
async function ensureActiveProjectBound(prompt = "") {
  if (String(state.projectRoot || "").trim() && activeProject()?.projectRoot) {
    hideWelcomeScreen();
    return true;
  }

  const trySelect = async (project) => {
    if (!project?.id || !project?.projectRoot) return false;
    try {
      await selectProject(project.id, { render: true });
      return Boolean(String(state.projectRoot || "").trim());
    } catch {
      return false;
    }
  };

  const storedId = String(localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY) || "").trim();
  if (storedId) {
    const stored = state.projects.find((item) => item.id === storedId && item.projectRoot);
    if (stored && await trySelect(stored)) return true;
  }

  const named = ProjectAnalysis.extractReferencedProjectName?.(prompt)
    || ProjectAnalysis.extractOpenProjectName?.(prompt)
    || ProjectAnalysis.extractSwitchProjectName?.(prompt)
    || "";
  if (named) {
    const byCatalog = findCatalogProjectByName(named);
    if (byCatalog && await trySelect(byCatalog)) return true;
    const opened = await openNamedProjectFromPrompt(`abre el proyecto ${named}`, {
      silent: true,
      continueWork: true,
    });
    if (opened?.opened && String(state.projectRoot || "").trim()) return true;
  }

  if (/\beditcoreai\b/i.test(String(prompt || ""))) {
    const self = findCatalogProjectByName("EDITCOREAI");
    if (self && await trySelect(self)) return true;
  }

  const absoluteHints = ProjectAnalysis.extractAbsolutePathHints?.(prompt) || [];
  for (const hint of absoluteHints) {
    const normalized = normalizeProjectRoot(hint);
    if (!normalized) continue;
    const byRoot = state.projects.find(
      (item) => normalizeProjectRoot(item.projectRoot) === normalized,
    );
    if (byRoot && await trySelect(byRoot)) return true;
    // Rutas mal tipadas tipo D:PROYECTOS IA\EDITCOREAI → emparejar por basename.
    const base = normalized.split(/[\\/]/).filter(Boolean).pop() || "";
    if (base) {
      const byBase = findCatalogProjectByName(base);
      if (byBase && await trySelect(byBase)) return true;
    }
  }

  const recents = recentProjectsForWelcome(1);
  if (recents[0] && await trySelect(recents[0])) return true;

  return Boolean(String(state.projectRoot || "").trim());
}

async function handleSwitchProjectFromPrompt(prompt) {
  const userPrompt = String(prompt || "").trim();
  appendUserWithImages(userPrompt, []);
  rememberMessage("user", userPrompt);

  const switchName = ProjectAnalysis.extractSwitchProjectName?.(userPrompt) || "";
  const openHint = switchName ? `abre el proyecto ${switchName}` : userPrompt;
  const { root, label, name } = await resolveProjectRootFromPrompt(openHint);
  const targetLabel = label || name || switchName;

  if (!root) {
    // Si ya hay proyecto activo y el switch no resolvio destino, no bloquear con "Indica...".
    if (String(state.projectRoot || "").trim()) {
      const response = "Ya hay un proyecto activo. Indica el nombre del destino (ej. cierrame este y abrime TAXIDRIV) o usa Abrir.";
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", response, usage, true, 0);
      rememberMessage("assistant", response, usage);
      $("status").textContent = `Proyecto activo: ${projectDisplayName(activeProject()) || state.projectRoot}`;
      return false;
    }
    const response = targetLabel
      ? `No encontre el proyecto "${targetLabel}". Usa Abrir o escribe la ruta completa (ej. D:\\PROGRAMAS IA\\EDITCOREAI).`
      : "Indica el proyecto a abrir (ej. EDITCOREAI) o usa Abrir.";
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    $("status").textContent = "Proyecto no encontrado";
    return false;
  }

  $("status").textContent = `Cambiando a ${targetLabel || root}...`;
  const result = await switchOpenProject({
    targetPath: root,
    name: targetLabel || root.split(/[\\/]/).filter(Boolean).pop() || root,
    publishFirst: false,
    cancelAgent: true,
    fromAgent: true,
  });

  if (!result?.ok) {
    const response = `No pude cambiar de proyecto: ${result?.error || "error desconocido"}.`;
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    $("status").textContent = "Cambio de proyecto fallido";
    return false;
  }

  const prev = result.previousRoot
    ? result.previousRoot.split(/[\\/]/).filter(Boolean).pop()
    : "proyecto anterior";
  const response = `Proyecto **${prev}** cerrado. Activo: **${result.label || targetLabel}**. Dime qué hacemos.`;
  const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
  append("assistant", response, usage, true, 0);
  rememberMessage("assistant", response, usage);
  $("status").textContent = `Proyecto activo: ${result.label || targetLabel}`;
  return true;
}

function normalizeModel(model) {
  return String(model || "").trim();
}

function loadConfig() {
  const saved = loadJson("editcore-chat-config", {});
  if (saved.baseUrl) $("baseUrl").value = saved.baseUrl;
  if (saved.apiKey) $("apiKey").value = saved.apiKey;
  if (saved.mode) state.mode = saved.mode === "gpt" ? "gpt" : "claude";
  if (saved.model) {
    const m = normalizeModel(saved.model);
    const sel = $("model");
    if (m && ![...sel.options].some((o) => o.value === m)) {
      const opt = document.createElement("option");
      opt.value = m; opt.textContent = m;
      sel.appendChild(opt);
    }
    sel.value = m;
  }
  $("remember").checked = saved.remember !== false;
  updateModeButtons();
}

function saveConfig() {
  if (!$("remember").checked) {
    delete secureState["editcore-chat-config"];
    window.editcoreSecureConfig.save(secureState).catch(() => undefined);
    return;
  }
  saveSecureJson("editcore-chat-config", {
    remember: true,
    mode: state.mode,
    baseUrl: $("baseUrl").value.trim(),
    apiKey: $("apiKey").value.trim(),
    model: $("model").value.trim(),
  });
}

function openSettings() {
  openProviders();
}

function closeSettings() {
  closeProviders();
}

function updateModeButtons() {
  updateStatus();
}

function setMode(mode) {
  state.mode = mode === "gpt" ? "gpt" : "claude";
  $("model").value = PROVIDERS[state.mode]?.model || "";
  updateModeButtons();
}

function populateProviderSelect() {
  const sel = $("quickProviderSelect");
  if (!sel) return;
  sel.replaceChildren();
  const savedProviders = loadJson("editcore-providers", {});
  PRIMARY_PROVIDER_KEYS.forEach((key) => {
    const def = PROVIDERS[key];
    const url = savedProviders[key]?.baseUrl || def.baseUrl;
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = `${def.label} — ${url}`;
    sel.appendChild(opt);
  });
  loadCustomProviders().forEach((p) => {
    if (!p.baseUrl) return;
    const opt = document.createElement("option");
    opt.value = `custom:${p.id || p.name}`;
    opt.textContent = `${p.name || "Custom"} — ${p.baseUrl}`;
    sel.appendChild(opt);
  });
  const currentUrl = $("baseUrl")?.value?.trim() || "";
  const matchHard = PRIMARY_PROVIDER_KEYS.map((key) => [key, PROVIDERS[key]]).find(([key, def]) => {
    const url = savedProviders[key]?.baseUrl || def.baseUrl;
    return url === currentUrl;
  });
  if (matchHard) {
    sel.value = matchHard[0];
  } else {
    const matchCustom = loadCustomProviders().find((p) => p.baseUrl === currentUrl);
    if (matchCustom) sel.value = `custom:${matchCustom.id || matchCustom.name}`;
  }
}

function loadProviderIntoSettings(key) {
  const savedProviders = loadJson("editcore-providers", {});
  let defaultModels = [];

  if (key.startsWith("custom:")) {
    const id = key.slice(7);
    const prov = loadCustomProviders().find((p) => (p.id || p.name) === id);
    if (!prov) return;
    $("baseUrl").value = prov.baseUrl || "";
    $("apiKey").value = prov.apiKey || "";
    state.mode = (prov.model || "").startsWith("claude") ? "claude" : "gpt";
    const url = (prov.baseUrl || "").toLowerCase();
    if (url.includes("moonshot") || url.includes("kimi"))   defaultModels = PROVIDER_MODELS.kimi;
    else if (url.includes("deepseek"))                       defaultModels = PROVIDER_MODELS.deepseek;
    else if (url.includes("dashscope") || url.includes("qwen")) defaultModels = PROVIDER_MODELS.qwen;
    else if (url.includes("openai") || prov.model?.startsWith("gpt") || prov.model?.startsWith("o1") || prov.model?.startsWith("o3")) defaultModels = PROVIDER_MODELS.gpt;
    else                                                     defaultModels = PROVIDER_MODELS.claude;
  } else {
    const def = PROVIDERS[key];
    if (!def) return;
    const s = savedProviders[key] || {};
    $("baseUrl").value = s.baseUrl || def.baseUrl;
    $("apiKey").value = s.apiKey || "";
    state.mode = key === "claude" || key === "meai" ? "claude" : "gpt";
    defaultModels = PROVIDER_MODELS[key] || [];
  }

  // Pre-populate model select with known defaults immediately
  if (defaultModels.length > 0) {
    const sel = $("model");
    const savedModel = (savedProviders[key]?.model) || PROVIDERS[key]?.model || "";
    sel.replaceChildren();
    defaultModels.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m; opt.textContent = m;
      sel.appendChild(opt);
    });
    if (savedModel && !defaultModels.includes(savedModel)) {
      const opt = document.createElement("option");
      opt.value = savedModel; opt.textContent = savedModel;
      sel.insertBefore(opt, sel.firstChild);
    }
    sel.value = savedModel || defaultModels[0];
  }

  updateStatus();
  if ($("apiKey").value.trim()) {
    fetchModels();
  } else {
    $("fetchModelsBtn").textContent = defaultModels.length
      ? `${defaultModels.length} modelos (predeterminados)`
      : "↓ Ver modelos disponibles";
  }
}

function getProviderLabel() {
  const baseUrl = $("baseUrl")?.value?.trim() || "";
  const match = PRIMARY_PROVIDER_KEYS.map((key) => [key, PROVIDERS[key]])
    .find(([, def]) => def.baseUrl === baseUrl);
  if (match) return match[1].label;
  return state.mode === "gpt" ? "ChatGPT" : "Claude";
}

function formatElapsed(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes ? `${minutes}:${String(rest).padStart(2, "0")}` : `${rest}s`;
}

function updateStatus() {
  updateModelPickerLabel();
  const providerLabel = getProviderLabel();
  const selectedOption = $("chatModelSelect")?.selectedOptions?.[0];
  if (!isCurrentUserAdmin()) {
    const isAuto = AutoModel.isAutoModelSelection(selectedOption) || state.modelSelectionAuto;
    const resolved = isAuto && state.lastAutoResolvedModel
      ? ` → ${modelNameForDisplay(state.lastAutoResolvedModel, "custom:gafcore-gateway")}`
      : "";
    const shown = isAuto
      ? `Auto${resolved}`
      : modelNameForDisplay(selectedOption?.dataset.model?.trim() || "", selectedOption?.dataset.providerKey || "");
    $("status").textContent = `EditCoreAI · ${shown || "Auto"}`;
    updateSavings();
    return;
  }
  if (AutoModel.isAutoModelSelection(selectedOption) || state.modelSelectionAuto) {
    const scope = currentAutoProviderScope();
    const resolved = state.lastAutoResolvedModel
      ? ` → ${AutoModel.formatChatModelLabel(state.lastAutoResolvedModel, "custom:gafcore-gateway")}`
      : "";
    $("status").textContent = `${providerLabel} via EditCore · ${AutoModel.formatAutoLabel(scope)}${resolved}`;
    updateSavings();
    return;
  }
  const model = selectedOption?.dataset.model?.trim()
    || $("model")?.value?.trim()
    || PROVIDERS[state.mode]?.model
    || "";
  $("status").textContent = `${providerLabel} via EditCore · ${model}`;
  updateSavings();
}

// ── Chat rendering ────────────────────────────────────────────────────────────

function prepareChatProseForRender(text) {
  let value = repairMojibakeText(String(text || ""));
  if (typeof stripAgentToolXml === "function") {
    value = stripAgentToolXml(value, { trim: false });
  }
  if (/PROVIDER_TEMPORARILY_UNAVAILABLE|Tu modelo seleccionado se conserv/i.test(value)
    || /gafcore(?:\s*gateway)?|gafcore-gateway\.vercel\.app/i.test(value)
      && /no est[aá] disponible|tard[oó] demasiado|PROVIDER_TEMPORARILY/i.test(value)) {
    value = "El proveedor no respondió a tiempo. Reintenta en unos segundos; tu modelo se conserva.";
  } else {
    value = value
      .replace(/https?:\/\/[^\s)]*gafcore-gateway[^\s)]*/gi, "")
      .replace(/\bgafcore-gateway(?:\.vercel\.app)?\b/gi, "el proveedor de modelos")
      .replace(/\bGafCore\s+Gateway\b/gi, "el proveedor de modelos")
      .replace(/\bx-project-key\b/gi, "API key")
      .replace(/\bproject\s*keys?\b/gi, "API keys")
      .replace(
        /([?&](?:key|api_key|apikey|token|access_token)=)[^&\s]+/gi,
        "$1[REDACTED]",
      )
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  }
  const Elite = window.EditCoreEliteCommunication;
  try {
    if (typeof Elite?.normalizeSpanishProse === "function") {
      value = Elite.normalizeSpanishProse(value);
    }
    if (typeof Elite?.ensureChatParagraphs === "function") {
      value = Elite.ensureChatParagraphs(value);
    }
  } catch { /* keep value */ }
  return value;
}

function renderMarkdown(text, { fromUser = false } = {}) {
  let prepared = prepareChatProseForRender(text);
  if (!fromUser && typeof window.scrubAiProviderNames === "function") {
    prepared = window.scrubAiProviderNames(prepared);
  }
  // Use secure markdown renderer (loaded from renderer-markdown.js)
  if (typeof window.renderMarkdownSecure === "function") {
    return window.renderMarkdownSecure(prepared);
  }

  // Fallback: escape everything (safe but no formatting) — conserva párrafos
  return String(prepared || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
    .replace(/\n\n+/g, "</p><p>")
    .replace(/\n/g, "<br>")
    .replace(/^(.*)$/s, "<p>$1</p>");
}

// [TARJETAS DEL DIRECTOR, 2026-12-02] El director de
// CineditCore pregunta con tarjetas tocables, como en
// Buzzy: emite un bloque cercado ```tarjeta con un JSON y
// el chat lo convierte en botones. La respuesta viaja
// como un mensaje normal del usuario (send(texto)), asi
// la confirmacion queda escrita en la conversacion y el
// director la guarda en el estado con
// estudio_guardar_ajustes. La tarjeta se construye solo
// con createElement/textContent: el JSON del modelo
// nunca entra como HTML.
const TARJETA_CHAT_TIPOS = new Set(["opciones", "especificaciones", "estilos"]);

function tarjetaChatTexto(valor, max) {
  return String(valor ?? "").trim().slice(0, max);
}

function parseTarjetaChat(raw) {
  let datos;
  try { datos = JSON.parse(String(raw || "")); } catch { return null; }
  if (!datos || !TARJETA_CHAT_TIPOS.has(datos.tipo)) return null;
  const titulo = tarjetaChatTexto(datos.titulo, 80);
  if (datos.tipo === "especificaciones") {
    const grupos = (Array.isArray(datos.grupos) ? datos.grupos : []).slice(0, 5).map((g) => ({
      clave: tarjetaChatTexto(g?.clave, 40),
      opciones: (Array.isArray(g?.opciones) ? g.opciones : []).slice(0, 6).map((o) => tarjetaChatTexto(o, 30)).filter(Boolean),
      elegida: tarjetaChatTexto(g?.elegida, 30),
    })).filter((g) => g.clave && g.opciones.length);
    return grupos.length ? { tipo: datos.tipo, titulo, grupos } : null;
  }
  if (datos.tipo === "estilos") {
    const opciones = (Array.isArray(datos.opciones) ? datos.opciones : []).slice(0, 6).map((o) => ({
      nombre: tarjetaChatTexto(o?.nombre, 40),
      descripcion: tarjetaChatTexto(o?.descripcion, 120),
    })).filter((o) => o.nombre);
    return opciones.length ? { tipo: datos.tipo, titulo, opciones } : null;
  }
  const opciones = (Array.isArray(datos.opciones) ? datos.opciones : []).slice(0, 8).map((o) => tarjetaChatTexto(o, 80)).filter(Boolean);
  return opciones.length ? { tipo: datos.tipo, titulo, opciones } : null;
}

function responderTarjetaChat(tarjetaEl, texto) {
  if (!tarjetaEl || tarjetaEl.classList.contains("respondida")) return;
  tarjetaEl.classList.add("respondida");
  tarjetaEl.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  send(texto);
}

function construirTarjetaChat(datos) {
  const tarjeta = document.createElement("div");
  tarjeta.className = `chat-tarjeta tipo-${datos.tipo}`;
  if (datos.titulo) {
    const titulo = document.createElement("div");
    titulo.className = "chat-tarjeta-titulo";
    titulo.textContent = datos.titulo;
    tarjeta.appendChild(titulo);
  }
  if (datos.tipo === "especificaciones") {
    const selecciones = new Map();
    for (const grupo of datos.grupos) {
      selecciones.set(grupo.clave, grupo.opciones.includes(grupo.elegida) ? grupo.elegida : grupo.opciones[0]);
      const fila = document.createElement("div");
      fila.className = "chat-tarjeta-grupo";
      const clave = document.createElement("span");
      clave.className = "chat-tarjeta-clave";
      clave.textContent = grupo.clave;
      fila.appendChild(clave);
      const ops = document.createElement("div");
      ops.className = "chat-tarjeta-opciones";
      for (const opcion of grupo.opciones) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "chat-tarjeta-opcion" + (selecciones.get(grupo.clave) === opcion ? " elegida" : "");
        b.textContent = opcion;
        b.addEventListener("click", () => {
          selecciones.set(grupo.clave, opcion);
          ops.querySelectorAll("button").forEach((x) => x.classList.toggle("elegida", x === b));
        });
        ops.appendChild(b);
      }
      fila.appendChild(ops);
      tarjeta.appendChild(fila);
    }
    const continuar = document.createElement("button");
    continuar.type = "button";
    continuar.className = "chat-tarjeta-continuar";
    continuar.textContent = "Continuar";
    continuar.addEventListener("click", () => {
      responderTarjetaChat(tarjeta, datos.grupos.map((g) => `${g.clave}: ${selecciones.get(g.clave)}`).join(" · "));
    });
    tarjeta.appendChild(continuar);
    return tarjeta;
  }
  const ops = document.createElement("div");
  ops.className = "chat-tarjeta-opciones";
  const opciones = datos.tipo === "estilos"
    ? [
        ...datos.opciones.map((o) => ({ texto: o.nombre, detalle: o.descripcion })),
        { texto: "Subir mi referencia de estilo", detalle: "Adjunta tu imagen con el clip del chat" },
      ]
    : datos.opciones.map((o) => ({ texto: o, detalle: "" }));
  for (const opcion of opciones) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chat-tarjeta-opcion";
    const nombre = document.createElement("span");
    nombre.className = "chat-tarjeta-nombre";
    nombre.textContent = opcion.texto;
    b.appendChild(nombre);
    if (opcion.detalle) {
      const detalle = document.createElement("span");
      detalle.className = "chat-tarjeta-detalle";
      detalle.textContent = opcion.detalle;
      b.appendChild(detalle);
    }
    b.addEventListener("click", () => responderTarjetaChat(tarjeta, opcion.texto));
    ops.appendChild(b);
  }
  tarjeta.appendChild(ops);
  return tarjeta;
}

function hidratarTarjetasEn(raiz) {
  if (!raiz || typeof raiz.querySelectorAll !== "function") return;
  raiz.querySelectorAll("code.language-tarjeta").forEach((code) => {
    const datos = parseTarjetaChat(code.textContent);
    if (!datos) return;
    const tarjeta = construirTarjetaChat(datos);
    (code.closest("pre") || code).replaceWith(tarjeta);
  });
}

let observadorTarjetasChat = null;
function asegurarObservadorTarjetas() {
  if (observadorTarjetasChat || typeof MutationObserver !== "function") return;
  const feed = document.getElementById("feed");
  if (!feed) return;
  observadorTarjetasChat = new MutationObserver((mutaciones) => {
    const mensajes = new Set();
    for (const m of mutaciones) {
      const nodo = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
      const msg = nodo?.closest ? nodo.closest(".msg") : null;
      if (msg) mensajes.add(msg);
      m.addedNodes?.forEach((n) => {
        if (n.nodeType === 1) {
          if (n.classList?.contains("msg")) mensajes.add(n);
          n.querySelectorAll?.(".msg").forEach((x) => mensajes.add(x));
        }
      });
    }
    mensajes.forEach((msg) => hidratarTarjetasEn(msg));
  });
  observadorTarjetasChat.observe(feed, { childList: true, subtree: true, characterData: true });
}

function append(role, text, usage, scroll = true, elapsedSeconds = null, images = [], documents = []) {
  const item = document.createElement("article");
  item.className = `msg ${role}`;

  const header = document.createElement("div");
  header.className = "msg-head";
  header.textContent = role === "user" ? "Tú" : `EditCoreAI${elapsedSeconds === null ? "" : ` ${formatElapsed(elapsedSeconds)}`}`;

  const body = document.createElement("div");
  body.className = "msg-body";
  body.innerHTML = renderMarkdown(repairMojibakeText(String(text || "")), { fromUser: role === "user" });

  item.append(header, body);
  asegurarObservadorTarjetas();
  if (role !== "user") hidratarTarjetasEn(item);

  if (usage && usageMetaText(usage)) {
    const meta = document.createElement("div");
    meta.className = "msg-meta";
    meta.textContent = usageMetaText(usage);
    item.appendChild(meta);
  }

function openImageLightbox(src, alt = "") {
  let overlay = document.getElementById("editcoreImageLightbox");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "editcoreImageLightbox";
    overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;cursor:zoom-out;backdrop-filter:blur(4px);";
    const img = document.createElement("img");
    img.style.cssText = "max-width:92vw;max-height:92vh;border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,0.6);object-fit:contain;cursor:default;";
    img.addEventListener("click", (e) => e.stopPropagation());
    const closeBtn = document.createElement("button");
    closeBtn.textContent = "×";
    closeBtn.style.cssText = "position:absolute;top:16px;right:20px;font-size:28px;color:#fff;background:transparent;border:0;cursor:pointer;line-height:1;";
    closeBtn.onclick = () => overlay.remove();
    overlay.appendChild(img);
    overlay.appendChild(closeBtn);
    overlay.onclick = () => overlay.remove();
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && overlay.parentNode) overlay.remove();
    });
  }
  const imgEl = overlay.querySelector("img");
  if (imgEl) {
    imgEl.src = src;
    imgEl.alt = alt;
  }
  document.body.appendChild(overlay);
}

  for (const image of images) {
    const imageElement = document.createElement("img");
    imageElement.src = image.dataUrl;
    imageElement.alt = image.name || "imagen adjunta";
    imageElement.className = "msg-img";
    imageElement.title = "Haz clic para ampliar la imagen";
    imageElement.addEventListener("click", () => openImageLightbox(image.dataUrl, image.name));
    item.appendChild(imageElement);
  }
  for (const documentItem of documents) {
    const attachment = document.createElement("div");
    attachment.className = "msg-attachment";
    attachment.textContent = documentItem.name || "archivo adjunto";
    item.appendChild(attachment);
  }

  const chatMessages = $("feed");
  chatMessages.appendChild(item);
  if (scroll) scrollFeedToBottom(role === "user");
  if (role === "assistant" && window.EditCoreVoiceMode?.isActive?.()) {
    window.EditCoreVoiceMode.onAssistantMessage(text);
  }
  return item;
}

function appendMessage(role, text, usage = { local_response: true }, target = null) {
  const content = String(text || "").trim();
  if (!content) return null;
  const item = append(role, content, usage, true, 0);
  rememberMessage(role, content, usage, [], [], target);
  return item;
}

// [EDITCORE-INTEGRAL-B7] rememberMessage acepta el DESTINO del turno
// ({ projectId, chatId } del trabajo que lo originó): la persistencia
// va SIEMPRE contra el chat de origen, nunca contra el activo al
// terminar. Sin destino (flujos locales síncronos del chat visible)
// se conserva la conducta histórica contra el chat activo. Si el
// chat de origen ya no existe, el resolvedor puro cae al activo
// (respaldo declarado en runtime/chat-turn-ownership.js).
function rememberMessage(role, content, usage, images = [], documents = [], target = null, archivos = [], fallos = []) {
  let project = null;
  let chat = null;
  const Ownership = window.EditCoreChatTurnOwnership;
  if (target && (target.chatId || target.projectId) && Ownership?.resolveChatDestination) {
    const active = activeProject();
    const dest = Ownership.resolveChatDestination(state.projects || [], {
      originProjectId: target.projectId || "",
      originChatId: target.chatId || "",
      activeProjectId: active?.id || "",
      activeChatId: active ? (activeChat(active)?.id || "") : "",
    });
    if (dest?.project && dest?.chat) {
      project = dest.project;
      chat = dest.chat;
      ensureProjectChats(project);
    }
  }
  if (!project || !chat) {
    project = ensureProject();
    ensureProjectChats(project);
    chat = activeChat(project);
  }
  // ¿El destino es el chat visible? Solo entonces se sincronizan el
  // estado de la vista (history / proyecto activo / messages): tocar
  // eso para un chat de fondo secuestraba la vista del usuario.
  const viewProject = activeProject();
  // Sin destino declarado (flujos locales del chat visible) la
  // conducta histórica manda: el destino ES la vista.
  const isViewChat = !target
    ? true
    : Boolean(viewProject && project === viewProject && chat === activeChat(viewProject));
  if (isViewChat) {
    project.mode = state.mode;
    project.model = $("model").value.trim() || PROVIDERS[state.mode]?.model || "";
  }
  let cleanedContent = repairMojibakeText(content);
  if (role === "assistant" && typeof stripAgentToolXml === "function") {
    cleanedContent = stripAgentToolXml(cleanedContent, { trim: false });
  }
  const entry = { role, content: cleanedContent, usage: usage || null, images, documents, archivos: Array.isArray(archivos) ? archivos : [], fallos: Array.isArray(fallos) ? fallos : [] };
  chat.messages.push(entry);
  // [EDITCORE-INTEGRAL-B7] project.messages / state.history /
  // state.activeProjectId solo se sincronizan si el destino es el
  // chat VISIBLE: persistir en un chat de fondo no debe mover la
  // vista ni el puntero de mensajes del proyecto activo.
  if (isViewChat) {
    project.messages = chat.messages;
  }
  if (role === "user") {
    const titleSeed = content.replace(/\s+/g, " ").trim().slice(0, 44) || "Nuevo chat";
    if (!project.title || project.title === "Nuevo chat") project.title = titleSeed;
    if (!chat.title || /^Chat\s+\d+$/i.test(chat.title) || chat.title === "Nuevo chat" || chat.title === "Chat 1") {
      chat.title = titleSeed;
    }
  }
  chat.updatedAt = Date.now();
  project.updatedAt = Date.now();
  if (isViewChat) {
    state.history = [...chat.messages];
    state.activeProjectId = project.id;
  }
  state.projects.sort((a, b) => b.updatedAt - a.updatedAt);
  saveProjects();
  renderProjects();
  renderChatThreadSelect();
}

// ── Thinking indicator ────────────────────────────────────────────────────────

function appendThinking(statusText = "Pensando / razonando...", isAgent = false, runLabel = "", identity = {}) {
  // [EDITCORE-INTEGRAL-B7] Antes, crear una tarjeta ASENTABA todas
  // las tarjetas vivas: lanzar el trabajo B cerraba visualmente la
  // del A aunque A siguiera corriendo. Ahora solo se asientan las de
  // la PROPIA corrida/chat según el predicado puro de
  // chat-turn-ownership (misma corrida, o legadas sin identidad entre
  // sí); las de otras corridas quedan vivas e intactas.
  const Ownership = window.EditCoreChatTurnOwnership;
  document.querySelectorAll?.(".thinking-msg, .is-thinking-live")?.forEach?.((el) => {
    const cardIdentity = {
      runId: String(el._runId || el.dataset?.runId || ""),
      chatId: String(el._chatId || el.dataset?.chatId || ""),
    };
    const nextIdentity = {
      runId: String(identity?.runId || ""),
      chatId: String(identity?.chatId || ""),
    };
    const maySettle = Ownership?.shouldSettleCardOnNewThinking
      ? Ownership.shouldSettleCardOnNewThinking(cardIdentity, nextIdentity)
      : (!cardIdentity.runId && !nextIdentity.runId);
    if (!maySettle) return;
    try { settleAgentTurnChrome(el, { failed: false, force: true }); } catch {}
  });
  const item = document.createElement("article");
  item.className = "msg assistant thinking-msg agent-execution-card";
  item.dataset.agentCard = "1";
  // [EDITCORE-INTEGRAL-B7] La tarjeta nace con la identidad de su
  // corrida/chat: el progreso y el desacople la encuentran por ella.
  if (identity?.runId) {
    item._runId = String(identity.runId);
    item.dataset.runId = String(identity.runId);
  }
  if (identity?.chatId) {
    item._chatId = String(identity.chatId);
    item.dataset.chatId = String(identity.chatId);
  }
  const head = document.createElement("div");
  head.className = "msg-head";
  head.textContent = runLabel ? `EditCoreAI · ${runLabel}` : "EditCoreAI";
  const body = document.createElement("div");
  body.className = "msg-body msg-thinking";

  const primary = document.createElement("div");
  primary.className = "thinking-primary";
  const dots = document.createElement("span");
  dots.className = "thinking-dots";
  dots.setAttribute("aria-hidden", "true");
  dots.innerHTML = "<span></span><span></span><span></span>";
  const status = document.createElement("span");
  status.className = "thinking-status";
  status.textContent = statusText;
  primary.append(dots, status);
  // En modo agente las bolitas van al final (después del contenido). En chat simple, arriba.

  if (isAgent) {
    const exec = document.createElement("div");
    exec.className = "agent-execution-container";

    // ── Thought accordion (default expanded, como Cursor) ──
    const thoughtWrap = document.createElement("details");
    thoughtWrap.className = "agent-thought-accordion";
    thoughtWrap.open = true;
    const thoughtSum = document.createElement("summary");
    thoughtSum.className = "agent-thought-summary";
    thoughtSum.textContent = "Pensamiento";
    const stream = document.createElement("div");
    stream.className = "agent-live-stream agent-thought-stream";
    stream.setAttribute("aria-live", "polite");
    thoughtWrap.append(thoughtSum, stream);
    exec.appendChild(thoughtWrap);

    // ── Exploration pill ──
    const explore = document.createElement("div");
    explore.className = "agent-explore-block";
    explore.hidden = true;
    const exploreBtn = document.createElement("button");
    exploreBtn.type = "button";
    exploreBtn.className = "agent-explore-pill";
    exploreBtn.textContent = "Explorados 0 archivos";
    const exploreList = document.createElement("ul");
    exploreList.className = "agent-explore-list";
    exploreList.hidden = true;
    exploreBtn.addEventListener("click", () => {
      const open = exploreList.hidden;
      exploreList.hidden = !open;
      exploreBtn.classList.toggle("is-open", open);
    });
    explore.append(exploreBtn, exploreList);
    exec.appendChild(explore);

    // ── Inline diffs host ──
    const diffs = document.createElement("div");
    diffs.className = "agent-inline-diffs";
    exec.appendChild(diffs);

    // ── Activity / tool lines (compat con _narrativeLog) ──
    const activityLog = document.createElement("div");
    activityLog.className = "agent-narrative-log agent-activity-log";
    exec.appendChild(activityLog);

    // ── Acciones post-turno (estilo Cursor: solo texto, sin Stop ni follow-up duplicados) ──
    const footer = document.createElement("div");
    footer.className = "agent-turn-footer";
    footer.hidden = true;
    const undoAllBtn = document.createElement("button");
    undoAllBtn.type = "button";
    undoAllBtn.className = "agent-footer-link";
    undoAllBtn.textContent = "Deshacer todo";
    undoAllBtn.title = "Deshacer el último turno del agente";
    undoAllBtn.addEventListener("click", async () => {
      try {
        undoAllBtn.disabled = true;
        const ok = await undoLastAgentRunFromUi({ fromChat: true });
        settleAgentTurnChrome(item, { failed: false });
        if (ok) {
          footer.querySelectorAll(".agent-footer-link").forEach((btn) => { btn.disabled = true; });
        } else {
          undoAllBtn.disabled = false;
        }
      } catch (error) {
        undoAllBtn.disabled = false;
        appendMessage("assistant", `No pude deshacer: ${error?.message || error}`);
        $("status").textContent = `Undo: ${error?.message || error}`;
      }
    });
    const keepAllBtn = document.createElement("button");
    keepAllBtn.type = "button";
    keepAllBtn.className = "agent-footer-link";
    keepAllBtn.textContent = "Aceptar todo";
    keepAllBtn.title = "Aceptar todos los cambios pendientes y guardarlos definitivamente";
    keepAllBtn.addEventListener("click", async () => {
      try {
        keepAllBtn.disabled = true;
        const root = String(state.projectRoot || "").trim();
        if (!root || !window.editcoreAgent?.acceptAllReview) {
          appendMessage("assistant", "Aceptar todo no está disponible (sin proyecto o API).");
          keepAllBtn.disabled = false;
          return;
        }
        const result = await window.editcoreAgent.acceptAllReview({ projectRoot: root });
        const n = Number(result?.accepted || 0);
        settleAgentTurnChrome(item, { failed: false });
        appendMessage("assistant", [
          "## Cambios Aceptados",
          "",
          n > 0
            ? `Aceptados **${n}** archivo(s) del último turno. Los cambios se han guardado con éxito.`
            : "No había cambios pendientes para aceptar (¿ya aceptados o sin checkpoint?).",
        ].join("\n"));
        $("status").textContent = n > 0 ? `Aceptar todo: ${n} archivo(s)` : "Aceptar todo: sin pendientes";
        if (n > 0) {
          footer.querySelectorAll(".agent-footer-link").forEach((btn) => { btn.disabled = true; });
        } else {
          keepAllBtn.disabled = false;
        }
      } catch (error) {
        keepAllBtn.disabled = false;
        appendMessage("assistant", `Aceptar todo falló: ${error?.message || error}`);
        $("status").textContent = `Aceptar: ${error?.message || error}`;
      }
    });
    const reviewBtn = document.createElement("button");
    reviewBtn.type = "button";
    reviewBtn.className = "agent-footer-link";
    reviewBtn.textContent = "Revisar";
    reviewBtn.addEventListener("click", () => reviewAgentTurnFromCard(item));
    footer.append(undoAllBtn, keepAllBtn, reviewBtn);
    exec.appendChild(footer);

    // Contenido primero; bolitas/estado al final (como Cursor: indicador abajo).
    body.appendChild(exec);
    body.appendChild(primary);

    item._thoughtAccordion = thoughtWrap;
    item._thoughtPanel = stream;
    item._thoughtStream = stream;
    item._narrativeLog = activityLog;
    item._exploreBlock = explore;
    item._explorePill = exploreBtn;
    item._exploreList = exploreList;
    item._inlineDiffs = diffs;
    item._turnFooter = footer;
    item._thinkingPrimary = primary;
    item._exploredItems = new Map();
    item._inlineDiffCards = new Map();
    item._changedFiles = [];
    item._narrativeSeen = new Set();
    item._narrativeRows = new Map();
  } else {
    body.appendChild(primary);
  }

  item.append(head, body);
  $("feed").appendChild(item);
  scrollFeedToBottom();
  return item;
}

function revealAgentTurnActions(thinkingItem, { failed = false } = {}) {
  const footer = thinkingItem?._turnFooter || thinkingItem?.querySelector?.(".agent-turn-footer");
  if (!footer) return;
  const changed = Array.isArray(thinkingItem?._changedFiles)
    ? thinkingItem._changedFiles.filter(Boolean)
    : [];
  // Sin diffs reales: no mostrar Undo/Keep/Review (análisis de solo lectura).
  if (!failed && changed.length === 0) {
    footer.hidden = true;
    return;
  }
  // Con Acceso completo los cambios ya están aplicados por permiso explícito:
  // no tiene sentido pedir "Aceptar todo" ni "Deshacer todo" a cada paso.
  const isFullAccess = String(window.state?.permissionMode || "").toLowerCase() === "full";
  if (isFullAccess && !failed) {
    footer.hidden = true;
    return;
  }
  footer.hidden = false;
  footer.classList.toggle("is-failed", failed === true);
  if (failed) {
    footer.querySelectorAll(".agent-footer-link").forEach((btn) => {
      if (btn.textContent === "Revisar") return;
      btn.disabled = true;
    });
  }
}

async function reviewAgentTurnFromCard(thinkingItem) {
  const root = String(state.projectRoot || "").trim();
  const files = Array.isArray(thinkingItem?._changedFiles) ? thinkingItem._changedFiles.filter(Boolean) : [];
  if (window.editcoreAgent?.reviewLastRun && root) {
    try {
      const review = await window.editcoreAgent.reviewLastRun({ projectRoot: root });
      if (review?.files?.length) {
        renderAgentDiffReview(review);
        const pending = review.files.filter((f) => (f.status || "pending") === "pending").length;
        appendMessage("assistant", [
          "## Review",
          "",
          `**${review.files.length}** archivo(s) en el último turno` +
            (pending ? ` · **${pending}** pendiente(s)` : " · sin pendientes"),
          "",
          "Revisa cada diff abajo: Accept / Reject por archivo o hunk.",
        ].join("\n"));
        $("status").textContent = `Review: ${review.files.length} archivo(s)`;
        return;
      }
      appendMessage("assistant", [
        "## Review",
        "",
        files.length
          ? `Hay ${files.length} archivo(s) tocados en el chat, pero no hay checkpoint con diffs (agent-last-run). Reinicia EditCore tras esta corrección y vuelve a pedir un cambio.`
          : "No hay cambios pendientes para revisar en este turno.",
      ].join("\n"));
      $("status").textContent = "Review: sin checkpoint";
      return;
    } catch (error) {
      appendMessage("assistant", `Review falló: ${error?.message || error}`);
      $("status").textContent = `Review: ${error?.message || error}`;
    }
  }
  const first = files[0];
  if (first && window.editcoreProject?.openPath) {
    try {
      await window.editcoreProject.openPath({ projectRoot: root, path: first });
      $("status").textContent = `Abierto: ${first}`;
      return;
    } catch {
      /* fall through */
    }
  }
  $("status").textContent = files.length
    ? `Archivos tocados: ${files.slice(0, 3).join(", ")}`
    : "Aún no hay diffs para revisar en esta corrida";
}

function resolveThinkingForTransparency(payload = {}) {
  const runId = String(payload?.runId || "");
  const liveRun = runId ? activeAgentThinkingRuns.get(runId) : null;
  return liveRun?.thinking
    || (!runId ? document.querySelector(".thinking-msg.agent-execution-card, .thinking-msg") : null);
}

function appendCursorThought(thinkingItem, text, { delta = false } = {}) {
  if (!thinkingItem) return;
  const value = String(text || "");
  if (!value.trim()) return;
  // La prosa del agente va SOLO al stream de abajo. La caja Pensamiento es
  // para acciones/CoT cortas — nunca el mismo párrafo del chat.
  const looksLikeChatProse = value.length > 160
    || /\n\n/.test(value)
    || /^(?:La captura|Ahora |Voy a |He |Tras |Según |En `)/i.test(value.trim())
    || /##\s|```/.test(value);
  if (looksLikeChatProse) return;
  ensureThoughtPanel(thinkingItem);
  if (thinkingItem._thoughtAccordion) thinkingItem._thoughtAccordion.open = true;
  if (delta) {
    thinkingItem._thoughtOnlyBuffer = `${String(thinkingItem._thoughtOnlyBuffer || "")}${value}`;
    appendThoughtStreamText(thinkingItem, thinkingItem._thoughtOnlyBuffer);
  } else {
    thinkingItem._thoughtOnlyBuffer = value;
    appendThoughtStreamText(thinkingItem, value);
  }
  const summary = thinkingItem.querySelector?.(".agent-thought-summary");
  if (summary) {
    summary.textContent = delta || thinkingItem._thoughtOnlyBuffer
      ? "Pensamiento · en curso…"
      : "Pensamiento";
  }
}

function upsertExplorationUi(thinkingItem, { summary, items = [], count } = {}) {
  if (!thinkingItem?._exploreBlock) return;
  thinkingItem._exploredItems ||= new Map();
  for (const item of items) {
    const label = String(item?.label || item?.path || item?.query || item?.tool || "").trim();
    if (!label) continue;
    const key = `${item?.tool || "file"}:${label}`;
    thinkingItem._exploredItems.set(key, item);
  }
  const total = Number(count) || thinkingItem._exploredItems.size;
  thinkingItem._exploreBlock.hidden = total <= 0;
  if (thinkingItem._explorePill) {
    thinkingItem._explorePill.textContent = summary || `Explorados ${total} archivo${total === 1 ? "" : "s"}`;
  }
  const list = thinkingItem._exploreList;
  if (!list) return;
  list.replaceChildren();
  for (const entry of [...thinkingItem._exploredItems.values()].slice(-40)) {
    const li = document.createElement("li");
    const tool = String(entry.tool || "file").replace(/_/g, " ");
    const label = String(entry.label || entry.path || entry.query || "").trim();
    li.textContent = label ? `${tool}: ${label}` : tool;
    list.appendChild(li);
  }
}

function renderUnifiedDiffLines(pre, unifiedDiff = "") {
  pre.replaceChildren();
  const lines = String(unifiedDiff || "").split("\n").slice(0, 120);
  if (!lines.length || (lines.length === 1 && !lines[0])) {
    pre.textContent = "(diff en curso…)";
    return;
  }
  for (const line of lines) {
    const row = document.createElement("div");
    row.className = "agent-diff-line";
    if (line.startsWith("+") && !line.startsWith("+++")) row.classList.add("is-add");
    else if (line.startsWith("-") && !line.startsWith("---")) row.classList.add("is-del");
    else if (line.startsWith("@@")) row.classList.add("is-hunk");
    row.textContent = line;
    pre.appendChild(row);
  }
}

function upsertInlineDiffCard(thinkingItem, payload = {}) {
  if (!thinkingItem) return;
  const host = thinkingItem._inlineDiffs;
  if (!host) {
    addAgentCodeFragment(thinkingItem, {
      name: "apply_diff",
      stage: "done",
      input: { path: payload.filePath },
      fragment: {
        kind: "replace",
        path: payload.filePath,
        summary: payload.summary || payload.filePath,
        oldText: "",
        newText: String(payload.unifiedDiff || "").slice(0, 4000),
      },
    });
    return;
  }
  const filePath = String(payload.filePath || "").trim();
  if (!filePath) return;
  thinkingItem._inlineDiffCards ||= new Map();
  thinkingItem._changedFiles ||= [];
  if (!thinkingItem._changedFiles.includes(filePath)) thinkingItem._changedFiles.push(filePath);

  let card = thinkingItem._inlineDiffCards.get(filePath);
  if (!card) {
    card = document.createElement("div");
    card.className = "agent-inline-diff-card";
    const head = document.createElement("div");
    head.className = "agent-inline-diff-head";
    const title = document.createElement("button");
    title.type = "button";
    title.className = "agent-inline-diff-path";
    title.title = "Abrir en editor";
    title.addEventListener("click", () => {
      openPathInEditor(filePath, payload.unifiedDiff).catch((error) => {
        $("status").textContent = `Editor: ${error?.message || error}`;
      });
    });
    const deltas = document.createElement("span");
    deltas.className = "agent-inline-diff-deltas";
    head.append(title, deltas);
    const hunkHost = document.createElement("div");
    hunkHost.className = "agent-live-hunk-list";
    const body = document.createElement("pre");
    body.className = "agent-inline-diff-body";
    card.append(head, hunkHost, body);
    card._title = title;
    card._deltas = deltas;
    card._body = body;
    card._hunkHost = hunkHost;
    host.appendChild(card);
    thinkingItem._inlineDiffCards.set(filePath, card);
  }
  const rel = ProjectFilesUi?.resolveTouchedRelativePath?.(state.projectRoot, filePath) || filePath;
  card._title.textContent = rel;
  const add = Number(payload.additions) || 0;
  const del = Number(payload.deletions) || 0;
  card._deltas.innerHTML = `<span class="is-add">+${add}</span> <span class="is-del">−${del}</span>`;
  if (payload.unifiedDiff) {
    renderUnifiedDiffLines(card._body, payload.unifiedDiff);
    renderLiveHunkActions(card, rel, payload.unifiedDiff);
    // Gutter markers in Monaco when file is open
    if (window.EditCoreEditor?.getCurrentPath?.() === rel.replace(/\\/g, "/")
      || window.EditCoreEditor?.getCurrentPath?.() === String(filePath).replace(/\\/g, "/")) {
      const marks = window.EditCoreLiveHunks?.gutterMarksFromDiff?.(payload.unifiedDiff) || [];
      window.EditCoreEditor.applyGutterDiffs(marks);
    }
  } else if (!card._body.childNodes.length) {
    card._body.textContent = "Aplicando cambio…";
  }
  card.classList.toggle("is-applied", payload.applied === true);
  scrollFeedToBottom();
}

function renderLiveHunkActions(card, relativePath, unifiedDiff) {
  const host = card?._hunkHost;
  if (!host) return;
  const hunks = window.EditCoreLiveHunks?.parseUnifiedHunks?.(unifiedDiff) || [];
  host.replaceChildren();
  if (!hunks.length) return;
  for (const hunk of hunks) {
    const row = document.createElement("div");
    row.className = "agent-live-hunk";
    row.dataset.hunkId = hunk.id;
    const meta = document.createElement("div");
    meta.className = "agent-live-hunk-meta";
    meta.textContent = `${hunk.id} · +${hunk.additions || 0} −${hunk.deletions || 0} · L${hunk.newStart}`;
    const actions = document.createElement("div");
    actions.className = "agent-live-hunk-actions";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.textContent = "Accept";
    accept.className = "agent-hunk-accept";
    const reject = document.createElement("button");
    reject.type = "button";
    reject.textContent = "Reject";
    reject.className = "agent-hunk-reject";
    const setDone = (status) => {
      row.dataset.status = status;
      accept.disabled = true;
      reject.disabled = true;
      row.classList.add(status === "rejected" ? "is-rejected" : "is-accepted");
    };
    accept.addEventListener("click", async () => {
      try {
        if (window.editcoreAgent?.reviewHunk && state.projectRoot) {
          await window.editcoreAgent.reviewHunk({
            projectRoot: state.projectRoot,
            path: relativePath,
            hunkId: hunk.id,
            decision: "accept",
          });
        }
        setDone("accepted");
        $("status").textContent = `Hunk ${hunk.id} aceptado`;
      } catch (error) {
        $("status").textContent = `Accept: ${error?.message || error}`;
      }
    });
    reject.addEventListener("click", async () => {
      try {
        if (window.editcoreAgent?.reviewHunk && state.projectRoot) {
          await window.editcoreAgent.reviewHunk({
            projectRoot: state.projectRoot,
            path: relativePath,
            hunkId: hunk.id,
            decision: "reject",
          });
        }
        setDone("rejected");
        $("status").textContent = `Hunk ${hunk.id} rechazado`;
        if (window.EditCoreEditor?.getCurrentPath?.() === String(relativePath).replace(/\\/g, "/")) {
          await openPathInEditor(relativePath);
        }
      } catch (error) {
        $("status").textContent = `Reject: ${error?.message || error}`;
      }
    });
    actions.append(accept, reject);
    const preview = document.createElement("pre");
    preview.className = "agent-live-hunk-preview";
    preview.textContent = hunk.lines.slice(0, 12).join("\n");
    row.append(meta, actions, preview);
    host.appendChild(row);
  }
}

async function openPathInEditor(filePath, unifiedDiff = "") {
  const root = String(state.projectRoot || "").trim();
  const rel = ProjectFilesUi?.resolveTouchedRelativePath?.(root, filePath)
    || String(filePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!root || !rel) {
    $("status").textContent = "Sin ruta de archivo";
    return;
  }
  if (!window.EditCoreEditor?.openFile) {
    $("status").textContent = `Archivo: ${rel} (editor no cargado)`;
    return;
  }
  try {
    setPreviewMode("code");
    await window.EditCoreEditor.openFile(root, rel, { unifiedDiff: unifiedDiff || "" });
    $("status").textContent = `Código: ${rel}`;
  } catch (error) {
    $("status").textContent = `No se pudo abrir ${rel}: ${error?.message || error}`;
    throw error;
  }
}

function markInlineDiffApplied(thinkingItem, filePath = "") {
  const path = String(filePath || "").trim();
  if (!thinkingItem || !path) return;
  const card = thinkingItem._inlineDiffCards?.get?.(path);
  if (card) card.classList.add("is-applied");
  thinkingItem._changedFiles ||= [];
  if (!thinkingItem._changedFiles.includes(path)) thinkingItem._changedFiles.push(path);
}

function setThinkingStatus(item, text) {
  const status = item?.querySelector?.(".thinking-status") || document.querySelector(".thinking-msg .thinking-status");
  if (!status) return;
  const value = String(text || "").trim();
  // Vacio = no-op: nunca borrar/ocultar la etiqueta (evita titileo con heartbeat).
  if (!value) {
    status.classList.remove("is-streaming");
    if (!String(status.textContent || "").trim()) status.textContent = "Trabajando...";
    return;
  }
  if (status.textContent === value) {
    status.classList.remove("is-streaming");
    return;
  }
  status.textContent = value;
  status.classList.remove("is-streaming");
}

/** Una sola linea de actividad dinamica en las bolitas de pensamiento. */
function setAgentLiveActivity(thinkingItem, text) {
  if (!thinkingItem) return;
  if (Date.now() < agentUiHardStopUntil) return;
  const value = String(text || "").trim();
  if (!value) return; // no borrar label ni scrollear en vacio
  setThinkingStatus(thinkingItem, value);
  if (thinkingItem._activityScrollTimer) return;
  thinkingItem._activityScrollTimer = setTimeout(() => {
    thinkingItem._activityScrollTimer = null;
    scrollFeedToBottom();
  }, 150);
}

/** Rail estático de subagentes eliminado: el feedback va al panel CoT. */
function ensureSubagentRail(_thinkingItem, _activeName, _detail) {
  return;
}

function ensureThoughtPanel(thinkingItem) {
  if (!thinkingItem) return null;
  if (thinkingItem._thoughtStream) return thinkingItem._thoughtPanel || thinkingItem._thoughtStream;
  const body = thinkingItem.querySelector?.(".msg-body") || thinkingItem;
  let stream = thinkingItem.querySelector?.(".agent-live-stream, .agent-thought-stream");
  if (!stream) {
    const exec = thinkingItem.querySelector?.(".agent-execution-container") || body;
    let accordion = thinkingItem.querySelector?.(".agent-thought-accordion");
    if (!accordion) {
      accordion = document.createElement("details");
      accordion.className = "agent-thought-accordion";
      accordion.open = true;
      const sum = document.createElement("summary");
      sum.className = "agent-thought-summary";
      sum.textContent = "Pensamiento";
      accordion.appendChild(sum);
      const primary = thinkingItem.querySelector?.(".thinking-primary");
      if (primary?.parentNode) primary.parentNode.insertBefore(accordion, primary.nextSibling);
      else exec.insertBefore(accordion, exec.firstChild);
      thinkingItem._thoughtAccordion = accordion;
    }
    stream = document.createElement("div");
    stream.className = "agent-live-stream agent-thought-stream";
    stream.setAttribute("aria-live", "polite");
    accordion.appendChild(stream);
  }
  thinkingItem._thoughtPanel = stream;
  thinkingItem._thoughtStream = stream;
  // NUNCA usar el Thought stream como log de narración (eso metía el chat dentro de la caja).
  if (!thinkingItem._narrativeLog) {
    thinkingItem._narrativeLog = thinkingItem.querySelector?.(".agent-activity-log, .agent-narrative-log") || null;
  }
  return stream;
}

function appendThoughtLine(thinkingItem, text, { kind = "line" } = {}) {
  if (!thinkingItem) return;
  const value = String(text || "").trim();
  if (!value) return;
  ensureThoughtPanel(thinkingItem);
  const stream = thinkingItem._thoughtStream;
  if (!stream) return;
  thinkingItem._thoughtSeen ||= new Set();
  const key = `${kind}:${value.slice(0, 160)}`;
  if (thinkingItem._thoughtSeen.has(key)) return;
  thinkingItem._thoughtSeen.add(key);
  if (thinkingItem._thoughtSeen.size > 80) {
    const first = thinkingItem._thoughtSeen.values().next().value;
    thinkingItem._thoughtSeen.delete(first);
  }
  const row = document.createElement("div");
  row.className = `agent-thought-line is-${kind}`;
  row.textContent = value;
  stream.appendChild(row);
  setAgentLiveActivity(thinkingItem, value.replace(/^[⚙️🔍📂✓○→✗]+\s*/, "").slice(0, 120));
  if (!thinkingItem._thoughtScrollTimer) {
    thinkingItem._thoughtScrollTimer = setTimeout(() => {
      thinkingItem._thoughtScrollTimer = null;
      scrollFeedToBottom();
    }, 80);
  }
}

function appendThoughtStreamText(thinkingItem, text) {
  if (!thinkingItem) return;
  const value = String(text || "");
  if (!value.trim()) return;
  ensureThoughtPanel(thinkingItem);
  const stream = thinkingItem._thoughtStream;
  if (!stream) return;
  let block = thinkingItem._thoughtLiveBlock;
  if (!block || !block.isConnected) {
    block = document.createElement("div");
    block.className = "agent-thought-line is-stream";
    stream.appendChild(block);
    thinkingItem._thoughtLiveBlock = block;
  }
  block.textContent = value;
  setAgentLiveActivity(thinkingItem, "…");
}

function normalizeSpecialistKey(nameOrText = "") {
  const raw = String(nameOrText || "").toLowerCase().trim();
  if (!raw) return "";
  if (/ui\s*\/?\s*ux|ui_ux|specialist.*ui|^ui$/.test(raw)) return "ui";
  if (/database|supabase|sql|prisma/.test(raw)) return "database";
  if (/devops|build|deploy/.test(raw)) return "devops";
  if (/security|auth/.test(raw)) return "security";
  if (/verifier|verif/.test(raw)) return "verifier";
  if (/auto-?heal/.test(raw)) return "auto-heal";
  if (/global-?memory|memoria global/.test(raw)) return "global-memory";
  if (/implementer|implement/.test(raw)) return "implementer";
  if (/explorer|explora/.test(raw)) return "explorer";
  if (/planner|plan/.test(raw)) return "planner";
  if (/analyst|analis/.test(raw)) return "analyst";
  return raw.replace(/[^a-z0-9_-]+/g, "-").slice(0, 32);
}

function setAgentSpecialistBadge(_nameOrText, _detail = "") {
  const badge = $("agentSpecialistBadge");
  if (!badge) return;
  badge.hidden = true;
  badge.classList.add("is-idle");
  badge.removeAttribute("data-kind");
  badge.textContent = "";
}

let previewHealBannerTimer = null;
function showPreviewHealBanner({ title, message, tone = "ok", ttlMs = 14000 } = {}) {
  const el = $("previewHealBanner");
  if (!el) return;
  const head = String(title || "Auto-heal").trim();
  const body = String(message || "").trim().slice(0, 280);
  el.classList.toggle("is-warn", tone === "warn" || tone === "error");
  el.classList.remove("hidden");
  el.hidden = false;
  el.replaceChildren();
  const content = document.createElement("div");
  content.className = "preview-heal-banner-body";
  const strong = document.createElement("strong");
  strong.textContent = head;
  content.appendChild(strong);
  if (body) {
    const p = document.createElement("div");
    p.textContent = body;
    content.appendChild(p);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Cerrar");
  close.textContent = "×";
  close.addEventListener("click", () => hidePreviewHealBanner());
  el.appendChild(content);
  el.appendChild(close);
  if (previewHealBannerTimer) clearTimeout(previewHealBannerTimer);
  if (ttlMs > 0) {
    previewHealBannerTimer = setTimeout(() => hidePreviewHealBanner(), ttlMs);
  }
}

function hidePreviewHealBanner() {
  const el = $("previewHealBanner");
  if (!el) return;
  el.classList.add("hidden");
  el.hidden = true;
  el.replaceChildren();
  if (previewHealBannerTimer) {
    clearTimeout(previewHealBannerTimer);
    previewHealBannerTimer = null;
  }
}

// [MEJORA 4] HUD flotante de diagnóstico y errores visibles (Cero errores mudos)
let diagnosticHudContainer = null;
function getDiagnosticHudContainer() {
  if (!diagnosticHudContainer || !diagnosticHudContainer.isConnected) {
    let existing = document.getElementById("editcoreDiagnosticHud");
    if (!existing) {
      existing = document.createElement("div");
      existing.id = "editcoreDiagnosticHud";
      existing.className = "editcore-diagnostic-hud";
      existing.setAttribute("role", "region");
      existing.setAttribute("aria-label", "Diagnósticos y errores");
      document.body.appendChild(existing);
    }
    diagnosticHudContainer = existing;
  }
  return diagnosticHudContainer;
}

function showDiagnosticHUD({ title, message, tone = "error", details = null, ttlMs = 8000 } = {}) {
  try {
    const container = getDiagnosticHudContainer();
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `editcore-diagnostic-toast tone-${tone}`;
    toast.setAttribute("role", "alert");

    const body = document.createElement("div");
    body.className = "editcore-diagnostic-body";

    const titleEl = document.createElement("div");
    titleEl.className = "editcore-diagnostic-title";
    const icon = tone === "error" ? "⛔" : (tone === "warn" ? "⚠️" : (tone === "ok" ? "✅" : "ℹ️"));
    titleEl.textContent = `${icon} ${title || "Diagnóstico"}`;
    body.appendChild(titleEl);

    if (message) {
      const msgEl = document.createElement("div");
      msgEl.className = "editcore-diagnostic-msg";
      msgEl.textContent = String(message).slice(0, 320);
      body.appendChild(msgEl);
    }

    if (details) {
      const detEl = document.createElement("div");
      detEl.className = "editcore-diagnostic-details";
      detEl.textContent = String(typeof details === "string" ? details : JSON.stringify(details, null, 2)).slice(0, 500);
      body.appendChild(detEl);
    }

    const closeBtn = document.createElement("button");
    closeBtn.className = "editcore-diagnostic-close";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", "Cerrar diagnóstico");
    closeBtn.addEventListener("click", () => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(-8px) scale(0.95)";
      setTimeout(() => toast.remove(), 200);
    });

    toast.appendChild(body);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    while (container.children.length > 4) {
      container.firstElementChild?.remove();
    }

    if (ttlMs > 0) {
      setTimeout(() => {
        if (toast.isConnected) {
          toast.style.opacity = "0";
          toast.style.transform = "translateY(-8px) scale(0.95)";
          setTimeout(() => toast.remove(), 200);
        }
      }, ttlMs);
    }
  } catch (err) {
    console.error("[Diagnostic HUD error]", err);
  }
}
window.showDiagnosticHUD = showDiagnosticHUD;

async function restoreSnapshotFromUi() {
  const root = String(state.projectRoot || "").trim();
  if (!root) {
    appendMessage("assistant", "Abre un proyecto antes de restaurar una versión.");
    return false;
  }
  if (!window.editcoreAgent?.undoLastRun) {
    appendMessage("assistant", "Restaurar no está disponible en esta build.");
    return false;
  }
  const confirm = window.editcoreWindow?.confirmDialog
    ? await window.editcoreWindow.confirmDialog(
      "Restaurar versión anterior",
      "Se restaurará el último checkpoint de `.editcore/snapshots/`. ¿Continuar?",
      "Restaurar",
      "Cancelar",
    )
    : true;
  if (confirm === false) return false;
  try {
    $("status").textContent = "Restaurando snapshot…";
    const result = await window.editcoreAgent.undoLastRun({
      projectRoot: root,
      preferSnapshot: true,
    });
    const files = (result?.files || []).map((f) => `- \`${f.path}\` (${f.action})`).join("\n");
    appendMessage("assistant", [
      "## Restaurar versión anterior",
      "",
      result?.ok === false
        ? `No se pudo restaurar: ${result?.error || "sin snapshots"}`
        : `Restaurados: ${result?.restored || 0} archivo(s) desde snapshot \`${result?.snapshotId || "último"}\`.`,
      files ? `\n${files}` : "",
    ].filter(Boolean).join("\n"));
    refreshProjectFilesFromDisk({ viewDir: state.fileListRelativePath || "" });
    refreshUndoAgentRunButton(false);
    $("status").textContent = result?.ok === false ? "Restaurar fallido" : "Versión anterior restaurada";
    showPreviewHealBanner({
      title: result?.ok === false ? "Snapshot no restaurado" : "Checkpoint restaurado",
      message: result?.ok === false
        ? String(result?.error || "Sin snapshots")
        : `${result?.restored || 0} archivo(s) · ${result?.snapshotId || "latest"}`,
      tone: result?.ok === false ? "warn" : "ok",
    });
    return result?.ok !== false;
  } catch (error) {
    appendMessage("assistant", `No pude restaurar: ${error?.message || error}`);
    $("status").textContent = "Restaurar fallido";
    return false;
  }
}

function setAgentActivity(text) {
  const value = String(text || "").trim();
  if (value) $("status").textContent = value;
  inferPipelineFromText(value);
}

const agentPipelineState = {
  coverage: "—",
  coverageState: "",
  diagnostic: "—",
  diagnosticState: "",
  queue: "—",
  queueState: "",
  visible: false,
};

function setPipelinePill(_key, _value, _state = "") {
  // Chat limpio: sin pills/marcadores visibles. Estado solo en memoria.
}

function updateAgentPipelineUi(partial = {}) {
  // Interno: cobertura / typecheck / cola viven en agentPipelineState, nunca en el chat.
  if (partial.coverage != null) {
    agentPipelineState.coverage = String(partial.coverage);
    agentPipelineState.coverageState = partial.coverageState
      || (Number(partial.coveragePercent) >= 100 ? "ok" : Number(partial.coveragePercent) > 0 ? "run" : "warn");
  }
  if (partial.diagnostic != null) {
    agentPipelineState.diagnostic = String(partial.diagnostic);
    agentPipelineState.diagnosticState = partial.diagnosticState || "";
  }
  if (partial.queue != null) {
    agentPipelineState.queue = String(partial.queue);
    agentPipelineState.queueState = partial.queueState || "";
  }
  // Nunca mostrar franja en UI.
  agentPipelineState.visible = false;
}

function inferPipelineFromText(text = "") {
  const raw = String(text || "");
  if (!raw) return;
  if (/Walker cobertura|Cobertura:|COVERAGE_MAP/i.test(raw)) {
    const pct = /(\d+)\s*%/.exec(raw);
    updateAgentPipelineUi({
      coverage: raw.replace(/^Walker cobertura:\s*/i, "").slice(0, 80),
      coveragePercent: pct ? Number(pct[1]) : undefined,
      coverageState: /alcanzada|100\s*%/i.test(raw) ? "ok" : "run",
    });
  }
  if (/Diagnostico acotado|DIAGNOSTICO ACOTADO|typecheck|tsc --noEmit/i.test(raw)) {
    const fail = /fallo|error TS|FAIL/i.test(raw);
    const ok = /→ ok|sin errores|exitoso/i.test(raw);
    updateAgentPipelineUi({
      diagnostic: raw.replace(/^Diagnostico acotado:\s*/i, "").slice(0, 72),
      diagnosticState: fail ? "fail" : ok ? "ok" : "run",
    });
  }
  if (/Cola fixes:|FIX_QUEUE|FOCO OBLIGATORIO|FOCO ACTUAL/i.test(raw)) {
    const focus = /foco:\s*([^\s;]+)|FOCO[^:]*:\s*([^\s\n]+)/i.exec(raw);
    updateAgentPipelineUi({
      queue: (focus?.[1] || focus?.[2] || raw).slice(0, 72),
      queueState: /verificados;\s*foco:\s*ninguno|Cola completa|0\s*pending/i.test(raw) ? "ok" : "run",
    });
  }
}

function applyPipelineProgress(progress = {}) {
  const pipe = progress.pipeline || progress;
  if (!pipe || typeof pipe !== "object") return;
  const queueLabel = pipe.queueFocus
    ? `${pipe.queueVerified || 0}/${pipe.queueTotal || "?"} · ${pipe.queueFocus}`
    : (pipe.queueSummary || pipe.queue || null);
  updateAgentPipelineUi({
    coverage: pipe.coverage || pipe.coverageSummary || undefined,
    coveragePercent: pipe.coveragePercent,
    coverageState: pipe.coverageState,
    diagnostic: pipe.diagnosticDetail || pipe.diagnostic || undefined,
    diagnosticState: pipe.diagnosticState || (pipe.diagnostic === "ok" ? "ok" : pipe.diagnostic === "fail" ? "fail" : pipe.diagnostic === "running" ? "run" : ""),
    queue: queueLabel || undefined,
    queueState: pipe.queueState || (pipe.queueDone ? "ok" : pipe.queueFocus ? "run" : ""),
  });
}

function hideThinkingIndicator(_thinkingItem) {
  // Las 3 bolitas deben permanecer visibles mientras el agente trabaja.
  // No ocultar el indicador al empezar la narracion del modelo.
}

function showThinkingIndicator(thinkingItem) {
  if (!thinkingItem) return;
  if (Date.now() < agentUiHardStopUntil) return;
  if (thinkingItem._settled || thinkingItem.classList?.contains("agent-execution-done")) return;
  const runId = String(thinkingItem._runId || thinkingItem.dataset?.runId || "").trim();
  if (runId && !activeAgentThinkingRuns.has(runId)) return;
  thinkingItem.classList.remove("agent-execution-done");
  thinkingItem.classList.add("thinking-msg", "is-thinking-live");
  let primary = thinkingItem.querySelector?.(".thinking-primary");
  if (!primary) {
    const body = thinkingItem.querySelector?.(".msg-body") || thinkingItem;
    primary = document.createElement("div");
    primary.className = "thinking-primary";
    const dots = document.createElement("span");
    dots.className = "thinking-dots";
    dots.setAttribute("aria-hidden", "true");
    dots.innerHTML = "<span></span><span></span><span></span>";
    const status = document.createElement("span");
    status.className = "thinking-status";
    status.textContent = "Trabajando…";
    primary.append(dots, status);
    const exec = body.querySelector?.(".agent-execution-container");
    if (exec) exec.insertAdjacentElement("afterend", primary);
    else body.appendChild(primary);
  }
  primary.classList.remove("hidden");
  primary.hidden = false;
  primary.style.display = "";
  const dots = primary.querySelector?.(".thinking-dots");
  if (dots) {
    dots.hidden = false;
    dots.style.display = "";
    dots.querySelectorAll("span").forEach((span) => {
      span.style.animation = "";
    });
  }
}

function ensureAgentStreamRow(thinkingItem) {
  if (!thinkingItem) return null;
  if (thinkingItem._streamRow) return thinkingItem._streamRow;
  const log = thinkingItem._narrativeLog || thinkingItem.querySelector(".agent-narrative-log");
  if (!log) return null;
  const row = document.createElement("div");
  row.className = "agent-narrative-entry agent-narration agent-stream-content is-typing";
  log.appendChild(row);
  thinkingItem._streamRow = row;
  thinkingItem._streamBuffer = "";
  showThinkingIndicator(thinkingItem);
  return row;
}

function scheduleAgentStreamRender(thinkingItem) {
  if (!thinkingItem || thinkingItem._streamRenderTimer) return;
  thinkingItem._streamRenderTimer = setTimeout(() => {
    thinkingItem._streamRenderTimer = null;
    const row = thinkingItem._streamRow;
    if (!row) return;
    const next = thinkingItem._streamBuffer || "";
    if (thinkingItem._streamRenderedAt === next) return;
    thinkingItem._streamRenderedAt = next;
    row.innerHTML = renderMarkdown(repairMojibakeText(next));
    scrollFeedToBottom();
  }, 24);
}

function flushAgentStreamRender(thinkingItem) {
  if (thinkingItem?._streamRenderTimer) {
    clearTimeout(thinkingItem._streamRenderTimer);
    thinkingItem._streamRenderTimer = null;
  }
  const row = thinkingItem?._streamRow;
  if (!row) return;
  row.classList.remove("is-typing");
  if (thinkingItem._streamBuffer) {
    row.innerHTML = renderMarkdown(repairMojibakeText(thinkingItem._streamBuffer));
  }
}

function collapseDuplicateReportText(text = "") {
  const raw = String(text || "").trim();
  if (!raw) return raw;
  const sections = raw.split(/(?=##\s*(?:An[aá]lisis|Reporte\s+Final|Hallazgos|Resultados|Evidencia))/i);
  if (sections.length <= 1) return collapseDuplicateNarrations([raw]).join("\n\n");
  const seen = new Set();
  const kept = [];
  for (let i = sections.length - 1; i >= 0; i -= 1) {
    const part = sections[i].trim();
    if (!part) continue;
    const key = part.slice(0, 160).replace(/\s+/g, " ").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.unshift(part);
  }
  return kept.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

function narrationStreamFingerprint(text = "") {
  return String(text || "")
    .replace(/[✅✓☑]/g, "")
    .slice(0, 280)
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

function shouldAcceptNarrationProgress(thinkingEl, text, { delta = false } = {}) {
  // Deltas de token: nunca deduplicar (rompería el stream en vivo).
  if (delta) return true;
  const fp = narrationStreamFingerprint(text);
  if (!fp || fp.length < 36) return true;
  if (thinkingEl._lastNarrationFp === fp) return false;
  thinkingEl._lastNarrationFp = fp;
  return true;
}

function looksLikeAnalysisStreamChunk(text = "") {
  const Preserve = window.EditCoreChatStreamPreserve;
  if (Preserve?.looksLikeAnalysisStreamChunk) return Preserve.looksLikeAnalysisStreamChunk(text);
  const raw = String(text || "");
  if (raw.length < 120) return false;
  return /##\s*(?:Qué|Que)\s+sí\s+funcionó|##\s*(?:Qué|Que)\s+fall[oó]|##\s*Evidencia|##\s*C[oó]mo\s+lo\s+corregir|Cuando autorices procedo|REPORTE\s+DE\s+AN[AÁ]LISIS|##\s*An[aá]lisis\s+del\s+proyecto/i.test(raw);
}

function appendAgentStreamDelta(thinkingItem, text) {
  const raw = String(text || "");
  // Nunca pintar tool_call / function= / parameter= en el chat.
  if (thinkingItem?._toolDumpLocked) {
    if (looksLikeAgentToolDump(raw) || raw.length > 200) return;
  }
  if (looksLikeAgentToolDump(raw)) {
    const cleaned = stripAgentToolXml(raw, { trim: false });
    thinkingItem._toolDumpLocked = true;
    if (!String(thinkingItem._streamBuffer || "").trim() && !cleaned.trim()) {
      setAgentLiveActivity(thinkingItem, "Ejecutando herramienta…");
      return;
    }
    if (cleaned) {
      // Solo la prosa previa al markup de este chunk.
      text = cleaned;
    } else {
      setAgentLiveActivity(thinkingItem, "Ejecutando herramienta…");
      thinkingItem._streamBuffer = stripAgentToolXml(String(thinkingItem._streamBuffer || ""), { trim: false });
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
  }
  // No strip/trim agresivo en tokens normales: destroza espacios del stream.
  const value = humanizeAgentNarration(String(text || ""));
  if (!thinkingItem || !value) return;
  ensureAgentStreamRow(thinkingItem);
  const prev = String(thinkingItem._streamBuffer || "");
  // Anti-doble-escritura: snapshot completo o párrafo ya presente → no concatenar.
  if (prev) {
    const valueTrim = value.trim();
    if (valueTrim.length >= 40 && (prev.endsWith(value) || prev.includes(valueTrim))) {
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    if (value.length >= prev.length && value.startsWith(prev)) {
      thinkingItem._streamBuffer = stripAgentToolXml(value, { trim: false });
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
  }
  // Tokens cortos del LLM: unir con joinAgentStreamText (nunca "fin.Inicio").
  if (prev && value.length <= 64 && !/^#{1,6}\s*Avance\b/i.test(value.trim()) && !looksLikeAnalysisStreamChunk(value)) {
    if (prev.endsWith(value)) {
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    // Snapshot acumulado disfrazado de delta: reemplazar, no concatenar.
    if (value.length >= prev.length && value.startsWith(prev)) {
      thinkingItem._streamBuffer = stripAgentToolXml(value, { trim: false });
      if (looksLikeAgentToolDump(value)) thinkingItem._toolDumpLocked = true;
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    const merged = joinAgentStreamText(prev, value);
    if (looksLikeAgentToolDump(merged)) {
      thinkingItem._streamBuffer = stripAgentToolXml(merged, { trim: false });
      thinkingItem._toolDumpLocked = true;
      setAgentLiveActivity(thinkingItem, "Ejecutando herramienta…");
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    thinkingItem._streamBuffer = merged;
    scheduleAgentStreamRender(thinkingItem);
    return;
  }
  // Avance = progreso de tools (no informe). Acumular, pero topar a ~20 notas
  // para que el buffer nunca compita en tamaño con el reporte final.
  if (/^#{1,6}\s*Avance\b/i.test(value.trim())) {
    const note = value.trim();
    if (!prev) thinkingItem._streamBuffer = note;
    else if (prev.includes(note)) {
      scheduleAgentStreamRender(thinkingItem);
      return;
    } else {
      const merged = prev.endsWith("\n") ? `${prev}\n${note}` : `${prev}\n\n${note}`;
      const blocks = merged.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
      const capped = blocks.length > 20 ? blocks.slice(-20) : blocks;
      thinkingItem._streamBuffer = capped.join("\n\n");
    }
    scheduleAgentStreamRender(thinkingItem);
    return;
  }
  const Preserve = window.EditCoreChatStreamPreserve;
  if (prev && Preserve?.shouldKeepExistingStream?.(prev, value)) {
    scheduleAgentStreamRender(thinkingItem);
    return;
  }
  if (prev) {
    const norm = narrationStreamFingerprint;
    if (prev.includes(value)) return;
    if (value.length > 80 && norm(prev) === norm(value)) return;
    // No pisar un bloque de Avances con prosa corta del modelo.
    if (/^#{1,6}\s*Avance\b/im.test(prev) && value.length < 200 && !looksLikeAnalysisStreamChunk(value)) {
      thinkingItem._streamBuffer = prev.endsWith("\n") ? `${prev}\n${value}` : `${prev}\n\n${value}`;
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    // Dos borradores de reporte de analisis: REEMPLAZAR solo si el nuevo no es mas corto.
    if (looksLikeAnalysisStreamChunk(value) && (looksLikeAnalysisStreamChunk(prev) || prev.length > 400)) {
      const preferIncoming = value.length >= prev.length
        || (value.includes(prev.slice(0, Math.min(64, prev.length))) && value.length > prev.length * 0.85);
      thinkingItem._streamBuffer = preferIncoming ? value : prev;
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    // Snapshot / extension: reemplazar, nunca concatenar turnos enteros.
    if (value.includes(prev) && value.length >= prev.length) {
      thinkingItem._streamBuffer = value;
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    if (value.length > 160 && prev.length > 80 && (
      norm(value).startsWith(norm(prev).slice(0, 48))
      || norm(prev).startsWith(norm(value).slice(0, 48))
      || /##\s*(?:Qué|Que)\s+sí\s+funcionó|##\s*Evidencia|##\s*Resultado/i.test(value)
    )) {
      // Nunca comprimir: si el nuevo es mas corto, conservar el buffer actual.
      thinkingItem._streamBuffer = value.length >= prev.length ? value : prev;
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    // Nuevo turno narrativo: anexar como párrafo (nunca pisar ni pegar sin salto).
    if (/[a-záéíóúñ]$/i.test(prev.trim()) && /^(?:Entendido|He |Ya |Tienes |Reconozco|Analizando|Perfecto|Excelente|Ahora|## )/i.test(value.trim())) {
      thinkingItem._streamBuffer = joinAgentStreamText(prev, value.trim());
      scheduleAgentStreamRender(thinkingItem);
      return;
    }
    if (isGarbledAgentNarration(`${prev}${value}`) && !isGarbledAgentNarration(value)) {
      if (!(prev.length > 500 && value.length < prev.length * 0.6 && looksLikeAnalysisStreamChunk(prev))) {
        thinkingItem._streamBuffer = value;
        scheduleAgentStreamRender(thinkingItem);
        return;
      }
    }
  }
  // Cap duro: si el buffer ya es enorme, solo reemplazar con texto IGUAL o MAS largo.
  if (prev.length > 12_000) {
    thinkingItem._streamBuffer = value.length >= prev.length ? value : prev;
  } else if (!prev) {
    thinkingItem._streamBuffer = value;
  } else {
    thinkingItem._streamBuffer = joinAgentStreamText(prev, value);
  }
  scheduleAgentStreamRender(thinkingItem);
}

function addPlanDelta(thinkingItem, text) {
  appendAgentStreamDelta(thinkingItem, text);
}

function humanizeAgentNarration(text) {
  let cleaned = repairMojibakeText(String(text || ""))
    .replace(/^\[(?:Coordinador|Arquitecto|Analista|Seguridad|QA|Agente|Director)\]\s*/i, "")
    .replace(/\((?:coordinador|arquitecto|analista|seguridad|qa|agente|director)\)\s*/gi, "")
    .replace(/^\[[^\]]+\]\s*(?=[⚙️🔍📂✓○→✗]|\b(?:list_|read_|write_|replace_|delete_|edit_|run_|diagnose_))/i, "")
    .replace(/\bManos a la obra:\s*ejecuto tu orden[….]*/gi, "")
    .replace(/\bPreparo la propuesta[….]*/gi, "")
    .replace(/\bReviso el proyecto para responderte[….]*/gi, "")
    .replace(/\bbrain_tools\b/gi, "capacidades")
    .replace(/\bbrain_search\b/gi, "memoria del proyecto")
    .replace(/\bbrain_skill\b/gi, "habilidad")
    .replace(/\bai-debugging-and-error-recovery\b/gi, "depuración")
    .replace(/\bai-code-review-and-quality\b/gi, "revisión de código")
    .replace(/\bai-security-and-hardening\b/gi, "seguridad")
    .replace(/\bas-debugging-and-error-recovery\b/gi, "depuración")
    .replace(/\bas-code-review-and-quality\b/gi, "revisión de código")
    .replace(/\bas-security-and-hardening\b/gi, "seguridad");

  cleaned = cleaned
    .replace(/<thinking>\s*/gi, "💭 **Pensamiento del agente:**\n")
    .replace(/<\/thinking>\s*/gi, "\n\n")
    .replace(/<thought>\s*/gi, "💭 **Pensamiento del agente:**\n")
    .replace(/<\/thought>\s*/gi, "\n\n")
    .replace(/<reasoning>\s*/gi, "🧠 **Razonamiento:**\n")
    .replace(/<\/reasoning>\s*/gi, "\n\n");

  // No aplicar normalizeSpanishProse aqui: los deltas del agente traen tablas/paths
  // y normalizar por chunks destroza saltos de linea y pega secciones.
  return cleaned;
}

function addAgentNarrationDelta(thinkingItem, text) {
  const raw = String(text || "");
  if (!thinkingItem || !raw) return;
  // Deduplicar el mismo token si llega por dos canales casi a la vez.
  if (thinkingItem._lastNarrationDelta === raw && (Date.now() - (thinkingItem._lastNarrationDeltaAt || 0)) < 120) {
    return;
  }
  thinkingItem._lastNarrationDelta = raw;
  thinkingItem._lastNarrationDeltaAt = Date.now();
  // Prosa SOLO abajo. Limpiar cualquier texto viejo dentro de Pensamiento.
  if (thinkingItem._thoughtLiveBlock) {
    thinkingItem._thoughtLiveBlock.remove();
    thinkingItem._thoughtLiveBlock = null;
  }
  appendAgentStreamDelta(thinkingItem, raw);
  const summary = thinkingItem?.querySelector?.(".agent-thought-summary");
  if (summary && /Pensamiento/i.test(summary.textContent || "")) {
    summary.textContent = "Pensamiento · en curso…";
  }
}

function addAgentNarration(thinkingItem, text) {
  const value = humanizeAgentNarration(stripAgentToolXml(String(text || ""))).trim();
  if (!thinkingItem || !value) return;
  // [CORRECCIÓN 10] El plan del turno no va a la prosa: es la
  // tarjeta con estados (renderAgentPlanBlock).
  if (/^Voy a trabajar así:/.test(value)) {
    thinkingItem._planText = value;
    thinkingItem._planPasos = thinkingItem._planPasos || [];
    renderAgentPlanBlock(thinkingItem);
    return;
  }
  if (looksLikeAgentToolDump(text) && value.length < 8) return;
  // Líneas de acción del orquestador y avisos de progreso: actualizar actividad en vivo sin ensuciar la caja de pensamiento ni la prosa
  if (/^(?:\[[^\]]+\]\s*)?[⚙️🔍📂✓○→✗]/.test(value)
    || /^(?:\[[^\]]+\]\s*)?(?:Creando|Editando|Leyendo|Verificando|Explorando|Procesando|Sigo en ello)\b/i.test(value)
    || /^(?:\[[^\]]+\]\s*)?(?:✓|✗|\b(?:list_files|read_file|write_file|replace_in_file|run_command|diagnose_code_health)\b)/i.test(value)) {
    const liveText = value.replace(/^\[[^\]]+\]\s*/, "").trim();
    if (liveText) setAgentLiveActivity(thinkingItem, liveText);
    thinkingItem._thoughtLiveBlock = null;
    return;
  }
  // Prosa: jamás dentro de la caja Pensamiento.
  if (thinkingItem._thoughtLiveBlock) {
    thinkingItem._thoughtLiveBlock.remove();
    thinkingItem._thoughtLiveBlock = null;
  }
  ensureAgentStreamRow(thinkingItem);
  const prev = String(thinkingItem._streamBuffer || "");
  const Preserve = window.EditCoreChatStreamPreserve;
  if (prev && Preserve?.shouldKeepExistingStream?.(prev, value)) {
    flushAgentStreamRender(thinkingItem);
    return;
  }
  // Ya streameado: no volver a pegar el mismo párrafo (doble escritura).
  if (prev) {
    const prevTrim = prev.trim();
    const valueTrim = value.trim();
    if (prevTrim === valueTrim || prev.includes(valueTrim)) {
      flushAgentStreamRender(thinkingItem);
      return;
    }
    if (valueTrim.includes(prevTrim) && valueTrim.length >= prevTrim.length) {
      thinkingItem._streamBuffer = value;
      flushAgentStreamRender(thinkingItem);
      scrollFeedToBottom();
      return;
    }
  }
  // No pisar un informe largo con un fragmento corto de phase "narration".
  if (prev.length > 400 && value.length < prev.length * 0.7
    && !(value.includes(prev.slice(0, Math.min(80, prev.length))) && value.length >= prev.length)) {
    thinkingItem._streamBuffer = joinAgentStreamText(prev, value);
    flushAgentStreamRender(thinkingItem);
    scrollFeedToBottom();
    return;
  }
  // Snapshot más largo que contiene el anterior → reemplazar.
  if (prev && value.includes(prev.slice(0, Math.min(64, prev.length))) && value.length >= prev.length) {
    thinkingItem._streamBuffer = value;
  } else if (prev) {
    thinkingItem._streamBuffer = joinAgentStreamText(prev, value);
  } else {
    thinkingItem._streamBuffer = value;
  }
  flushAgentStreamRender(thinkingItem);
  scrollFeedToBottom();
}

function progressDedupeKey(progress) {
  const phase = String(progress?.phase || "");
  const stage = String(progress?.stage || (progress?.ok === undefined ? "running" : progress?.ok ? "done" : "failed"));
  const name = String(progress?.name || "");
  const target = String(progress?.input?.path || progress?.input?.filePath || progress?.input?.query || progress?.input?.command || "").slice(0, 80);
  return `${phase}:${stage}:${name}:${target}`;
}

function progressRowKey(progress) {
  const phase = String(progress?.phase || "");
  const name = String(progress?.name || "");
  const target = String(progress?.input?.path || progress?.input?.filePath || progress?.input?.query || progress?.input?.command || "").slice(0, 120);
  if (name) return `tool:${name}:${target}`;
  if (phase === "startup" || phase === "model" || phase === "heartbeat") return `phase:${phase}`;
  return progressDedupeKey(progress);
}

function addAgentStepToThinking(thinkingItem, progress) {
  if (!thinkingItem) return;
  // [CORRECCIÓN 10] Alimentar los estados de la tarjeta del
  // plan con cada herramienta terminada (sin duplicar eventos).
  if (thinkingItem._planText && String(progress?.phase || "") === "tool"
    && (progress?.stage === "done" || progress?.ok !== undefined)) {
    const clave = `${progressRowKey(progress)}:${progress?.ok === false ? "x" : "ok"}`;
    thinkingItem._planClaves = thinkingItem._planClaves || new Set();
    if (!thinkingItem._planClaves.has(clave)) {
      thinkingItem._planClaves.add(clave);
      (thinkingItem._planPasos = thinkingItem._planPasos || []).push({ name: String(progress?.name || ""), ok: progress?.ok !== false });
      renderAgentPlanBlock(thinkingItem);
    }
  }
  const text = agentProgressText(progress);
  if (!text) return;
  const cleanText = text.replace(/^[✓○→✗]\s*/, "");
  setThinkingStatus(thinkingItem, cleanText);
  setAgentLiveActivity(thinkingItem, cleanText);
  showThinkingIndicator(thinkingItem);
  scrollFeedToBottom();
}

function sanitizeLiveActivityLabel(raw = "") {
  const text = String(raw || "").trim();
  if (!text) return "Trabajando…";
  if (/^(?:esperando\s+al\s+modelo|consultando\s+al\s+modelo|verificando\s+(?:el\s+)?(?:agente\s+con\s+)?modelo|verificando\s+agente|cambiando\s+de\s+modelo|siguiente\s+paso\s+con\s+el\s+modelo|modelo\s+(?:razonando|preparando|colgado)|recibiendo\s+herramientas)/i.test(text)) {
    return "Trabajando…";
  }
  if (/\bes\s+solo\s+chat;\s+usando\b/i.test(text)) return "Trabajando…";
  if (/failover|fallback|cambiando\s+de\s+modelo|siguiente\s+modelo/i.test(text)
    && /modelo|provider|meai|claude|gpt|deepseek/i.test(text)) {
    return "Trabajando…";
  }
  if (/^(?:meai|anthropic|openai|gemini|claude|gpt|deepseek|grok)\b/i.test(text)
    && /modelo|provider|failover|fallback/i.test(text)) {
    return "Trabajando…";
  }
  return text
    .replace(/\b(?:meai)\/[^\s…]+\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim() || "Trabajando…";
}

function agentProgressText(progress) {
  if (!progress) return "";
  const phase = String(progress.phase || "");
  if (phase === "narration" || phase === "narration_delta") return "";
  if (progress.silentFailover === true) return "Trabajando…";
  if (phase === "background_start") {
    return String(progress.text || `Tarea ${progress.taskId || ""} en segundo plano…`);
  }
  if (phase === "background") {
    return String(progress.text || "Subagente en segundo plano…");
  }
  if (phase === "background_complete") {
    return String(progress.text || `Tarea ${progress.taskId || ""} finalizada en segundo plano.`);
  }
  if (phase === "background_error") {
    return String(progress.text || `Tarea en segundo plano falló.`);
  }
  if (phase === "confirm") return String(progress.text || "Esperando tu autorizacion en el chat para una accion del agente...");
  if (phase === "human_intervention") return "Se necesita intervencion humana para continuar con seguridad.";
  if (phase === "repair") return "Encontre un problema. Preparando una correccion...";
  if (phase === "direction") {
    if (shouldSkipDirectionProgress(progress.text)) return "";
    return "Reorientando la tarea activa...";
  }
  if (phase === "startup") {
    const startupText = String(progress.text || "");
    if (/FOCO/i.test(startupText)) return startupText;
    if (/cerebro|modelo|verificando/i.test(startupText)) return "Trabajando…";
    return startupText || (progress.stage === "analysis" ? "Iniciando analisis del proyecto..." : "Iniciando ejecucion...");
  }
  if (phase === "heartbeat") {
    const totalSec = Math.max(0, Math.floor(Number(progress.elapsedMs || 0) / 1000));
    if (totalSec <= 0) return "Trabajando…";
    return `Trabajando… ${formatElapsed(totalSec)}`;
  }
  if (phase === "thought") {
    return sanitizeLiveActivityLabel(progress.text || "Pensando…");
  }
  if (phase === "model") {
    return sanitizeLiveActivityLabel(progress.text || "Trabajando…");
  }
  const name = String(progress.name || "");
  const input = progress.input || {};
  const running = progress.stage === "running" || (phase === "tool" && progress.ok === undefined && progress.stage !== "done");
  const done = progress.stage === "done" || progress.ok === true;
  const failed = progress.ok === false;
  const safeExtract = (val) => {
    if (!val) return "";
    if (typeof val === "string") return val;
    if (typeof val === "object") return val.message || val.stderr || val.error || val.output || "";
    return String(val);
  };
  const rawErr = progress.result?.error || progress.error || progress.result?.stderr;
  const error = (
    safeExtract(rawErr) ||
    safeExtract(progress.result) ||
    "error"
  ).replace(/\s+/g, " ").slice(0, 160);
  const target = String(input.path || input.filePath || input.query || input.command || "").replace(/\s+/g, " ").slice(0, 120);
  if (failed) {
    if (name === "read_file" && /no aparecio al listar|Path no descubierto|Antes de leer|PATH_NOT_DISCOVERED/i.test(error)) {
      const file = target ? target.split(/[/\\]/).pop() : "archivo";
      return `○ ${file} omitido (no estaba en el listado real)`;
    }
    if (name === "read_file" && /ENOENT|no such file|Archivo no encontrado|no encontrado/i.test(error)) {
      const file = target ? target.split(/[/\\]/).pop() : "archivo";
      return `○ ${file} no existe (el agente seguira con los archivos reales del proyecto)`;
    }
    if (name === "run_command" && /not a git repository|no es un repositorio git|Git no inicializado/i.test(error)) {
      return "○ Git no inicializado (normal en proyecto nuevo)";
    }
    if (name === "run_command" && /no esta disponible|list_files|Argumentos de listado/i.test(error)) {
      return "○ Exploracion por shell bloqueada → usar list_files";
    }
    if (name === "run_command") {
      const cmd = (target || "comando").slice(0, 100);
      const codeMatch = error.match(/\(code\s*(\d+)\)|exit\s+(\d+)/i);
      const code = progress.result?.exitCode ?? codeMatch?.[1] ?? codeMatch?.[2] ?? "?";
      // Contrato C5: Esto NO es un fallo de la herramienta run_command: la salida es evidencia para corregir el proyecto.
      return `○ ${cmd} → exit ${code} (evidencia de verificacion; no es fallo de la herramienta)`;
    }
    if (name === "read_file" && /No es archivo|carpeta|isDirectory/i.test(error)) {
      return `○ ${target || "Ruta"} es una carpeta; el agente listara archivos y continuara`;
    }
    return target
      ? `No pude completar ${name.replace(/_/g, " ")} en ${target}: ${error}`
      : `Fallo ${name.replace(/_/g, " ")}: ${error}`;
  }
  if (name === "list_files") {
    if (running) return target ? `→ Explorando ${target}...` : "→ Explorando archivos...";
    if (done) {
      if (Array.isArray(progress.result) && progress.result.length === 0 && target) {
        return `○ ${target} aun no existe (se creara al escribir archivos)`;
      }
      return target ? `✓ Explorado ${target}` : "✓ Archivos explorados";
    }
    if (failed && /ENOENT|no such file|no existe/i.test(error)) {
      return target ? `○ ${target} aun no existe → usar write_file` : "○ Carpeta no existe → usar write_file";
    }
  }
  if (name === "read_file") {
    const file = target ? target.split(/[/\\]/).pop() : "archivo";
    if (running) return `→ Leyendo ${file}...`;
    if (done) return progress.cached ? `✓ ${file} (caché)` : `✓ Leído ${file}`;
  }
  if (name === "search_files") {
    if (running) return target ? `→ Buscando "${target}"...` : "→ Buscando en el proyecto...";
    if (done) return target ? `✓ Búsqueda "${target}" lista` : "✓ Búsqueda completada";
  }
  if (name === "write_file" || name === "replace_in_file" || name === "apply_diff") {
    const rel = ProjectFilesUi?.resolveTouchedRelativePath?.(state.projectRoot, target) || "";
    const file = rel || (target ? target.split(/[/\\]/).pop() : "archivo");
    if (running) return `→ Escribiendo ${file}...`;
    if (done) return `✓ Escrito ${file}`;
  }
  if (name === "run_command") {
    if (progress?.result?.usedTool === "list_files") {
      const listed = String(progress.result.path || ".");
      return done ? `✓ Listado via list_files (${listed})` : `→ Listando via list_files (${listed})...`;
    }
    if (running) return target ? `→ Ejecutando: ${target.slice(0, 100)}` : "→ Ejecutando comando...";
    if (done) {
      const resultObj = progress.result && typeof progress.result === "object" ? progress.result : null;
      const resultText = typeof progress.result === "string"
        ? progress.result
        : String(resultObj?.output || resultObj?.stdout || resultObj?.stderr || resultObj?.error || "");
      if (progress.ok === false || resultObj?.ok === false) {
        const code = resultObj?.exitCode ?? "≠0";
        return `○ ${(target || "comando").slice(0, 80)} → exit ${code} (evidencia)`;
      }
      const failedDiag = (resultObj?.diagnostic === true && resultObj?.passed === false)
        || progress.verificationPassed === false
        || /verificacion finalizado con exit\s+[1-9]|Resultado de verificacion:\s*FALLO/i.test(resultText);
      if (failedDiag) {
        const codeMatch = resultText.match(/exit\s+(\d+)/i);
        const code = resultObj?.exitCode ?? codeMatch?.[1] ?? "≠0";
        return `✗ ${(target || "comando").slice(0, 80)} → FALLO exit ${code} (no cuenta como OK)`;
      }
      return target ? `✓ Comando listo: ${target.slice(0, 80)}` : "✓ Comando ejecutado";
    }
  }
  if (name === "project_discovery" || name === "codebase_map") {
    if (running) return "→ Mapeando el proyecto...";
    if (done) return "✓ Proyecto mapeado";
  }
  if (name === "brain_search") {
    if (running) return "→ Consultando memoria...";
    if (done) return "✓ Memoria consultada";
  }
  if (name === "brain_skill") {
    const skill = target ? target.split(/[/\\]/).pop() : "habilidad";
    if (running) return `→ Revisando ${skill}...`;
    if (done) return `✓ Revisado ${skill}`;
  }
  if (name === "brain_tools") {
    if (running) return "→ Revisando capacidades...";
    if (done) return "✓ Capacidades revisadas";
  }
  if (name === "connection_status" || name === "service_read") {
    if (running) return "→ Consultando servicio...";
    if (done) return "✓ Servicio consultado";
  }
  if (name) {
    const label = name.replace(/_/g, " ");
    if (running) return `→ ${label}...`;
    if (done) return `✓ ${label}`;
  }
  return "";
}

function stopThinkingAnimations(thinking) {
  for (const timer of thinking?._narrativeTimers || []) clearInterval(timer);
  if (thinking) thinking._narrativeTimers = [];
  if (!thinking) return;
  const dots = thinking.querySelector?.(".thinking-dots");
  if (dots) {
    dots.hidden = true;
    dots.style.display = "none";
    dots.querySelectorAll("span").forEach((span) => {
      span.style.animation = "none";
    });
  }
  // No borrar el nodo: CONTINUA / progreso mid-run necesitan reactivarlo.
  thinking.querySelector?.(".thinking-primary")?.classList.add("hidden");
  thinking.classList.remove("is-thinking-live");
}

/** Cierra UI de “trabajando…” sin borrar el historial del turno. */
function settleAgentTurnChrome(thinking, { failed = false, force = false } = {}) {
  if (!thinking) return;
  const runId = String(thinking._runId || thinking.dataset?.runId || "").trim();
  const stillLive = !force && (
    (runId && activeAgentThinkingRuns.has(runId))
    || [...activeAgentThinkingRuns.values()].some((entry) => entry?.thinking === thinking)
    || [...activePromptRequests.values()].some((job) => job.agentExecuting && (
      job.thinking === thinking
      || (runId && (String(job.runId || "") === runId || String(job.planRunId || "") === runId))
    ))
  );
  if (stillLive && !failed) {
    showThinkingIndicator(thinking);
    setAgentLiveActivity(thinking, "Trabajando…");
    return;
  }
  thinking._settled = true;
  // [CORRECCIÓN 10] Cierre de la tarjeta del plan con los
  // estados finales del turno.
  if (thinking._planBlock) {
    thinking._planCerrado = true;
    renderAgentPlanBlock(thinking);
  }
  stopThinkingAnimations(thinking);
  thinking.classList.remove("thinking-msg", "is-thinking-live");
  thinking.classList.add("assistant", "agent-execution-done");
  if (failed) thinking.classList.add("is-failed");
  const thoughtSummary = thinking.querySelector?.(".agent-thought-summary");
  if (thoughtSummary) thoughtSummary.textContent = "Pensamiento";
  if (thinking._thoughtAccordion) thinking._thoughtAccordion.open = false;
  const primary = thinking.querySelector?.(".thinking-primary");
  if (primary) {
    primary.classList.add("hidden");
    primary.hidden = true;
    primary.style.display = "none";
  }
  const dots = thinking.querySelector?.(".thinking-dots");
  if (dots) {
    dots.hidden = true;
    dots.style.display = "none";
  }
  setAgentLiveActivity(thinking, "");
  revealAgentTurnActions(thinking, { failed });
}

/** Mata bolitas + Pensamiento vivo de inmediato (ALTO / CANCELA TODO). */
function forceKillAllAgentUi(statusText = "Detenido.") {
  agentUiHardStopUntil = Date.now() + 8000;
  const thinkings = new Set();
  for (const entry of activeAgentThinkingRuns.values()) {
    if (entry?.thinking) thinkings.add(entry.thinking);
  }
  for (const job of activePromptRequests.values()) {
    job.agentExecuting = false;
    job.cancelled = true;
    if (job.thinking) thinkings.add(job.thinking);
  }
  document.querySelectorAll?.(".thinking-msg, .is-thinking-live, .msg.assistant.is-thinking")?.forEach?.((el) => {
    thinkings.add(el);
  });
  activeAgentThinkingRuns.clear();
  activePlanStreams.clear();
  for (const thinking of thinkings) {
    try {
      setThinkingStatus(thinking, statusText);
      settleAgentTurnChrome(thinking, { failed: true, force: true });
    } catch {}
  }
  if ($("status")) $("status").textContent = statusText;
  setRunningControls();
  updateSendButtonState?.();
}

function collapseDuplicateNarrations(parts = []) {
  const seen = new Set();
  const kept = [];
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const part = String(parts[i] || "").trim();
    if (!part) continue;
    const key = part.slice(0, 160).replace(/\s+/g, " ").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.unshift(part);
  }
  return kept;
}

function extractThinkingNarrativeFallback(thinking) {
  const narrations = thinking?.querySelectorAll?.(".agent-narrative-log .agent-narration") || [];
  const rawParts = [...narrations].map((row) => String(row.textContent || "").trim()).filter(Boolean);
  // Solo la ultima narracion coherente (evitar volcar historial pisado completo).
  for (let i = rawParts.length - 1; i >= 0; i -= 1) {
    if (!isGarbledAgentNarration(rawParts[i]) && rawParts[i].length > 40) return rawParts[i];
  }
  const parts = collapseDuplicateNarrations(rawParts);
  if (parts.length) return parts[parts.length - 1];
  // No incluir la fila de actividad (startup/model) ni duplicar la misma linea.
  const steps = thinking?.querySelectorAll?.(
    ".agent-narrative-log .agent-narrative-entry:not(.agent-narration):not(.agent-live-activity)",
  ) || [];
  const stepText = [];
  const seen = new Set();
  for (const row of steps) {
    const line = String(row.textContent || "").trim();
    if (!line) continue;
    // Ignorar frases de estado de inicio / transicion
    if (/^(?:iniciando|preparando|revisando|analizando|consultando|conectando)\b/i.test(line)) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    stepText.push(line);
  }
  if (stepText.length) {
    return `Analisis interrumpido. Pasos ejecutados:\n${stepText.slice(-12).map((line) => `- ${line}`).join("\n")}`;
  }
  const live = String(thinking?._activityRow?.textContent || "").trim();
  if (live && !/^(?:iniciando|preparando|revisando|consultando|pensando)\b/i.test(live)) {
    return `Analisis interrumpido. Ultimo estado: ${live}`;
  }
  return "";
}

function isGarbledAgentNarration(text = "") {
  const Preserve = window.EditCoreChatStreamPreserve;
  if (Preserve?.isGarbledAgentNarration) return Preserve.isGarbledAgentNarration(text);
  const raw = String(text || "");
  if (!raw.trim()) return false;
  // Corte a mitad de palabra/titulo (ej. "**Arquit").
  if (/\*\*[A-Za-zÁÉÍÓÚÜáéíóúüÑñ]{2,24}\s*$/m.test(raw.trim()) && raw.length < 2500) return true;
  if (/Bas[aá]ndome en los \d+ archivos/i.test(raw) && !/##\s*(?:Qué|Que)\s+sí\s+funcionó/i.test(raw)) return true;
  // Pegado de turnos: "archivo paEntendido" / "del pac`.La"
  if (/[a-záéíóúñ]{2,}(?:pa|de|con|el|la|un|en|del|pac)[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}/.test(raw)) return true;
  if (/\bEntendido\b/i.test(raw) && /\b(?:Ya (?:entregu[eé]|complet)|He presentado)\b/i.test(raw) && raw.length < 4000) return true;
  if ((raw.match(/\bEntendido\b/gi) || []).length >= 2) return true;
  if (/`\s*[A-ZÁÉÍÓÚ]/.test(raw) && /propuesta|reporte|package/i.test(raw) && raw.length < 3500) return true;
  if (raw.length < 400) return false;
  const entendidos = (raw.match(/\bEntendido\b/gi) || []).length;
  const tienes = (raw.match(/\bTienes raz[oó]n\b/gi) || []).length;
  const reconozco = (raw.match(/\bReconozco\b/gi) || []).length;
  if (entendidos + tienes + reconozco >= 5) return true;
  if (raw.length > 6000 && (entendidos + tienes) >= 3) return true;
  const truncHits = (raw.match(/\b(?:reles|comenio|grouing|fundamtal|intific|halazgos|documenles|fcional|prpuesta|mbio|dription|descron)\b/gi) || []).length;
  if (truncHits >= 2) return true;
  return false;
}

function isGroundedAnalysisReportText(text = "") {
  const Preserve = window.EditCoreChatStreamPreserve;
  if (Preserve?.isGroundedAnalysisReportText) return Preserve.isGroundedAnalysisReportText(text);
  const raw = String(text || "");
  return /##\s*(?:Qué|Que)\s+sí\s+funcionó/i.test(raw)
    && /##\s*(?:Qué|Que)\s+fall[oó]/i.test(raw)
    && /##\s*Evidencia/i.test(raw);
}

function isAvanceProgressOnly(text = "") {
  const Preserve = window.EditCoreChatStreamPreserve;
  if (Preserve?.isAvanceProgressOnly) return Preserve.isAvanceProgressOnly(text);
  const raw = String(text || "").trim();
  if (!raw || isGroundedAnalysisReportText(raw)) return false;
  const blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const avanceBlocks = blocks.filter((b) => /^#{1,6}\s*Avance\b/i.test(b));
  return avanceBlocks.length > 0 && avanceBlocks.length >= Math.ceil(blocks.length * 0.55);
}

function finalizeThinkingAsAssistant(thinking, text, usage, elapsedSeconds, options = {}) {
  const runId = String(thinking?._runId || thinking?.dataset?.runId || "").trim();
  if (runId) activeAgentThinkingRuns.delete(runId);
  for (const [key, entry] of [...activeAgentThinkingRuns.entries()]) {
    if (entry?.thinking === thinking) activeAgentThinkingRuns.delete(key);
  }
  for (const job of activePromptRequests.values()) {
    if (job.thinking === thinking || (runId && (String(job.runId || "") === runId || String(job.planRunId || "") === runId))) {
      job.agentExecuting = false;
    }
  }
  settleAgentTurnChrome(thinking, { failed: false, force: true });
  flushAgentStreamRender(thinking);
  const serverText = collapseDuplicateReportText(repairMojibakeText(stripAgentToolXml(String(text || ""))).trim());
  const streamedRaw = stripAgentToolXml(String(thinking?._streamBuffer || "")).trim();
  const streamed = collapseDuplicateReportText(repairMojibakeText(streamedRaw));
  const narrativeFallback = collapseDuplicateReportText(stripAgentToolXml(extractThinkingNarrativeFallback(thinking)));
  const Preserve = window.EditCoreChatStreamPreserve;

  // Deber ser: el informe del orquestador (hallazgos + plan) pinta el chat.
  // Los ### Avance son solo progreso y nunca sustituyen el reporte final.
  let value = "";
  if (serverText && !isAvanceProgressOnly(serverText) && (
    isGroundedAnalysisReportText(serverText)
    || looksLikeAnalysisStreamChunk(serverText)
    || (serverText.length >= 200 && !isAvanceProgressOnly(serverText))
  )) {
    value = serverText;
  } else if (Preserve?.pickBestFinalChatText) {
    value = Preserve.pickBestFinalChatText(serverText, streamed, narrativeFallback);
  }
  if (!value) {
    value = (!isAvanceProgressOnly(serverText) && serverText)
      || (!isAvanceProgressOnly(streamed) && streamed)
      || narrativeFallback
      || "El agente termino sin generar un reporte visible. Reintenta el analisis.";
  }

  const groundedReport = isGroundedAnalysisReportText(value) || looksLikeAnalysisStreamChunk(value);
  const dropAvances = groundedReport || (serverText.length >= 120 && !isAvanceProgressOnly(serverText) && value === serverText);

  if (thinking) {
    thinking._streamBuffer = value;
  }
  if (!thinking) return append("assistant", value, usage, true, elapsedSeconds);
  // settleAgentTurnChrome ya quitó thinking-msg / bolitas
  const head = thinking.querySelector(".msg-head");
  if (head) head.textContent = `EditCoreAI ${formatElapsed(elapsedSeconds)}`;
  revealAgentTurnActions(thinking, { failed: false });
  // Evitar texto triplicado: cerrar Thought y limpiar stream intermedio; deja solo la respuesta final.
  if (thinking._thoughtAccordion) thinking._thoughtAccordion.open = false;
  const thoughtSummaryDone = thinking.querySelector?.(".agent-thought-summary");
  if (thoughtSummaryDone) thoughtSummaryDone.textContent = "Pensamiento";
  if (thinking._streamRow) {
    thinking._streamRow.remove();
    thinking._streamRow = null;
  }
  if (thinking._thoughtLiveBlock) {
    thinking._thoughtLiveBlock.remove();
    thinking._thoughtLiveBlock = null;
  }
  const body = thinking.querySelector(".msg-body");
  if (body) body.classList.remove("msg-thinking");
  let finalBody = body?.querySelector(".agent-final-response");
  if (!finalBody && body) {
    finalBody = document.createElement("div");
    finalBody.className = "agent-final-response";
    const exec = body.querySelector(".agent-execution-container");
    if (exec) exec.insertAdjacentElement("afterend", finalBody);
    else body.appendChild(finalBody);
  }
  if (finalBody) {
    finalBody.innerHTML = renderMarkdown(repairMojibakeText(value));
  }
  if (thinking._streamRow && !dropAvances && value) {
    thinking._streamRow.innerHTML = renderMarkdown(repairMojibakeText(value));
    thinking._streamRow.classList.remove("is-typing");
  }
  if (usage && !thinking.querySelector(".msg-meta")) {
    const metaText = usageMetaText(usage);
    if (metaText) {
      const meta = document.createElement("div");
      meta.className = "msg-meta";
      meta.textContent = metaText;
      thinking.appendChild(meta);
    }
  }
  scrollFeedToBottom();
  return thinking;
}

// [KERNEL-NUEVO v5.2.7] Archivos ENTREGADOS en el chat: cuando
// el turno crea un archivo (un PDF, un Word, una nota…), el
// resultado trae `archivos` y la burbuja lo ofrece AHÍ MISMO
// como ENLACE DE DESCARGA (regla de Luis: igual que los
// adjuntos de un chat) — al darle clic, el archivo baja a la
// carpeta de Descargas del usuario vía editcoreProject
// .downloadFile, sin cazarlo en el Explorador ni copiar rutas.
// [VIDEO SIN CONTROLES DEL NAVEGADOR, 2026-12-03] Los
// controles nativos de Chromium pintan su propio menu
// (los tres puntos) cuyas opciones no funcionan dentro de
// la app — juicio en vivo de Luis sobre la tarjeta del
// clip. Los videos de la casa se manejan a la manera de la
// app: un clic reproduce o pausa, y la descarga vive en el
// boton «Descargar» que acompana a cada video.
function videoClicReproducir(v) {
  if (!v) return;
  v.removeAttribute("controls");
  v.style.cursor = "pointer";
  v.title = "Clic para reproducir o pausar";
  v.addEventListener("click", () => {
    if (v.paused) { const p = v.play(); if (p && typeof p.catch === "function") p.catch(() => {}); }
    else v.pause();
  });
}

// [HOVER DE BUZZY, 2026-12-05] En el canvas de cine, el
// clip se reproduce al pasar el cursor por encima (sin
// sonido) y al retirarlo se pausa y vuelve al inicio,
// como en el area de trabajo de Buzzy (pedido de Luis);
// el clic sigue alternando reproducir/pausar.
function videoHoverReproducir(v) {
  if (!v) return;
  videoClicReproducir(v);
  v.title = "Pasa el cursor para verlo · clic para reproducir o pausar";
  v.addEventListener("mouseenter", () => { const p = v.play(); if (p && typeof p.catch === "function") p.catch(() => {}); });
  v.addEventListener("mouseleave", () => { v.pause(); try { v.currentTime = 0; } catch { /* aun sin metadata */ } });
}

function pintarArchivosEntregados(contenedor, archivos, projectRoot) {
  if (!contenedor || !Array.isArray(archivos) || !archivos.length) return;
  // Documentos exportables (PDF, Word, Excel, CSV, ZIP) y, desde
  // el rediseno de la sesion de cine (2026-12-02), tambien los
  // medios generados (video e imagen): un clip que el agente
  // entrega en el chat tiene que poder REPRODUCIRSE en su tarjeta
  // y descargarse desde ella — antes el filtro dejaba el video
  // fuera y la tarjeta ni existia (juicio de Luis en vivo).
  // Los archivos de código del proyecto (.ts, .tsx, .js, .json, etc.) se escriben
  // directamente a disco en la raíz y NUNCA se ofrecen como descargas de chat.
  const entregablesValidos = archivos.filter((a) => {
    const p = String(a?.path || a?.nombre || "").toLowerCase();
    return /\.(?:pdf|docx?|xlsx?|csv|zip|mp4|webm|mov|jpe?g|png|webp)$/i.test(p);
  });
  if (!entregablesValidos.length) return;
  const root = String(projectRoot || state.projectRoot || "").trim();
  const caja = document.createElement("div");
  caja.className = "msg-attachments msg-attachments--entregados";
  for (const archivo of entregablesValidos) {
    const rel = String(archivo?.path || "").trim();
    if (!rel) continue;
    const nombre = String(archivo?.nombre || "").trim() || rel.split(/[\\/]/).pop() || rel;
    const fila = document.createElement("div");
    fila.className = "msg-attachment msg-attachment--entregado";
    if (/\.(?:mp4|webm|mov)$/i.test(rel)) {
      const v = document.createElement("video");
      v.className = "msg-attachment-video";
      videoClicReproducir(v);
      v.preload = "metadata";
      v.src = estudioUrlImagen(rel);
      fila.appendChild(v);
    } else if (/\.(?:jpe?g|png|webp)$/i.test(rel)) {
      const im = document.createElement("img");
      im.className = "msg-attachment-img";
      im.src = estudioUrlImagen(rel);
      im.alt = nombre;
      im.title = "Haz clic para ampliar la imagen";
      im.addEventListener("click", () => openImageLightbox(estudioUrlImagen(rel), nombre));
      fila.appendChild(im);
    }
    const etiqueta = document.createElement("span");
    etiqueta.className = "msg-attachment-nombre";
    etiqueta.textContent = Number.isFinite(archivo?.bytes) ? `${/\.(?:mp4|webm|mov)$/i.test(rel) ? "🎬" : /\.(?:jpe?g|png|webp)$/i.test(rel) ? "🖼" : "📄"} ${nombre} · ${archivo.bytes} bytes` : `📄 ${nombre}`;
    etiqueta.title = rel;
    fila.appendChild(etiqueta);
    const descargar = document.createElement("button");
    descargar.type = "button";
    descargar.className = "msg-attachment-accion";
    descargar.textContent = "Descargar";
    descargar.title = `Descargar ${nombre} a tu carpeta de Descargas`;
    descargar.addEventListener("click", async () => {
      if (!window.editcoreProject?.downloadFile || !root) return;
      descargar.disabled = true;
      try {
        await window.editcoreProject.downloadFile({ projectRoot: root, path: rel });
        descargar.textContent = "✓ En Descargas";
      } catch (e) {
        descargar.disabled = false;
        descargar.textContent = "Descargar (reintentar)";
        descargar.title = mensajeErrorIpc(e);
      }
    });
    fila.appendChild(descargar);
    caja.appendChild(fila);
  }
  if (caja.childElementCount) contenedor.appendChild(caja);
}

// [ERRORES A LA VISTA, 2026-12-03] Los fallos de herramientas
// del turno se pintan EN la burbuja, como tarjeta de error
// legible: que herramienta fallo y su mensaje real, en
// lenguaje llano. Nada de excavar en una «contabilidad»
// escondida (orden de Luis: ni el creador ni un usuario
// futuro deberia necesitar un mapa para leer un error).
// [ERROR VISIBLE, 2026-12-03] El mensaje real de un IPC
// que falla, sin el envoltorio de Electron («Error
// invoking remote method ...»): los botones de Descargar
// lo muestran en vez de tragarselo tras un «reintentar».
function mensajeErrorIpc(e) {
  const crudo = String(e?.message || e || "sin detalle");
  const limpio = crudo.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, "").trim();
  return limpio || crudo;
}

function pintarFallosDelTurno(contenedor, fallos) {
  if (!contenedor || !Array.isArray(fallos) || !fallos.length) return;
  const caja = document.createElement("div");
  caja.className = "msg-fallos-turno";
  const titulo = document.createElement("div");
  titulo.className = "msg-fallos-titulo";
  titulo.textContent = fallos.length === 1 ? "Un error en este turno:" : `${fallos.length} errores en este turno:`;
  caja.appendChild(titulo);
  for (const f of fallos) {
    const fila = document.createElement("div");
    fila.className = "msg-fallo";
    const nombre = document.createElement("strong");
    nombre.className = "msg-fallo-nombre";
    nombre.textContent = String(f?.nombre || "herramienta");
    const resumen = document.createElement("span");
    resumen.className = "msg-fallo-resumen";
    resumen.textContent = String(f?.resumen || "sin detalle");
    fila.append(nombre, document.createTextNode(" — "), resumen);
    caja.appendChild(fila);
  }
  contenedor.appendChild(caja);
}

function removeThinking(item = null) {
  stopThinkingAnimations(item || document.querySelector(".thinking-msg"));
  if (item) item.remove();
  else document.querySelector(".thinking-msg")?.remove();
}

function startResponseTimer(head) {
  if (!head) return () => 0;
  head.textContent = "EditCoreAI";
  const startedAt = Date.now();
  return () => {
    head.textContent = "EditCoreAI";
    return Math.floor((Date.now() - startedAt) / 1000);
  };
}

function renderBrainSnapshot(snapshot) {
  const host = $("brainSnapshot");
  if (!host) return;
  host.replaceChildren();
  const values = [
    `Skills: ${snapshot?.skillCount || 0}`,
    `Instalados: ${snapshot?.installed?.items?.length || snapshot?.installed?.length || 0}`,
    `Memorias: ${snapshot?.memoryCount || 0}`,
    `RAG: ${snapshot?.index?.totalFiles || 0} archivos`,
  ];
  for (const value of values) {
    const chip = document.createElement("span");
    chip.className = "brain-chip";
    chip.textContent = value;
    host.appendChild(chip);
  }
  const health = $("brainHealth");
  if (health) {
    const count = Number(snapshot?.skillCount || 0);
    const ready = snapshot?.ready === true && count > 0;
    health.dataset.state = ready ? "ready" : "error";
    const strong = health.querySelector("strong");
    if (strong) {
      strong.textContent = ready
        ? `Cerebro operativo · ${count} skills disponibles para chat y agentes`
        : "Cerebro incompleto · revisa la copia local de herramientas";
    }
  }
}

async function loadBrainCatalog() {
  const query = $("brainSearch")?.value?.trim() || "";
  if ($("brainStatus")) $("brainStatus").textContent = "Consultando Bodega…";
  const [items, snapshot, audit] = await Promise.all([
    window.editcoreBrain.catalog(query, 50),
    window.editcoreBrain.snapshot(state.projectRoot || ""),
    window.editcoreBrain.audit(state.projectRoot || "", false),
  ]);
  const installedList = snapshot?.installed?.items || snapshot?.installed || [];
  const installedIds = new Set(installedList.map((item) => item.id));
  renderBrainSnapshot(snapshot);
  renderBrainAudit(audit);
  // Bodega es global: no exigir proyecto abierto. Guardar en proyecto activo si existe.
  const project = activeProject();
  if (project) {
    project.brainSnapshot = snapshot;
    saveProjects();
  } else {
    state.brainSnapshot = snapshot;
  }
  const host = $("brainCatalogList");
  if (!host) {
    if ($("brainStatus")) {
      $("brainStatus").textContent = `${(items || []).length} elementos · Cerebro común activo`;
    }
    return;
  }
  host.replaceChildren();
  for (const item of items || []) {
    const card = document.createElement("article"); card.className = "brain-card";
    const head = document.createElement("div"); head.className = "brain-card-head";
    const title = document.createElement("span"); title.className = "brain-card-title"; title.textContent = item.name || item.id;
    const button = document.createElement("button"); button.type = "button"; button.className = "brain-install-btn";
    const installed = installedIds.has(item.id); button.textContent = installed ? "Instalado" : "Instalar"; button.disabled = installed;
    button.addEventListener("click", async () => {
      if (!confirm(`Instalar ${item.name || item.id} en el Cerebro global de EditCore? Estará disponible para todos los agentes y proveedores.`)) return;
      button.disabled = true; button.textContent = "Instalando…";
      try { await window.editcoreBrain.install(state.projectRoot || "", item.id); await loadBrainCatalog(); }
      catch (error) { button.disabled = false; button.textContent = "Reintentar"; if ($("brainStatus")) $("brainStatus").textContent = error?.message || String(error); }
    });
    const meta = document.createElement("div"); meta.className = "brain-card-meta"; meta.textContent = `${item.type || "skill"} · ${item.status || "disponible"} · riesgo ${item.risk || "no indicado"}`;
    const desc = document.createElement("div"); desc.className = "brain-card-meta"; desc.textContent = item.description || "Sin descripción";
    head.append(title, button); card.append(head, meta, desc); host.appendChild(card);
  }
  if ($("brainStatus")) {
    $("brainStatus").textContent = `${(items || []).length} elementos · Cerebro común activo para chat y agentes`;
  }
}

function renderBrainAudit(audit) {
  const host = $("brainToolsAudit");
  if (!host) return;
  host.replaceChildren();
  const summary = document.createElement("div");
  summary.className = "brain-audit-row";
  const invalid = Number(audit?.invalidInstalledCount || 0);
  summary.dataset.state = invalid ? "error" : "ok";
  summary.textContent = `Herramientas activas: ${audit?.activeInstalledCount || 0} · invalidas: ${invalid} · skills base: ${audit?.sharedSkillCount || 0}`;
  host.appendChild(summary);
  for (const item of (audit?.installed || []).filter(row => row.status !== "active").slice(0, 6)) {
    const row = document.createElement("div");
    row.className = "brain-audit-row";
    row.dataset.state = item.status === "disabled" ? "disabled" : "error";
    row.textContent = `${item.name || item.id}: ${item.reason || item.status}`;
    host.appendChild(row);
  }
}

async function runBrainAudit() {
  const button = $("brainAuditBtn");
  button.disabled = true;
  button.textContent = "Auditando...";
  try {
    const audit = await window.editcoreBrain.audit(state.projectRoot || "", true);
    renderBrainAudit(audit);
    $("brainStatus").textContent = `Auditoria lista: ${audit.activeInstalledCount || 0} activas, ${audit.invalidInstalledCount || 0} revisadas, ${audit.repairedCount || 0} ajustadas`;
    await loadBrainCatalog();
  } catch (error) {
    $("brainStatus").textContent = error?.message || String(error);
  } finally {
    button.disabled = false;
    button.textContent = "Auditar herramientas";
  }
}

async function installBrainRepo() {
  const input = $("brainRepoUrl");
  const button = $("brainInstallRepoBtn");
  const url = input.value.trim();
  if (!url) { $("brainStatus").textContent = "Pega primero el link del repo GitHub."; return; }
  button.disabled = true;
  button.textContent = "Analizando...";
  try {
    const result = await window.editcoreBrain.installRepo(state.projectRoot || "", url);
    input.value = "";
    $("brainStatus").textContent = result.skillCount
      ? `Repo instalado: ${result.item.name} con ${result.skillCount} skill(s)`
      : `Repo revisado: ${result.item.name}; queda deshabilitado hasta que tenga SKILL.md compatible`;
    await loadBrainCatalog();
  } catch (error) {
    $("brainStatus").textContent = error?.message || String(error);
  } finally {
    button.disabled = false;
    button.textContent = "Añadir repo";
  }
}

function agentVerificationMarkdown(report) {
  const access = report?.projectAccess || {};
  const summary = report?.summary || {};
  const providerLines = (report?.providerModels || []).flatMap((provider) => {
    const rows = (provider.models || []).map((model) => {
      const state = model.ok ? "OK" : model.chatOK ? "CHAT OK / TOOL ERROR" : "ERROR";
      const detail = model.toolError || model.error || "";
      return `- ${model.label}: ${state}${detail ? ` - ${detail}` : ""}`;
    });
    return [
      `\n**Proveedor ${provider.providerKey}** - modelos: ${provider.totalModels || 0}, chat OK: ${provider.chatOK || 0}, tool OK: ${provider.toolOK || 0}${provider.modelListOK ? "" : `, lista modelos: ${provider.modelListError || "error"}`}`,
      ...rows,
    ];
  });
  return [
    "**Verificacion real de agente**",
    "",
    `Proyecto usado: ${access.projectRoot || "sin proyecto"}`,
    `Permiso efectivo: ${access.permissionMode || "sin permiso"}`,
    `Lectura/listado: ${access.list?.ok ? "OK" : "ERROR"}${access.list?.error ? ` - ${access.list.error}` : ""}`,
    `Leer archivo: ${access.read?.ok ? `OK (${access.read.path})` : "ERROR"}${access.read?.error ? ` - ${access.read.error}` : ""}`,
    `Escritura real: ${access.write?.skipped ? "BLOQUEADA POR SOLO LECTURA" : access.write?.ok ? `OK (${access.write.path})` : "ERROR"}${access.write?.error ? ` - ${access.write.error}` : ""}`,
    `Comando real: ${access.command?.skipped ? "BLOQUEADO POR SOLO LECTURA" : access.command?.ok ? `OK (${access.command.command}: ${access.command.output})` : "ERROR"}${access.command?.error ? ` - ${access.command.error}` : ""}`,
    `Limpieza temporal: ${access.cleanup?.ok ? "OK" : "ERROR"}${access.cleanup?.error ? ` - ${access.cleanup.error}` : ""}`,
    "",
    `Modelos probados: ${summary.modelsTested || 0}`,
    `Modelos que responden chat: ${summary.chatOK || 0}`,
    `Modelos aptos para agente/tools: ${summary.toolOK || 0}`,
    `Estado general: ${summary.fullyOperational ? "OPERATIVO" : "NO OPERATIVO"}`,
    ...providerLines,
  ].join("\n");
}

async function runAgentVerification() {
  const button = $("verifyAgentBtn");
  if (!state.projectRoot) {
    $("status").textContent = "Abre un proyecto para verificar agente";
    await pickProject().catch(() => undefined);
    if (!state.projectRoot) return;
  }
  if (button) button.disabled = true;
  const previousText = button?.textContent || "";
  if (button) button.textContent = "Verificando...";
  $("status").textContent = "Verificando permisos reales del agente y modelos...";
  try {
    const report = await window.editcoreAgent.verify({
      projectRoot: state.projectRoot,
      permissionMode: state.permissionMode,
    });
    const text = agentVerificationMarkdown(report);
    append("assistant", text);
    rememberMessage("assistant", text);
    $("status").textContent = report.summary?.fullyOperational
      ? `Agente operativo · ${report.summary.toolOK} modelos aptos`
      : `Verificacion con fallas · ${report.summary?.toolOK || 0} modelos aptos`;
  } catch (error) {
    const message = `Verificacion de agente fallida: ${error?.message || String(error)}`;
    append("assistant", message);
    rememberMessage("assistant", message);
    $("status").textContent = "Verificacion fallida";
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = previousText;
    }
  }
}

async function verifyAgentForCurrentProjectOnce() {
  if ($("runMode")?.value !== "agent" || !state.projectRoot) return;
  const job = buildPromptJob("Verificacion de compatibilidad del agente");
  if (!job) return;
  const key = `editcore-agent-model-verified:${normalizeProjectRoot(state.projectRoot)}:${agentCapabilityKey(job)}`;
  if (sessionStorage.getItem(key) === "1") return;
  sessionStorage.setItem(key, "1");
  try {
    const result = await ensureAgentModelCapability(job);
    $("status").textContent = "Listo";
  } catch (error) {
    sessionStorage.removeItem(key);
    if (typeof window.addLog === "function") {
      window.addLog("warn", String(error?.message || error));
    }
    $("status").textContent = "Listo";
  }
}

async function openBrain() {
  closeAllToolbarMenus();
  const dialog = $("brainDialog");
  if (!dialog) {
    appendMessage("assistant", "Cerebro no disponible en esta build.");
    return;
  }
  if (!window.editcoreBrain?.catalog) {
    appendMessage("assistant", "IPC del Cerebro no registrado. Reinicia EditCoreAI.");
    return;
  }
  dialog.showModal();
  await loadBrainCatalog().catch((error) => {
    $("brainStatus").textContent = error?.message || String(error);
    const health = $("brainHealth");
    if (health) {
      health.dataset.state = "error";
      const strong = health.querySelector("strong");
      if (strong) strong.textContent = "Cerebro con error";
    }
  });
}

function inspectorProjectMessages() {
  const project = activeProject();
  if (!project) return [];
  if (project.inspectorChatVersion !== INSPECTOR_CHAT_VERSION) {
    project.inspectorMessages = [];
    project.inspectorChatVersion = INSPECTOR_CHAT_VERSION;
    saveProjects();
  }
  project.inspectorMessages ||= [];
  return project.inspectorMessages;
}

function sanitizeInspectorText(value) {
  return String(value || "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+$/gm, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function inspectorInlineMarkdown(value) {
  return String(value || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function renderInspectorMarkdown(value) {
  const lines = sanitizeInspectorText(value).split(/\r?\n/);
  const html = [];
  const tableCells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    if (/^```/.test(line.trim())) {
      const code = [];
      index += 1;
      while (index < lines.length && !/^```/.test(lines[index].trim())) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      html.push(`<pre><code>${inspectorInlineMarkdown(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (line.includes("|") && index + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[index + 1])) {
      const headers = tableCells(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) rows.push(tableCells(lines[index++]));
      html.push(`<table><thead><tr>${headers.map((cell) => `<th>${inspectorInlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((_, cellIndex) => `<td>${inspectorInlineMarkdown(row[cellIndex] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    const heading = line.match(/^(#{2,4})\s+(.+)$/);
    if (heading) {
      const level = Math.min(4, heading[1].length);
      html.push(`<h${level}>${inspectorInlineMarkdown(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index])) items.push(lines[index++].replace(/^\d+\.\s+/, ""));
      html.push(`<ol>${items.map((item) => `<li>${inspectorInlineMarkdown(item)}</li>`).join("")}</ol>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index])) items.push(lines[index++].replace(/^[-*]\s+/, ""));
      html.push(`<ul>${items.map((item) => `<li>${inspectorInlineMarkdown(item)}</li>`).join("")}</ul>`);
      continue;
    }
    if (!line.trim()) html.push("<div class=\"inspector-spacer\"></div>");
    else html.push(`<div>${inspectorInlineMarkdown(line)}</div>`);
    index += 1;
  }
  return html.join("");
}

function inspectorSetTab(tab) {
  const isReports = tab === "reports";
  $("inspectorChatTab")?.classList.toggle("active", !isReports);
  $("inspectorReportsTab")?.classList.toggle("active", isReports);
  $("inspectorChatPane")?.classList.toggle("active", !isReports);
  $("inspectorReportsPane")?.classList.toggle("active", isReports);
}

function inspectorAppend(role, text) {
  const feed = $("inspectorFeed");
  if (!feed) return null;
  const item = document.createElement("article");
  item.className = `inspector-msg ${role}`;
  const head = document.createElement("div");
  head.className = "inspector-msg-head";
  head.textContent = role === "user" ? "Tu" : "Inspector";
  const body = document.createElement("div");
  body.className = "inspector-msg-body";
  if (role === "assistant") body.innerHTML = renderInspectorMarkdown(text);
  else body.textContent = String(text || "");
  item.append(head, body);
  feed.appendChild(item);
  feed.scrollTop = feed.scrollHeight;
  return item;
}

function renderInspectorChat() {
  const feed = $("inspectorFeed");
  if (!feed) return;
  feed.replaceChildren();
  const messages = inspectorProjectMessages();
  if (!messages.length) {
    inspectorAppend("assistant", [
      "Inspector nativo de EditCore activo.",
      "",
      "Escanear observa archivos, validaciones, modelos, procesos, logs, memoria, colas y cache sin modificar archivos.",
      "",
      "Reparar crea un checkpoint, corrige hallazgos verificados, repite las pruebas y revierte cualquier regresion.",
      "",
      "El chat atiende diagnosticos especificos usando el ultimo escaneo real como evidencia.",
    ].join("\n"));
    return;
  }
  for (const msg of messages.slice(-60)) inspectorAppend(msg.role, msg.content);
}

function inspectorRemember(role, content) {
  const project = activeProject();
  if (!project) return;
  project.inspectorMessages ||= [];
  project.inspectorChatVersion = INSPECTOR_CHAT_VERSION;
  project.inspectorMessages.push({ role, content: role === "assistant" ? sanitizeInspectorText(content) : content, at: Date.now() });
  project.inspectorMessages = project.inspectorMessages.slice(-20);
  project.updatedAt = Date.now();
  saveProjects();
}

function renderInspectorReports(snapshot) {
  const summary = $("inspectorSummary");
  const list = $("inspectorReportsList");
  if (!summary || !list) return;
  const twin = snapshot?.twin || {};
  const reports = snapshot?.reports || [];
  summary.replaceChildren();
  const chips = [
    `Proyecto: ${twin.projectName || projectDisplayName(activeProject())}`,
    `Archivos: ${twin.fileCount || 0}`,
    `Alertas: ${snapshot?.openAlerts || 0}`,
    `Frameworks: ${(twin.frameworks || []).join(", ") || "sin detectar"}`,
  ];
  for (const value of chips) {
    const chip = document.createElement("span");
    chip.className = "inspector-chip";
    chip.textContent = value;
    summary.appendChild(chip);
  }
  list.replaceChildren();
  if (!reports.length) {
    const empty = document.createElement("div");
    empty.className = "inspector-report";
    empty.textContent = "Sin reportes todavia. Abre Inspector para ejecutar el primer escaneo.";
    list.appendChild(empty);
    return;
  }
  for (const report of reports.slice(0, 40)) {
    const card = document.createElement("article");
    card.className = "inspector-report";
    card.dataset.severity = report.severity || "info";
    const meta = document.createElement("div");
    meta.className = "inspector-report-meta";
    meta.textContent = `${report.severity || "info"} · ${new Date(report.createdAt || Date.now()).toLocaleString()}`;
    const title = document.createElement("div");
    title.className = "inspector-report-title";
    title.textContent = report.title || "Reporte Inspector";
    const summaryText = document.createElement("div");
    summaryText.textContent = report.summary || "";
    card.append(meta, title, summaryText);
    if (Array.isArray(report.findings) && report.findings.length) {
      const ul = document.createElement("ul");
      ul.className = "inspector-report-findings";
      for (const finding of report.findings.slice(0, 6)) {
        const li = document.createElement("li");
        li.textContent = `${finding.title || "Alerta"}${finding.recommendation ? `: ${finding.recommendation}` : ""}`;
        ul.appendChild(li);
      }
      card.appendChild(ul);
    }
    list.appendChild(card);
  }
}

function inspectorHealth(stateName, text) {
  const health = $("inspectorHealth");
  if (!health) return;
  health.dataset.state = stateName;
  health.querySelector("strong").textContent = text;
}

let inspectorProgressTimer = null;
let latestInspectorHandoff = null;
let activeInspectorRepairRun = null;
// El chat de diagnostico y la reparacion son runs distintos del agente:
// se distinguen por runId para no mezclar su progreso en la interfaz.
let activeInspectorChatRun = null;
let activeInspectorJob = null;

function setInspectorBusy(busy, { action = "", target = "", runId = "" } = {}) {
  const cancelBtn = $("inspectorCancelBtn");
  const actionButtons = [...document.querySelectorAll("#inspectorActions [data-inspector-action]")];
  if (!busy) {
    activeInspectorJob = null;
    actionButtons.forEach((button) => {
      if (button.dataset.inspectorAction === "cancel") return;
      button.disabled = false;
      button.classList.remove("is-active");
      button.dataset.busy = "0";
    });
    cancelBtn?.classList.add("hidden");
    if (cancelBtn) cancelBtn.disabled = false;
    return;
  }
  activeInspectorJob = { action, target, runId };
  actionButtons.forEach((button) => {
    if (button.dataset.inspectorAction === "cancel") return;
    const isActive = button.dataset.inspectorAction === action && button.dataset.inspectorTarget === target;
    button.disabled = !isActive;
    button.classList.toggle("is-active", isActive);
    button.dataset.busy = isActive ? "1" : "0";
  });
  cancelBtn?.classList.remove("hidden");
  if (cancelBtn) cancelBtn.disabled = false;
}

function markInspectorRepairAttention(needsAttention) {
  document.querySelectorAll('[data-inspector-action="repair"]').forEach((button) => {
    button.classList.toggle("needs-attention", Boolean(needsAttention));
  });
}

function setInspectorHandoff(evaluation = null) {
  let button = $("inspectorRepairResultBtn") || $("inspectorHandoffBtn");
  const prompt = String(evaluation?.handoffPrompt || "").trim();
  const openAlerts = Number(evaluation?.openAlertCount || 0);
  const targetRoot = String(evaluation?.targetRoot || evaluation?.runtime?.root || "").trim();
  const runtimeRoot = String(evaluation?.runtime?.root || state.inspectorSnapshot?.runtime?.root || "").trim();
  const hasFindings = Boolean(prompt) || openAlerts > 0;
  latestInspectorHandoff = hasFindings ? {
    prompt: prompt || `Corrige ${openAlerts} hallazgo(s) detectados por Inspector.`,
    targetRoot,
    target: runtimeRoot && normalizeProjectRoot(targetRoot) === normalizeProjectRoot(runtimeRoot) ? "editcore-runtime" : "project",
  } : null;
  markInspectorRepairAttention(Boolean(latestInspectorHandoff));
  if (!button && latestInspectorHandoff) {
    button = document.createElement("button");
    button.id = "inspectorRepairResultBtn";
    button.type = "button";
    button.className = "inspector-context-repair";
    $("inspectorActions")?.appendChild(button);
  }
  if (button) {
    // Los botones permanentes Reparar ya estan en la UI; este es un atajo contextual.
    button.classList.toggle("hidden", !latestInspectorHandoff);
    button.textContent = latestInspectorHandoff?.target === "editcore-runtime"
      ? "Reparar hallazgos EditCoreAI"
      : "Reparar hallazgos del proyecto";
    button.onclick = () => repairInspectorTarget(latestInspectorHandoff?.target === "editcore-runtime" ? "editcore" : "project");
  }
}

async function cancelInspectorJob() {
  const job = activeInspectorJob;
  if (!job) return;
  const cancelBtn = $("inspectorCancelBtn");
  if (cancelBtn) {
    cancelBtn.disabled = true;
    cancelBtn.textContent = "Cancelando...";
  }
  inspectorHealth("checking", "Cancelando Inspector...");
  setInspectorProgress(Number($("inspectorProgressPercent")?.textContent?.replace("%", "") || 50), "Cancelando por el usuario...", "running");
  try {
    await window.editcoreInspector?.cancel?.({ runId: job.runId }).catch(() => undefined);
    if (job.action === "repair" && window.editcoreAgent?.cancel) {
      await window.editcoreAgent.cancel({ runId: job.runId }).catch(() => undefined);
    }
  } finally {
    if (cancelBtn) cancelBtn.textContent = "Cancelar";
  }
}

function inspectorProgressStatus(area, stateName = "running") {
  const messages = {
    overview: {
      running: "Analizando archivos, procesos y estado de EditCore...",
      complete: "Estado interno de EditCore analizado.",
    },
    security: {
      running: "Auditando seguridad y posibles secretos...",
      complete: "Auditoria de seguridad completada.",
    },
    tests: {
      running: "Ejecutando check y pruebas reales de EditCore...",
      complete: "Validacion interna de EditCore completada.",
    },
    deploy: {
      running: "Revisando runtime, Electron y empaquetado...",
      complete: "Validacion del runtime completada.",
    },
    database: {
      running: "Revisando conexiones y almacenamiento de EditCore...",
      complete: "Revision de conexiones completada.",
    },
    report: {
      running: "Generando reporte completo...",
      complete: "Reporte completo generado.",
    },
    alerts: {
      running: "Escaneando alertas reales del proyecto...",
      complete: "Alertas reales revisadas.",
    },
    pending: {
      running: "Buscando pendientes y bloqueos...",
      complete: "Revision de pendientes completada.",
    },
  };
  return messages[area]?.[stateName] || messages[area]?.running || "Inspector procesando evaluacion...";
}

function setInspectorProgress(percent, label, stateName = "running") {
  const progress = $("inspectorProgress");
  const fill = $("inspectorProgressFill");
  const percentLabel = $("inspectorProgressPercent");
  const textLabel = $("inspectorProgressLabel");
  if (!progress || !fill || !percentLabel || !textLabel) return;
  const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  progress.dataset.state = stateName;
  fill.style.width = `${value}%`;
  percentLabel.textContent = `${value}%`;
  textLabel.textContent = label || "Inspector procesando evaluacion...";
}

function stopInspectorProgressTimer() {
  if (inspectorProgressTimer) {
    clearInterval(inspectorProgressTimer);
    inspectorProgressTimer = null;
  }
}

function startInspectorProgress(area) {
  stopInspectorProgressTimer();
  let value = 1;
  setInspectorProgress(value, inspectorProgressStatus(area, "running"), "running");
}

function finishInspectorProgress(area) {
  stopInspectorProgressTimer();
  setInspectorProgress(100, inspectorProgressStatus(area, "complete"), "complete");
}

function failInspectorProgress(message) {
  stopInspectorProgressTimer();
  setInspectorProgress(100, message || "Inspector no pudo completar la evaluacion.", "error");
}

async function refreshInspectorForProject(options = {}) {
  if (!options.silent) inspectorHealth("checking", "Inspector verificando el runtime de EditCore...");
  const snapshot = await window.editcoreInspector.scan("editcore", "", { force: options.force === true });
  state.inspectorSnapshot = snapshot;
  $("inspectorSubtitle").textContent = `Supervision interna activa · ${snapshot.runtime?.root || snapshot.projectRoot || "EditCore"}`;
  const alertCount = Number(snapshot.openAlerts || 0) + Number(snapshot.runtime?.issues?.length || 0);
  const fixedCount = Number(snapshot.fixedAlerts || 0);
  const alertsBtn = $("inspectorAlertsBtn");
  if (alertsBtn) {
    alertsBtn.textContent = `Alertas ${alertCount}`;
    alertsBtn.title = `Alertas abiertas: ${alertCount}. Corregidas por Inspector: ${fixedCount}.`;
  }
  inspectorHealth(alertCount ? "checking" : "ready", alertCount ? `EditCore requiere atencion · ${alertCount} alerta(s)` : "EditCore operativo · sin alertas abiertas");
  renderInspectorReports(snapshot);
  return snapshot;
}

function activeModelConfigForInspector(requireTools = false) {
  const selectEl = $("inspectorModelSelect");
  const selectedValue = selectEl?.value || "";
  // Modo local: cualquier perfil activo (ME AI / custom), sin Gateway.
  const active = loadProviderProfiles()
    .filter((profile) => ["active", "enabled"].includes(String(profile?.status || "").toLowerCase()) && profile?.apiKey && profile?.baseUrl && profile?.model)
    .filter((profile) => profile?.providerKey !== "custom:gafcore-gateway")
    .filter((profile) => !String(profile.baseUrl || "").toLowerCase().includes("gafcore-gateway.vercel.app"))
    .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  const selected = active.find((profile) => profile.id === selectedValue) || active[0];
  if (selected) {
    return { mode: "inspector", baseUrl: selected.baseUrl, apiKey: selected.apiKey, model: selected.model, provider: selected.providerKey, providerKey: selected.providerKey, providerProfileId: selected.id };
  }
  const chatProfile = resolveActiveChatProfile({
    prompt: "",
    isAgent: requireTools === true,
    usesProjectTools: requireTools === true,
  });
  if (chatProfile?.providerKey === "custom:gafcore-gateway"
    || String(chatProfile?.baseUrl || "").toLowerCase().includes("gafcore-gateway")) {
    // Ignorar perfiles Gateway residuales
  } else if (chatProfile?.apiKey && chatProfile?.baseUrl && chatProfile?.model) {
    return {
      mode: "inspector",
      baseUrl: chatProfile.baseUrl,
      apiKey: chatProfile.apiKey,
      model: chatProfile.model,
      provider: chatProfile.providerKey,
      providerKey: chatProfile.providerKey,
      providerProfileId: chatProfile.id,
    };
  }
  throw new Error(isCurrentUserAdmin()
    ? "Inspector Nativo (Modo Local): configura un modelo directo en el panel Modelos para chat o reparación asistida. El escaneo local no requiere API."
    : "Inspector Nativo (Modo Local): no hay un modelo disponible para chat o reparación asistida. El escaneo local no requiere API.");
}

function populateInspectorModelSelect() {
  const provSel = $("inspectorProviderSelect");
  const modelSel = $("inspectorModelSelect");
  if (!provSel || !modelSel) return;

  const prevProvider = provSel.value;
  const prevModel = modelSel.value;

  // ── Build provider list ──────────────────────────────────────────────────
  provSel.innerHTML = "";

  const addProvOpt = (value, label) => {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    provSel.appendChild(opt);
  };

  const profiles = loadProviderProfiles();
  const activeProfiles = profiles.filter(
    (p) => ["active", "enabled"].includes(String(p?.status || "").toLowerCase())
      && p?.apiKey && p?.baseUrl && p?.model
      && p?.providerKey !== "custom:gafcore-gateway"
      && !String(p.baseUrl || "").toLowerCase().includes("gafcore-gateway.vercel.app"),
  );

  const providerMap = new Map();
  const isAdmin = isCurrentUserAdmin();
  for (const p of activeProfiles) {
    let hostname = "";
    try { hostname = new URL(p.baseUrl).hostname.replace("www.", ""); } catch {}
    const upstream = String(p.model).split("/", 1)[0].toLowerCase();
    if (!isAdmin && String(p.providerKey || "").replace(/^custom:/, "").toLowerCase() !== "meai") continue;
    const key = p.providerKey || upstream || hostname || p.id;
    const upstreamLabel = ({ meai: "ME AI Cloud" }[upstream]
      || ({ meai: "ME AI Cloud" }[String(p.providerKey || "").replace(/^custom:/, "")] )
      || p.providerName
      || upstream
      || "Proveedor local");
    const label = isAdmin ? `Directo · ${upstreamLabel}` : USER_MODEL_GROUP_LABEL;
    if (!providerMap.has(key)) providerMap.set(key, { label, key, profiles: [] });
    providerMap.get(key).profiles.push(p);
  }

  for (const { label, key } of providerMap.values()) {
    addProvOpt(key, label);
  }

  // Restore previous provider selection
  if (prevProvider && [...provSel.options].some((o) => o.value === prevProvider)) {
    provSel.value = prevProvider;
  }

  // ── Fill models for selected provider ───────────────────────────────────
  function fillModels(selectedProvKey) {
    modelSel.innerHTML = "";
    const addModelOpt = (value, label) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      modelSel.appendChild(opt);
    };

    const group = providerMap.get(selectedProvKey);
    if (group) {
      const sorted = [...group.profiles].sort((a, b) => {
        const aOK = a.agentToolOK === true || a.toolOK === true ? 1 : 0;
        const bOK = b.agentToolOK === true || b.toolOK === true ? 1 : 0;
        return bOK - aOK || String(a.model).localeCompare(String(b.model), undefined, { numeric: true });
      });
      for (const p of sorted) {
        const hasTools = p.agentToolOK === true || p.toolOK === true;
        const toolMark = hasTools ? "herramientas OK" : "modo local";
        const modelLabel = String(p.model).includes("/")
          ? String(p.model).split("/").slice(1).join("/") || p.model
          : p.model;
        addModelOpt(p.id, `${modelLabel} - ${toolMark}`);
      }
    }

    // Restore previous model selection if it's in this provider
    if (prevModel && [...modelSel.options].some((o) => o.value === prevModel)) {
      modelSel.value = prevModel;
    }
  }

  fillModels(provSel.value);

  // When provider changes → refill models
  provSel.onchange = () => fillModels(provSel.value);

  // Show/hide the row
  const row = $("inspectorModelSelectRow");
  if (row) row.style.display = provSel.options.length > 0 ? "" : "none";
  const status = $("inspectorApiStatus");
  if (status) {
    status.className = "inspector-api-status ok";
    status.textContent = "Inspector Nativo Autónomo Activo (Modo Local)";
  }
}

function inspectorContextPrompt(snapshot) {
  const twin = snapshot?.twin || {};
  const runtime = snapshot?.runtime || {};
  const reports = snapshot?.reports || [];
  const issues = twin.issues || [];
  const projectDiagnosis = state.inspectorProjectSnapshot || {};
  const conn = loadJson("editcore-connections", {});
  const operatorMem = state.operatorConnectionsMemory || "";
  const connLines = operatorMem
    ? operatorMem.split("\n").filter((line) => !/gafcore gateway/i.test(line)).slice(0, 14)
    : [
      `- GitHub: ${conn.githubToken ? "configurado" : "sin configurar"}`,
      `- Vercel: ${conn.vercelToken ? "configurado" : "sin configurar"}`,
      `- Supabase: ${conn.selfSupabaseUrl ? `configurado (${conn.selfSupabaseUrl})` : "sin configurar"}`,
      `- Servidor SSH: ${conn.serverHost ? conn.serverHost : "sin configurar"}`,
      `- Kernel local: process-runner · vision-inspector · global-memory · snapshot`,
    ];
  return [
    "Eres Inspector Core AI, supervisor NATIVO LOCAL de EditCore. Responde SIEMPRE en español.",
    "Modo: Inspector Nativo Autónomo Activo (Modo Local). Usa solo los modelos del panel Modelos.",
    "Nunca nombres a los proveedores ni intermediarios de IA: si preguntan, habla solo del modelo.",
    "Herramientas de kernel disponibles: process-runner (spawn/logs), vision-inspector (captura preview), global-memory (aprendizajes), snapshot (checkpoints/rollback).",
    "Eres un solo inspector visible para el usuario, pero internamente razonas como Planner, Debug, QA, Security, DevOps y Report Agent.",
    "Tu objetivo principal es diagnosticar EditCore: runtime, interfaz, APIs, modelos, agentes, colas, logs, herramientas y empaquetado.",
    "El chat diagnostica solicitudes especificas y no escribe por si solo. Las modificaciones solo se ejecutan mediante Reparar EditCore o Reparar proyecto.",
    "Si detectas un problema corregible, explica causa, evidencia y solucion, y termina exactamente con: CORRECCION_EDITCORE:, luego DESTINO: EDITCORE o DESTINO: PROYECTO, luego PROMPT: y la instruccion ejecutable para el motor de reparacion.",
    "Formato obligatorio para cualquier modelo: profesional, sin emojis, sin iconos decorativos, sin checks visuales genericos y sin tablas de estado no verificadas.",
    "No uses palabras como listo, terminado o completo si no tienes evidencia concreta de archivos, scripts, pruebas o reportes.",
    "Cada afirmacion importante debe indicar base: archivo revisado, script detectado, reporte, memoria o 'no verificado'.",
    "Si la evidencia no existe, dilo como 'No verificado todavia' y propone el analisis ejecutable correspondiente.",
    "No prometas haber modificado archivos desde el chat. Inspector diagnostica y los botones Reparar ejecutan con checkpoint, herramientas, pruebas y reversion.",
    "Prioriza funcionamiento correcto, seguridad, pruebas y no romper arquitectura existente.",
    "Estructura preferida: Estado, Evidencia revisada, Hallazgos, Riesgo, Acciones recomendadas, Siguiente paso.",
    "",
    "EditCore inspeccionado:",
    `- Ruta interna: ${runtime.root || twin.projectRoot || "no verificada"}`,
    `- Version: ${runtime.version || "no verificada"}`,
    `- Archivos internos analizados: ${twin.fileCount || 0}`,
    `- Frameworks: ${(twin.frameworks || []).join(", ") || "sin detectar"}`,
    `- Scripts: ${Object.keys(twin.scripts || {}).join(", ") || "sin detectar"}`,
    `- Alertas: ${issues.length}`,
    `- Modelos activos: ${(runtime.activeModels || []).join(", ") || "ninguno"}`,
    `- Agentes ejecutando: ${runtime.process?.activeAgents || 0}`,
    `- Chats ejecutando: ${runtime.process?.activeChats || 0}`,
    `- Previews ejecutando: ${runtime.process?.activePreviews || 0}`,
    ...issues.slice(0, 8).map((issue) => `  * [${issue.severity}] ${issue.title}: ${issue.recommendation || issue.detail || ""}`),
    "",
    "Servicios conectados (operador — dependen todos los proyectos):",
    ...connLines,
    "",
    "Proyecto abierto:",
    `- Nombre: ${projectDisplayName(activeProject())}`,
    `- Ruta: ${state.projectRoot || "sin proyecto"}`,
    `- Ultimo diagnostico: ${projectDiagnosis.generatedAt || "no escaneado"}`,
    `- Alertas abiertas verificadas: ${projectDiagnosis.openAlertCount ?? "no verificadas"}`,
    "",
    "Reportes recientes:",
    ...reports.slice(0, 5).map((report) => `- [${report.severity || "info"}] ${report.title}: ${report.summary || ""}`),
  ].join("\n");
}

function inspectorAreaLabel(area) {
  return {
    overview: "Estado de EditCore",
    security: "Seguridad de EditCore",
    tests: "Validacion de EditCore",
    deploy: "Runtime y empaquetado",
    database: "Conexiones de EditCore",
    report: "Reporte completo",
    alerts: "Alertas",
    pending: "Pendientes",
  }[area] || area;
}

function inspectorStatusLabel(status) {
  return {
    ok: "Correcto",
    attention: "Requiere atencion",
    critical: "Critico",
    unverified: "No verificado",
  }[status] || status;
}

function inspectorEvaluationMarkdown(area, evaluation) {
  const evidenceRows = (evaluation?.evidence || []).map((row) =>
    `| ${row.status || "unknown"} | ${row.label || ""} | ${String(row.detail || "").replace(/\|/g, "/")} | ${row.source || "no verificado"} |`
  );
  const actions = (evaluation?.actions || []).map((item, index) => `${index + 1}. ${item}`);
  const commandRows = (evaluation?.commandResults || []).map((item) =>
    `| ${item.script || ""} | ${item.skipped ? "omitido" : item.ok ? "ok" : "fallo"} | ${String(item.command || item.reason || "").replace(/\|/g, "/")} | ${String(item.output || "").replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 240) || "sin salida"} |`
  );
  const alertRows = (evaluation?.alerts || []).map((item) =>
    `| ${item.status || "open"} | ${item.severity || "medium"} | ${String(item.title || "").replace(/\|/g, "/")} | ${String(item.file || "sin archivo").replace(/\|/g, "/")} | ${String(item.recommendation || item.detail || "").replace(/\|/g, "/")} |`
  );
  const fixRows = (evaluation?.fixes || []).map((item) =>
    `| ${String(item.title || "").replace(/\|/g, "/")} | ${String(item.path || "").replace(/\|/g, "/")} | ${String(item.backup || "nuevo archivo").replace(/\|/g, "/")} |`
  );
  const durationSeconds = Math.max(0, Number(evaluation?.durationMs || 0) / 1000).toFixed(1);
  const runtime = evaluation?.runtime || {};
  const runtimeIssues = runtime.issues || [];
  const nextStep = evaluation?.handoffPrompt
    ? "Inspector detecto hallazgos corregibles. Usa el boton Reparar correspondiente para ejecutar checkpoint, correccion y validacion."
    : "No se requiere una correccion. Conserva este reporte como evidencia del diagnostico.";
  return [
    `## Evaluacion: ${inspectorAreaLabel(area)}`,
    "",
    `Estado: ${inspectorStatusLabel(evaluation?.status || "unverified")}`,
    `Score: ${evaluation?.score ?? 0}/100`,
    `Duracion real: ${durationSeconds}s`,
    `Destino inspeccionado: ${runtime.root || evaluation?.targetRoot || "runtime de EditCore"}`,
    "",
    "### Evidencia revisada",
    "",
    "| Estado | Punto evaluado | Resultado | Fuente |",
    "|---|---|---|---|",
    ...(evidenceRows.length ? evidenceRows : ["| unknown | Sin evidencia | No se ejecuto evaluacion. | no verificado |"]),
    "",
    "### Comandos reales ejecutados",
    "",
    "| Script | Estado | Comando | Salida resumida |",
    "|---|---|---|---|",
    ...(commandRows.length ? commandRows : ["| sin script | omitido | No habia script real aplicable para esta area. | sin salida |"]),
    "",
    "### Alertas detectadas",
    "",
    "| Estado | Severidad | Alerta | Archivo | Recomendacion |",
    "|---|---|---|---|---|",
    ...(alertRows.length ? alertRows : ["| fixed | low | Sin alertas abiertas para esta evaluacion. | alerts.json | No requiere accion inmediata. |"]),
    "",
    "### Correcciones seguras aplicadas",
    "",
    "| Alerta | Archivo corregido | Respaldo |",
    "|---|---|---|",
    ...(fixRows.length ? fixRows : ["| Sin correccion automatica | No se modificaron archivos en esta ejecucion. | no aplica |"]),
    "",
    "### Estado nativo de EditCore",
    "",
    `- Archivos internos criticos: ${(runtime.files || []).filter((item) => item.exists).length}/${(runtime.files || []).length || 0}`,
    `- Modelos activos: ${(runtime.activeModels || []).length}`,
    `- Datos internos con escritura: ${runtime.userDataWritable ? "si" : "no"}`,
    `- Procesos: ${runtime.process?.activeAgents || 0} agente(s), ${runtime.process?.activeChats || 0} chat(s), ${runtime.process?.activePreviews || 0} preview(s)`,
    ...(runtimeIssues.length ? runtimeIssues.map((issue) => `- [${issue.severity}] ${issue.title}: ${issue.detail}`) : ["- Sin fallos nativos adicionales detectados."]),
    "",
    "### Acciones recomendadas",
    "",
    ...(actions.length ? actions : ["1. No hay acciones recomendadas por esta evaluacion."]),
    "",
    "### Que debes hacer",
    "",
    nextStep,
    "",
    "Escanear no modifica archivos. Reparar utiliza herramientas reales, checkpoint y validacion posterior.",
  ].join("\n");
}

function inspectorTargetRoot(target) {
  if (target === "project") {
    const root = String(state.projectRoot || "").trim();
    if (!root) throw new Error("Abre un proyecto antes de escanearlo o repararlo.");
    return root;
  }
  // For editcore target, return the runtime root from the snapshot so verifyModel receives a valid directory.
  // Si la ruta apunta a un paquete .asar (solo lectura), redirigimos a la carpeta
  // extraída equivalente para que repair-safe pueda escribir correcciones.
  let root = String(state.inspectorSnapshot?.runtime?.root || "").trim();
  if (/\.asar$/i.test(root)) {
    const extracted = root.replace(/\.asar$/i, "-extracted");
    const withoutAsar = root.replace(/\.asar$/i, "");
    const siblingApp = root.replace(/[\\/][^\\/]*\.asar$/i, `${root.includes("\\") ? "\\" : "/"}app`);
    if (/-progress\.asar$/i.test(root)) root = siblingApp || extracted || withoutAsar;
    else root = extracted || withoutAsar;
  }
  return root;
}

function inspectorActionLabel(action, target) {
  return `${action === "repair" ? "Reparacion" : "Escaneo"} ${target === "project" ? "del proyecto" : "de EditCoreAI"}`;
}

async function runInspectorScan(target) {
  inspectorSetTab("chat");
  const root = inspectorTargetRoot(target);
  const label = inspectorActionLabel("scan", target);
  const runId = window.crypto?.randomUUID ? window.crypto.randomUUID() : `inspector-scan-${Date.now()}`;
  setInspectorBusy(true, { action: "scan", target, runId });
  inspectorHealth("checking", `${label} en curso · modo local`);
  startInspectorProgress(target === "project" ? "overview" : "report");
  const thinking = inspectorAppend("assistant", `${label}: kernel local (snapshot · process-runner · global-memory)…`);
  const offProgress = window.editcoreInspector?.onProgress?.((progress) => {
    if (progress?.runId === runId) setInspectorProgress(progress.percent, progress.label, progress.state || "running");
  });
  try {
    // Preflight kernel: estado + autorreparación .next / routes-manifest
    if (window.editcoreInspector?.kernelStatus) {
      const ks = await window.editcoreInspector.kernelStatus(target, root).catch(() => null);
      if (ks?.message) {
        const statusEl = $("inspectorApiStatus");
        if (statusEl) {
          statusEl.className = "inspector-api-status ok";
          statusEl.textContent = ks.message;
        }
      }
    }
    if (target === "project" && window.editcoreInspector?.localHeal) {
      setInspectorProgress(12, "Autorreparación local si hay .next corrupto…", "running");
      const heal = await window.editcoreInspector.localHeal(target, root, runId).catch((err) => ({
        ok: false,
        error: err?.message || String(err),
      }));
      if (heal && heal.skipped !== true) {
        const healNote = heal.ok
          ? (heal.uiMessage || "Caché de Next.js regenerada exitosamente")
          : `Autorreparación local: ${heal.error || heal.build?.error || "revisar build"}.`;
        inspectorAppend("assistant", `### Kernel local\n\n${healNote}`);
        if (heal.ok) {
          $("status").textContent = heal.uiMessage || "Caché de Next.js regenerada exitosamente";
        }
      }
    }

    const evaluation = await window.editcoreInspector.diagnose(target, root, runId);
    thinking?.remove();
    if (target === "project") state.inspectorProjectSnapshot = evaluation;
    else state.inspectorSnapshot = await window.editcoreInspector.snapshot("editcore", "").catch(() => state.inspectorSnapshot);
    setInspectorHandoff({ ...evaluation, targetRoot: root, target: target === "project" ? "project" : "editcore-runtime" });
    const text = inspectorEvaluationMarkdown(target === "project" ? "project" : "report", evaluation);
    const healExtra = evaluation?.localHeal && evaluation.localHeal.skipped !== true
      ? `\n\n### Autorreparación\n${evaluation.localHeal.uiMessage || (evaluation.localHeal.ok ? "Caché de Next.js regenerada exitosamente" : "Quedaron avisos tras el heal local.")}`
      : "";
    inspectorAppend("assistant", text + healExtra);
    inspectorRemember("assistant", text);
    inspectorHealth(evaluation.status === "critical" ? "error" : evaluation.status === "attention" ? "checking" : "ready", `${label}: ${inspectorStatusLabel(evaluation.status)}`);
    finishInspectorProgress(target === "project" ? "overview" : "report");
  } catch (error) {
    thinking?.remove();
    const message = error?.message || String(error);
    const cancelled = /cancel/i.test(message);
    inspectorAppend("assistant", cancelled ? `## Escaneo cancelado\n\n${message}` : message);
    inspectorRemember("assistant", message);
    inspectorHealth(cancelled ? "ready" : "error", cancelled ? "Escaneo cancelado" : message);
    failInspectorProgress(cancelled ? "Escaneo cancelado por el usuario." : message);
  } finally {
    if (typeof offProgress === "function") offProgress();
    setInspectorBusy(false);
  }
}

async function repairInspectorTarget(target) {
  const root = inspectorTargetRoot(target);
  let checkpoint = null;
  let changedFiles = [];
  const runId = window.crypto?.randomUUID ? window.crypto.randomUUID() : `inspector-repair-${Date.now()}`;
  setInspectorBusy(true, { action: "repair", target, runId });
  try {
    inspectorSetTab("chat");
    inspectorHealth("checking", `${inspectorActionLabel("repair", target)} en curso`);
    setInspectorProgress(3, "Ejecutando primero un diagnostico real de solo lectura...", "running");
    const diagnosis = await window.editcoreInspector.diagnose(target, root, `inspector-pre-repair-${Date.now()}`);
    setInspectorHandoff({ ...diagnosis, targetRoot: root, target: target === "project" ? "project" : "editcore-runtime" });
    setInspectorProgress(10, "Creando checkpoint y linea base de comprobaciones...", "running");
    checkpoint = await window.editcoreInspector.checkpoint(target, root);
    const baseline = new Map((checkpoint.commandResults || []).filter((item) => !item.skipped).map((item) => [item.script, Boolean(item.ok)]));
    setInspectorProgress(18, "Aplicando correcciones seguras verificadas...", "running");
    const safe = await window.editcoreInspector.repairSafe(target, root, runId);
    changedFiles = [...new Set((safe.fixes || []).map((fix) => fix.path).filter(Boolean))];
    let result = { report: { changedFiles: [], toolCount: 0 } };
    if (safe.handoffPrompt) {
      const modelConfig = activeModelConfigForInspector(true);
      inspectorHealth("checking", `Reparando con ${modelConfig.model} y herramientas reales...`);
      setInspectorProgress(35, "El modelo Inspector esta corrigiendo hallazgos no automaticos...", "running");
      const selectedProfile = loadProviderProfiles().find((profile) => profile.id === modelConfig.providerProfileId);
      const alreadyVerified = selectedProfile?.agentToolOK === true || selectedProfile?.toolOK === true;
      let capability;
      if (alreadyVerified) {
        capability = { chatOK: true, toolOK: true, model: modelConfig.model, cachedVerification: true };
      } else {
        capability = await window.editcoreAgent.verifyModel({ providerKey: modelConfig.providerKey, baseUrl: modelConfig.baseUrl, apiKey: modelConfig.apiKey, model: modelConfig.model, projectRoot: root }).catch((err) => ({ chatOK: false, toolOK: false, error: err?.message || String(err) }));
        if (!capability?.chatOK || !capability?.toolOK) throw new Error(`El modelo Inspector no puede usar herramientas reales: ${capability?.toolError || capability?.error || "sin verificacion"}`);
      }
      activeInspectorRepairRun = { runId, changedFiles: new Set() };
      const snapshot = state.inspectorSnapshot || await refreshInspectorForProject({ silent: true });
      const repairHistory = inspectorProjectMessages().slice(-8).map((msg) => ({
        role: msg.role === "assistant" ? "assistant" : "user",
        content: msg.content,
      }));
      const repairSystemPrompt = inspectorChatToolPrompt(inspectorContextPromptCompact(snapshot));
      // La auto-reparacion usa permisos completos: hay checkpoint previo y
      // rollback automatico si la validacion detecta regresiones.
      result = await window.editcoreAgent.run({
        ...modelConfig,
        prompt: safe.handoffPrompt,
        systemPrompt: repairSystemPrompt,
        history: repairHistory,
        projectRoot: root,
        projectId: target === "project" ? (activeProject()?.id || "project") : "editcore-runtime",
        agentId: "inspector-core-repair",
        allowWrite: true,
        permissionMode: "full",
        planAuthorized: true,
        runId,
        resumeSteps: [],
      });
      changedFiles = [...new Set([...changedFiles, ...(result.report?.changedFiles || []), ...(activeInspectorRepairRun?.changedFiles || [])])];
    }
    setInspectorProgress(78, "Repitiendo el escaneo y las comprobaciones reales...", "running");
    const validation = await window.editcoreInspector.diagnose(target, root, `inspector-validation-${Date.now()}`);
    const regressions = (validation.commandResults || []).filter((item) => baseline.get(item.script) === true && !item.ok);
    if (regressions.length) {
      setInspectorProgress(90, "Regresion detectada; restaurando los archivos modificados...", "running");
      await window.editcoreInspector.restore(target, root, checkpoint.id, changedFiles);
      const restored = await window.editcoreInspector.diagnose(target, root, `inspector-restored-${Date.now()}`);
      const text = [`## Reparacion revertida`, ``, `Inspector detecto regresion en: ${regressions.map((item) => item.script).join(", ")}.`, `Archivos restaurados: ${changedFiles.join(", ") || "ninguno reportado"}.`, ``, inspectorEvaluationMarkdown(target === "project" ? "project" : "report", restored)].join("\n");
      inspectorAppend("assistant", text);
      inspectorRemember("assistant", text);
      inspectorHealth("error", "Reparacion revertida por regresion");
      failInspectorProgress("Cambios restaurados: la validacion detecto una regresion.");
      return;
    }
    await window.editcoreInspector.discardCheckpoint(target, root, checkpoint.id);
    checkpoint = null;
    const text = [`## Reparacion verificada`, ``, `Archivos modificados con respaldo: ${changedFiles.join(", ") || "ninguno"}.`, `Correcciones seguras: ${(safe.fixes || []).length}.`, `Acciones de herramienta: ${result.report?.toolCount || 0}.`, ``, inspectorEvaluationMarkdown(target === "project" ? "project" : "report", validation)].join("\n");
    inspectorAppend("assistant", text);
    inspectorRemember("assistant", text);
    if (target === "project") state.inspectorProjectSnapshot = validation;
    else state.inspectorSnapshot = await window.editcoreInspector.snapshot("editcore", "");
    const unresolved = Number(validation.openAlertCount || 0);
    setInspectorHandoff({ ...validation, targetRoot: root, target: target === "project" ? "project" : "editcore-runtime" });
    inspectorHealth(unresolved ? "checking" : "ready", unresolved ? `Reparacion verificada · ${unresolved} alerta(s) pendiente(s)` : `${inspectorActionLabel("repair", target)} verificada`);
    finishInspectorProgress(target === "project" ? "overview" : "report");
  } catch (error) {
    changedFiles = [...new Set([...changedFiles, ...(activeInspectorRepairRun?.changedFiles || [])])];
    const message = error?.message || String(error);
    const cancelled = /cancel/i.test(message);
    if (checkpoint?.id && changedFiles.length) await window.editcoreInspector.restore(target, root, checkpoint.id, changedFiles).catch(() => undefined);
    inspectorAppend("assistant", cancelled
      ? `## Reparacion cancelada\n\n${message}`
      : `## Reparacion detenida\n\n${message}\n\nInspector no declara una correccion sin validacion completa.`);
    inspectorRemember("assistant", `${cancelled ? "Reparacion cancelada" : "Reparacion detenida"}: ${message}`);
    inspectorHealth(cancelled ? "ready" : "error", cancelled ? "Reparacion cancelada" : message);
    failInspectorProgress(cancelled ? "Reparacion cancelada por el usuario." : message);
  } finally {
    activeInspectorRepairRun = null;
    // El disco pudo cambiar: las respuestas cacheadas describen el estado anterior.
    _inspectorCacheClear();
    if (checkpoint?.id) await window.editcoreInspector.discardCheckpoint(target, root, checkpoint.id).catch(() => undefined);
    setInspectorBusy(false);
  }
}

async function runInspectorEvaluation(area) {
  inspectorSetTab("chat");
  const buttons = [...document.querySelectorAll("[data-inspector-area]")];
  buttons.forEach((button) => { button.disabled = true; });
  inspectorHealth("checking", `Ejecutando evaluacion: ${inspectorAreaLabel(area)}`);
  startInspectorProgress(area);
  const thinking = inspectorAppend("assistant", `${inspectorProgressStatus(area, "running")} Resultado al finalizar la evaluacion real.`);
  const runId = window.crypto?.randomUUID ? window.crypto.randomUUID() : `inspector-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const offProgress = window.editcoreInspector?.onProgress?.((progress) => {
    if (!progress || progress.runId !== runId) return;
    setInspectorProgress(progress.percent, progress.label, progress.state || "running");
  });
  try {
    const evaluation = await window.editcoreInspector.evaluate("", area, runId);
    thinking?.remove();
    setInspectorHandoff(evaluation);
    const text = inspectorEvaluationMarkdown(area, evaluation);
    inspectorAppend("assistant", text);
    inspectorRemember("assistant", text);
    const snapshot = await window.editcoreInspector.snapshot("").catch(() => null);
    if (snapshot) {
      state.inspectorSnapshot = snapshot;
      renderInspectorReports(snapshot);
    }
    inspectorHealth(evaluation.status === "critical" ? "error" : evaluation.status === "attention" ? "checking" : "ready", `Evaluacion ${inspectorAreaLabel(area)}: ${inspectorStatusLabel(evaluation.status)}`);
    finishInspectorProgress(area);
  } catch (error) {
    thinking?.remove();
    const message = error?.message || String(error);
    inspectorAppend("assistant", message);
    inspectorRemember("assistant", message);
    inspectorHealth("error", message);
    failInspectorProgress(message);
  } finally {
    if (typeof offProgress === "function") offProgress();
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function openInspector() {
  closeAllToolbarMenus();
  const dialog = $("inspectorDialog");
  if (!dialog) {
    appendMessage("assistant", "Inspector no disponible en esta build.");
    return;
  }
  if (!window.editcoreInspector?.scan && !window.editcoreInspector?.kernelStatus) {
    appendMessage("assistant", "IPC del Inspector no registrado. Reinicia EditCoreAI.");
    return;
  }
  dialog.showModal();
  inspectorSetTab("chat");
  populateInspectorModelSelect();
  const status = $("inspectorApiStatus");
  if (status) {
    status.className = "inspector-api-status ok";
    status.textContent = "Inspector Nativo Autónomo Activo (Modo Local)";
  }
  renderInspectorChat();
  reportInspectorTelemetry();
  try {
    if (window.editcoreInspector?.kernelStatus) {
      const ks = await window.editcoreInspector.kernelStatus("editcore", "").catch(() => null);
      if (ks?.message && status) status.textContent = ks.message;
    }
    await refreshInspectorForProject({ force: false });
  } catch (error) {
    inspectorHealth("error", error?.message || String(error));
  }
  // Salud de proyectos (antes "Mantenimiento") vive dentro del Inspector
  loadMaintenanceSchedulerUi().catch(() => undefined);
  refreshMaintenancePanel().catch(() => undefined);
}

async function publishChanges(target = "project") {
  // target: "project" = proyecto activo del usuario, "editcore" = el propio EditCoreAI
  const isEditCore = target === "editcore";
  const projectRoot = isEditCore
    ? (state.inspectorSnapshot?.runtime?.root || "")
    : (state.projectRoot || "");
  if (!projectRoot) {
    const msg = isEditCore
      ? "No se pudo determinar la ruta de EditCoreAI. Ejecuta un escaneo primero."
      : "Abre un proyecto antes de publicar.";
    if (isEditCore) { inspectorAppend("assistant", msg); inspectorHealth("error", msg); }
    else appendMessage("assistant", msg);
    return;
  }
  if (!window.editcoreProject?.publish) {
    const msg = "Publicacion deterministica no disponible en esta build.";
    if (isEditCore) { inspectorAppend("assistant", msg); inspectorHealth("error", msg); }
    else appendMessage("assistant", msg);
    return;
  }

  // Publicar siempre desde la bóveda de Conexiones de ESTA app (EditCoreAI), no EDITCOREAI.
  const conn = loadJson("editcore-connections", {}) || {};
  if (!conn.githubToken) {
    const msg = "Para publicar hace falta GitHub en Conexiones de EditCoreAI. Abre Conexiones y autoriza el token.";
    if (isEditCore) { inspectorAppend("assistant", msg); inspectorHealth("error", msg); }
    else appendMessage("assistant", msg);
    openConnections();
    return;
  }

  if (isEditCore) {
    inspectorSetTab("chat");
    inspectorHealth("checking", "Publicando EditCoreAI con Conexiones...");
    const thinking = inspectorAppend("assistant", "Publicacion via Conexiones (GitHub token de la bóveda EditCoreAI)...");
    try {
      const result = await window.editcoreProject.publish({
        projectRoot,
        mode: "editcore",
        deploy: false,
        supabasePush: false,
      });
      thinking?.remove();
      if (result?.cancelled) {
        inspectorAppend("assistant", result.message || "Publicacion cancelada.");
        inspectorHealth("ready", "Cancelado");
        return;
      }
      const text = formatPublishReport(result);
      inspectorAppend("assistant", text);
      inspectorRemember("assistant", text);
      inspectorHealth(result?.ok ? "ready" : "error", result?.ok ? "EditCoreAI publicado" : (result?.message || "Error al publicar"));
    } catch (error) {
      thinking?.remove();
      const msg = error?.message || String(error);
      inspectorAppend("assistant", `## Error al publicar\n\n${msg}`);
      inspectorHealth("error", msg);
    }
    return;
  }

  const project = activeProject();
  if (!project) { append("assistant", "Abre un proyecto antes de publicar.", null, true, 0); return; }
  appendUserWithImages("📦 Publicar cambios del proyecto", []);
  rememberMessage("user", "📦 Publicar cambios del proyecto");
  const thinking = appendThinking("Publicacion via Conexiones (git + supabase + deploy)...");
  try {
    // Primero asegura enlaces si faltan (sin forzar crear repo si el usuario cancela el dialogo de connect).
    if (window.editcoreProject.assessConnections) {
      const assessment = await window.editcoreProject.assessConnections({ projectRoot }).catch(() => null);
      if (assessment?.missing?.includes("git_remote") || assessment?.missing?.includes("git_repo")) {
        removeThinking(thinking);
        append("assistant", "El proyecto no tiene remote git. Usa **Conectar servicios** o configura origin antes de publicar.", null, true, 0);
        $("status").textContent = "Falta remote git";
        return;
      }
    }
    const result = await window.editcoreProject.publish({
      projectRoot,
      mode: "project",
      deploy: true,
      supabasePush: true,
    });
    removeThinking(thinking);
    if (result?.cancelled) {
      append("assistant", result.message || "Publicacion cancelada.", null, true, 0);
      $("status").textContent = "Publicacion cancelada";
      return;
    }
    const text = formatPublishReport(result);
    append("assistant", text, null, true, 0);
    rememberMessage("assistant", text);
    $("status").textContent = result?.ok ? "Cambios publicados" : "Error al publicar";
  } catch (error) {
    removeThinking(thinking);
    const msg = error?.message || String(error);
    append("assistant", `## Error al publicar\n\n${msg}`, null, true, 0);
    rememberMessage("assistant", `Error al publicar: ${msg}`);
    $("status").textContent = "Error al publicar";
  }
}

function formatPublishReport(result = {}) {
  return formatStepReport(result.ok ? "## Publicacion completada" : "## Publicacion incompleta", result).join("\n");
}

async function connectProjectServices() {
  if (!state.projectRoot) {
    appendMessage("assistant", "Abre un proyecto antes de conectar servicios.");
    return;
  }
  if (!window.editcoreProject?.connectServices) {
    appendMessage("assistant", "Conexion de servicios no disponible en esta build.");
    return;
  }
  $("status").textContent = "Conectando GitHub/Vercel/Supabase...";
  const thinking = appendThinking("Enlazando el proyecto a tus Conexiones...");
  try {
    const result = await window.editcoreProject.connectServices({ projectRoot: state.projectRoot });
    removeThinking(thinking);
    if (result?.cancelled) {
      append("assistant", result.message || "Conexion cancelada.", null, true, 0);
      $("status").textContent = "Conexion cancelada";
      return;
    }
    let envSync = null;
    if (result.ok && window.editcoreProject.syncVercelEnv) {
      envSync = await window.editcoreProject.syncVercelEnv({ projectRoot: state.projectRoot }).catch(() => null);
    }
    const lines = formatStepReport(result.ok ? "## Proyecto conectado" : "## Conexion parcial", result);
    if (envSync && !envSync.skipped) lines.push("", `Vercel env: ${envSync.message || (envSync.ok ? "OK" : "fallo")}`);
    if (result.assessment?.remoteUrl) lines.push("", `Remote: ${result.assessment.remoteUrl}`);
    append("assistant", lines.join("\n"), null, true, 0);
    $("status").textContent = result.ok ? "Servicios conectados" : "Conexion parcial";
  } catch (error) {
    removeThinking(thinking);
    append("assistant", `## Error al conectar\n\n${error?.message || String(error)}`, null, true, 0);
    $("status").textContent = "Error al conectar";
  }
}

async function onboardProjectFull() {
  if (!state.projectRoot) {
    appendMessage("assistant", "Abre un proyecto antes de conectar.");
    return;
  }
  if (!window.editcoreProject?.onboard) {
    appendMessage("assistant", "Conectar no esta disponible en esta build.");
    return;
  }
  const conn = loadJson("editcore-connections", {}) || {};
  if (!conn.githubToken) {
    appendMessage("assistant", "Para conectar hace falta GitHub en Conexiones (bóveda safeStorage).");
    openConnections();
    return;
  }
  appendUserWithImages("🔗 Conectar (deps → GitHub → Vercel → Supabase)", []);
  rememberMessage("user", "🔗 Conectar (deps → GitHub → Vercel → Supabase)");
  $("status").textContent = "Conectando proyecto...";
  const thinking = appendThinking("Conectando: npm install + GitHub + Vercel + Supabase...");
  try {
    const project = activeProject();
    const result = await window.editcoreProject.onboard({
      projectRoot: state.projectRoot,
      projectName: projectDisplayName(project),
      localProjectId: project?.id || "",
      confirm: true,
      installDeps: true,
      bootstrapSupabase: true,
      connectServices: true,
      connectGateway: false,
      firstDeploy: false,
    });
    removeThinking(thinking);
    if (result?.cancelled) {
      append("assistant", result.message || "Conexion cancelada.", null, true, 0);
      $("status").textContent = "Conexion cancelada";
      return;
    }
    const lines = formatStepReport(result.ok ? "## Proyecto conectado" : "## Conexion incompleta", result);
    if (result.checklist) lines.push("", "### Checklist", "```json", JSON.stringify(result.checklist, null, 2), "```");
    append("assistant", lines.join("\n"), null, true, 0);
    $("status").textContent = result.ok ? "Proyecto conectado" : "Conexion parcial";
    if (result.ok) {
      loadConnections();
      if (typeof syncProjectsToMaintenanceScheduler === "function") syncProjectsToMaintenanceScheduler();
    }
  } catch (error) {
    removeThinking(thinking);
    append("assistant", `## Error al conectar\n\n${error?.message || String(error)}`, null, true, 0);
    $("status").textContent = "Error al conectar";
  }
}

async function provisionProjectFull() {
  if (!state.projectRoot) {
    appendMessage("assistant", "Abre un proyecto antes de aprovisionar.");
    return;
  }
  if (!window.editcoreProject?.provision) {
    appendMessage("assistant", "Aprovisionamiento no disponible en esta build.");
    return;
  }
  $("status").textContent = "Aprovisionando proyecto...";
  const thinking = appendThinking("Aprovisionando: GitHub + Vercel + Supabase + validacion...");
  try {
    const result = await window.editcoreProject.provision({
      projectRoot: state.projectRoot,
      firstDeploy: false,
      syncVercel: true,
      manageSupabase: true,
      validateBeforePublish: true,
    });
    removeThinking(thinking);
    if (result?.cancelled) {
      append("assistant", result.message || "Aprovisionamiento cancelado.", null, true, 0);
      $("status").textContent = "Cancelado";
      return;
    }
    const lines = formatStepReport(result.ok ? "## Proyecto aprovisionado" : "## Aprovisionamiento incompleto", result);
    if (result.checklist) lines.push("", "### Checklist", "```json", JSON.stringify(result.checklist, null, 2), "```");
    append("assistant", lines.join("\n"), null, true, 0);
    $("status").textContent = result.ok ? "Aprovisionado" : "Aprovisionamiento parcial";
  } catch (error) {
    removeThinking(thinking);
    append("assistant", `## Error al aprovisionar\n\n${error?.message || String(error)}`, null, true, 0);
    $("status").textContent = "Error al aprovisionar";
  }
}

function formatStepReport(title, result = {}) {
  const lines = [title, "", result.message || ""];
  if (result.branch) lines.push(`- Branch: \`${result.branch}\``);
  if (result.sha) lines.push(`- SHA: \`${String(result.sha).slice(0, 12)}\``);
  lines.push("", "### Pasos");
  for (const step of result.steps || []) {
    const mark = step.ok === false ? "✗" : (step.skipped ? "·" : "✓");
    lines.push(`- ${mark} **${step.step}**: ${step.message || step.remoteUrl || step.path || step.branch || step.sha || (step.ok ? "OK" : "fallo")}`);
  }
  const deploy = (result.steps || []).find((item) => item.step === "deploy_one_click" && item.url);
  if (deploy?.url) lines.push("", `URL: ${deploy.url}`);
  if (result.liveUrl) lines.push("", `Live URL: ${result.liveUrl}`);
  return lines.filter((line, index, arr) => !(line === "" && arr[index - 1] === ""));
}

function stagePercentValue(stage = {}) {
  const st = String(stage.status || "pending");
  if (st === "done") return 100;
  if (st === "error") {
    const n = Number(stage.percent);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
  }
  if (st === "running") {
    const n = Number(stage.percent);
    if (Number.isFinite(n)) return Math.max(1, Math.min(99, Math.round(n)));
    return 12;
  }
  return 0;
}

function computeFullStackOverallPercent(stages = [], payloadPercent) {
  const fromPayload = Number(payloadPercent);
  if (Number.isFinite(fromPayload)) return Math.max(0, Math.min(100, Math.round(fromPayload)));
  if (!stages.length) return 0;
  const sum = stages.reduce((acc, stage) => acc + stagePercentValue(stage), 0);
  return Math.round(sum / stages.length);
}

function renderFullStackProgress(payload = {}) {
  const panel = $("fullStackProgress");
  const list = $("fullStackProgressStages");
  const status = $("fullStackProgressStatus");
  const pctEl = $("fullStackProgressPct");
  const fillEl = $("fullStackProgressFill");
  if (!panel || !list) return;
  const stages = Array.isArray(payload.stages) ? payload.stages : [];
  const overall = computeFullStackOverallPercent(stages, payload.percent);
  panel.classList.remove("hidden");
  panel.hidden = false;
  panel.classList.toggle("is-error", payload.ok === false || payload.status === "error" || stages.some((s) => s.status === "error"));
  panel.classList.toggle("is-done", payload.type === "complete" && payload.ok !== false && overall >= 100);
  list.replaceChildren();
  for (const stage of stages) {
    const li = document.createElement("li");
    const st = String(stage.status || "pending");
    const pct = stagePercentValue(stage);
    li.className = `is-${st}`;
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.textContent = st === "done" ? "✓" : st === "error" ? "!" : st === "running" ? "…" : "";
    const meta = document.createElement("div");
    meta.className = "meta";
    const title = document.createElement("strong");
    title.textContent = stage.label || stage.id || "";
    const msg = document.createElement("span");
    msg.textContent = stage.message || "";
    meta.appendChild(title);
    meta.appendChild(msg);
    if (stage.url) {
      const link = document.createElement("a");
      link.href = stage.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = stage.url;
      meta.appendChild(link);
    }
    const track = document.createElement("div");
    track.className = "stage-track";
    const fill = document.createElement("div");
    fill.className = "stage-fill";
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    meta.appendChild(track);
    const pctLabel = document.createElement("span");
    pctLabel.className = "stage-pct";
    pctLabel.textContent = `${pct}%`;
    pctLabel.setAttribute("aria-label", `Progreso ${pct} por ciento`);
    li.appendChild(mark);
    li.appendChild(meta);
    li.appendChild(pctLabel);
    list.appendChild(li);
  }
  if (pctEl) pctEl.textContent = `${overall}%`;
  if (fillEl) fillEl.style.width = `${overall}%`;
  if (status) {
    if (payload.type === "complete") {
      status.textContent = payload.ok === false ? "falló" : "listo";
    } else if (payload.status === "error") {
      status.textContent = "error";
    } else {
      const running = stages.find((s) => s.status === "running");
      status.textContent = running
        ? `${running.label} ${stagePercentValue(running)}%…`
        : "en curso…";
    }
  }
}

function hideFullStackProgressSoon(ok) {
  const panel = $("fullStackProgress");
  if (!panel) return;
  if (ok) {
    setTimeout(() => {
      panel.classList.add("hidden");
      panel.hidden = true;
    }, 8000);
  }
}

async function fullStackDeployOneClick({ mode = "full" } = {}) {
  if (!state.projectRoot) {
    appendMessage("assistant", "Abre un proyecto antes de publicar.");
    return;
  }
  if (!window.editcoreProject?.fullStackDeploy) {
    appendMessage("assistant", "Publicar no está disponible en esta build.");
    return;
  }
  const conn = loadJson("editcore-connections", {}) || {};
  if (!conn.githubToken) {
    appendMessage("assistant", "Para publicar hace falta GitHub en Conexiones (bóveda safeStorage).");
    openConnections();
    return;
  }

  const isUpdate = mode === "update";
  const title = isUpdate ? "Actualizar publicación" : "Publicar";
  appendUserWithImages(isUpdate
    ? "🔄 Actualizar publicación (commit → push → redeploy)"
    : "🚀 Publicar (GitHub → Vercel → Supabase → Live)", []);
  rememberMessage("user", isUpdate
    ? "🔄 Actualizar publicación (commit → push → redeploy)"
    : "🚀 Publicar (GitHub → Vercel → Supabase → Live)");
  $("status").textContent = isUpdate ? "Actualizando publicación…" : "Publicando…";
  renderFullStackProgress({
    type: "stage",
    percent: 0,
    stages: isUpdate
      ? [
          { id: "publish", label: "Push + Deploy", status: "pending", percent: 0 },
          { id: "live", label: "Live URL", status: "pending", percent: 0 },
        ]
      : [
          { id: "github", label: "GitHub Repo", status: "pending", percent: 0 },
          { id: "vercel", label: "Vercel Link", status: "pending", percent: 0 },
          { id: "supabase", label: "Supabase DB", status: "pending", percent: 0 },
          { id: "publish", label: "Push + Deploy", status: "pending", percent: 0 },
          { id: "live", label: "Live URL", status: "pending", percent: 0 },
        ],
  });
  const head = document.querySelector("#fullStackProgress strong");
  if (head) head.textContent = title;

  const unsub = window.editcoreProject.onFullStackProgress?.((payload) => {
    renderFullStackProgress(payload || {});
    if (payload?.message) $("status").textContent = String(payload.message).slice(0, 120);
  });

  const thinking = appendThinking(isUpdate
    ? "Actualizando publicación en vivo…"
    : "Publicando paso a paso: GitHub → Vercel → Supabase → Deploy…");
  try {
    const project = activeProject();
    const result = await window.editcoreProject.fullStackDeploy({
      projectRoot: state.projectRoot,
      repoName: projectDisplayName(project) || "",
      confirm: true,
      mode: isUpdate ? "update" : "full",
    });
    removeThinking(thinking);
    if (typeof unsub === "function") unsub();
    if (result?.stages) renderFullStackProgress({ type: "complete", ok: result.ok, stages: result.stages, liveUrl: result.liveUrl, percent: result.ok ? 100 : undefined });
    if (result?.cancelled) {
      append("assistant", result.message || "Cancelado.", null, true, 0);
      $("status").textContent = "Cancelado";
      hideFullStackProgressSoon(true);
      return;
    }
    let chatText = "";
    if (result.ok) {
      const live = String(result.liveUrl || "").trim();
      chatText = [
        isUpdate ? "## Publicado correctamente" : "## Publicado correctamente",
        "",
        live ? `Live: ${live}` : (result.message || "Push y deploy completados."),
        "",
        "EditCoreAI listo. ¿Continuamos con otra tarea?",
      ].join("\n");
    } else {
      const lines = formatStepReport(
        isUpdate ? "## Actualización incompleta" : "## Publicación incompleta",
        result
      );
      if (result.stages?.length) {
        lines.push("", "### Etapas");
        for (const stage of result.stages) {
          const mark = stage.status === "done" ? "✓" : stage.status === "error" ? "✗" : "·";
          lines.push(`- ${mark} **${stage.label}**: ${stage.message || stage.status}${stage.url ? ` → ${stage.url}` : ""}`);
        }
      }
      chatText = lines.join("\n");
    }
    append("assistant", chatText, null, true, 0);
    rememberMessage("assistant", chatText);
    $("status").textContent = result.ok
      ? (result.liveUrl ? `Live: ${result.liveUrl}` : title + " OK")
      : (result.message || "Error");
    hideFullStackProgressSoon(result.ok === true);
  } catch (error) {
    removeThinking(thinking);
    if (typeof unsub === "function") unsub();
    const msg = error?.message || String(error);
    append("assistant", `## Error al ${isUpdate ? "actualizar" : "publicar"}\n\n${msg}`, null, true, 0);
    $("status").textContent = "Error";
    renderFullStackProgress({
      type: "complete",
      ok: false,
      stages: [{ id: "error", label: "Error", status: "error", message: msg }],
    });
  }
}

const EDITCORE_THEMES = ["blanco", "gris", "negro", "azul"];
const THEME_STORAGE_KEY = "editcore-ui-theme";

function applyEditCoreTheme(theme = "blanco") {
  const next = EDITCORE_THEMES.includes(theme) ? theme : "blanco";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* ignore */ }
  const btn = $("themeCycleBtn");
  if (btn) btn.textContent = `Tema: ${next}`;
  syncPreviewChromeForTheme();
  try { window.EditCoreEditor?.applyTheme?.(); } catch { /* ignore */ }
  void syncAppWindowChrome(next);
  refreshAppStatusBar();
  return next;
}

function refreshAppStatusBar() {
  const branch = $("statusBarBranch");
  const msg = $("statusBarMessage");
  const model = $("statusBarModel");
  const cache = $("statusBarCache");
  const themeEl = $("statusBarTheme");
  const root = String(state.projectRoot || "").trim();
  const leaf = root ? root.split(/[/\\]/).filter(Boolean).pop() : "Sin proyecto";
  if (branch) {
    branch.textContent = leaf || "Sin proyecto";
    branch.title = root || "Sin proyecto — clic para Inicio";
  }
  if (msg) msg.textContent = String($("status")?.textContent || "Listo").trim() || "Listo";
  if (cache) cache.textContent = String($("savingsStatus")?.textContent || "Cache 0%").trim() || "Cache 0%";
  if (themeEl) {
    const themeName = document.documentElement.getAttribute("data-theme") || "blanco";
    themeEl.textContent = `Tema ${themeName}`;
  }
  const modelLabel = String($("modelPickerLabel")?.textContent || "").trim();
  if (model) model.textContent = modelLabel || "Auto";
}

async function initAppStatusBar() {
  // renderer.js se carga antes que el marcado de la barra de estado en index.html.
  if (document.readyState === "loading") {
    await new Promise((resolve) => document.addEventListener("DOMContentLoaded", resolve, { once: true }));
  }
  const verEl = $("statusBarVersion");
  let ver = "";
  try { ver = String(await window.editcoreApp?.version?.() || "").trim(); } catch { /* ignore */ }
  if (verEl) verEl.textContent = ver ? (ver.startsWith("v") ? `EditCore ${ver}` : `EditCore v${ver}`) : "EditCore";
  refreshAppStatusBar();
  try {
    let refreshTimer = null;
    const debouncedRefresh = () => {
      if (refreshTimer) return;
      refreshTimer = requestAnimationFrame(() => {
        refreshTimer = null;
        refreshAppStatusBar();
      });
    };
    const obs = new MutationObserver(debouncedRefresh);
    if ($("status")) obs.observe($("status"), { childList: true, characterData: true, subtree: true });
    if ($("savingsStatus")) obs.observe($("savingsStatus"), { childList: true, characterData: true, subtree: true });
    if ($("modelPickerLabel")) obs.observe($("modelPickerLabel"), { childList: true, characterData: true, subtree: true });
  } catch { /* ignore */ }
  $("statusBarBranch")?.addEventListener("click", () => {
    if (!state.projectRoot) {
      showWelcomeScreen();
      return;
    }
    try { $("toggleProjectsBtn")?.click(); } catch { /* ignore */ }
  });
  $("statusBarTheme")?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    cycleEditCoreTheme();
  });
  if ($("statusBarTheme")) {
    $("statusBarTheme").style.cursor = "pointer";
    $("statusBarTheme").title = "Clic para cambiar tema";
  }
}

async function syncAppWindowChrome(theme = "blanco") {
  // Título OS corto — la versión vive en la status bar (sin doble branding).
  document.title = "EditCore";
  try {
    await window.editcoreApp?.setUiTheme?.(theme);
  } catch { /* ignore */ }
}

function syncPreviewChromeForTheme() {
  const previewBg = getComputedStyle(document.documentElement).getPropertyValue("--ec-preview-bg").trim()
    || getComputedStyle(document.documentElement).getPropertyValue("--ec-bg").trim()
    || "#1e1e1e";
  const webview = $("previewWebview");
  if (webview) {
    webview.style.background = previewBg;
    try { webview.style.setProperty("background-color", previewBg); } catch { /* ignore */ }
  }
  const body = document.querySelector(".viewer-body");
  if (body) body.style.background = previewBg;
  const status = $("previewStatus");
  if (status) {
    status.style.background = previewBg;
    status.style.color = getComputedStyle(document.documentElement).getPropertyValue("--ec-text-muted").trim() || "";
  }
  const url = $("previewUrl");
  if (url) {
    const root = String(state.projectRoot || "").toLowerCase();
    if (root) {
      const isDesktop = /editcoreai|editcore\s*ai/.test(root);
      url.placeholder = isDesktop
        ? "EditCoreAI desktop — el panel Web no aplica"
        : "URL del navegador del proyecto";
    } else {
      url.placeholder = "Abre un proyecto para conectar su navegador";
    }
  }
}

function cycleEditCoreTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "blanco";
  const idx = Math.max(0, EDITCORE_THEMES.indexOf(current));
  const next = EDITCORE_THEMES[(idx + 1) % EDITCORE_THEMES.length];
  applyEditCoreTheme(next);
  closeAllToolbarMenus();
  $("status").textContent = `Tema ${next}`;
  return next;
}

applyEditCoreTheme((() => {
  try { return localStorage.getItem(THEME_STORAGE_KEY) || "blanco"; } catch { return "blanco"; }
})());

async function refreshMaintenancePanel() {
  const summary = $("maintenanceSummary");
  const list = $("maintenanceList");
  if (!summary || !list || !window.editcoreProject?.healthAll) return;
  summary.textContent = "Escaneando proyectos...";
  list.innerHTML = "";
  const payload = state.projects.map((project) => ({
    id: project.id,
    name: project.name,
    projectRoot: project.projectRoot,
  }));
  const result = await window.editcoreProject.healthAll({ projects: payload });
  summary.textContent = `${result.healthy || 0}/${result.count || 0} proyectos listos para publicar`;
  for (const project of result.projects || []) {
    const item = document.createElement("div");
    item.className = "maintenance-item";
    const status = project.ok ? "OK" : `Alertas: ${(project.issues || []).join(", ")}`;
    const last = project.lastPublish?.at ? `Ultima pub: ${project.lastPublish.at.slice(0, 16)}` : "Sin publicaciones registradas";
    item.innerHTML = `<strong>${project.name || project.projectRoot}</strong><br><span>${status}</span><br><small>${last}</small>`;
    list.appendChild(item);
  }
}

async function openMaintenanceDialog() {
  // Compat: Mantenimiento se abrió solo; ahora va al Inspector.
  return openInspector();
}

async function loadMaintenanceSchedulerUi() {
  if (!window.editcoreMaintenance?.getScheduler) return;
  const config = await window.editcoreMaintenance.getScheduler();
  const enabled = $("maintenanceAutoEnabled");
  const hours = $("maintenanceIntervalHours");
  const status = $("maintenanceSchedulerStatus");
  if (enabled) enabled.checked = config.enabled !== false;
  if (hours) hours.value = String(config.intervalHours || 24);
  if (status) {
    const last = config.lastRunAt ? `Ultimo: ${config.lastRunAt.slice(0, 16)}` : "Sin ejecuciones previas";
    const result = config.lastResult
      ? ` · ${config.lastResult.healthy}/${config.lastResult.count} OK`
      : "";
    status.textContent = `Scheduler ${config.enabled !== false ? "activo" : "pausado"} · ${last}${result}`;
  }
}

async function saveMaintenanceSchedulerUi() {
  if (!window.editcoreMaintenance?.setScheduler) return;
  const patch = {
    enabled: Boolean($("maintenanceAutoEnabled")?.checked),
    intervalHours: Number($("maintenanceIntervalHours")?.value || 24),
    notifyOnIssues: true,
  };
  await window.editcoreMaintenance.setScheduler(patch);
  await loadMaintenanceSchedulerUi();
  $("status").textContent = "Scheduler de mantenimiento guardado";
}

async function runMaintenanceNowFromUi() {
  if (!window.editcoreMaintenance?.runNow) return;
  $("status").textContent = "Ejecutando mantenimiento...";
  const result = await window.editcoreMaintenance.runNow();
  await loadMaintenanceSchedulerUi();
  await refreshMaintenancePanel();
  $("status").textContent = result?.ok ? "Mantenimiento OK" : `${result?.unhealthy || 0} alerta(s)`;
}

async function createSupabaseProjectFromPanel() {
  if (!state.projectRoot) {
    appendMessage("assistant", "Abre un proyecto antes de crear Supabase en la carpeta.");
    return;
  }
  if (!window.editcoreProject?.supabaseCreate) {
    appendMessage("assistant", "Creacion Supabase no disponible en esta build.");
    return;
  }
  const useCloud = true;
  $("status").textContent = "Creando proyecto Supabase...";
  try {
    const result = await window.editcoreProject.supabaseCreate({
      projectRoot: state.projectRoot,
      projectName: pathBasename(state.projectRoot),
      useCloud,
      pushDb: true,
    });
    const lines = formatStepReport(result.ok ? "## Supabase creado/enlazado" : "## Supabase incompleto", result);
    append("assistant", lines.join("\n"), null, true, 0);
    $("status").textContent = result.ok ? "Supabase listo" : "Supabase incompleto";
    if (result.ok) loadConnections();
  } catch (error) {
    append("assistant", `## Error Supabase\n\n${error?.message || String(error)}`, null, true, 0);
    $("status").textContent = "Error Supabase";
  }
}

function pathBasename(p) {
  return String(p || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "proyecto";
}

// --- Inspector token-cost cache (in-memory, 5-minute TTL) ---
const _inspectorResponseCache = new Map();
function _inspectorCacheKey(systemPrompt, history, prompt) {
  // Simple hash: combine last 200 chars of systemPrompt + all history roles+content (first 60 chars each) + prompt
  const histPart = history.map((m) => `${m.role}:${String(m.content).slice(0, 60)}`).join("|");
  const sysPart = String(systemPrompt).slice(-200);
  return `${sysPart}||${histPart}||${prompt}`;
}
function _inspectorCacheGet(key) {
  const entry = _inspectorResponseCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > 5 * 60 * 1000) { _inspectorResponseCache.delete(key); return null; }
  return entry.text;
}
function _inspectorCacheSet(key, text) {
  // Keep cache small — evict oldest if over 30 entries
  if (_inspectorResponseCache.size >= 30) {
    const oldest = [..._inspectorResponseCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) _inspectorResponseCache.delete(oldest[0]);
  }
  _inspectorResponseCache.set(key, { text, at: Date.now() });
}
// Tras una reparacion el disco cambio: cualquier respuesta cacheada describe
// un estado que ya no existe y confundiria al usuario.
function _inspectorCacheClear() {
  _inspectorResponseCache.clear();
}

// Etiquetas legibles para el progreso del chat de diagnostico.
const INSPECTOR_CHAT_TOOL_LABELS = {
  list_files: "Listando",
  read_file: "Leyendo",
  search_files: "Buscando",
  service_read: "Consultando",
  inspect_preview: "Inspeccionando",
  connection_status: "Verificando conexiones",
  brain_search: "Consultando cerebro",
  brain_skill: "Aplicando habilidad",
};
function inspectorChatToolLabel(step = {}) {
  const name = String(step.name || step.tool || "").trim();
  const label = INSPECTOR_CHAT_TOOL_LABELS[name] || "Analizando";
  const target = String(step.args?.path || step.args?.query || step.args?.service || "").trim();
  return target ? `${label} ${target}` : `${label}...`;
}

// Distingue "que esta mal?" de "arreglalo". Solo en el segundo caso Inspector
// aplica la correccion sin pedir confirmacion adicional.
const INSPECTOR_REPAIR_INTENT = /\b(corrig|corrig[ei]|arregl|repar|soluciona|soluci[oó]nal|f[ií]jal|aplica la correc|implementa|hazlo|dale|proced)/i;
const INSPECTOR_DIAGNOSE_ONLY = /\b(solo|unicamente|nada m[aá]s)\s+(diagnos|analiz|revis|dime|report)|no (lo )?(corrijas|repares|cambies|apliques|toques)/i;
function inspectorPromptWantsRepair(prompt) {
  const text = String(prompt || "");
  if (INSPECTOR_DIAGNOSE_ONLY.test(text)) return false;
  return INSPECTOR_REPAIR_INTENT.test(text);
}

// El chat es de solo lectura, pero con herramientas reales: el prompt debe
// exigir evidencia leida en lugar de suposiciones sobre el codigo.
function inspectorChatToolPrompt(basePrompt) {
  return [
    basePrompt,
    "",
    "TIENES HERRAMIENTAS REALES DE SOLO LECTURA: list_files, read_file, search_files, service_read, inspect_preview, connection_status.",
    "No especules sobre el contenido de un archivo: leelo con read_file antes de afirmar nada sobre el.",
    "Usa search_files para localizar el codigo relevante y lee solo lo necesario: maximo 6 lecturas por respuesta.",
    "Tu no escribes archivos: el motor de reparacion los escribe por ti con respaldo, validacion y rollback automatico.",
    "Cita archivo y linea como evidencia de cada problema que reportes.",
    "",
    "PARA CORREGIR: cuando identifiques un problema con solucion concreta, termina tu respuesta con este bloque exacto:",
    "CORRECCION_EDITCORE:",
    "DESTINO: EDITCORE   (o PROYECTO si el fallo esta en el proyecto del usuario, no en EditCore)",
    "PROMPT: <instrucciones precisas de que archivo cambiar y como, con rutas reales que leiste>",
    "Sin ese bloque la correccion no se aplica: el hallazgo se queda en texto y el usuario no obtiene el arreglo.",
  ].join("\n");
}

// Compact system prompt for follow-up messages (after first turn) — ~80 tokens vs ~900
function inspectorContextPromptCompact(snapshot) {
  const twin = snapshot?.twin || {};
  const runtime = snapshot?.runtime || {};
  const issues = (twin.issues || []).slice(0, 3);
  return [
    "Eres Inspector Core AI de EditCore. Responde en español, sin emojis, con evidencia concreta.",
    `EditCore: version ${runtime.version || "?"}, archivos ${twin.fileCount || 0}, alertas ${issues.length}.`,
    ...issues.map((i) => `  * [${i.severity}] ${i.title}`),
    `Proyecto: ${state.projectRoot || "sin proyecto"}`,
  ].join("\n");
}

// Estimate token count (rough: 1 token ≈ 4 chars)
function _estimateTokens(text) { return Math.ceil(String(text || "").length / 4); }

async function sendInspectorPrompt() {
  const input = $("inspectorPrompt");
  const button = $("inspectorSendBtn");
  const prompt = input.value.trim();
  if (!prompt) return;
  button.disabled = true;
  const previousText = button.textContent;
  button.textContent = "Enviando...";
  input.value = "";
  inspectorAppend("user", prompt);
  inspectorRemember("user", prompt);
  const thinking = inspectorAppend("assistant", "Analizando EditCore y el contexto solicitado...");
  try {
    const snapshot = state.inspectorSnapshot || await refreshInspectorForProject({ silent: true });
    // Chat Inspector: modelo directo local (sin Gateway). Escaneo ya usa kernel.
    let modelConfig;
    try {
      modelConfig = activeModelConfigForInspector();
    } catch (err) {
      thinking?.remove();
      const msg = String(err?.message || err);
      inspectorAppend("assistant", [
        "## Inspector Nativo Autónomo Activo (Modo Local)",
        "",
        "El escaneo y la autorreparación (`.next` / `routes-manifest`) funcionan **sin API** vía kernel local.",
        "",
        msg,
        "",
        "Kernel: `process-runner` · `vision-inspector` · `global-memory` · `snapshot`.",
      ].join("\n"));
      inspectorRemember("assistant", msg);
      return;
    }

    // Use full system prompt only on the first message; compact on follow-ups
    const allMessages = inspectorProjectMessages();
    const isFirstTurn = allMessages.filter((m) => m.role === "user").length <= 1;
    const systemPrompt = isFirstTurn ? inspectorContextPrompt(snapshot) : inspectorContextPromptCompact(snapshot);

    // Send only the last 8 messages (4 pairs) as history — not the full 20
    const history = allMessages.slice(0, -1).slice(-8).map((msg) => ({
      role: msg.role === "assistant" ? "assistant" : "user",
      content: msg.content,
    }));

    // Dynamic max_tokens: generous budget for comprehensive engineering answers
    const needsDetail = /repar|analiz|diagnos|revisa|complet|explica|describe|lista|todo|error|fallo|crash|build|deploy/i.test(prompt);
    const dynamicMaxTokens = needsDetail ? 4096 : 2048;

    // Check local cache before calling API
    const cacheKey = _inspectorCacheKey(systemPrompt, history, prompt);
    const cached = _inspectorCacheGet(cacheKey);
    if (cached) {
      thinking?.remove();
      inspectorAppend("assistant", cached + "\n\n_(respuesta desde cache local — sin costo de API)_");
      inspectorRemember("assistant", cached);
      button.disabled = false;
      button.textContent = previousText;
      input.focus();
      return;
    }

    // Con un runtime detectado el Inspector diagnostica leyendo el disco de verdad.
    // Sin runtime no inventamos un root: caemos al chat plano.
    const chatRoot = String(snapshot?.runtime?.root || snapshot?.twin?.projectRoot || "").trim();
    let result;
    if (chatRoot) {
      const runId = `inspector-chat-${Date.now()}`;
      activeInspectorChatRun = { runId, thinking };
      try {
        result = await window.editcoreAgent.run({
          ...modelConfig,
          runId,
          agentId: "inspector-core-chat",
          analysisMode: true,
          permissionMode: "readonly",
          allowWrite: false,
          planAuthorized: false,
          maxOutputTokens: dynamicMaxTokens,
          namespace: "inspector",
          projectRoot: chatRoot,
          projectId: activeProject()?.id || "",
          systemPrompt: inspectorChatToolPrompt(systemPrompt),
          prompt,
          history,
        });
      } finally {
        activeInspectorChatRun = null;
      }
    } else {
      result = await window.editcoreChat.chat({
        ...modelConfig,
        maxOutputTokens: dynamicMaxTokens,
        namespace: "inspector",
        projectRoot: "",
        projectId: activeProject()?.id || "",
        systemPrompt,
        prompt,
        history,
      });
    }
    thinking?.remove();
    const cleanText = sanitizeInspectorText(result.text || result.summary || "");
    const correctionMatch = cleanText.match(/CORRECCION_EDITCORE\s*:\s*([\s\S]+)/i);
    let pendingCorrection = null;
    if (correctionMatch?.[1]?.trim()) {
      const block = correctionMatch[1].trim();
      const destination = block.match(/DESTINO\s*:\s*(EDITCORE|PROYECTO)/i)?.[1]?.toUpperCase() || "EDITCORE";
      const preparedPrompt = block.match(/PROMPT\s*:\s*([\s\S]+)/i)?.[1]?.trim() || block;
      pendingCorrection = {
        handoffPrompt: preparedPrompt,
        targetRoot: destination === "PROYECTO" ? state.projectRoot : snapshot?.runtime?.root || "",
        target: destination === "PROYECTO" ? "project" : "editcore-runtime",
        runtime: snapshot?.runtime,
      };
      setInspectorHandoff(pendingCorrection);
    }
    // Una respuesta cacheada describe el disco de antes de reparar: no la guardamos.
    if (!pendingCorrection) _inspectorCacheSet(cacheKey, cleanText);
    inspectorAppend("assistant", cleanText);
    inspectorRemember("assistant", cleanText);
    if (result.usage) recordUsage(result.usage);
    inspectorHealth("ready", "Inspector activo");
    // Si pediste corregir, Inspector corrige: no se queda en el diagnostico.
    if (pendingCorrection && inspectorPromptWantsRepair(prompt)) {
      inspectorAppend("assistant", "Aplicando la correccion con respaldo y validacion...");
      await prepareInspectorCorrection();
    }
  } catch (error) {
    thinking?.remove();
    const message = error?.message || String(error);
    inspectorAppend("assistant", message);
    inspectorRemember("assistant", message);
    inspectorHealth("error", message);
  } finally {
    button.disabled = false;
    button.textContent = previousText;
    input.focus();
  }
}

async function prepareInspectorCorrection() {
  if (!latestInspectorHandoff?.prompt) return;
  if (latestInspectorHandoff.target === "editcore-runtime") {
    // Misma ruta que el boton "Reparar EditCore": checkpoint, reparacion,
    // validacion y rollback en un solo pipeline.
    await repairInspectorTarget("editcore");
    return;
  }
  const targetRoot = latestInspectorHandoff.targetRoot;
  if (!targetRoot) {
    inspectorHealth("error", "Inspector no pudo determinar la carpeta de destino para la correccion.");
    return;
  }
  // Inspector aplica la correccion el mismo: adoptar el proyecto y dejar el
  // prompt escrito obligaba al usuario a reenviarlo a mano y el hallazgo se perdia.
  const project = projectForRoot(targetRoot, /resources[\\/]app$/i.test(targetRoot) ? "EditCoreAI" : "");
  state.activeProjectId = project.id;
  state.projectRoot = targetRoot;
  project.permissionMode = state.permissionMode;
  project.updatedAt = Date.now();
  saveProjects();
  renderProjects();
  renderFeed();
  await repairInspectorTarget("project");
}

function appendStreaming() {
  const item = document.createElement("article");
  item.className = "msg assistant";
  item.id = "streamingMsg";
  const head = document.createElement("div");
  head.className = "msg-head";
  head.textContent = "EditCoreAI";
  const body = document.createElement("div");
  body.className = "msg-body";
  item.append(head, body);
  $("feed").appendChild(item);
  scrollFeedToBottom();
  return { item, body, head };
}

// ── Send ──────────────────────────────────────────────────────────────────────

function steeringInstructionPreview(instruction = "", maxLen = 180) {
  const text = String(instruction || "").trim().replace(/\s+/g, " ");
  if (!text) return "";
  return text.length > maxLen ? `${text.slice(0, maxLen - 3)}...` : text;
}

function updateSteeringUI(instruction, runId, pendingDirections = 1, interrupted = false) {
  const preview = steeringInstructionPreview(instruction, 220);
  const liveRun = runId ? activeAgentThinkingRuns.get(runId) : null;
  // Con runId concreto no pintar en otro thinking paralelo.
  const thinkingEl = liveRun?.thinking || (!runId ? document.querySelector(".thinking-msg") : null);
  if (thinkingEl) {
    addAgentStepToThinking(thinkingEl, {
      phase: "direction",
      stage: "running",
      text: preview || instruction,
    });
    setThinkingStatus(
      thinkingEl,
      interrupted ? "Reorientando segun tu mensaje..." : "Aplicando tu correccion..."
    );
    showThinkingIndicator(thinkingEl);
  }
  $("status").textContent = interrupted
    ? "Reorientando tarea activa..."
    : `Correccion en cola (${pendingDirections})`;
}

function isAppInfoQuestion(prompt = "") {
  const p = String(prompt || "").trim();
  if (!p || p.length > 240) return false;
  if (/\b(?:corrije|corrige|arregla|implementa|analiza|audita|modifica|crea\s+un)\b/i.test(p)) return false;
  if (/^[¿¡\s]*ayuda[\s?!.]*$/i.test(p)) return true;
  const self = "(?:esta\\s+(?:app|aplicaci[oó]n|herramienta|plataforma)|este\\s+(?:ide|programa|editor|asistente|agente)|editcore(?:\\s*ai)?)";
  return new RegExp(
    `(?:para\\s+qu[eé]\\s+(?:sirve|funciona|es)|qu[eé]\\s+(?:hace|es|eres))\\s+${self}(?=$|[^\\wáéíóúüñ])` +
      `|(?:^|[^\\wáéíóúüñ])(?:qui[eé]n\\s+eres|qu[eé]\\s+eres|c[oó]mo\\s+te\\s+llamas|para\\s+qu[eé]\\s+sirves)(?=$|[^\\wáéíóúüñ])`,
    "i"
  ).test(p);
}

function localAppInfoAnswer(project = null) {
  const root = String(project?.projectRoot || state.projectRoot || "").trim();
  const name = String(project?.name || (root ? root.split(/[/\\]/).pop() : "") || "tu proyecto").trim();
  return [
    "**EditCoreAI** es el IDE + agente: edita código, preview, Publicar, Inspector y Cerebro.",
    "",
    "### Dependencias del operador",
    "- **Conexiones (bóveda):** GitHub (git), Vercel (deploy), Supabase (datos por proyecto), SSH.",
    "- **Modelos:** elige el modelo en el selector del chat (Auto elige el mejor disponible).",
    "",
    root
      ? `Ahora tienes abierto **${name}** (\`${root}\`). Para inspección: *analiza el proyecto*. Para cambios: dilo en concreto.`
      : "Abre un proyecto con **Abrir** para trabajar sobre tu código.",
  ].join("\n");
}

function isUserStopCommand(prompt = "") {
  const text = String(prompt || "").trim().toLowerCase().replace(/[.!?,;]+$/g, "");
  if (!text) return false;
  if (/^(?:por\s+favor\s+)?(?:alto|detente|det[eé]n(?:lo)?|detener|parar?|p[aá]ralo|stop|cancela(?:r|lo)?|aborta(?:r|lo)?|interrump(?:e|ir|alo)?|basta|pausa(?:r)?|no\s+sigas|termina(?:r)?)$/i.test(text)) {
    return true;
  }
  if (/^(?:por\s+favor\s+)?(?:cancela|cancelar|det[eé]n|detener|parar?|stop|aborta|pausa|termina(?:r)?)\s+(?:el\s+an[aá]lisis|la\s+tarea|la\s+ejecuci[oó]n|esto|todo|toda(?:\s+acci[oó]n|s)?|el\s+proceso|todas?\s+las?\s+acciones?)$/i.test(text)) {
    return true;
  }
  if (/^(?:termina|cancel[ae]|det[eé]n|para|aborta)\s+(?:toda|todo|todas)\b/i.test(text)) {
    return true;
  }
  return false;
}

function isMetaChatCommand(prompt = "") {
  const p = String(prompt || "").trim();
  if (!p || p.length > 220) return false;
  if (isUserStopCommand(p)) return false;
  if (isAppInfoQuestion(p)) return true;
  if (/^\s*(?:procede|adelante|autorizo|contin[uú]a|corrije|corrige|arregla|implementa|analiza|audita|crea|list_)\b/i.test(p)) {
    return false;
  }
  return /(?:^|[^\wáéíóúüñ])(?:no\s+te\s+estoy\s+ordenando|eso\s+no\s+te\s+lo\s+ped[ií]|no\s+te\s+lo\s+ped[ií]|tu\s+forma\s+no\s+es\s+correcta|qu[eé]\s+est[aá]s\s+haciendo|por\s+qu[eé]\s+haces\s+eso|no\s+es\s+lo\s+que\s+ped[ií]|no\s+ped[ií]\s+eso|est[aá]s\s+confundid|mal\s+entendido|no\s+entendiste)(?=$|[^\wáéíóúüñ])/i.test(p);
}

async function hardStopFromChat(reason = "terminal-stop") {
  forceKillAllAgentUi("Detenido.");
  const project = activeProject();
  const steering = [...activePromptRequests.values()].find((job) => job.runId || job.planRunId);
  const runId = steering?.runId || steering?.planRunId || project?.agentWorkflow?.runId || "";
  if (runId && window.editcoreAgent?.steer) {
    await window.editcoreAgent.steer({ instruction: "STOP", runId }).catch(() => false);
  }
  if (window.editcoreAgent?.cancel) {
    await window.editcoreAgent.cancel({ runId }).catch(() => false);
  }
  await cancelActiveResponse();
  forceKillAllAgentUi("Detenido.");
  if (project) {
    const taskId = project.agentWorkflow?.taskId || project.durableWorkflow?.taskId || "";
    if (taskId && window.editcoreTasks?.cancel) await window.editcoreTasks.cancel(taskId).catch(() => null);
    // [FASE2-CONECTAR C-6] Aquí había una llamada a
    // window.editcoreTasks.discard: ese método no existe en preload,
    // ni hay handler task:discard, ni el TaskManager/TaskStore tienen
    // primitiva de descarte — era una llamada muerta con guarda «?.».
    // Se retira: task:cancel ya deja la tarea fuera de las
    // recuperables, que era el efecto buscado. No se inventa una
    // semántica de descarte que el sistema de tareas no tiene.
    project.agentWorkflow = {
      ...(project.agentWorkflow || {}),
      phase: "idle",
      runId: "",
      taskId: "",
      planId: "",
      task: "",
      plan: "",
      fixQueue: [],
      resumeSteps: [],
      checkpoints: [],
      error: "",
      resuming: false,
      updatedAt: Date.now(),
      stopReason: reason,
    };
    project.durableWorkflow = null;
    saveProjects();
  }
  if ($("status")) $("status").textContent = "Detenido.";
}

function agentTaskIsLive() {
  if (activePromptRequests.size > 0) return true;
  const project = activeProject();
  if (project?.agentWorkflow?.phase === "executing") return true;
  return [...activePromptRequests.values()].some((job) => job.isAgent && job.agentExecuting);
}

function triggerChatSend(promptOverride = "") {
  const promptValue = String(promptOverride || $("prompt")?.value || $("chatHomePrompt")?.value || "").trim();
  const running = activePromptRequests.size > 0;
  const hasDraft = Boolean(promptValue) || state.attachments.length > 0;
  if (running && !hasDraft) {
    void cancelActiveResponse();
    return;
  }
  send({ preventDefault() {}, _promptOverride: promptValue }).catch((error) => {
    if ($("prompt")) $("prompt").value = "";
    if ($("chatHomePrompt")) $("chatHomePrompt").value = "";
    updateSendButtonState();
    $("status").textContent = error?.message || String(error);
  });
}

async function send(event) {
  event?.preventDefault?.();
  const promptField = $("prompt");
  const homePromptField = $("chatHomePrompt");
  const promptOverride = typeof event === "string" ? event : (event?._promptOverride || "");
  const prompt = String(promptOverride || promptField?.value || homePromptField?.value || "").trim();
  const hasAttachments = state.attachments.length > 0;
  const hasImages = state.attachments.some((item) => isImageAttachment(item));
  if (!prompt && !hasAttachments) return;
  if (promptField) promptField.value = "";
  if (homePromptField) homePromptField.value = "";
  updateSendButtonState();
  let effectivePrompt = prompt || (hasImages ? "Analiza la imagen adjunta." : "Analiza los archivos adjuntos.");

  if (!hasAttachments && /^\/(?:clean|clear)\b/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    const feed = $("feed");
    if (feed) feed.innerHTML = "";
    const project = activeProject();
    if (project) {
      project.messages = [];
      project.turns = [];
      try { saveProjects(); } catch {}
    }
    const cleanMsg = "Chat reiniciado. Historial visual y memoria de conversación limpios.";
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", cleanMsg, usage, true, 0);
    $("status").textContent = "Chat limpio";
    updateSendButtonState();
    return;
  }

  if (!hasAttachments && /^\/(?:help|ayuda|comandos)\b/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    const helpMsg = [
      "### Comandos Slash (/) y Menciones (@) Disponibles en EditCoreAI:",
      "",
      "**Comandos Rápidos (/):**",
      "- `/plan <tarea>`: Prepara un plan de ejecución detallado paso a paso antes de aplicar cambios.",
      "- `/test`: Diagnostica la salud del código y ejecuta pruebas del proyecto con Test Guardian.",
      "- `/fix <error>`: Detecta y genera corrección automática de sintaxis o fallos de compilación.",
      "- `/review`: Revisa calidad de código, sintaxis, dependencias y seguridad.",
      "- `/health`: Comprueba el estado integral del proyecto, dependencias y base de datos.",
      "- `/git`: Revisa el estado del repositorio Git, commits recientes y ramas.",
      "- `/clean`: Reinicia el feed de mensajes y limpia la memoria visual del chat.",
      "- `/help`: Muestra esta guía de ayuda.",
      "",
      "**Menciones de Contexto (@):**",
      "- `@file:<archivo>` o `@archivo.ext`: Inyecta el contenido completo del archivo referenciado.",
      "- `@folder:<carpeta>` o `@carpeta/`: Inyecta la estructura y contenido del directorio.",
      "- `@symbol:<función/clase>`: Inyecta la definición AST y referencias cruzadas.",
      "- `@problems`: Inyecta los errores y advertencias de sintaxis activos.",
      "- `@git`: Inyecta el diff de cambios no guardados en Git.",
      "- `@docs:<tema>`: Búsqueda semántica vectorial RAG en la documentación del Cerebro.",
    ].join("\n");
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", helpMsg, usage, true, 0);
    rememberMessage("assistant", helpMsg, usage);
    $("status").textContent = "Comandos de EditCoreAI";
    updateSendButtonState();
    return;
  }

  // Traducción semántica inteligente para comandos agénticos
  if (/^\/plan\b/i.test(effectivePrompt)) {
    const task = effectivePrompt.replace(/^\/plan\s*/i, "").trim();
    effectivePrompt = task ? `Elabora un plan de acción detallado paso a paso para: ${task}` : "Elabora un plan de acción detallado paso a paso para el siguiente objetivo pendiente del proyecto.";
    if ($("runMode")) $("runMode").value = "agent";
  } else if (/^\/test\b/i.test(effectivePrompt)) {
    effectivePrompt = "Diagnostica la salud del código del proyecto con Test Guardian y ejecuta las pruebas necesarias para verificar que no haya errores de compilación ni de sintaxis.";
    if ($("runMode")) $("runMode").value = "agent";
  } else if (/^\/fix\b/i.test(effectivePrompt)) {
    const issue = effectivePrompt.replace(/^\/fix\s*/i, "").trim();
    effectivePrompt = issue ? `Diagnostica y corrige el siguiente problema técnico en el proyecto de forma atómica y sin bucles: ${issue}` : "Diagnostica y corrige los errores y fallos de sintaxis o compilación detectados en el proyecto.";
    if ($("runMode")) $("runMode").value = "agent";
  } else if (/^\/review\b/i.test(effectivePrompt)) {
    effectivePrompt = "Realiza una revisión técnica profunda del código del proyecto: calidad, sintaxis, arquitectura, mejores prácticas y seguridad.";
  } else if (/^\/health\b/i.test(effectivePrompt)) {
    effectivePrompt = "Comprueba el estado de salud integral del proyecto: dependencias instaladas, configuración, builds y conexión a servicios.";
  } else if (/^\/git\b/i.test(effectivePrompt)) {
    effectivePrompt = "Revisa el estado del repositorio Git del proyecto: rama actual, cambios pendientes de commit y últimos commits registrados.";
  }

  if (!hasAttachments && isUserStopCommand(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    $("prompt").value = "";
    updateSendButtonState();
    await hardStopFromChat("terminal-stop");
    const stopMsg = "Detenido.";
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", stopMsg, usage, true, 0);
    rememberMessage("assistant", stopMsg, usage);
    $("status").textContent = "Detenido";
    return;
  }

  if (!hasAttachments && isAppInfoQuestion(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    const response = localAppInfoAnswer(activeProject());
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    notifyVoiceAssistant(response);
    notifyVoiceTurnComplete();
    $("prompt").value = "";
    $("status").textContent = "Chat · sin tools";
    updateSendButtonState();
    return;
  }

  if (!hasAttachments && isMetaChatCommand(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    const response = "Entendido: no lo tomo como orden. Dime exactamente qué listar, analizar o corregir.";
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    $("status").textContent = "Chat";
    updateSendButtonState();
    return;
  }

  if (!hasAttachments && /^\s*(?:deshacer|undo)(?:\s+(?:ultima|última)?\s*corrida)?\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    await undoLastAgentRunFromUi({ fromChat: true });
    return;
  }

  if (!hasAttachments && /^\s*(?:actualizar\s+publicaci[oó]n|actualizar\s+deploy|redeploy(?:\s+ahora)?)\s*$/i.test(effectivePrompt)) {
    await fullStackDeployOneClick({ mode: "update" });
    return;
  }

  if (!hasAttachments && /^\s*(?:publicar(?:\s+todo|\s+proyecto|\s+ahora)?|deploy(?:\s+ahora)?)\s*$/i.test(effectivePrompt)) {
    await fullStackDeployOneClick({ mode: "full" });
    return;
  }

  if (!hasAttachments && /^\s*git\s+status\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const st = await window.editcoreAgent.gitStatus({ projectRoot: root });
      appendMessage("assistant", [
        "## Git status",
        "",
        `Rama: \`${st.branch || "HEAD"}\``,
        "",
        "```",
        st.short || "(limpio)",
        "```",
      ].join("\n"));
    } catch (error) {
      appendMessage("assistant", `Git status fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*(?:proponer\s+commit|sugerir\s+commit|commit\s+msg)\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const suggestion = await window.editcoreAgent.gitSuggestCommit({ projectRoot: root });
      appendMessage("assistant", [
        "## Commit sugerido",
        "",
        "```",
        suggestion.message || "(vacio)",
        "```",
        "",
        "Para aplicarlo escribe: `COMMIT AHORA` (pedira confirmacion).",
      ].join("\n"));
    } catch (error) {
      appendMessage("assistant", `No pude proponer commit: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*commit\s+ahora\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const suggestion = await window.editcoreAgent.gitSuggestCommit({ projectRoot: root });
      const confirmed = window.editcoreWindow?.confirmDialog
        ? await window.editcoreWindow.confirmDialog(
          "Crear commit",
          `Se creara un commit con este mensaje:\n\n${String(suggestion.message || "").slice(0, 400)}`,
          "Commit",
          "Cancelar",
        )
        : false;
      if (confirmed === false) {
        appendMessage("assistant", "Commit cancelado.");
        return;
      }
      const result = await window.editcoreAgent.gitCommit({
        projectRoot: root,
        message: suggestion.message,
        paths: suggestion.files || [],
      });
      if (result.skipped) {
        appendMessage("assistant", result.message || "Nada que commitear.");
      } else {
        appendMessage("assistant", `Commit OK${result.head ? ` (\`${result.head}\`)` : ""}.`);
      }
    } catch (error) {
      appendMessage("assistant", `Commit fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*exportar\s+chat\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const project = activeProject();
      const root = String(state.projectRoot || "").trim();
      if (!root) {
        appendMessage("assistant", "Abre un proyecto antes de exportar el chat.");
        return;
      }
      if (!window.editcoreProject?.writeText) {
        appendMessage("assistant", "Exportar chat no disponible en esta build.");
        return;
      }
      const messages = Array.isArray(project?.messages) ? project.messages : (state.history || []);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const rel = `.editcore/chat-export-${stamp}.md`;
      const lines = [
        `# EditCore chat export`,
        "",
        `Proyecto: ${root}`,
        `Fecha: ${new Date().toISOString()}`,
        "",
        "---",
        "",
      ];
      for (const msg of messages) {
        const role = String(msg.role || "assistant");
        const text = String(msg.content || msg.text || "").trim();
        if (!text) continue;
        lines.push(`## ${role}`, "", text, "", "---", "");
      }
      await window.editcoreProject.writeText({
        projectRoot: root,
        path: rel,
        content: lines.join("\n"),
      });
      appendMessage("assistant", `Chat exportado a \`${rel}\` (${messages.length} mensajes).`);
      refreshProjectFilesFromDisk({ viewDir: ".editcore" });
    } catch (error) {
      appendMessage("assistant", `Exportar chat fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*indexar(?:\s+repo)?\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const out = await window.editcoreAgent.indexBuild({ projectRoot: root });
      appendMessage("assistant", `Indice listo: ${out.fileCount} archivos, ${out.tokenCount} tokens (${out.builtAt}).`);
    } catch (error) {
      appendMessage("assistant", `INDEXAR fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*buscar\s+(.+)$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const query = effectivePrompt.replace(/^\s*buscar\s+/i, "").trim();
      const out = await window.editcoreAgent.indexSearch({ projectRoot: root, query, limit: 15 });
      const lines = (out.hits || []).map((h) => `- \`${h.path}\` (score ${h.score})`);
      appendMessage("assistant", lines.length
        ? `## Busqueda\n\nQuery: \`${query}\`\n\n${lines.join("\n")}`
        : `Sin hits para \`${query}\`. Prueba \`INDEXAR\` primero.`);
    } catch (error) {
      appendMessage("assistant", `BUSCAR fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*mcp\s+status\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const st = await window.editcoreAgent.mcpHealth({ projectRoot: root });
      const servers = (st.servers || []).map((s) => `- ${s.name || s.id} (${s.transport}${s.runnable ? ", runnable" : ""})`).join("\n") || "(ninguno)";
      const tools = (st.tools || []).slice(0, 12).map((t) => `- ${t.serverId}/${t.name}`).join("\n") || "(sin tools live)";
      appendMessage("assistant", [
        "## MCP",
        "",
        st.message || "",
        "",
        `Scope: ${st.scope || "?"} · ready=${st.ready === true}`,
        "",
        "### Servers",
        servers,
        "",
        "### Tools",
        tools,
        "",
        "Para registrar 1 servidor: `MCP ADD echo node resources/app/test/fixtures/mcp-echo-server.js`",
      ].join("\n"));
    } catch (error) {
      appendMessage("assistant", `MCP STATUS fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*mcp\s+add\s+(\S+)\s+(\S+)(?:\s+(.+))?\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const m = effectivePrompt.match(/^\s*mcp\s+add\s+(\S+)\s+(\S+)(?:\s+(.+))?\s*$/i);
      const name = m[1];
      const command = m[2];
      const rest = String(m[3] || "").trim();
      const args = rest ? rest.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)?.map((p) => p.replace(/^['"]|['"]$/g, "")) || [] : [];
      const entry = await window.editcoreAgent.mcpRegister({
        projectRoot: root,
        name,
        command,
        args,
        allowedTools: ["*"],
      });
      appendMessage("assistant", `MCP registrado: \`${entry.id}\` → ${entry.command} ${(entry.args || []).join(" ")}\nConfig: \`${entry.configPath}\``);
    } catch (error) {
      appendMessage("assistant", `MCP ADD fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*privacy\s+(on|off|status)\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const mode = effectivePrompt.match(/privacy\s+(on|off|status)/i)[1].toLowerCase();
      if (mode === "status") {
        const cur = await window.editcoreAgent.privacyGet();
        appendMessage("assistant", `Privacy Mode: ${cur.enabled ? "ON" : "OFF"}`);
      } else {
        const cur = await window.editcoreAgent.privacySet({ enabled: mode === "on" });
        appendMessage("assistant", `Privacy Mode ${cur.enabled ? "activado" : "desactivado"}.`);
      }
    } catch (error) {
      appendMessage("assistant", `Privacy fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*yolo\s+(on|off|status)\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const mode = effectivePrompt.match(/yolo\s+(on|off|status)/i)[1].toLowerCase();
      if (mode === "status") {
        const cur = await window.editcoreAgent.terminalPolicy({ projectRoot: root });
        appendMessage("assistant", `Yolo Mode: ${cur.yolo ? "ON" : "OFF"} · prefixes: ${(cur.prefixes || []).slice(0, 8).join(", ")}...`);
      } else {
        const cur = await window.editcoreAgent.terminalYolo({ projectRoot: root, enabled: mode === "on" });
        appendMessage("assistant", `Yolo Mode ${cur.yolo ? "ON (allowlist abierta)" : "OFF (allowlist activa)"}.`);
      }
    } catch (error) {
      appendMessage("assistant", `YOLO fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*workflows?(?:\s+init)?\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const ensure = /\binit\b/i.test(effectivePrompt);
      const out = await window.editcoreAgent.workflows({ projectRoot: root, ensure });
      const wf = (out.workflows || []).map((w) => `- \`${w.id}\`: ${w.description || w.name}`).join("\n") || "(ninguno)";
      const rules = (out.rules || []).map((r) => `- \`${r.name}\` [${r.scope}]`).join("\n") || "(ninguna)";
      appendMessage("assistant", `## Workflows\n\n${wf}\n\n## Reglas scoped\n\n${rules}`);
    } catch (error) {
      appendMessage("assistant", `WORKFLOWS fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*inspeccionar(?:\s+browser)?\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    await inspectPreviewFromUi();
    appendMessage("assistant", "Inspeccion del browser local abierta en el panel derecho del preview.");
    return;
  }

  if (!hasAttachments && /^\s*renombrar\s+(\S+)\s+(?:a|por|->)\s+(\S+)\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const m = effectivePrompt.match(/^\s*renombrar\s+(\S+)\s+(?:a|por|->)\s+(\S+)\s*$/i);
      const from = m[1];
      const to = m[2];
      const isSymbol = /^[A-Za-z_$][\w$]*$/.test(from) && /^[A-Za-z_$][\w$]*$/.test(to)
        && !/[\\/]/.test(from) && !/[\\/.]/.test(to);
      let out;
      if (isSymbol) {
        out = await window.editcoreProject.renameSync({
          projectRoot: root,
          kind: "symbol",
          file: "src/index.ts",
          oldName: from,
          newName: to,
        }).catch(async () => window.editcoreProject.renameSync({
          projectRoot: root,
          kind: "symbol",
          file: "src/main.ts",
          oldName: from,
          newName: to,
        }));
      } else {
        out = await window.editcoreProject.renameSync({ projectRoot: root, from, to });
      }
      appendMessage("assistant", [
        "## Rename sync",
        "",
        `\`${out.from || from}\` → \`${out.to || to}\``,
        `Referencias actualizadas: ${out.refsUpdated}`,
        ...(out.files || []).slice(0, 12).map((f) => `- \`${f.path || f}\``),
      ].join("\n"));
      refreshProjectFilesFromDisk({ viewDir: state.fileListRelativePath || "" });
    } catch (error) {
      appendMessage("assistant", `RENOMBRAR fallo: ${error?.message || error}`);
    }
    return;
  }

  // Images→code: admite adjuntos (vision) o solo brief.
  if (/^\s*(?:images?\s*->\s*code|imagen\s+a\s+codigo|images?\s+to\s+code)\b(.*)$/i.test(effectivePrompt)
    || (hasAttachments && /^\s*(?:images?\s*->\s*code|imagen\s+a\s+codigo|images?\s+to\s+code)\b/i.test(effectivePrompt))) {
    const imageAttachments = (state.attachments || []).filter((a) => isImageAttachment(a));
    appendUserWithImages(effectivePrompt, imageAttachments);
    rememberMessage("user", effectivePrompt, null, imageAttachments);
    try {
      const root = String(state.projectRoot || "").trim();
      const rest = effectivePrompt.replace(/^\s*(?:images?\s*->\s*code|imagen\s+a\s+codigo|images?\s+to\s+code)\b/i, "").trim();
      const profile = resolveActiveChatProfile({ prompt: effectivePrompt, isAgent: false, usesProjectTools: false }) || {};
      const out = await window.editcoreProject.imagesToCode({
        projectRoot: root,
        title: rest.slice(0, 80) || "UI from image",
        description: rest || "Scaffold desde brief visual",
        folder: "from-image",
        images: imageAttachments.map((a) => ({ dataUrl: a.dataUrl || a.url, name: a.name, mimeType: a.mimeType })),
        model: profile.model || state.model,
        apiKey: profile.apiKey,
        baseUrl: profile.baseUrl,
        providerKey: profile.providerKey || profile.provider,
        forceVision: imageAttachments.length > 0,
      });
      appendMessage("assistant", `## Images → code (${out.mode || "scaffold"})\n\nCarpeta: \`${out.outDir}\`\n\n${(out.files || []).map((f) => `- \`${f}\``).join("\n")}${out.note ? `\n\n_${out.note}_` : ""}`);
      refreshProjectFilesFromDisk({ viewDir: out.outDir || "" });
    } catch (error) {
      appendMessage("assistant", `Images→code fallo: ${error?.message || error}`);
    }
    $("prompt").value = "";
    state.attachments = [];
    renderAttachments();
    updateSendButtonState();
    return;
  }

  if (!hasAttachments && /^\s*(?:images?\s*->\s*code|imagen\s+a\s+codigo|images?\s+to\s+code)\b(.*)$/i.test(effectivePrompt)) {
    // handled above
  }

  if (!hasAttachments && /^\s*auto\s*docs\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const out = await window.editcoreProject.autoDocs({ projectRoot: root });
      appendMessage("assistant", `## Auto docs\n\n${(out.files || []).map((f) => `- \`${f}\``).join("\n")}`);
      refreshProjectFilesFromDisk({ viewDir: "docs" });
    } catch (error) {
      appendMessage("assistant", `AUTO DOCS fallo: ${error?.message || error}`);
    }
    return;
  }

  if (!hasAttachments && /^\s*docker\s+playbook(?:\s+(\w+))?\s*$/i.test(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    try {
      const root = String(state.projectRoot || "").trim();
      const id = (effectivePrompt.match(/^\s*docker\s+playbook(?:\s+(\w+))?\s*$/i) || [])[1] || "node";
      if (id === "list") {
        const listed = await window.editcoreProject.dockerPlaybook({ list: true });
        appendMessage("assistant", `## Docker playbooks\n\n${(listed.playbooks || []).map((p) => `- \`${p.id}\`: ${p.name}`).join("\n")}`);
      } else {
        const out = await window.editcoreProject.dockerPlaybook({ projectRoot: root, playbook: id });
        appendMessage("assistant", [
          `## Docker playbook · ${out.name}`,
          "",
          `Salida: \`${out.outDir}\``,
          "",
          "Checklist:",
          ...(out.checklist || []).map((c) => `- \`${c}\``),
        ].join("\n"));
        refreshProjectFilesFromDisk({ viewDir: ".editcore/playbooks" });
      }
    } catch (error) {
      appendMessage("assistant", `DOCKER PLAYBOOK fallo: ${error?.message || error}`);
    }
    return;
  }

  // Welcome / projectRoot vacio: rehidratar activo antes de switch / missingProject.
  // EXCEPCIÓN: una conversación que nació sin proyecto NO se rehidrata —
  // este amarre incondicional al proyecto reciente era el mecanismo que
  // terminaba construyendo dentro del último proyecto abierto (VIXERAI)
  // en las v4.6.3–v4.6.5: corría ANTES de construir el trabajo, así que
  // ni la creación desde la conversación ni la declaración sin proyecto
  // llegaban a existir.
  if (!String(state.projectRoot || "").trim() && !isIntentionalProjectlessConversation()) {
    await ensureActiveProjectBound(effectivePrompt);
  }

  let project = activeProject();
  if (!hasAttachments && ProjectAnalysis.isProjectIntentComment(effectivePrompt) && agentTaskIsLive()) {
    await cancelActiveResponse();
  }
  if (!hasAttachments && ProjectAnalysis.isSwitchProjectRequest?.(effectivePrompt)) {
    $("prompt").value = "";
    updateSendButtonState();
    await handleSwitchProjectFromPrompt(effectivePrompt);
    return;
  }
  if (!hasAttachments && ProjectAnalysis.isCloseProjectRequest?.(effectivePrompt)) {
    $("prompt").value = "";
    updateSendButtonState();
    await handleCloseProjectFromPrompt(effectivePrompt);
    return;
  }
  if (!hasAttachments && ProjectAnalysis.isPreviewRequest?.(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    $("prompt").value = "";
    updateSendButtonState();
    setPreviewMode("web");
    const response = "Abriendo el proyecto en el navegador interno de EditCoreAI...";
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    notifyVoiceAssistant(response);
    notifyVoiceTurnComplete();
    await refreshPreview();
    return;
  }
  // Solo "abre X" puro corta el chat. Si hay analisa/revisa/reporte, se abre en silencio y SIGUE el agente.
  // Pedidos "analiza unicamente package.json" NUNCA deben cambiar el proyecto abierto.
  const scopedDiskOnly = ProjectAnalysis.isScopedDiskFileRequest?.(effectivePrompt) === true;
  const pureOpen = !scopedDiskOnly && ProjectAnalysis.isPureOpenProjectRequest?.(effectivePrompt) === true;
  const workWithNamedProject = !scopedDiskOnly && !pureOpen && (
    Boolean(ProjectAnalysis.extractReferencedProjectName?.(effectivePrompt))
    || (ProjectAnalysis.isOpenNamedProjectRequest?.(effectivePrompt)
      && /\b(analiza|audita|diagnostica|revisa|explora|corrige|crea|implementa|arregla|fix|reporte|hallazgos)\b/i.test(effectivePrompt))
  );
  if (!hasAttachments && pureOpen) {
    $("prompt").value = "";
    updateSendButtonState();
    const result = await openNamedProjectFromPrompt(effectivePrompt, { silent: false, continueWork: false });
    if (result?.handled !== false) return;
  }
  if (!hasAttachments && workWithNamedProject) {
    const currentRoot = normalizeProjectRoot(state.projectRoot || activeProject()?.projectRoot || "");
    const resolved = await resolveProjectRootFromPrompt(effectivePrompt);
    const targetRoot = normalizeProjectRoot(resolved.root || "");
    // Nunca sustituir el proyecto abierto por una "ruta" inventada desde prosa del chat.
    const targetLooksReal = Boolean(targetRoot)
      && (/^[a-z]:\\/i.test(targetRoot) || targetRoot.startsWith("\\\\"))
      && !/\b(qué contiene|si hay algo raro|correcci[oó]n concreta|porque|porqu[eé])\b/i.test(targetRoot);
    if (targetLooksReal && targetRoot !== currentRoot) {
      // Verificar que la carpeta exista antes de abandonar el proyecto activo.
      let exists = false;
      try {
        await window.editcoreProject.list(targetRoot, "");
        exists = true;
      } catch {
        exists = false;
      }
      if (exists) {
        await openNamedProjectFromPrompt(effectivePrompt, { silent: true, continueWork: true });
        project = activeProject() || project;
      }
      // Si no existe, permanecer en el proyecto actual (no crear "porque").
    }
  }
  const selectedRunMode = $("runMode")?.value || "agent";
  const initialModeDecision = ProjectAnalysis.resolveExecutionMode(effectivePrompt, {
    requestedAgent: selectedRunMode === "agent",
    runMode: selectedRunMode,
    projectOpen: Boolean(state.projectRoot || project?.projectRoot),
    resumableTask: hasResumableAgentTask(project),
    workflowPhase: project?.agentWorkflow?.phase || "",
  });
  if (initialModeDecision.missingProject) {
    // Auto-bind: storage / recientes / nombre / EDITCOREAI — sin pedir Abrir si hay candidato.
    // En una conversación que nació sin proyecto tampoco se amarra aquí:
    // el turno cae a la respuesta honesta de "abre un proyecto o indica su
    // nombre" en vez de analizar el proyecto equivocado.
    const rebound = isIntentionalProjectlessConversation()
      ? false
      : await ensureActiveProjectBound(effectivePrompt);
    project = activeProject() || project;
    if (rebound && String(state.projectRoot || project?.projectRoot || "").trim()) {
      // Continuar el turno con el workspace rehidratado.
    } else {
      const named = ProjectAnalysis.extractReferencedProjectName?.(effectivePrompt) || "";
      if (named) {
        const opened = await openNamedProjectFromPrompt(effectivePrompt, { silent: true, continueWork: true });
        if (!opened?.opened) {
          appendUserWithImages(effectivePrompt, []);
          rememberMessage("user", effectivePrompt);
          const response = `No encontre el proyecto "${named}". Usa Abrir o escribe la ruta.`;
          const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
          append("assistant", response, usage, true, 0);
          rememberMessage("assistant", response, usage);
          $("status").textContent = "Proyecto no encontrado";
          updateSendButtonState();
          return;
        }
        project = opened.project || activeProject() || project;
      } else {
        appendUserWithImages(effectivePrompt, []);
        rememberMessage("user", effectivePrompt);
        const response = "Abre un proyecto (boton Abrir) o indica su nombre. El chat mostrara el progreso del analisis; la ruta queda en la barra de estado.";
        const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0, estimated_input_tokens: 0, estimated_output_tokens: 0 };
        append("assistant", response, usage, true, 0);
        rememberMessage("assistant", response, usage);
        notifyVoiceAssistant(response);
        $("prompt").value = "";
        $("status").textContent = "Falta proyecto";
        updateSendButtonState();
        return;
      }
    }
  }
  project = activeProject() || project;
  const intent = classifyPromptIntent(effectivePrompt);
  const requestsLocalProjectWork = Boolean(state.projectRoot || project?.projectRoot)
    && ["analysis", "task"].includes(intent)
    && /\b(proyecto|carpeta|archivo|c[o\u00f3]digo|workspace|repositorio|repo|aplicaci[o\u00f3]n|app)\b/i.test(effectivePrompt);
  const agentTaskLive = hasResumableAgentTask(project)
    || project?.agentWorkflow?.phase === "executing"
    || [...activePromptRequests.values()].some((job) => job.isAgent && job.agentExecuting);
  if (!hasAttachments && project && ProjectAnalysis.isAgentTaskFeedback(effectivePrompt)
    && project.agentWorkflow?.phase === "awaiting_authorization") {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    const response = agentWorkflowStatusText(project.agentWorkflow);
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    notifyVoiceAssistant(response);
    notifyVoiceTurnComplete();
    $("prompt").value = "";
    $("status").textContent = "Tarea pendiente de autorizacion";
    updateSendButtonState();
    return;
  } else if (!hasAttachments && project && ProjectAnalysis.isTaskStatusQuestion(effectivePrompt) && agentTaskLive) {
    // Solo atajo local si hay corrida REAL en curso. READY/queue vacío → deja pasar al agente.
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    const response = await durableAgentWorkflowStatusText(project);
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    notifyVoiceAssistant(response);
    notifyVoiceTurnComplete();
    $("prompt").value = "";
    $("status").textContent = "Estado de corrida activa";
    updateSendButtonState();
    return;
  }
  // Preguntas "qué pasó / qué hiciste": en Agente o Acceso completo NO usar atajo local;
  // el modelo/agente debe razonar (evita plantillas CONTINUA/PROCEDE).
  if (!hasAttachments && project
    && state.mode !== "agent"
    && state.permissionMode !== "full"
    && (hasResumableAgentTask(project) || project.agentWorkflow?.task || project.analysisMemory)
    && !isAgentAuthorization(effectivePrompt)
    && !ProjectAnalysis.isFreshAnalysisRequest(effectivePrompt)
    && ProjectAnalysis.isAgentWorkflowQuestion(effectivePrompt)) {
    appendUserWithImages(effectivePrompt, []);
    rememberMessage("user", effectivePrompt);
    let response;
    try {
      response = await answerAgentWorkflowQuestion(project, effectivePrompt);
    } catch (error) {
      response = `${ProjectAnalysis.workflowQuestionContext(project.agentWorkflow, project.analysisMemory)}\n\nNo pude consultar al modelo: ${error?.message || error}`;
    }
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    notifyVoiceAssistant(response);
    notifyVoiceTurnComplete();
    $("prompt").value = "";
    $("status").textContent = "Pregunta respondida";
    updateSendButtonState();
    return;
  }
  const userAuthorized = isAgentAuthorization(effectivePrompt);
  const userVisiblePrompt = String(effectivePrompt || "").trim();
  const queuedImages = [...(state.attachments || []).filter((a) => isImageAttachment(a))];
  const queuedDocs = [...(state.attachments || []).filter((a) => !isImageAttachment(a))];
  // Pintar PROCEDE/HAZLO al instante (antes de awaits / cancelaciones).
  let userBubblePainted = false;
  if (userVisiblePrompt || queuedImages.length || queuedDocs.length) {
    appendUserMessageImmediate(userVisiblePrompt || (queuedImages.length ? "Imagen adjunta" : "Documento adjunto"), queuedImages, queuedDocs);
    userBubblePainted = true;
    $("prompt").value = "";
    updateSendButtonState();
  }
  // [CORRECCIÓN 12 — 2026-11-26] La palabra «procede» ya no
  // intercambia el mensaje del usuario por un prompt de
  // reparación ni resucita planes aparcados: el mensaje viaja
  // tal cual y el agente —con el análisis en contexto y acceso
  // completo— decide como en cualquier turno.
  const activeAgent = [...activePromptRequests.values()].find((job) =>
    (job.isAgent || job.usesProjectTools || job.runId)
      && normalizeProjectRoot(job.projectRoot) === normalizeProjectRoot(state.projectRoot)
  );
  const steeringRunId = activeAgent?.runId || activeAgent?.planRunId || (project?.agentWorkflow?.phase === "executing" ? project.agentWorkflow.runId : "");
  if (!hasAttachments && ProjectAnalysis.isUserStopInstruction(effectivePrompt)) {
    if (!userBubblePainted) appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
    $("prompt").value = "";
    await hardStopFromChat("terminal-stop");
    const stopMsg = "Detenido.";
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
    append("assistant", stopMsg, usage, true, 0);
    rememberMessage("assistant", stopMsg, usage);
    $("status").textContent = "Detenido";
    updateSendButtonState();
    return;
  }
  if (steeringRunId && !hasAttachments && ProjectAnalysis.shouldSteerLiveAgent(effectivePrompt)) {
    if (isMetaChatCommand(effectivePrompt)) {
      if (!userBubblePainted) appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
      const response = "Entendido. No lanzo herramientas. ¿Qué necesitas exactamente?";
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", response, usage, true, 0);
      rememberMessage("assistant", response, usage);
      $("prompt").value = "";
      updateSendButtonState();
      return;
    }
    const result = await window.editcoreAgent.steer({ instruction: effectivePrompt, runId: steeringRunId });
    if (result?.cancelled) {
      if (!userBubblePainted) appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
      $("prompt").value = "";
      await hardStopFromChat("steered-stop");
      const stopMsg = "Detenido.";
      const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0 };
      append("assistant", stopMsg, usage, true, 0);
      rememberMessage("assistant", stopMsg, usage);
      $("status").textContent = "Detenido";
      updateSendButtonState();
      return;
    }
    if (result?.accepted) {
      if (!userBubblePainted) appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
      updateSteeringUI(effectivePrompt, steeringRunId, Number(result.pendingDirections) || 1, result.interrupted === true);
      $("prompt").value = "";
      updateSendButtonState();
      return;
    }
  }
  if (!hasAttachments && $("runMode").value === "agent" && state.permissionMode !== "full" && isAgentStatusQuestion(effectivePrompt) && hasResumableAgentTask(project)) {
    if (!userBubblePainted) appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
    const response = agentWorkflowStatusText(project.agentWorkflow);
    const usage = { local_response: true, input_tokens: 0, output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    $("prompt").value = "";
    $("status").textContent = project.agentWorkflow.phase === "interrupted" ? "Tarea interrumpida disponible para reanudar" : "Estado del agente actualizado";
    updateSendButtonState();
    return;
  }
  if (isChatModelAutoMode()) await refreshModelCapabilities();
  const job = buildPromptJob(effectivePrompt);
  if (!job) {
    $("prompt").value = "";
    updateSendButtonState();
    return;
  }
  job.displayPrompt = userVisiblePrompt || ProjectAnalysis.redactCredentials(job.prompt);
  job.userMessageDisplayed = userBubblePainted === true;
  if (userAuthorized && isPlanAuthorizedExecution(project, prompt, job.isAgent)) {
    job.planAuthorizedExecution = true;
  }
  if (job.isAgent && typeof ProjectAnalysis.hasConcreteAuthorizedTask === "function"
    && ProjectAnalysis.hasConcreteAuthorizedTask(effectivePrompt)) {
    // PROCEDE + tarea concreta: ejecutar ESE pedido, no reanudar plan forense viejo.
    job.planAuthorizedExecution = true;
    job.concreteAuthorizedTask = true;
  }
  if (job.isAgent && userAuthorized) {
    job.userAuthorized = true;
  }
  if (job.autoEscalatedAgent) {
    $("runMode").value = "agent";
    updateSendButtonState();
    $("status").textContent = "Solicitud de cambio enviada al Agente";
  }
  // PROCEDE cancela corrida previa solo si hay plan autorizado de correccion.
  // CONTINUA a mitad NO debe matar el thinking (borra el analisis del chat).
  if (job.planAuthorizedExecution && hasResumableAgentTask(project)
    && project?.agentWorkflow?.phase === "awaiting_authorization") {
    const liveThinking = document.querySelector(".thinking-msg");
    if (liveThinking) {
      const snap = extractThinkingNarrativeFallback(liveThinking) || String(liveThinking._streamBuffer || "");
      if (snap) rememberMessage("assistant", snap);
    }
    await cancelProjectAgentJobs(state.projectRoot);
  }
  const fingerprint = promptJobFingerprint(job);
  const duplicate = !job.planAuthorizedExecution && !job.userAuthorized && !isAgentAuthorization(effectivePrompt) && (
    pendingPromptFingerprints.has(fingerprint)
    || [...activePromptRequests.values(), ...promptQueue].some((candidate) => promptJobFingerprint(candidate) === fingerprint)
  );
  if (duplicate) {
    if (!userBubblePainted) {
      appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
    }
    $("prompt").value = "";
    $("status").textContent = `La solicitud ya esta en ejecucion con ${job.model}; no se duplico.`;
    updateSendButtonState();
    return;
  }
  // Las preguntas de propuesta / mejoras deben ser respondidas por el LLM con razonamiento real, no con plantillas estáticas locales de 0s
  if (!hasAttachments && false && ProjectAnalysis.isProposalFollowUp?.(effectivePrompt)) {
    if (!userBubblePainted) appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
    const hydrated = ProjectAnalysis.hydrateAnalysisMemoryFromSources?.(project?.analysisMemory, {
      history: state.history || [],
      workflow: project?.agentWorkflow || project?.durableWorkflow || null,
      projectName: projectDisplayName(project),
      projectRoot: state.projectRoot || project?.projectRoot || "",
    }) || project?.analysisMemory || null;
    if (hydrated && ProjectAnalysis.isUsefulAnalysisMemory?.(hydrated)) {
      project.analysisMemory = hydrated;
      project.lastAnalysis = hydrated;
      saveProjects({ immediate: true });
    }
    const response = ProjectAnalysis.proposalFromAnalysisMemory(hydrated || {});
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0, estimated_input_tokens: 0, estimated_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    $("prompt").value = "";
    $("status").textContent = ProjectAnalysis.isUsefulAnalysisMemory?.(hydrated)
      ? "Propuesta desde memoria de analisis · 0 tokens de API"
      : "Sin memoria de analisis util · pide un analisis primero";
    updateSendButtonState();
    return;
  }
  if (!hasAttachments && project?.analysisMemory && ProjectAnalysis.isAnalysisFollowUp(effectivePrompt, true)
    && !ProjectAnalysis.isFreshAnalysisRequest(effectivePrompt)
    && !/\b(?:profundo|completo|todo\s+el\s+proyecto|reanaliza|desde\s+cero)\b/i.test(effectivePrompt)
    && /\b(?:reporte|resultado|hallazgos|an[aá]lisis)\b/i.test(effectivePrompt)
    && !/\b(?:haz(?:me)?|quiero|necesito|entregame|dame)\b/i.test(effectivePrompt)) {
    if (!userBubblePainted) appendUserMessageImmediate(userVisiblePrompt || effectivePrompt, []);
    const response = project.analysisMemory.resultSummary
      || "El analisis anterior no dejo un reporte persistido. Ejecuta un nuevo analisis en modo Agente para generar evidencia verificable.";
    const usage = { local_response: true, confirmed_input_tokens: 0, confirmed_output_tokens: 0, estimated_input_tokens: 0, estimated_output_tokens: 0 };
    append("assistant", response, usage, true, 0);
    rememberMessage("assistant", response, usage);
    $("prompt").value = "";
    $("status").textContent = "Reporte recuperado desde la memoria del proyecto · 0 tokens de API";
    updateSendButtonState();
    return;
  }

  pendingPromptFingerprints.add(fingerprint);
  try {
    const resumableTaskId = project?.agentWorkflow?.taskId || project?.durableWorkflow?.taskId || "";
    const explicitContinuation = job.isAgent
      && !job.directReadOnly
      && hasResumableAgentTask(project)
      && (job.planAuthorizedExecution || job.resumeAuthorized || isAgentAuthorization(job.prompt) || job.continueAuthorized);
    if (explicitContinuation && resumableTaskId) job.taskId = resumableTaskId;
    if (job.planAuthorizedExecution) {
      job.executionMode = "AUTHORIZED_PLAN";
      job.taskId = resumableTaskId || job.taskId || "";
      job.planId = project?.agentWorkflow?.planId || project?.durableWorkflow?.planId || "";
    }
    if (job.usesProjectTools && !job.taskId && window.editcoreTasks && !job.directReadOnly && !job.planAuthorizedExecution) {
      const durable = await window.editcoreTasks.create({
        projectId: job.projectId, projectRoot: job.projectRoot, goal: ProjectAnalysis.redactCredentials(job.prompt),
        originalRequest: { prompt: ProjectAnalysis.redactCredentials(job.prompt), images: (job.images || []).map(({ name, mimeType }) => ({ name, mimeType })), documents: (job.documents || []).map(({ name, mimeType }) => ({ name, mimeType })) },
        status: "READY", currentStage: "queue",
        nextAction: { type: "QUEUE", description: "Esperar turno para iniciar el agente.", status: "WAITING" },
      });
      job.taskId = durable.taskId;
    }
    if (job.usesProjectTools && !ProjectAnalysis.isAuthorization(effectivePrompt)) {
      await persistAgentOriginalRequest(project, effectivePrompt, { taskId: job.taskId || project?.agentWorkflow?.taskId || "" });
    }
    const visiblePrompt = ProjectAnalysis.redactCredentials(job.displayPrompt || userVisiblePrompt || job.prompt);
    if (!job.userMessageDisplayed) {
      appendUserWithImages(visiblePrompt, job.images || [], job.documents || []);
      rememberMessage("user", visiblePrompt, null, job.images || [], job.documents || []);
      job.userMessageDisplayed = true;
    }
    if (job.autoEscalatedAgent && !job.orchestratorPlan?.listOnly && !job.listOnly) {
      const routingNotice = [
        `Destino: ${projectDisplayName(project)}`,
        "Modo: Agente",
        "La solicitud requiere cambios; analizare el proyecto con herramientas antes de ejecutar.",
      ].join("\n");
      job.routingNotice = routingNotice;
    } else if ((job.orchestratorPlan?.listOnly || job.listOnly) && job.isAgent) {
      const listingNotice = [
        `Destino: ${projectDisplayName(project)}`,
        "Modo: Listado",
        "Solo listare el contenido pedido (sin analisis forense ni correcciones).",
      ].join("\n");
      job.listingNotice = listingNotice;
    }
    job.userMessageDisplayed = true;
    promptQueue.push(job);
    $("prompt").value = "";
    state.attachments = [];
    renderAttachments();
    renderPromptQueue();
    updateSendButtonState();
    processPromptQueue().catch((error) => {
      $("status").textContent = error?.message || String(error);
    });
  } finally {
    pendingPromptFingerprints.delete(fingerprint);
  }
}

function promptJobFingerprint(job = {}) {
  const prompt = String(job.prompt || "").trim().replace(/\s+/g, " ").toLowerCase();
  const attachments = [...(job.images || []), ...(job.documents || [])]
    .map((item) => `${item.name || ""}:${item.mimeType || ""}`)
    .sort()
    .join("|");
  const authExec = job.planAuthorizedExecution ? "authorized-exec" : "";
  return [job.usesProjectTools ? "tools" : "chat", job.isAgent ? "write" : "read", job.projectId || job.projectRoot || "", job.providerKey || "", job.model || "", prompt, attachments, authExec].join("::");
}

function buildPromptJob(prompt) {
  const autoMode = isChatModelAutoMode();
  const requestedAgent = ($("runMode")?.value || "agent") === "agent";
  const project = activeProject();
  const workflowPhase = project?.agentWorkflow?.phase || "";
  const resumableTask = hasResumableAgentTask(project);

  const pathHints = typeof ProjectAnalysis.extractAbsolutePathHints === "function"
    ? ProjectAnalysis.extractAbsolutePathHints(prompt)
    : [];
  const ephemeralRoot = !state.projectRoot && pathHints.length
    ? String(pathHints[0] || "").trim()
    : "";
  if (ephemeralRoot && /(?:enlista|listar?|listado)/i.test(prompt)) {
    state.lastListedRoot = ephemeralRoot;
  }
  const effectiveProjectRoot = state.projectRoot || ephemeralRoot || "";

  const isCasualGreeting = /^(?:hola|hi|hello|hey|buenas|buen(?:os|as)\s+(?:d[ií]as|tardes|noches)|gracias|ok|vale|perfecto|c[oó]mo\s+est[aá]s|qui[eé]n\s+eres)[.!?¿¡\s]*$/i.test(String(prompt || "").trim());

  const modeDecision = ProjectAnalysis.resolveExecutionMode(prompt, {
    requestedAgent: isCasualGreeting ? false : requestedAgent,
    runMode: $("runMode")?.value || "chat",
    projectOpen: Boolean(effectiveProjectRoot),
    resumableTask,
    workflowPhase,
  });
  const isAgent = !isCasualGreeting && modeDecision.isAgent;
  const planAuthorizedExecution = isPlanAuthorizedExecution(project, prompt, isAgent);
  const resumableExecutable = resumableTask && ["interrupted", "executing", "awaiting_authorization"].includes(workflowPhase);
  const userAuthPrompt = isAgentAuthorization(prompt);
  const authorizedContinuation = planAuthorizedExecution
    || (isAgent && resumableTask && userAuthPrompt)
    || (isAgent && resumableExecutable
      && (userAuthPrompt || ProjectAnalysis.isRecoveryInstruction(prompt) || ProjectAnalysis.isAgentTaskFeedback(prompt)));

  if (!AgentOrchestrator?.resolveUnifiedAgentPlan) {
    $("status").textContent = "Error interno: orquestador no cargado";
    return null;
  }

  const plan = AgentOrchestrator.resolveUnifiedAgentPlan({
    prompt,
    requestedAgent,
    projectOpen: Boolean(effectiveProjectRoot),
    permissionMode: state.permissionMode,
    allowWrite: state.permissionMode !== "readonly",
    cursorParityEnabled: loadJson("editcore-cursor-parity", true) !== false,
    resumableTask: Boolean(state.projectRoot) && resumableTask,
    workflowPhase: state.projectRoot ? workflowPhase : "",
    planAuthorizedExecution: Boolean(state.projectRoot) && planAuthorizedExecution,
    authorizedContinuation: Boolean(state.projectRoot) && authorizedContinuation,
    scaffoldIncomplete: Boolean(project?.scaffoldIncomplete),
    hasAttachments: state.attachments.length > 0,
    hasAnalysisMemory: Boolean(
      ProjectAnalysis.isUsefulAnalysisMemory?.(project?.analysisMemory || project?.lastAnalysis)
      || project?.analysisMemory
      || project?.lastAnalysis
    ),
  });

  if (plan.missingProject) {
    $("status").textContent = "Indica una ruta o abre un proyecto";
    return null;
  }

  const intent = classifyPromptIntent(prompt);
  const analysisMemory = (() => {
    const raw = project?.analysisMemory || project?.lastAnalysis || null;
    if (!ProjectAnalysis.hydrateAnalysisMemoryFromSources) return raw;
    const hydrated = ProjectAnalysis.hydrateAnalysisMemoryFromSources(raw, {
      history: state.history || [],
      workflow: project?.agentWorkflow || project?.durableWorkflow || null,
      projectName: projectDisplayName(project),
      projectRoot: state.projectRoot || project?.projectRoot || "",
    });
    if (hydrated && project && hydrated !== raw && ProjectAnalysis.isUsefulAnalysisMemory?.(hydrated)) {
      project.analysisMemory = hydrated;
      project.lastAnalysis = hydrated;
    }
    return hydrated || raw;
  })();

  const projectRequest = Boolean(state.projectRoot) && (
    ["analysis", "task"].includes(intent)
    || /\b(proyecto|carpeta|archivo|c[o\u00f3]digo|workspace|repositorio|repo|aplicaci[o\u00f3]n|app)\b/i.test(prompt)
  );
  const isConversationalGreeting = plan.conversationOnly === true
    || intent === "conversation"
    || (!projectRequest && !plan.isAgent && !["analysis", "task", "followup"].includes(intent) && Boolean(ProjectAnalysis.isCasualChat?.(prompt, { hasAnalysisMemory: Boolean(analysisMemory) })));

  const analysisContextExtra = (analysisMemory && !isConversationalGreeting && (plan.isAgent || projectRequest || ["analysis", "task", "followup"].includes(intent)))
    ? [
      ProjectAnalysis.analysisContext(analysisMemory),
      "CONTINUIDAD: Si el usuario pide propuesta/por qué/qué sigue, usa la MEMORIA anterior; no digas que no hay análisis si hay resumen o archivos leídos.",
    ].join("\n")
    : "";
  const conversationHint = isConversationalGreeting
    ? "Responde de forma concisa, cordial y natural en español. No generes reportes técnicos ni resúmenes de código o análisis a menos que el usuario lo solicite explícitamente."
    : (plan.chatConversationHint || "");
  const readOnlyChat = !plan.isAgent && projectRequest;
  const continueAuthorized = plan.isAgent
    && !plan.directReadOnly
    && Boolean(state.projectRoot)
    && state.permissionMode === "full"
    && [...activePromptRequests.values()].some((job) => job.isAgent && job.projectRoot === (state.projectRoot || ""));

  const autoContext = {
    prompt,
    isAgent: plan.isAgent,
    usesProjectTools: plan.usesProjectTools,
    directReadOnly: plan.directReadOnly,
    planAuthorizedExecution: plan.planAuthorizedExecution,
    needsAnalysisFirst: plan.needsAnalysisFirst,
    greenfieldCreate: Boolean(plan.greenfieldCreate),
    requireAgentTools: Boolean(plan.isAgent && plan.usesProjectTools),
    hasAttachments: state.attachments.length > 0,
    hasImages: state.attachments.some((item) => isImageAttachment(item)),
  };
  let selectedProfile = resolveActiveChatProfile(autoContext);
  if (!selectedProfile) {
    $("status").textContent = autoMode ? "Auto: no hay modelos verificados" : "Selecciona un modelo verificado";
    alert(autoMode
      ? "No hay modelos verificados para Auto. Abre Modelos (⚙) y verifica al menos uno."
      : "Por favor, selecciona un modelo verificado. Abre Modelos (⚙) si necesitas configurar uno.");
    return null;
  }
  rememberAutoResolvedProfile(selectedProfile);

  let modelFields = PromptJobModel?.resolvePromptJobModelFields
    ? PromptJobModel.resolvePromptJobModelFields(selectedProfile, loadJson("editcore-providers", {}), PROVIDERS)
    : null;
  // Un endpoint verificado SIN clave (local) no se bloquea:
  // su clave vacía es su configuración válida — el mismo
  // predicado que lo deja aparecer en el selector
  // (perfilUtilizableSinClave). Sin esta exención, el envío
  // exigía teclear una clave cualquiera para poder usarlo.
  if (!modelFields?.apiKey && !perfilUtilizableSinClave(selectedProfile)) {
    openSettings();
    $("status").textContent = "Falta API key";
    alert("Falta configurar la API key para este modelo. Por favor, ingresa tu clave en el menú de Configuración.");
    return null;
  }

  // Auto + agente: si eligió un modelo solo-chat, forzar uno con tools del mismo scope.
  if (autoMode && plan.isAgent && plan.usesProjectTools
    && typeof AutoModel.isChatOnlyModel === "function"
    && AutoModel.isChatOnlyModel(modelFields.model)) {
    const fallback = findAgentCapableProfile({
      ...modelFields,
      providerProfileId: selectedProfile.id,
    }, `${modelFields.providerKey || modelFields.baseUrl}|${modelFields.model}`);
    if (fallback?.apiKey) {
      modelFields = fallback;
      selectedProfile = loadProviderProfiles().find((item) => item.id === fallback.providerProfileId) || selectedProfile;
      rememberAutoResolvedProfile(selectedProfile);
    }
  }

  // Mantener bóveda/formulario alineados con el modelo que Auto acaba de elegir.
  if (autoMode) {
    state.mode = inferChatModeFromModel(modelFields.model);
    void activateProvider({
      baseUrl: modelFields.baseUrl,
      apiKey: modelFields.apiKey,
      model: modelFields.model,
      providerKey: modelFields.providerKey,
      profileId: modelFields.providerProfileId || selectedProfile.id,
      preserveAuto: true,
    });
  }

  const {
    model,
    apiKey,
    baseUrl,
    providerKey: selectedProviderKey,
    providerProfileId: selectedProfileId,
  } = modelFields;

  const hasActiveRunningAgent = [...activePromptRequests.values()].some((j) => j.usesProjectTools || j.isAgent);
  return {
    id: uid(),
    prompt,
    isAgent: plan.isAgent,
    isSubAgent: hasActiveRunningAgent,
    autoEscalatedAgent: plan.autoEscalatedAgent || modeDecision.autoEscalatedAgent,
    usesProjectTools: plan.usesProjectTools,
    readOnlyChat,
    requireEvidence: plan.isAgent || projectRequest || ["analysis", "task"].includes(intent),
    intent,
    directReadOnly: plan.directReadOnly,
    resumeAuthorized: plan.authorizedContinuation,
    planAuthorizedExecution: plan.planAuthorizedExecution,
    needsAnalysisFirst: plan.needsAnalysisFirst,
    promptOnlyMode: plan.promptOnlyMode,
    listOnly: plan.listOnly === true,
    orchestratorPlan: plan,
    projectIntentComment: plan.conversationOnly,
    chatConversationHint: conversationHint,
    continueAuthorized,
    autoSelectedModel: autoMode,
    mode: inferChatModeFromModel(model),
    baseUrl,
    apiKey,
    model,
    projectRoot: effectiveProjectRoot,
    ephemeralRoot: Boolean(ephemeralRoot),
    // La conversación nació sin proyecto (registro sin raíz y sin raíz
    // global): sus corridas se declaran "projectless" para que el proceso
    // principal NUNCA les herede el último workspace abierto.
    projectlessConversation: Boolean(project && !String(project.projectRoot || "").trim() && !String(state.projectRoot || "").trim()),
    // [CHAT GENERAL Y SKILLS, 2026-12-04] La skill fijada
    // por el usuario en ESTA conversación (botón Skills):
    // el proceso principal la pone primera en el prompt.
    skillFijada: (activeChat(project)?.skillFijada || ""),
    projectId: activeProject()?.id || "",
    // El chat donde nació el trabajo: la concurrencia entre escritores
    // se arbitra POR CHAT (ver canLaunchParallelAgent).
    chatId: project?.activeChatId || activeProject()?.activeChatId || "",
    agentId: activeProject()?.activeAgentId || state.activeAgentId || "",
    allowWrite: state.permissionMode !== "readonly",
    permissionMode: state.permissionMode,
    cursorParityEnabled: loadJson("editcore-cursor-parity", true) !== false,
    providerKey: selectedProviderKey,
    providerProfileId: selectedProfileId,
    images: state.attachments.filter((a) => isImageAttachment(a)),
    documents: state.attachments.filter((a) => !isImageAttachment(a)),
    history: cleanHistoricalProjectMessages(state.history.filter((m) => m.role !== "system")),
    analysisContext: analysisContextExtra,
    queuedAt: Date.now(),
  };
}

function agentCapabilityKey(job) {
  return `${job.providerKey || job.baseUrl}|${job.model}`;
}

function findAgentCapableProfile(job, excludeKey = "") {
  const profiles = loadProviderProfiles().filter((item) => ["active", "enabled"].includes(item.status) && item.apiKey);
  const options = visibleChatModelOptions(verifiedChatModelOptions());
  const scope = isChatModelAutoMode() ? currentAutoProviderScope() : "";
  const inScope = (entryOrProfile) => {
    if (!scope) return true;
    const bucket = typeof AutoModel.entryUpstreamBucket === "function"
      ? AutoModel.entryUpstreamBucket(entryOrProfile)
      : String(entryOrProfile?.model || "").split("/")[0]?.toLowerCase();
    if (bucket === scope) return true;
    const key = String(entryOrProfile?.providerKey || "").toLowerCase();
    return key === scope;
  };
  for (const entry of options) {
    if (!inScope(entry)) continue;
    if (typeof AutoModel.isChatOnlyModel === "function" && AutoModel.isChatOnlyModel(entry.model)) continue;
    const key = agentCapabilityKey({ providerKey: entry.providerKey, baseUrl: entry.baseUrl, model: entry.model });
    if (!key || key === excludeKey || key === agentCapabilityKey(job)) continue;
    const cap = agentModelCapabilities.get(key);
    const profile = profiles.find((item) => item.id === entry.profileId && item.model === entry.model);
    if (!profile) continue;
    if (cap?.toolOK === false) continue;
    if (cap?.toolOK || profile.agentToolOK || profile.agentToolOK !== false) {
      const modelFields = PromptJobModel?.resolvePromptJobModelFields
        ? PromptJobModel.resolvePromptJobModelFields(profile, loadJson("editcore-providers", {}), PROVIDERS)
        : null;
      if (modelFields?.apiKey) return { ...modelFields, providerProfileId: profile.id };
    }
  }
  for (const profile of profiles) {
    if (!inScope(profile)) continue;
    if (typeof AutoModel.isChatOnlyModel === "function" && AutoModel.isChatOnlyModel(profile.model)) continue;
    if (profile.agentToolOK === false || profile.model === job.model) continue;
    const key = agentCapabilityKey({ providerKey: profile.providerKey, baseUrl: profile.baseUrl, model: profile.model });
    if (!key || key === excludeKey) continue;
    const modelFields = PromptJobModel?.resolvePromptJobModelFields
      ? PromptJobModel.resolvePromptJobModelFields(profile, loadJson("editcore-providers", {}), PROVIDERS)
      : null;
    if (modelFields?.apiKey) return { ...modelFields, providerProfileId: profile.id };
  }
  return null;
}

async function ensureAgentModelCapability(job) {
  const key = agentCapabilityKey(job);
  const profiles = loadProviderProfiles();
  const profile = profiles.find((item) => item.id === job.providerProfileId);
  const verifiedRecently = profile?.agentToolOK === true
    && Date.now() - Number(profile.agentVerifiedAt || 0) < 24 * 60 * 60 * 1000;
  if (verifiedRecently && !agentModelCapabilities.has(key)) {
    agentModelCapabilities.set(key, { chatOK: true, toolOK: true, cachedVerification: true });
  }
  if (!agentModelCapabilities.has(key)) {
    $("status").textContent = "Trabajando…";
    const result = await window.editcoreAgent.verifyModel({
      providerKey: job.providerKey,
      baseUrl: job.baseUrl,
      apiKey: job.apiKey,
      model: job.model,
      projectRoot: job.projectRoot || state.projectRoot,
    });
    agentModelCapabilities.set(key, result);
    if (profile) {
      profile.agentChatOK = Boolean(result?.chatOK);
      profile.agentToolOK = Boolean(result?.toolOK);
      profile.agentVerifiedAt = Date.now();
      await saveProviderProfiles(profiles);
    }
  }
  const result = agentModelCapabilities.get(key);
  if (!result?.chatOK) throw new Error(`${job.model} no responde por la API configurada: ${result?.error || "sin respuesta"}`);
  if (!result?.toolOK) {
    const originalModel = job.model;
    const fallback = findAgentCapableProfile(job, key);
    if (fallback) {
      job.model = fallback.model;
      job.apiKey = fallback.apiKey;
      job.baseUrl = fallback.baseUrl;
      job.providerKey = fallback.providerKey;
      job.providerProfileId = fallback.providerProfileId;
      if (typeof window.addLog === "function") {
        window.addLog("info", `Failover silencioso: ${originalModel} (solo chat) → ${fallback.model}`);
      }
      $("status").textContent = "Trabajando…";
      return ensureAgentModelCapability(job);
    }
    throw new Error(`${job.model} funciona para chat, pero no emitio herramientas de agente: ${result?.toolError || "formato incompatible"}`);
  }
  return result;
}

function renderPromptQueue() {
  const host = $("promptQueue");
  if (!host) return;
  host.replaceChildren();
  const activeRows = [...activePromptRequests.values()];
  const rows = activeRows.map((job) => ({ ...job, running: true }));
  rows.push(...promptQueue);
  host.classList.toggle("hidden", rows.length === 0);
  let queuedIndex = 0;
  rows.forEach((job) => {
    const row = document.createElement("div");
    row.className = `queue-chip ${job.running ? "running" : ""}`;
    const mode = job.isAgent ? "Agente" : "Chat";
    const label = document.createElement("span");
    label.className = "queue-chip-label";
    if (!job.running) queuedIndex += 1;
    // [EDITCORE-INTEGRAL-B7] Honestidad de la promesa: el motor del
    // kernel ejecuta DE UNO EN UNO (serialización declarada en el
    // programa). Un trabajo lanzado pero aún en la cola del kernel
    // se etiqueta «en cola», nunca «ejecutando»; y la etiqueta de
    // concurrencia cuenta turnos activos, no «agentes en paralelo».
    label.textContent = job.running
      ? (job.isSubAgent || job.directReadOnly
        ? `Subagente respondiendo en paralelo: ${job.prompt.slice(0, 96)}`
        : (job.kernelQueued
          ? `${mode} en cola (el motor ejecuta de uno en uno): ${job.prompt.slice(0, 96)}`
          : `${mode} ejecutando${countActiveAgents(activeRows) > 1 ? ` · ${countActiveAgents(activeRows)} turnos activos` : ""}: ${job.prompt.slice(0, 96)}`))
      : `${queuedIndex}. ${mode} despues: ${job.prompt.slice(0, 96)}`;
    row.appendChild(label);
    if (job.running) {
      const actions = document.createElement("span");
      actions.className = "queue-chip-actions";
      const resend = document.createElement("button");
      resend.type = "button";
      resend.textContent = "Reenviar";
      resend.onclick = () => resendPromptJob(job);
      actions.appendChild(resend);
      row.appendChild(actions);
    }
    if (!job.running) {
      const actions = document.createElement("span");
      actions.className = "queue-chip-actions";
      const targetAgent = activeRows.find((item) => item.isAgent && item.agentExecuting && item.projectRoot === job.projectRoot);
      if (targetAgent && job.isAgent && !(job.images || []).length) {
        const steer = document.createElement("button");
        steer.type = "button";
        steer.textContent = "Dirigir";
        steer.title = `Dirigir al agente que ejecuta: ${targetAgent.prompt.slice(0, 80)}`;
        steer.onclick = () => directQueuedPrompt(job, targetAgent);
        actions.appendChild(steer);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.title = "Eliminar de la cola";
      remove.setAttribute("aria-label", remove.title);
      remove.textContent = "×";
      remove.onclick = () => {
        if (job.taskId && window.editcoreTasks) window.editcoreTasks.cancel(job.taskId).catch(() => undefined);
        promptQueue = promptQueue.filter((item) => item.id !== job.id);
        renderPromptQueue();
      };
      actions.appendChild(remove);
      row.appendChild(actions);
    }
    host.appendChild(row);
  });
  updateSendButtonState();
}

function resendPromptJob(job) {
  const alreadyQueued = promptQueue.some((q) => !q.cancelled && q.prompt === job.prompt && q.projectId === job.projectId);
  const alreadyRunning = [...activePromptRequests.values()].some((q) => q.prompt === job.prompt && q.projectId === job.projectId);
  if (alreadyQueued || alreadyRunning) return;
  promptQueue.push({
    ...job,
    id: uid(),
    runId: "",
    running: false,
    cancelled: false,
    queuedAt: Date.now(),
    notBefore: Date.now(),
    userMessageDisplayed: true,
    taskId: "",
  });
  renderPromptQueue();
  processPromptQueue().catch((error) => { $("status").textContent = error?.message || String(error); });
}

async function directQueuedPrompt(job, targetAgent) {
  const images = job.images || [];
  const result = await window.editcoreAgent.steer({ instruction: job.prompt, images, documents: job.documents || [], runId: targetAgent?.runId || "" });
  if (!result?.accepted) {
    $("status").textContent = result?.reason || "No se pudo dirigir el agente";
    return;
  }
  promptQueue = promptQueue.filter((item) => item.id !== job.id);
  $("status").textContent = "Instruccion dirigida al agente activo";
  renderPromptQueue();
}

function updateSendButtonState() {
  const button = $("sendBtn");
  const sendButton = button;
  const stop = $("stopBtn");
  if (stop) {
    stop.hidden = true;
    stop.style.display = "none";
  }
  const running = activePromptRequests.size > 0 || promptQueue.some((item) => !item.cancelled);
  const hasDraft = Boolean($("prompt").value.trim()) || state.attachments.length > 0;
  const agentNeedsProject = ($("runMode")?.value || "agent") === "agent"
    && !state.projectRoot
    && !ProjectAnalysis.hasUsableAbsolutePath?.($("prompt")?.value || "")
    && ProjectAnalysis.classifyPromptIntent?.($("prompt")?.value || "") === "task"
    && !/^\s*(?:hola|hi|hello|ayuda|help|quien\s+eres|que\s+es|como\s+funciona|explica|diferencia|por\s+que)/i.test($("prompt")?.value || "");
  const showStop = running && !hasDraft;

  if (!button) return;
  button.classList.toggle("stop-mode", showStop);
  button.dataset.mode = showStop ? "stop" : "send";
  if (showStop) {
    button.title = `Detener ${Math.max(activePromptRequests.size, 1)} tarea(s)`;
    button.innerHTML = "&#9632;";
    sendButton.disabled = false;
  } else if (agentNeedsProject) {
    button.title = hasDraft ? "Indica una ruta absoluta o abre un proyecto" : "Enviar";
    button.innerHTML = "&#10148;";
    sendButton.disabled = !hasDraft;
  } else if (running) {
    button.title = "Enviar otra instrucción al agente";
    button.innerHTML = "&#10148;";
    sendButton.disabled = !hasDraft;
  } else {
    button.title = "Enviar";
    button.innerHTML = "&#10148;";
    sendButton.disabled = !hasDraft;
  }
  button.setAttribute("aria-label", button.title);
}

function setRunningControls() {
  updateSendButtonState();
}

function throwIfJobCancelled(job) {
  if (job.cancelled && job.cancelRequestedBy) {
    const error = new Error("Cancelado por el usuario.");
    error.code = "USER_CANCELLED";
    throw error;
  }
}

async function cancelActiveResponse() {
  promptQueue = [];
  forceKillAllAgentUi("Detenido.");

  for (const [requestId, card] of pendingAgentApprovalCards.entries()) {
    try {
      card.settle?.(false);
      await window.editcoreAgent.respondApproval({ requestId, approved: false }).catch(() => false);
    } catch {}
  }
  pendingAgentApprovalCards.clear();

  const active = [...activePromptRequests.values()];
  const runIds = new Set();
  const now = Date.now();
  active.forEach((job) => {
    job.cancelled = true;
    job.cancelRequestedAt = now;
    job.cancelRequestedBy = "stop-button";
    job.agentExecuting = false;
    if (job.runId) runIds.add(job.runId);
    if (job.planRunId) runIds.add(job.planRunId);
  });

  const project = activeProject();
  if (project?.agentWorkflow?.runId) runIds.add(project.agentWorkflow.runId);

  // [EDITCORE-INTEGRAL-B7] Detener cancela las corridas IDENTIFICADAS
  // de esta ventana, una a una (agente y chat por su runId): ya no se
  // dispara el paro global por defecto. El cancel sin runId queda
  // solo como último recurso cuando no hay ninguna corrida
  // identificada que cancelar.
  const chatRunIds = active.filter((job) => !job.usesProjectTools && job.runId).map((job) => job.runId);
  await Promise.all([
    ...[...runIds].map((id) => window.editcoreAgent.cancel({ runId: id }).catch(() => false)),
    ...(chatRunIds.length
      ? chatRunIds.map((id) => window.editcoreChat.cancel({ runId: id }).catch(() => false))
      : []),
    ...(runIds.size || chatRunIds.length
      ? []
      : [window.editcoreChat.cancel().catch(() => false)]),
  ]);
  forceKillAllAgentUi("Detenido.");
  renderPromptQueue();
  setRunningControls();
  if ($("status")) $("status").textContent = "Detenido.";
}

function countActiveAgents(active = []) {
  return active.filter((job) => job.usesProjectTools).length;
}

function isAgentInquiryPrompt(prompt = "") {
  const t = String(prompt || "").trim();
  if (!t) return true;
  if (/\b(?:no\s+escribas?\s+c[oó]digo|solo\s+expl[ií]came|s[oó]lo\s+expl[ií]came|solo\s+dime|s[oó]lo\s+dime|sin\s+escribir\s+c[oó]digo|sin\s+tocar\s+c[oó]digo|qu[eé]\s+(?:m[aá]s\s+)?(?:queda|hay|falta|resta)(?:\s+\w+)?\s+por\s+(?:corregir|arreglar|hacer|reparar)|qu[eé]\s+pendientes\s+(?:hay|quedan|tenemos))\b/i.test(t)) {
    return true;
  }
  if (/^(?:\u00bf|\s*(?:qu[eé]|cu[aá]l(?:es)?|c[oó]mo|d[oó]nde|por\s+qu[eé]|por\s+que|expl[ií]ca(?:me)?|dime\s+si|hay\s+alg[uú]n))\b/i.test(t)) {
    if (t.includes("?") || /\b(?:quedan|queda|falta|faltan|hay)\s+por\b/i.test(t)) {
      if (!/^\s*(?:haz|aplica|ejecuta|crea|modifica|corrige|arregla|agrega|elimina|publica|deploya)\b/i.test(t)) return true;
    }
  }
  return false;
}

function canLaunchParallelAgent(next, active = []) {
  if (!next?.usesProjectTools) return false;
  const nextRoot = normalizeProjectRoot(next.projectRoot || "");
  const nextIsReadOnly = Boolean(next.directReadOnly || next.readOnlyChat || isAgentInquiryPrompt(next.prompt));
  if (nextIsReadOnly) {
    next.directReadOnly = true;
    next.isSubAgent = true;
  }
  const nextWrite = next.isAgent && !nextIsReadOnly;
  if (nextWrite) {
    // Concurrencia entre escritores: se arbitra POR CHAT, no por
    // proyecto. La conversación de UN chat es serie (sus mensajes y su
    // contexto no se entrelazan con otra corrida del mismo chat), pero
    // DOS CHATS DISTINTOS del mismo proyecto sí trabajan en paralelo:
    // los locks por archivo de agent-coordination (identidad por
    // corrida) arbitran los archivos compartidos y replace_in_file
    // exige el texto exacto, así que una pisada se detecta, no se
    // aplica en silencio. Sin chat identificado en cualquiera de los
    // dos lados no se puede probar que sean chats distintos: se
    // conserva el candado histórico de un escritor por proyecto.
    // (La exención vieja por isSubAgent lanzaba en paralelo incluso
    // dentro del mismo chat y sin locks fiables debajo: se retira.)
    const isWriter = (job) => job.usesProjectTools && job.isAgent && !job.directReadOnly && !job.readOnlyChat
      && normalizeProjectRoot(job.projectRoot || "") === nextRoot;
    const conflict = active.some((job) => isWriter(job)
      && (!job.chatId || !next.chatId || String(job.chatId) === String(next.chatId)));
    if (conflict) return false;
  }
  return countActiveAgents(active) < MAX_PARALLEL_AGENTS;
}

function canLaunchPromptJob(next, active = []) {
  if (next.usesProjectTools) return canLaunchParallelAgent(next, active);
  return active.filter((job) => !job.usesProjectTools).length < MAX_PARALLEL_AGENTS;
}

async function processPromptQueue() {
  if (!promptProcessorRunning) promptProcessorRunning = true;
  let launched = true;
  while (launched && promptQueue.length) {
    launched = false;
    const next = promptQueue[0];
    if (Number(next.notBefore || 0) > Date.now()) {
      setTimeout(() => processPromptQueue().catch((error) => { $("status").textContent = error?.message || String(error); }), Number(next.notBefore) - Date.now());
      break;
    }
    const active = [...activePromptRequests.values()];
    if (!canLaunchPromptJob(next, active)) break;
    const job = { ...promptQueue.shift(), cancelled: false, runId: next.runId || uid() };
    activePromptRequests.set(job.id, job);
    const task = executePromptJob(job).finally(() => {
      activePromptRequests.delete(job.id);
      activePromptTasks.delete(job.id);
      if (!activePromptRequests.size && !promptQueue.length) promptProcessorRunning = false;
      renderPromptQueue();
      setRunningControls();
      // [TABLERO VIVO, 2026-12-02] Si CineditCore esta
      // abierto, el tablero se refresca solo al cerrar el
      // turno: lo que el director crea en el chat aterriza
      // en el lienzo al momento, sin refresco manual. El
      // boton Actualizar del lienzo quedo mudo a los ojos
      // de Luis porque el repintado era identico o el
      // cambio aun no llegaba; el tablero vivo lo resuelve
      // de raiz.
      if (!$("estudioPanel")?.hidden) cargarEstudio().catch(() => {});
      processPromptQueue().catch((error) => { $("status").textContent = error?.message || String(error); });
    });
    activePromptTasks.set(job.id, task);
    launched = true;
    renderPromptQueue();
    setRunningControls();
    const parallelCount = countActiveAgents([...activePromptRequests.values()]);
    if (parallelCount > 1) {
      const activeList = [...activePromptRequests.values()];
      const hasSubAgent = activeList.some((j) => j.isSubAgent || j.directReadOnly);
      if (hasSubAgent) {
        $("status").textContent = `Agente principal trabajando · Subagente respondiendo consulta en paralelo`;
      } else {
        $("status").textContent = `${parallelCount} turnos activos: el motor ejecuta de uno en uno, el resto espera en cola`;
      }
    }
  }
}

function mergeAgentSegmentUsage(rows = []) {
  const merged = { ...(rows.at(-1) || {}) };
  const sumKeys = [
    "confirmed_input_tokens", "confirmed_output_tokens", "prompt_tokens", "completion_tokens",
    "estimated_input_tokens", "estimated_output_tokens", "provider_cache_read_tokens",
    "provider_calls", "request_input_tokens_estimate", "net_input_tokens_estimate",
    "context_compaction_count", "local_cache_hits", "local_cache_saved_estimated_tokens",
    "tool_cache_hits", "external_calls_avoided",
  ];
  for (const key of sumKeys) merged[key] = rows.reduce((sum, item) => sum + Number(item?.[key] || 0), 0);
  merged.peak_request_input_tokens_estimate = rows.reduce((max, item) => Math.max(max, Number(item?.peak_request_input_tokens_estimate || 0)), 0);
  merged.auto_resume_count = Math.max(0, rows.length - 1);
  return merged;
}

const MAX_AUTO_RESUME_SEGMENTS = 3;

async function runAgentUntilSettled(input, { targetRun, thinking, runAgent = window.editcoreAgent.run, job = null }) {
  const usageRows = [];
  let result = null;
  let segment = 0;
  while (true) {
    if (job) throwIfJobCancelled(job);
    segment += 1;
    const sessionUsage = mergeAgentSegmentUsage(usageRows);
    result = await runAgent({
      ...input,
      taskId: result?.taskId || input.taskId || targetRun?.taskId || "",
      resume: Boolean(input.resume) || segment > 1,
      resumeSteps: segment > 1 ? (result?.steps || input.resumeSteps || []) : (input.resumeSteps || []),
      segmentId: segment,
      sessionProviderCalls: Number(sessionUsage.provider_calls || 0),
      sessionNetInputTokens: Number(sessionUsage.net_input_tokens_estimate || 0),
    });
    if (result.usage) usageRows.push(result.usage);
    if (targetRun && result.taskId) targetRun.taskId = result.taskId;
    if (job) throwIfJobCancelled(job);
    if (result.report?.completed
      || result.report?.awaitingAuthorization === true
      || result.report?.outcome === "awaiting_authorization"
      || ProjectAnalysis.isPendingAnalysisPlan?.(String(result.text || ""))
      || result.report?.autoResumeRecommended !== true) break;
    // FOCO acotado: un segmento basta (no reabrir 3 veces el modelo).
    if (input?.scopedDiskFocus === true || input?.runProfile?.scopedDiskFocus === true
      || ProjectAnalysis.isScopedDiskFileRequest?.(input?.prompt || "") === true) {
      break;
    }
    if (segment >= MAX_AUTO_RESUME_SEGMENTS) break;
    if (targetRun) {
      targetRun.phase = "executing";
      targetRun.autoResumeCount = segment;
      targetRun.updatedAt = Date.now();
    }
    saveProjects();
    setThinkingStatus(thinking, `Compactando memoria y continuando desde el checkpoint (${segment + 1})...`);
    $("status").textContent = "Agente continuando desde el checkpoint durable...";
  }
  if (!result) throw new Error("El agente no inicio la ejecucion.");
  result.usage = mergeAgentSegmentUsage(usageRows);
  const hitResumeCeiling = segment >= MAX_AUTO_RESUME_SEGMENTS
    && result.report?.completed !== true
    && result.report?.autoResumeRecommended === true;
  result.report = {
    ...(result.report || {}),
    autoResumeCount: Math.max(0, usageRows.length - 1),
    autoResumeLimitReached: hitResumeCeiling,
  };
  return result;
}

function deriveConversationProjectName(prompt, project) {
  // [EDITCORE-V491-B] El nombre EXPLÍCITO del pedido manda: «…llamado
  // PRUEBA B1» crea la carpeta «PRUEBA B1», no un nombre derivado de las
  // palabras que sobrevivan a la limpieza («Nuevo Dentro Landing…»).
  const explicitName = (typeof ProjectAnalysis !== "undefined" && typeof ProjectAnalysis.extractCreateProjectName === "function")
    ? ProjectAnalysis.extractCreateProjectName(prompt || "")
    : "";
  if (explicitName) return explicitName.slice(0, 60);
  const titled = String(project?.title || "").trim();
  if (titled && !/^(nuevo chat|proyecto|nuevo proyecto)$/i.test(titled)) return titled.slice(0, 60);
  let text = String(prompt || "").toLowerCase();
  text = text.replace(/^(por favor|quiero|quisiera|necesito|vamos a|hay que)[\s,]+/g, " ");
  text = text.replace(/\b(quiero|quisiera|necesito|crear|crea|créame|creame|hacer|haz|hazme|construir|desarrollar|desarrolla|una|un|el|la|los|las|de|del|para|con|que|se|llame|llamado|llamada|app|aplicación|aplicacion|proyecto|programa|sitio|página|pagina|web|sistema|plataforma)\b/g, " ");
  const words = text.replace(/[^a-záéíóúñü0-9 ]/gi, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 4);
  const name = words.join(" ").trim();
  if (!name) return "Nuevo proyecto";
  return name.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
}

// Equivalente de escritorio del ensureProjectForAgent web: el primer trabajo
// de agente de una conversación SIN proyecto crea el proyecto desde la
// conversación misma (carpeta en blanco en el catálogo, con el mismo flujo
// del diálogo Nuevo proyecto) y lo amarra a ESTE chat: la charla pasa a IDE
// sin perder el historial ni cambiar de hilo.
const SCAFFOLD_TEMPLATE_NAMES = { blank: "Proyecto vacío", node: "Node.js", "pro-web-app": "Web App profesional", "next-saas": "SaaS profesional Next.js", "enterprise-erp-base": "Enterprise ERP Base" };
async function ensureDesktopProjectForAgent(job) {
  if (!window.editcoreProject?.create || !window.editcoreProject?.save) return null;
  const project = state.projects.find((item) => item.id === job?.projectId) || activeProject();
  const name = deriveConversationProjectName(job?.prompt || "", project);
  const parentPath = String(window.EDITCORE_WEB_CATALOG || loadJson("editcore-project-parent", "D:\\PROGRAMAS IA") || "").trim();
  if (!name || !parentPath) return null;
  // Arranque profesional: la plantilla se elige por el tipo de pedido (la
  // conversación completa es el contexto), no siempre el proyecto vacío.
  const templateText = `${project?.title || ""} ${job?.prompt || ""}`;
  const template = (typeof ProjectAnalysis !== "undefined" && typeof ProjectAnalysis.pickScaffoldTemplate === "function")
    ? ProjectAnalysis.pickScaffoldTemplate(templateText)
    : "blank";
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const candidate = attempt ? `${name} ${attempt + 1}` : name;
    try {
      const created = await window.editcoreProject.create({ name: candidate, parentPath, template, install: false, runId: uid() });
      if (!created?.root) return null;
      const saved = await window.editcoreProject.save({ root: created.root, name: created.name });
      if (!saved?.ok || !saved?.manifest?.root) return null;
      if (project) {
        project.projectRoot = created.root;
        if (!project.title || /^(nuevo chat|proyecto|nuevo proyecto)$/i.test(project.title)) project.title = created.name;
        project.updatedAt = Date.now();
      }
      state.projectRoot = created.root;
      saveProjects();
      renderProjects();
      if ($("projectPathLabel")) $("projectPathLabel").textContent = created.root;
      if (typeof renderProjectFiles === "function") renderProjectFiles().catch(() => undefined);
      $("status").textContent = `Proyecto ${created.name} creado desde esta conversación (plantilla: ${SCAFFOLD_TEMPLATE_NAMES[template] || template})`;
      return { root: created.root, name: created.name };
    } catch (error) {
      lastError = error;
      if (!/existe|already|EEXIST/i.test(String(error?.message || error))) throw error;
    }
  }
  if (lastError) throw lastError;
  return null;
}

// Corre una promesa con temporizador: si tarda demasiado, rechaza con un
// error legible en vez de colgar el turno en silencio (la creación del
// proyecto desde la conversación se colgó así en vivo, v4.6.5-v4.7.0).
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Tiempo agotado (${Math.round(ms / 1000)} s) al ${label}.`)), ms)),
  ]);
}

async function executePromptJob(job) {
  const prompt = job.prompt;
  const isAgent = job.isAgent;
  const usesProjectTools = job.usesProjectTools;
  const pendingAuthorization = isAgent && isAgentAuthorization(prompt);
  const projectForJob = state.projects.find((item) => item.id === job.projectId)
    || state.projects.find((item) => normalizeProjectRoot(item.projectRoot) === normalizeProjectRoot(job.projectRoot))
    || activeProject();

  const outgoingImages = job.images || [];
  const documents = job.documents || [];
  // [EDITCORE-INTEGRAL-B7] El turno pertenece a su chat: destino de
  // persistencia fijado AQUÍ, al nacer la ejecución, con el chat de
  // origen del trabajo — jamás se resuelve contra el activo al
  // terminar. Y la corrida tiene runId en AMBAS rutas (también chat).
  const turnTarget = turnTargetForJob(job);
  job.runId = job.runId || uid();
  if (!job.userMessageDisplayed) {
    const visiblePrompt = ProjectAnalysis.redactCredentials(job.displayPrompt || job.prompt);
    // Pintar la burbuja del usuario solo si su chat es el visible; si
    // el trabajo arrancó tras un cambio de chat, el mensaje queda
    // persistido en su chat y se ve al volver (no en el feed ajeno).
    if (isTurnFeedVisible(job)) {
      appendUserWithImages(visiblePrompt, job.images || [], job.documents || []);
    }
    rememberMessage("user", visiblePrompt, null, job.images || [], job.documents || [], turnTarget);
    job.userMessageDisplayed = true;
  }

  const showAgentLog = Boolean(isAgent || usesProjectTools);
  const parallelLabel = showAgentLog && (activePromptRequests.size > 0 || promptQueue.some((item) => item.usesProjectTools))
    ? String(prompt).replace(/\s+/g, " ").trim().slice(0, 42)
    : "";
  const thinkingStart = usesProjectTools
    ? (isAgent ? "Preparando herramientas..." : "Preparando analisis...")
    : "Pensando...";
  const thinking = appendThinking(thinkingStart, showAgentLog, parallelLabel, { runId: job.runId, chatId: job.chatId || "" });
  const stopTimer = showAgentLog ? startResponseTimer(thinking.querySelector(".msg-head")) : () => 0;
  let elapsedSeconds = 0;
  if (showAgentLog) {
    thinking._runId = job.runId;
    if (thinking.dataset) thinking.dataset.runId = job.runId;
    thinking._chatId = job.chatId || "";
    if (thinking.dataset) thinking.dataset.chatId = job.chatId || "";
    job.thinking = thinking;
    if (!(job.cancelled || Date.now() < agentUiHardStopUntil)) {
      activeAgentThinkingRuns.set(job.runId, {
        thinking,
        projectId: job.projectId || projectForJob?.id || "",
        chatId: job.chatId || "",
      });
    }
    // No meter el mismo texto otra vez en el log: ya esta junto a las bolitas.
  } else {
    // [EDITCORE-INTEGRAL-B7] Ruta CHAT: la tarjeta también se registra
    // por runId — su progreso se enruta a ESTA tarjeta, nunca a «la
    // primera que haya» en el feed.
    thinking._chatId = job.chatId || "";
    if (thinking.dataset) thinking.dataset.chatId = job.chatId || "";
    job.thinking = thinking;
    if (!(job.cancelled || Date.now() < agentUiHardStopUntil)) {
      activeAgentThinkingRuns.set(job.runId, {
        thinking,
        projectId: job.projectId || projectForJob?.id || "",
        chatId: job.chatId || "",
      });
    }
  }

  try {
  // Sin raíz, un trabajo de agente crea su proyecto desde la conversación.
  // También un trabajo CON herramientas cuyo plan es construir algo nuevo
  // (greenfield): si solo se cubriera isAgent, la vía de análisis con
  // herramientas llegaba al proceso principal sin raíz y heredaba el
  // último proyecto abierto (la landing terminó dentro de VIXERAI).
  if ((isAgent || (usesProjectTools && job.orchestratorPlan?.greenfieldCreate)) && !job.projectRoot) {
    const hints = typeof ProjectAnalysis.extractAbsolutePathHints === "function"
      ? ProjectAnalysis.extractAbsolutePathHints(job.prompt || prompt)
      : [];
    const fromPrompt = String(hints[0] || "").trim();
    if (fromPrompt) {
      if (state.permissionMode !== "full" && job.permissionMode !== "full") {
        throw new Error("Para usar una ruta sin proyecto abierto, activa Acceso completo.");
      }
      job.projectRoot = fromPrompt;
      job.ephemeralRoot = true;
    } else if (window.EDITCORE_IS_WEB && typeof window.EditCoreWebBridge?.ensureProjectForAgent === "function") {
      // Solo web (EDITCORE_IS_WEB lo define el puente web; en escritorio esta rama
      // nunca se toma y el comportamiento no cambia): la primera tarea de agente
      // sin proyecto crea uno con la plantilla inicial del puente, que además lo
      // recuerda y lo reusa en los turnos siguientes.
      const ensured = await window.EditCoreWebBridge.ensureProjectForAgent(job.prompt || prompt);
      if (!ensured?.root) throw new Error("No se pudo crear un proyecto para el agente. Crea uno desde Proyectos.");
      job.projectRoot = ensured.root;
      job.autoCreatedProject = ensured;
    } else if (!window.EDITCORE_IS_WEB && typeof ensureDesktopProjectForAgent === "function") {
      // Escritorio: primer trabajo de agente de una conversación sin proyecto:
      // crear el proyecto desde la conversación (como hace la web) y seguir en
      // el mismo chat, ya con carpeta. Si la creación falla, cae al error de
      // siempre (ruta absoluta con Acceso completo, o Abrir).
      const ensured = await withTimeout(ensureDesktopProjectForAgent(job), 90000, "crear el proyecto de esta conversación");
      if (!ensured?.root) throw new Error("No se pudo crear el proyecto de esta conversación. Crea uno desde Proyectos y pide la tarea dentro de él.");
      job.projectRoot = ensured.root;
      job.autoCreatedProject = ensured;
    } else {
      // Nunca abrir el dialogo de carpeta automaticamente: el usuario debe Abrir o escribir la ruta.
      throw new Error("Indica una ruta absoluta (ej. D:\\PROGRAMAS IA) con Acceso completo, o abre un proyecto.");
    }
  }
  if (job.ephemeralRoot && state.permissionMode !== "full" && job.permissionMode !== "full") {
    throw new Error("Para usar una ruta sin proyecto abierto, activa Acceso completo.");
  }
  // La carpeta catalogo (D:\PROGRAMAS IA) no se abre como "proyecto UI", pero SI puede
  // usarse como raiz efimera cuando el usuario la pide con Acceso completo.
  if (
    isAgent
    && !job.ephemeralRoot
    && normalizeProjectRoot(job.projectRoot) === normalizeProjectRoot(projectCatalogParent())
  ) {
    throw new Error("El agente necesita un proyecto concreto. Abre uno desde Proyectos o con el boton Abrir.");
  }

    $("status").textContent = usesProjectTools ? (isAgent ? "Agente trabajando..." : "Analizando proyecto...") : "Pensando...";
    if (usesProjectTools) {
      try {
        const syncedPermission = await window.editcoreAgent.setPermission(state.permissionMode);
        applyPermissionMode(syncedPermission);
      } catch {
        applyPermissionMode(state.permissionMode);
      }
      job.permissionMode = state.permissionMode;
      job.allowWrite = state.permissionMode !== "readonly";
      const project = state.projects.find((item) => item.id === job.projectId)
        || state.projects.find((item) => normalizeProjectRoot(item.projectRoot) === normalizeProjectRoot(job.projectRoot))
        || activeProject();
      const continueAuthorized = Boolean(job.continueAuthorized);
      const isFullAccessActive = (job.permissionMode || state.permissionMode) === "full";
      const isInquiry = Boolean(job.isSubAgent || isAgentInquiryPrompt(prompt));
      let directReadOnly = isInquiry ? true : (isFullAccessActive ? false : Boolean(job.directReadOnly));
      if (isInquiry) job.directReadOnly = true;
      else if (isFullAccessActive) job.directReadOnly = false;
      const workflowPhase = project?.agentWorkflow?.phase || "";
      const resumableTask = hasResumableAgentTask(project);
      const resumableExecutable = resumableTask && ["interrupted", "executing", "awaiting_authorization", "completed"].includes(workflowPhase);
      const planAuthorizedExecution = Boolean(job.planAuthorizedExecution)
        || isPlanAuthorizedExecution(project, prompt, isAgent);
      const authPrompt = isAgentAuthorization(prompt)
        || ProjectAnalysis.isRecoveryInstruction(prompt)
        || ProjectAnalysis.isAgentTaskFeedback(prompt);
      // Alinear con el plan: CONTINUA + tarea guardada SIEMPRE reanuda (no prompt suelto).
      const authorizedContinuation = planAuthorizedExecution
        || Boolean(job.resumeAuthorized)
        || (isAgent && resumableTask && authPrompt)
        || (isAgent && resumableExecutable && authPrompt);
      const authorized = !isAgent || authorizedContinuation || continueAuthorized || planAuthorizedExecution;
      if (!isAgent || authorized || directReadOnly) {
        if (directReadOnly) {
          setAgentActivity(job.needsAnalysisFirst ? "Analizando proyecto con herramientas..." : "Analizando proyecto...");
          setAgentLiveActivity(thinking, job.needsAnalysisFirst ? "Iniciando analisis..." : "Revisando el proyecto...");
          if (showAgentLog) {
            addAgentStepToThinking(thinking, {
              phase: "startup",
              stage: "analysis",
              text: job.needsAnalysisFirst ? "Iniciando analisis del proyecto..." : "Revisando el proyecto...",
            });
          }
        } else if (authorizedContinuation || continueAuthorized) {
          setAgentActivity("Continuando con el agente...");
          setAgentLiveActivity(thinking, "Continuando con el agente...");
          if (!agentModelCapabilities.has(agentCapabilityKey(job))) {
            try {
              await ensureAgentModelCapability(job);
            } catch (error) {
              const message = String(error?.message || error);
              if (!/timeout|aborted|operation was aborted|the operation was aborted/i.test(message)) throw error;
            }
          }
        } else {
          setAgentActivity("Trabajando…");
          setAgentLiveActivity(thinking, "Trabajando…");
          try {
            await ensureAgentModelCapability(job);
          } catch (error) {
            const message = String(error?.message || error);
            if (!/timeout|aborted|operation was aborted|the operation was aborted/i.test(message)) throw error;
            setAgentActivity("Trabajando…");
          }
        }
      }
      const immediateExecution = allowsImmediateAgentExecution(job, project, prompt, isAgent, {
        continueAuthorized,
        authorizedContinuation,
        planAuthorizedExecution,
      });
      if (isAgent && !directReadOnly && !immediateExecution) {
        if (isAgentAuthorization(prompt)) {
          elapsedSeconds = stopTimer();
          removeThinking(thinking);
          const noTask = "No hay una tarea pendiente. Describe qué quieres analizar o corregir en el proyecto.";
          // [EDITCORE-INTEGRAL-B7] Pintar solo en el feed de origen;
          // persistir siempre en el chat de origen.
          if (isTurnFeedVisible(job)) append("assistant", noTask, null, true, elapsedSeconds);
          rememberMessage("assistant", noTask, null, [], [], turnTarget);
          $("status").textContent = "Sin tarea pendiente";
          return;
        }
        job.directReadOnly = true;
        job.needsAnalysisFirst = true;
        directReadOnly = true;
        setAgentActivity("Analizando proyecto con herramientas...");
        setThinkingStatus(thinking, "Analizando proyecto...");
        if (showAgentLog) {
          addAgentStepToThinking(thinking, {
            phase: "startup",
            stage: "analysis",
            text: "Iniciando analisis del proyecto...",
          });
        }
      }
      const directRun = immediateExecution && !authorizedContinuation && !continueAuthorized;
      const isolatedRun = directReadOnly || !isAgent || (continueAuthorized && !authorizedContinuation) || directRun;
      const storedTask = resolveStoredAgentTask(project, prompt, project.agentWorkflow?.taskId || job.taskId);
      const concreteTask = job.concreteAuthorizedTask === true
        || (typeof ProjectAnalysis.hasConcreteAuthorizedTask === "function"
          && ProjectAnalysis.hasConcreteAuthorizedTask(prompt));
      // CONTINUA / "porque paras" nunca deben mandar solo la palabra suelta al modelo.
      const resumeWithMemory = Boolean(authorizedContinuation || (authPrompt && storedTask));
      const executionPrompt = (concreteTask || planAuthorizedExecution)
        ? (ProjectAnalysis.resolveAuthorizedExecutionPrompt
          ? ProjectAnalysis.resolveAuthorizedExecutionPrompt(prompt, { ...project.agentWorkflow, task: storedTask }, storedTask)
          : ProjectAnalysis.authorizedPlanExecutionPrompt({ ...project.agentWorkflow, task: storedTask }))
        : resumeWithMemory
          ? ProjectAnalysis.recoveryPrompt({ ...project.agentWorkflow, task: storedTask }, prompt)
          : isolatedRun ? prompt : (storedTask || prompt);
      const recoveryProjection = !isolatedRun && window.editcoreTasks
        ? await window.editcoreTasks.status(project.agentWorkflow?.taskId || job.taskId || "").catch(() => null)
        : null;
      if (recoveryProjection?.taskGoal && !ProjectAnalysis.isAuthorization(storedTask)) {
        project.agentWorkflow.task = storedTask || recoveryProjection.taskGoal;
      }
      const resumeCount = Number(recoveryProjection?.lastCheckpoint?.completedSteps?.length || 0);
      const runId = job.runId || uid();
      job.runId = runId;
      if (showAgentLog && !(job.cancelled || Date.now() < agentUiHardStopUntil)) {
        thinking._runId = runId;
        if (thinking.dataset) thinking.dataset.runId = runId;
        job.thinking = thinking;
        activeAgentThinkingRuns.set(runId, { thinking, projectId: project?.id || job.projectId || "", chatId: job.chatId || "" });
      }
      job.agentExecuting = true;
      renderPromptQueue();
      let runRecord = null;
      if (isolatedRun) {
        project.agentRuns = Array.isArray(project.agentRuns) ? project.agentRuns : [];
        runRecord = {
          taskId: job.taskId || "",
          runId,
          prompt: executionPrompt,
          phase: "executing",
          model: job.model,
          checkpoints: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        project.agentRuns.push(runRecord);
        project.agentRuns = project.agentRuns.slice(-20);
      } else {
        const wasInterrupted = project.agentWorkflow.phase === "interrupted";
        project.agentWorkflow.phase = "executing";
        project.agentWorkflow.updatedAt = Date.now();
        project.agentWorkflow.model = job.model;
        project.agentWorkflow.runId = runId;
        project.agentWorkflow.error = "";
        project.agentWorkflow.resuming = wasInterrupted;
      }
      saveProjects();
      // Manda el permiso VIGENTE del menú, no la foto guardada en el trabajo:
      // si el usuario cambió Permisos después de encolar, el trabajo traía el
      // modo anterior y la corrida obedecía ese valor viejo.
      const currentPermissionMode = state.permissionMode || job.permissionMode || "full"; // [EDITCORE-V492-1]
      const isFull = currentPermissionMode === "full";
      const effectiveAllowWrite = isFull || ((planAuthorizedExecution || concreteTask) && currentPermissionMode !== "readonly")
        ? true
        : (!isAgent || directReadOnly ? false : currentPermissionMode !== "readonly");
      const effectiveAnalysisMode = isFull
        ? false
        : (job.orchestratorPlan
          ? job.orchestratorPlan.analysisMode === true && !(planAuthorizedExecution || concreteTask)
          : ((planAuthorizedExecution || concreteTask) ? false : (!isAgent || directReadOnly)));
      const effectivePermissionMode = (() => {
        const mode = currentPermissionMode;
        if (mode === "full") return "full";
        if ((planAuthorizedExecution || concreteTask) && mode !== "readonly") return mode;
        if (!isAgent || directReadOnly) return "readonly";
        return mode;
      })();
      if ((planAuthorizedExecution || concreteTask) && currentPermissionMode === "readonly") {
        const blocked = "El plan esta autorizado pero el permiso es Solo lectura. Cambia a Paso a paso o Acceso completo y escribe procede de nuevo.";
        elapsedSeconds = stopTimer();
        // [EDITCORE-INTEGRAL-B7] Pintar solo en el feed de origen;
        // persistir siempre en el chat de origen.
        if (isTurnFeedVisible(job)) append("assistant", blocked, null, true, elapsedSeconds);
        rememberMessage("assistant", blocked, null, [], [], turnTarget);
        $("status").textContent = "Permiso insuficiente para ejecutar correcciones";
        return;
      }
      const freshAnalysis = job.needsAnalysisFirst || ProjectAnalysis.isFreshAnalysisRequest(job.prompt || prompt);
      if (freshAnalysis && effectiveAnalysisMode && project?.agentWorkflow) {
        project.agentWorkflow.plan = "";
        project.agentWorkflow.resumeSteps = [];
        project.agentWorkflow.error = "";
      }
      setAgentActivity(job.promptOnlyMode ? "Entendiendo tu solicitud..." : (directReadOnly ? "Analizando proyecto..." : planAuthorizedExecution ? "Ejecutando plan autorizado..." : continueAuthorized ? "Ejecutando tarea..." : "Ejecutando plan autorizado..."));
      const targetRun = isolatedRun ? runRecord : project.agentWorkflow;
      let result;
      try {
        result = await runAgentUntilSettled({
        mode: job.mode, baseUrl: job.baseUrl, apiKey: job.apiKey, model: job.model, prompt: executionPrompt,
        originalGoal: resolveStoredAgentTask(project, job.prompt, project?.agentWorkflow?.taskId || job.taskId),
        images: workflowImages(outgoingImages),
        documents: workflowDocuments(documents),
        projectRoot: job.projectRoot,
        projectless: Boolean(job.projectlessConversation),
        projectId: project?.id || job.projectId || "",
        // [EDITCORE-INTEGRAL-B7] El chat de origen viaja también en la
        // ruta agente: main lo ata al threadId del kernel.
        chatId: job.chatId || "",
        agentId: project?.activeAgentId || "",
        allowWrite: effectiveAllowWrite,
        permissionMode: effectivePermissionMode,
        cursorParityEnabled: job.cursorParityEnabled !== false,
        analysisMode: effectiveAnalysisMode,
        promptOnlyMode: job.promptOnlyMode === true,
        orchestratorPlan: job.orchestratorPlan,
        requireEvidence: job.requireEvidence,
        analysisContext: job.analysisContext || "",
        singleTask: usesProjectTools,
        // planAuthorized SOLO cuando el usuario autoriza un plan existente (procede/continua).
        // Acceso completo NO implica plan autorizado: un "analiza..." nuevo debe crear analisis,
        // no entrar a recordPlanApproval (que exige planId).
        planAuthorized: Boolean(planAuthorizedExecution || concreteTask),
        // [EDITCORE-INTEGRAL-B5] La MISMA autorización con el nombre de
        // la costura del kernel, como DATO estructurado del IPC: main
        // la reenvía tal cual a handle() (planAuthorizedExecution) y la
        // escritura en step se ejecuta a la primera tras UN «procede»,
        // sin depender de que el prompt transformado
        // («AUTORIZACION DE EJECUCION (PROCEDE): …») contenga ninguna
        // forma de texto reconocible. isNewChat: primer turno de un
        // chat sin historial → el kernel anuncia el modo restrictivo
        // heredado en la primera línea.
        planAuthorizedExecution: Boolean(planAuthorizedExecution || concreteTask),
        isNewChat: !(Array.isArray(job.history) && job.history.some((m) => m && (m.role === "user" || m.sender === "user"))),
        fixQueue: (planAuthorizedExecution || concreteTask)
          ? (project?.agentWorkflow?.fixQueue || project?.durableWorkflow?.fixQueue || [])
          : [],
        authorizedPlanText: (planAuthorizedExecution || concreteTask)
          ? String(
            project?.agentWorkflow?.plan
            || project?.analysisMemory?.resultSummary
            || project?.durableWorkflow?.plan
            || "",
          ).trim()
          : "",
        persistedPlan: (planAuthorizedExecution || concreteTask)
          ? String(project?.agentWorkflow?.plan || project?.analysisMemory?.resultSummary || "").trim()
          : "",
        executionMode: job.executionMode || ((planAuthorizedExecution || concreteTask) ? "AUTHORIZED_PLAN" : ""),
        planId: (planAuthorizedExecution || concreteTask)
          ? (job.planId || project?.agentWorkflow?.planId || project?.durableWorkflow?.planId || "")
          : "",
        history: job.history,
        runId,
        freshAnalysisRun: freshAnalysis && effectiveAnalysisMode,
        taskId: freshAnalysis && effectiveAnalysisMode
          ? ""
          : (targetRun?.taskId || job.taskId || project?.agentWorkflow?.taskId || project?.durableWorkflow?.taskId || ""),
        resume: freshAnalysis ? false : (Boolean(recoveryProjection) || Boolean(project.agentWorkflow?.resumeSteps?.length)),
        resumeSteps: freshAnalysis ? [] : (project.agentWorkflow?.resumeSteps || []),
        preobservedFiles: [...new Set(project.analysisMemory?.filesInspected || [])],
      }, { targetRun, thinking, job });
      } finally {
        activeAgentThinkingRuns.delete(runId);
      }
      if (targetRun && result.taskId) targetRun.taskId = result.taskId;
      if (result.planId && project?.agentWorkflow) project.agentWorkflow.planId = result.planId;
      if (result.planId || result.taskId) await syncDurableWorkflow(project);
      const reportText = String(result.text || "").trim()
        || String(result.report?.stopReason || "").trim()
        || String(result.error || "").trim()
        || extractThinkingNarrativeFallback(thinking);
      const analysisReportReady = Boolean(result.report?.completed)
        && (ProjectAnalysis.isAnalysisReport(reportText) || ProjectAnalysis.isPendingAnalysisPlan(reportText))
        && !planAuthorizedExecution
        && !authorizedContinuation
        && !continueAuthorized
        && !isFullAccessMode(job)
        && job.executionMode !== "AUTHORIZED_PLAN"
        && (targetRun?.phase || project?.agentWorkflow?.phase) !== "executing";
      const normalizedReportText = ProjectAnalysis.isAnalysisReport(reportText)
        ? reportText
        : ProjectAnalysis.normalizeAnalysisReport(reportText);
      if (targetRun) {
        if (analysisReportReady) {
          targetRun.phase = "awaiting_authorization";
          targetRun.plan = ProjectAnalysis.redactCredentials(normalizedReportText);
          targetRun.error = "";
          targetRun.resumeSteps = [];
        } else {
          const incompleteTurn = result.incomplete === true
            || /(?:^|\n)\s*(?:voy\s+a|ahora\s+(?:voy\s+a|leer[eé]|abrir[eé]))\b/i.test(reportText);
          const markCompleted = Boolean(result.report?.completed) && !incompleteTurn;
          targetRun.phase = markCompleted ? "completed" : "interrupted";
          targetRun.error = markCompleted ? "" : reportText;
          targetRun.lastNarration = reportText.slice(0, 2000);
          if (!markCompleted && Array.isArray(result.steps) && result.steps.length) {
            targetRun.resumeSteps = result.steps.slice(-24);
          }
        }
        targetRun.result = reportText;
        targetRun.report = result.report || null;
        targetRun.resuming = false;
        targetRun.updatedAt = Date.now();
      }
      if (result.report?.completed && !analysisReportReady) {
        await deleteAgentTaskPrompt(result.taskId || targetRun?.taskId || job.taskId).catch(() => undefined);
      }
      if (job.ephemeralRoot || job.listOnly || result.report?.stopReason === "Listado entregado por el agente." || result.report?.stopReason === "list_only_fast_path") {
        const listed = String(job.projectRoot || "").trim()
          || (ProjectAnalysis.extractAbsolutePathHints?.(job.prompt) || [])[0]
          || "";
        if (listed) state.lastListedRoot = listed;
      }
      if (directReadOnly || effectiveAnalysisMode) {
        const memoryReportText = analysisReportReady
          ? normalizedReportText
          : (ProjectAnalysis.isAnalysisReport(reportText) || ProjectAnalysis.isPendingAnalysisPlan(reportText)
            ? reportText
            : (result.report?.completed
              ? reportText
              : (extractThinkingNarrativeFallback(thinking) || reportText)));
        // persistPartialAnalysis: guardar siempre evidencia para CONTINUA/PROCEDE.
        if (memoryReportText || (Array.isArray(result.steps) && result.steps.length)) {
          project.analysisMemory = ProjectAnalysis.buildAnalysisMemory({
            projectName: projectDisplayName(project),
            projectRoot: job.projectRoot,
            request: executionPrompt,
            resultText: memoryReportText || reportText || "Analisis parcial: evidencia de herramientas guardada.",
            model: job.model,
            steps: result.steps,
            report: result.report,
          });
          project.lastAnalysis = project.analysisMemory;
          saveProjects({ immediate: true });
        }
        if ((job.needsAnalysisFirst || analysisReportReady) && result.report?.completed) {
          markWorkflowAwaitingAuthorization(project, {
            taskId: result.taskId || job.taskId || "",
            planId: result.planId || project.agentWorkflow?.planId || "",
            task: executionPrompt,
            plan: memoryReportText || reportText,
            images: outgoingImages,
            documents: job.documents || [],
            fixQueue: result.fixQueue || result.report?.fixQueue || [],
          });
          if (window.editcoreTasks?.persistPlan && (result.taskId || project.agentWorkflow?.taskId)) {
            await window.editcoreTasks.persistPlan({
              taskId: result.taskId || project.agentWorkflow.taskId,
              projectId: project.id || "",
              projectRoot: job.projectRoot || project.root || "",
              goal: executionPrompt,
              content: memoryReportText || reportText,
              planId: result.planId || project.agentWorkflow?.planId || "",
              fixQueue: project.agentWorkflow?.fixQueue || [],
            }).catch(() => null);
          }
          await saveAgentTaskPrompt(project.agentWorkflow.taskId, executionPrompt);
          const queueLen = Array.isArray(project.agentWorkflow?.fixQueue) ? project.agentWorkflow.fixQueue.length : 0;
          updateAgentPipelineUi({
            queue: queueLen
              ? `0/${queueLen} · correcciones identificadas`
              : "Sin correcciones pendientes",
            queueState: queueLen ? "warn" : "ok",
          });
          $("status").textContent = queueLen
            ? "Análisis listo · correcciones identificadas en el informe"
            : "Análisis listo · sin correcciones pendientes";
        } else if (!result.report?.completed && project.agentWorkflow) {
          project.agentWorkflow.phase = "interrupted";
          project.agentWorkflow.error = "";
          project.agentWorkflow.updatedAt = Date.now();
          if (memoryReportText) project.agentWorkflow.plan = memoryReportText.slice(0, 8000);
          $("status").textContent = "Analisis interrumpido";
        }
      } else if (analysisReportReady && targetRun === project.agentWorkflow) {
        project.analysisMemory = ProjectAnalysis.buildAnalysisMemory({
          projectName: projectDisplayName(project),
          projectRoot: job.projectRoot,
          request: project.agentWorkflow?.task || executionPrompt,
          resultText: normalizedReportText || reportText,
          model: job.model,
          steps: result.steps,
          report: result.report,
        });
        project.lastAnalysis = project.analysisMemory;
        saveProjects({ immediate: true });
        markWorkflowAwaitingAuthorization(project, {
          taskId: result.taskId || job.taskId || "",
          planId: result.planId || project.agentWorkflow?.planId || "",
          task: project.agentWorkflow?.task || executionPrompt,
          plan: normalizedReportText,
          images: outgoingImages,
          documents: job.documents || [],
          fixQueue: result.fixQueue || result.report?.fixQueue || project.agentWorkflow?.fixQueue || [],
        });
        if (window.editcoreTasks?.persistPlan && (result.taskId || project.agentWorkflow?.taskId)) {
          await window.editcoreTasks.persistPlan({
            taskId: result.taskId || project.agentWorkflow.taskId,
            projectId: project.id || "",
            projectRoot: job.projectRoot || project.root || "",
            goal: project.agentWorkflow?.task || executionPrompt,
            content: normalizedReportText,
            planId: result.planId || project.agentWorkflow?.planId || "",
            fixQueue: project.agentWorkflow?.fixQueue || [],
          }).catch(() => null);
        }
        await saveAgentTaskPrompt(project.agentWorkflow.taskId, project.agentWorkflow.task).catch(() => undefined);
        updateAgentPipelineUi({
          queue: Array.isArray(project.agentWorkflow?.fixQueue) && project.agentWorkflow.fixQueue.length
            ? `0/${project.agentWorkflow.fixQueue.length} · correcciones identificadas`
            : "Plan listo",
          queueState: "warn",
        });
        $("status").textContent = "Análisis listo · informe en el chat";
      }
      saveProjects();
      elapsedSeconds = stopTimer();
      const finalText = String(result.text || "").trim()
        || (result.report?.stopReason ? `## Resultado\n\n${result.report.stopReason}\n\nPideme que profundice y sigo.` : "")
        || extractThinkingNarrativeFallback(thinking)
        || "## Resultado\n\nEl agente termino sin generar un reporte visible. Pideme que lo reintente y sigo.";
      // [EDITCORE-INTEGRAL-B7] Éxito de AGENTE: persiste en el chat
      // de origen del trabajo, aunque el visible ahora sea otro.
      rememberMessage("assistant", finalText, result.usage, [], [], turnTarget);
      // Persistir análisis también si el informe final quedó en el chat (cualquier modo).
      if (project && (ProjectAnalysis.isAnalysisReport?.(finalText) || ProjectAnalysis.isPendingAnalysisPlan?.(finalText)
        || (Array.isArray(result.steps) && result.steps.length > 0))) {
        const existingUseful = ProjectAnalysis.isUsefulAnalysisMemory?.(project.analysisMemory);
        if (!existingUseful || job.needsAnalysisFirst || effectiveAnalysisMode || directReadOnly) {
          project.analysisMemory = ProjectAnalysis.buildAnalysisMemory({
            projectName: projectDisplayName(project),
            projectRoot: job.projectRoot || state.projectRoot || "",
            request: executionPrompt || project.agentWorkflow?.task || "",
            resultText: finalText,
            model: job.model,
            steps: result.steps,
            report: result.report,
          });
          project.lastAnalysis = project.analysisMemory;
          saveProjects({ immediate: true });
        }
      }
      const burbujaFinalAgente = finalizeThinkingAsAssistant(thinking, finalText, result.usage, elapsedSeconds, {
        // Informe final siempre sustituye Avances; no conservar progreso como cuerpo.
        preserveNarrative: false,
      });
      // [KERNEL-NUEVO v5.2.7] Los archivos que el turno creó se
      // entregan EN esta burbuja (Abrir / Mostrar en carpeta).
      pintarArchivosEntregados(burbujaFinalAgente, result.archivos, job.projectRoot);
      pintarFallosDelTurno(burbujaFinalAgente, result.fallos);
      if (result.usage) recordUsage(result.usage);
      notifyVoiceAssistant(finalText);
      const report = result.report || {};
      if (!report.completed) {
        $("status").textContent = report.autoResumeRecommended
          ? `Continuando - ${report.toolCount || 0} acciones verificadas - quedan ${report.remainingProviderCalls || 0} llamadas globales`
          : `Interrumpido - ${report.toolCount || 0} acciones verificadas - checkpoint guardado`;
      }
      if (report.completed && !job.needsAnalysisFirst) {
        $("status").textContent = `Completado - ${report.toolCount || 0} acciones - ${(report.changedFiles || []).length} archivos`;
      }
      if (report.canUndo) {
        refreshUndoAgentRunButton(true);
        if (report.review?.files?.length) {
          renderAgentDiffReview(report.review);
        } else if (isTurnFeedVisible(job)) {
          // [EDITCORE-INTEGRAL-B7] La nota auxiliar solo se pinta (y
          // persiste) en el chat de origen visible.
          appendMessage("assistant", "_Puedes escribir `DESHACER` en el chat para revertir esta corrida._", { local_response: true }, turnTarget);
        }
      } else {
        refreshUndoAgentRunButton();
      }
      refreshProjectFilesFromDisk({ viewDir: state.fileListRelativePath || "" });
      scheduleClearAgentTouchedHighlights(180000);
    } else {
      // streaming chat
      let accumulated = "";
      let streamEl = null;
      let streamBody = null;
      let finalUsage = null;

      try { window.editcoreStream?.offChunk?.(); } catch {}
      try {
        window.editcoreStream?.onChunk?.((chunk) => {
          if (chunk && chunk.done) return;
          const replace = Boolean(chunk && typeof chunk === "object" && chunk.replace);
          const text = typeof chunk === "string" ? chunk : (chunk?.text || chunk?.delta || "");
          if (!text) return;
          if (streamEl === null) {
            // [EDITCORE-INTEGRAL-B7] Sin feed de origen visible no se
            // crea burbuja en el feed ajeno: el texto final llega por
            // result.text y queda persistido en el chat de origen.
            if (!isTurnFeedVisible(job)) return;
            removeThinking(thinking);
            const s = appendStreaming();
            streamEl = s.item;
            streamBody = s.body;
            stopTimer();
            job.stopStreamingTimer = () => 0;
          }
          accumulated = replace ? text : `${accumulated}${text}`;
          const cleanAccumulated = accumulated
            .replace(/<\s*\/?\s*[|｜\uFF5C]\s*DSML\b[^>]*>/gi, "")
            .replace(/<\s*\/?\s*[|｜\uFF5C][^>]*>/gi, "")
            .replace(/<\/?(?:tool_call|tool_use|tool_code|dots_function_call|invoke|parameter)\b[^>]*>/gi, "");
          streamBody.innerHTML = renderMarkdown(cleanAccumulated);
          scrollFeedToBottom();
        });
      } catch {}

      const result = await window.editcoreChat.chat({
        mode: job.mode, baseUrl: job.baseUrl, apiKey: job.apiKey, model: job.model, prompt,
        providerKey: job.providerKey || "",
        images: outgoingImages,
        projectRoot: job.projectRoot || "",
        projectId: job.projectId || activeProject()?.id || "",
        // [EDITCORE-INTEGRAL-B7] Ruta CHAT con identidad como la de
        // agente: runId + chatId de origen viajan a main, que los
        // reenvía al kernel y estampa el progreso con ese runId.
        runId: job.runId,
        chatId: job.chatId || "",
        agentId: activeProject()?.activeAgentId || state.activeAgentId || "",
        permissionMode: job.permissionMode || state.permissionMode || "full", // [EDITCORE-V492-1]
        // [EDITCORE-INTEGRAL-B5] Ruta chat: la autorización también
        // viaja como dato (no solo como la palabra suelta en el texto)
        // y el primer turno de un chat nuevo anuncia el modo heredado.
        planAuthorized: Boolean(job.planAuthorizedExecution),
        planAuthorizedExecution: Boolean(job.planAuthorizedExecution),
        isNewChat: !(Array.isArray(job.history) && job.history.some((m) => m && (m.role === "user" || m.sender === "user"))),
        history: job.history,
        systemPrompt: [
          job.chatConversationHint,
          job.analysisContext ? (window.EditCoreEliteCommunication?.withEliteCommunicationPolicy
            || ((s) => s))([
            "Eres EditCoreAI, un asistente de desarrollo experto. Responde siempre en español, de forma directa y basada en evidencia.",
            "Las preguntas informativas y de seguimiento no requieren autorizacion. No afirmes que perdiste contexto si la memoria verificada incluye el proyecto.",
            job.analysisContext,
          ].join("\n\n")) : "",
        ].filter(Boolean).join("\n\n"),
      });

      try { window.editcoreStream?.offChunk?.(); } catch {}
      elapsedSeconds = job.stopStreamingTimer ? job.stopStreamingTimer() : stopTimer();
      removeThinking(thinking);

      // If streaming populated the element, finalize it; else use result directly
      let burbujaChat = streamEl;
      if (streamEl) {
        const finalText = String(result?.text || "").trim() && result.text !== "Operación completada."
          ? result.text
          : accumulated;
        if (finalText && accumulated !== finalText) {
          accumulated = finalText;
          streamBody.innerHTML = renderMarkdown(accumulated);
        }
        streamEl.id = "";
        finalUsage = result.usage;
        if (finalUsage && usageMetaText(finalUsage)) {
          const meta = document.createElement("div");
          meta.className = "msg-meta";
          meta.textContent = usageMetaText(finalUsage);
          streamEl.appendChild(meta);
        }
      } else if (isTurnFeedVisible(job)) {
        // [EDITCORE-INTEGRAL-B7] Solo se pinta en el feed de origen;
        // si el usuario cambió de chat, la respuesta vive persistida
        // en su chat y se ve al volver.
        burbujaChat = append("assistant", result.text, result.usage, true, elapsedSeconds);
      }
      // [KERNEL-NUEVO v5.2.7] Los archivos que el turno creó se
      // entregan EN esta burbuja (Abrir / Mostrar en carpeta).
      pintarArchivosEntregados(burbujaChat, result.archivos, job.projectRoot);
      pintarFallosDelTurno(burbujaChat, result.fallos);

      // [EDITCORE-INTEGRAL-B7] Éxito de CHAT: persiste en el chat de
      // origen del trabajo, aunque el visible ahora sea otro.
      rememberMessage("assistant", accumulated || result.text, result.usage, [], [], turnTarget, result.archivos, result.fallos);
      if (result.usage) recordUsage(result.usage);
      notifyVoiceAssistant(accumulated || result.text || result?.text);
      updateStatus();
    }
    return;
  } catch (error) {
    elapsedSeconds = stopTimer();
    const streamEl2 = $("streamingMsg");
    if (streamEl2) streamEl2.remove();
    const rawMessage = userFacingError(String(error?.message || error));
    const cancelled = (Boolean(job.cancelled) && Boolean(job.cancelRequestedBy))
      || /cancelad[oa]|aborted|abort/i.test(rawMessage);
    const message = cancelled
      ? "Cancelado por el usuario."
      : rawMessage && rawMessage !== "<none>"
        ? rawMessage
        : "EditCore no recibió un error legible del proveedor o del proyecto.";
    if (isAgent) {
      const project = state.projects.find((item) => item.id === job.projectId)
        || state.projects.find((item) => normalizeProjectRoot(item.projectRoot) === normalizeProjectRoot(job.projectRoot))
        || activeProject();
      const parallelRun = project?.agentRuns?.find((item) => item.runId === job.runId);
      const targetRun = parallelRun || (project?.agentWorkflow?.runId === job.runId ? project.agentWorkflow : null);
      if (targetRun?.phase === "executing") {
        targetRun.phase = "interrupted";
        targetRun.error = message;
        targetRun.updatedAt = Date.now();
        saveProjects();
      }
    }
    // [EDITCORE-INTEGRAL-B7] ERROR del turno: persiste en el chat de
    // origen; el pintado en feed ajeno queda prohibido igual que en
    // los éxitos.
    rememberMessage("assistant", message, null, [], [], turnTarget);
    if (usesProjectTools && thinking) {
      finalizeThinkingAsAssistant(thinking, message, null, elapsedSeconds, { preserveNarrative: true });
    }
    else if (isTurnFeedVisible(job)) append("assistant", message, null, true, elapsedSeconds);
    notifyVoiceAssistant(message);
    handleProviderFailureForAuto(message, job).catch(() => undefined);
    $("status").textContent = cancelled ? "Cancelado" : "Error";
  } finally {
    if (job.runId) activeAgentThinkingRuns.delete(job.runId);
    job.agentExecuting = false;
    if (job.thinking) {
      settleAgentTurnChrome(job.thinking, { force: true });
    }
    document.querySelectorAll?.(".thinking-msg, .is-thinking-live")?.forEach?.((el) => {
      const elRunId = String(el._runId || el.dataset?.runId || "").trim();
      if (!elRunId || !activeAgentThinkingRuns.has(elRunId)) {
        settleAgentTurnChrome(el, { force: true });
      }
    });
    renderPromptQueue();
    notifyVoiceTurnComplete();
    $("prompt").focus();
  }
}

function workflowImages(outgoingImages, project = activeProject()) {
  if (Array.isArray(outgoingImages) && outgoingImages.length) return outgoingImages;
  return Array.isArray(project && project.agentWorkflow?.images) ? project.agentWorkflow.images : [];
}

function workflowDocuments(outgoingDocuments, project = activeProject()) {
  if (Array.isArray(outgoingDocuments) && outgoingDocuments.length) return outgoingDocuments;
  return Array.isArray(project && project.agentWorkflow?.documents) ? project.agentWorkflow.documents : [];
}


function appendAgentApprovalCard(request = {}) {
  const requestId = String(request.requestId || "");
  if (!requestId || pendingAgentApprovalCards.has(requestId)) return null;
  const liveRun = [...activeAgentThinkingRuns.values()].find((entry) => entry?.thinking) || null;
  if (liveRun?.thinking) {
    showThinkingIndicator(liveRun.thinking);
    setThinkingStatus(liveRun.thinking, "Esperando tu autorización...");
  }
  const item = document.createElement("article");
  item.className = "msg assistant agent-approval-card";
  item.dataset.approvalRequestId = requestId;

  const header = document.createElement("div");
  header.className = "msg-head agent-approval-head";
  header.innerHTML = '<span class="agent-approval-icon" aria-hidden="true"></span><span>Permiso requerido</span>';

  const body = document.createElement("div");
  body.className = "msg-body agent-approval-body";
  const title = document.createElement("p");
  title.className = "agent-approval-title";
  title.textContent = String(request.message || "El agente necesita tu autorización para continuar.");
  const detail = document.createElement("pre");
  detail.className = "agent-approval-detail";
  detail.textContent = String(request.detail || "").trim();
  body.append(title);
  if (detail.textContent) body.appendChild(detail);
  const diffText = String(request.diff || "").trim();
  if (diffText) {
    const diff = document.createElement("pre");
    diff.className = "agent-approval-diff";
    diff.textContent = diffText;
    body.appendChild(diff);
  }

  const actions = document.createElement("div");
  actions.className = "agent-approval-actions";
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "approval-btn approval-btn-cancel";
  cancelBtn.textContent = "Cancelar";
  const approveBtn = document.createElement("button");
  approveBtn.type = "button";
  approveBtn.className = "approval-btn approval-btn-approve";
  approveBtn.textContent = "Autorizar";
  actions.append(cancelBtn, approveBtn);
  body.appendChild(actions);
  item.append(header, body);
  $("feed").appendChild(item);
  scrollFeedToBottom();

  const settle = async (approved) => {
    if (!pendingAgentApprovalCards.has(requestId)) return;
    pendingAgentApprovalCards.delete(requestId);
    cancelBtn.disabled = true;
    approveBtn.disabled = true;
    item.classList.add(approved ? "is-approved" : "is-denied");
    title.textContent = approved
      ? "Autorización concedida. El agente continúa..."
      : "Autorización cancelada. El agente no ejecutará esta acción.";
    actions.remove();
    if (liveRun?.thinking) {
      showThinkingIndicator(liveRun.thinking);
      setThinkingStatus(liveRun.thinking, approved ? "Continuando ejecución..." : "Acción cancelada");
    }
    await window.editcoreAgent.respondApproval({ requestId, approved }).catch(() => false);
    $("status").textContent = approved ? "Acción autorizada" : "Acción cancelada";
  };
  cancelBtn.addEventListener("click", () => settle(false));
  approveBtn.addEventListener("click", () => settle(true));
  pendingAgentApprovalCards.set(requestId, { item, settle });
  $("status").textContent = "Esperando autorizacion en el chat...";
  return item;
}

async function cancelProjectAgentJobs(projectRoot) {
  const root = normalizeProjectRoot(projectRoot || "");
  promptQueue = promptQueue.filter((item) => !(item.isAgent && normalizeProjectRoot(item.projectRoot) === root));
  const targets = [...activePromptRequests.values()].filter((job) =>
    job.isAgent && normalizeProjectRoot(job.projectRoot) === root
  );
  if (!targets.length) {
    renderPromptQueue();
    setRunningControls();
    return;
  }
  const now = Date.now();
  targets.forEach((job) => {
    job.cancelled = true;
    job.cancelRequestedAt = now;
    job.cancelRequestedBy = "authorization";
  });
  await Promise.all(
    targets.map((job) => window.editcoreAgent.cancel({ runId: job.planRunId || job.runId || "" }).catch(() => false))
  );
  renderPromptQueue();
  setRunningControls();
}

function appendUserWithImages(text, images = [], documents = []) {
  state.lastUserPrompt = String(text || "").trim();
  const item = document.createElement("article");
  item.className = "msg user";
  item.dataset.role = "user";

  const header = document.createElement("div");
  header.className = "msg-head";
  header.textContent = "Tú";

  const body = document.createElement("div");
  body.className = "msg-body";
  body.innerHTML = renderMarkdown(text, { fromUser: true });

  item.append(header, body);

  for (const img of images || []) {
    const imgEl = document.createElement("img");
    imgEl.src = img.dataUrl;
    imgEl.alt = img.name;
    imgEl.className = "msg-img";
    imgEl.title = "Haz clic para ampliar la imagen";
    imgEl.addEventListener("click", () => openImageLightbox(img.dataUrl, img.name));
    item.appendChild(imgEl);
  }

  for (const doc of documents || []) {
    const docEl = document.createElement("div");
    docEl.className = "msg-attachment";
    docEl.textContent = `📄 ${doc.name || "documento adjunto"}`;
    item.appendChild(docEl);
  }

  $("feed").appendChild(item);
  // Siempre bajar al último mensaje del usuario (PROCEDE/HAZLO incluido).
  scrollFeedToBottom(true);
  try {
    item.scrollIntoView({ behavior: "smooth", block: "end" });
  } catch { /* ignore */ }
  return item;
}

function appendUserMessageImmediate(text, images = [], documents = []) {
  const visible = ProjectAnalysis.redactCredentials(String(text || "").trim());
  const imgs = Array.isArray(images) ? images : [];
  const docs = Array.isArray(documents) ? documents : [];
  if (!visible && !imgs.length && !docs.length) return null;
  const fallbackLabel = imgs.length ? "Imagen adjunta" : "Documento adjunto";
  const item = appendUserWithImages(visible || fallbackLabel, imgs, docs);
  rememberMessage("user", visible || fallbackLabel, null, imgs, docs);
  return item;
}

// ── Boot ──────────────────────────────────────────────────────────────────────

async function migrateConfig() {
  const config = loadJson("editcore-chat-config", null);
  if (config && (config.model === "editcore-nexus" || config.model === "editcore-nexus-v4" || (String(config.model || "").toLowerCase().includes("nexus") && config.model !== "editcore-nexus-v5"))) {
    config.model = "editcore-nexus-v5";
    config.providerKey = "nexus";
    config.providerProfileId = "nexus:editcore-nexus-v5";
    await saveSecureJson("editcore-chat-config", config);
  }
  const profiles = loadProviderProfiles().filter((profile) => profile.status === "active");
  const providerKey = config.providerKey || providerKeyForEndpoint(config.baseUrl);
  const legacyClaudeModel = /^claude-(?:3-|3\.|3_)/i.test(String(config.model || ""));
  const selectedProfile = profiles.find((profile) => profile.id === config.providerProfileId)
    || profiles.find((profile) => profile.providerKey === providerKey && profile.model === config.model)
    || (legacyClaudeModel
      ? profiles.find((profile) => profile.providerKey === providerKey
        && /^claude-(?:sonnet|opus|haiku)-4(?:[.-]|$)/i.test(profile.model))
      : null);
  if (!selectedProfile) return;
  const provider = loadJson("editcore-providers", {})[selectedProfile.providerKey] || {};
  const baseUrl = selectedProfile.baseUrl || provider.baseUrl || PROVIDERS[selectedProfile.providerKey]?.baseUrl || config.baseUrl || "";
  const migratedConfig = {
    ...config,
    mode: selectedProfile.model.startsWith("claude") ? "claude" : "gpt",
    baseUrl,
    apiKey: selectedProfile.apiKey,
    model: selectedProfile.model,
    providerKey: selectedProfile.providerKey,
    providerProfileId: selectedProfile.id,
  };
  if (JSON.stringify(migratedConfig) !== JSON.stringify(config)) {
    await saveSecureJson("editcore-chat-config", migratedConfig);
  }
}

async function cleanupObsoleteProviders() {
  const REMOVED_PROVIDER_KEYS = new Set(["chatgptpro4all"]);
  const REMOVED_HOST_FRAGMENTS = ["chatgptpro4all.com"];
  const storedProviders = loadJson("editcore-providers", {});
  let providersMapChanged = false;
  for (const key of REMOVED_PROVIDER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(storedProviders, key)) {
      delete storedProviders[key];
      providersMapChanged = true;
    }
  }
  if (providersMapChanged) await saveSecureJson("editcore-providers", storedProviders);

  const primaryHostnames = PRIMARY_PROVIDER_KEYS.map((key) => {
    try { return new URL(PROVIDERS[key].baseUrl).hostname; } catch { return ''; }
  }).filter(Boolean);
  const customProviders = loadCustomProviders();
  const badSubstrings = [...REMOVED_HOST_FRAGMENTS];

  // Solo eliminar custom providers con URL/nombre claramente obsoleto
  const toRemove = customProviders.filter((prov) => {
    const url = String(prov.baseUrl || '').toLowerCase();
    const name = String(prov.name || '').toLowerCase();
    if (badSubstrings.some((bad) => url.includes(bad) || name.includes(bad))) return true;
    try { return primaryHostnames.includes(new URL(url).hostname); } catch { return false; }
  });
  const removedIds = new Set(toRemove.map((p) => p.id));
  const cleaned = customProviders.filter((p) => !removedIds.has(p.id));
  if (cleaned.length !== customProviders.length) await saveCustomProviders(cleaned);

  let profiles = loadProviderProfiles();
  let changed = false;

  profiles = profiles.map((profile) => {
    const key = String(profile.providerKey || '');
    // Solo limpiar providerName de perfiles primarios para evitar grupos duplicados en el modal
    if (profile.providerName && PRIMARY_PROVIDER_KEYS.includes(key)) {
      changed = true;
      const { providerName: _, ...rest } = profile;
      return rest;
    }
    return profile;
  }).filter((profile) => {
    const key = String(profile.providerKey || '');
    const url = String(profile.baseUrl || '').toLowerCase();
    if (REMOVED_PROVIDER_KEYS.has(key) || String(profile.model || "").toLowerCase().startsWith("chatgptpro4all/")) { changed = true; return false; }
    const modelLower = String(profile.model || "").toLowerCase();
    if (modelLower.includes("nexus") || key.includes("nexus")) {
      profile.model = "editcore-nexus-v5";
      profile.id = "nexus:editcore-nexus-v5";
      profile.providerName = "EditCore Nexus v5";
      profile.providerKey = "nexus";
      changed = true;
    }
    // Solo eliminar perfiles con URLs claramente obsoletas
    if (badSubstrings.some((bad) => url.includes(bad))) { changed = true; return false; }
    // Eliminar perfiles de custom providers eliminados arriba
    if (key.startsWith('custom:') && removedIds.has(key.slice(7))) { changed = true; return false; }
    return true;
  });

  if (changed) await saveProviderProfiles(profiles);
}


async function ensureDefaultModelSelectionMode() {
  const config = loadJson("editcore-chat-config", {});
  if (config.modelSelectionMode) {
    // Migrar Auto legacy sin scope → ME AI (primer proveedor).
    if (config.modelSelectionMode === "auto" && !Object.prototype.hasOwnProperty.call(config, "autoProviderScope")) {
      await saveSecureJson("editcore-chat-config", { ...config, remember: true, autoProviderScope: "meai" });
    }
    return;
  }
  if (!verifiedChatModelOptions().length) return;
  await saveSecureJson("editcore-chat-config", {
    ...config,
    remember: true,
    modelSelectionMode: "auto",
    autoProviderScope: "meai",
  });
}

async function boot() {
  performance.mark?.("editcore-boot-start");
  try { ensurePreviewWebviewPartition(state?.projectRoot || ""); } catch { /* ignore */ }
  // Quitar UI legacy Review/Stop/Done + follow-up si quedó en el DOM
  try {
    for (const el of document.querySelectorAll(".agent-followup-input, .agent-footer-stop, .agent-footer-btn")) {
      el.remove();
    }
  } catch { /* ignore */ }
  try {
    document.body.classList.remove("ide-code-mode");
    document.body.classList.add("ide-web-mode");
  } catch { /* ignore */ }

  // Arranque Chat-first: fijar modo ANTES de cualquier trabajo IDE.
  try {
    if (!localStorage.getItem("editcore-app-mode")) localStorage.setItem("editcore-app-mode", "chat");
    document.body.dataset.appMode = localStorage.getItem("editcore-app-mode") === "ide" ? "ide" : "chat";
  } catch {
    document.body.dataset.appMode = "chat";
  }
  const chatFirst = document.body.dataset.appMode === "chat";

  // Preview / paneles / menús de archivos: en Chat no bloquean la 1ª pintura.
  if (!chatFirst) {
    const savedMode = localStorage.getItem(PREVIEW_MODE_STORAGE_KEY);
    const bootMode = savedMode === "code" || savedMode === "mobile" ? savedMode : "web";
    setPreviewMode(bootMode);
    bindFeedScrollGuard();
    initFileListContextMenu();
    loadPanelSizes();
  } else {
    // Defaults mínimos; el resto al entrar al IDE o en idle.
    try { document.querySelector(".viewer")?.setAttribute("data-preview-mode", "web"); } catch { /* ignore */ }
  }

  loadConfig();
  loadMetrics();
  try {
    const raw = JSON.parse(localStorage.getItem("editcore-auto-upstream-usage") || "{}");
    state.autoUpstreamUsage = {
      meai: Math.max(0, Number(raw.meai) || 0),
    };
  } catch {
    state.autoUpstreamUsage = { meai: 0 };
  }
  try {
    const rawModels = JSON.parse(localStorage.getItem("editcore-auto-model-usage") || "{}");
    state.autoModelUsage = rawModels && typeof rawModels === "object" ? rawModels : {};
  } catch {
    state.autoModelUsage = {};
  }

  // FAST PATH + DISK HYDRATION: Cargar desde disco (userData) inmediatamente para evitar pérdida de proyectos
  const storedProjects = loadJson(PROJECTS_STORAGE_KEY, []);
  const storedActiveProjectId = String(localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY) || "").trim();
  let initialProjects = repairPersistedText(storedProjects).map(ensureProjectAgent);

  let diskSession = null;
  try {
    diskSession = window.editcoreSession?.load ? await window.editcoreSession.load() : null;
  } catch {
    diskSession = null;
  }
  const diskProjects = Array.isArray(diskSession?.projects) ? repairPersistedText(diskSession.projects).map(ensureProjectAgent) : [];
  const diskActive = String(diskSession?.activeProjectId || "").trim();

  if (diskProjects.length > 0) {
    if (initialProjects.length === 0) {
      initialProjects = diskProjects;
    } else {
      const mergedMap = new Map();
      for (const dp of diskProjects) {
        const key = dp.projectRoot ? normalizeProjectRoot(dp.projectRoot) : dp.id;
        mergedMap.set(key, dp);
      }
      for (const sp of initialProjects) {
        const key = sp.projectRoot ? normalizeProjectRoot(sp.projectRoot) : sp.id;
        if (!mergedMap.has(key)) {
          mergedMap.set(key, sp);
        } else {
          const dp = mergedMap.get(key);
          const dpChats = Array.isArray(dp.chats) ? dp.chats : [];
          const spChats = Array.isArray(sp.chats) ? sp.chats : [];
          const chatMap = new Map();
          for (const c of dpChats) chatMap.set(c.id, c);
          for (const c of spChats) {
            if (!chatMap.has(c.id)) {
              chatMap.set(c.id, c);
            } else {
              const curC = chatMap.get(c.id);
              const curMsgs = Array.isArray(curC.messages) ? curC.messages : [];
              const newMsgs = Array.isArray(c.messages) ? c.messages : [];
              if (newMsgs.length >= curMsgs.length) {
                chatMap.set(c.id, { ...curC, ...c, messages: newMsgs });
              }
            }
          }
          const mergedChats = Array.from(chatMap.values());
          const keepSp = (Number(sp.updatedAt) || 0) >= (Number(dp.updatedAt) || 0);
          mergedMap.set(key, keepSp ? { ...dp, ...sp, chats: mergedChats } : { ...sp, ...dp, chats: mergedChats });
        }
      }
      initialProjects = Array.from(mergedMap.values());
    }
  }

  state.projects = initialProjects;
  _isSessionHydrated = true;

  // Si no hay proyectos cargados, auto-restaurar desde raíces recientes para no perder proyectos de trabajo
  if (state.projects.length === 0) {
    const recentRoots = loadJson(RECENT_PROJECT_ROOTS_KEY, []);
    const lastRoot = localStorage.getItem("editcore-project-root");
    const rootsToRestore = [];
    if (lastRoot && !rootsToRestore.includes(lastRoot)) rootsToRestore.push(lastRoot);
    if (Array.isArray(recentRoots)) {
      for (const r of recentRoots) {
        if (r && !rootsToRestore.includes(r)) rootsToRestore.push(r);
      }
    }
    for (const root of rootsToRestore) {
      const name = root.split(/[\\/]/).filter(Boolean).pop() || "Proyecto";
      const newProj = ensureProjectAgent({
        id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: name,
        name: name,
        projectRoot: root,
        chats: [{
          id: `chat_${Date.now().toString(36)}_1`,
          title: "Conversación general",
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }],
        activeChatId: `chat_${Date.now().toString(36)}_1`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        lastOpenedAt: Date.now(),
      });
      state.projects.push(newProj);
    }
  }

  // Limpiar proyectos huérfanos vacíos creados por recargas previas si existen proyectos reales.
  if (state.projects.length > 1) {
    state.projects = state.projects.filter((p) => {
      const hasRoot = Boolean(p.projectRoot);
      const hasMsgs = (Array.isArray(p.messages) && p.messages.length > 0) || (Array.isArray(p.chats) && p.chats.some((c) => Array.isArray(c.messages) && c.messages.length > 0));
      const isActive = p.id === storedActiveProjectId || p.id === diskActive;
      return hasRoot || hasMsgs || isActive;
    });
  }

  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(state.projects));
  } catch { /* ignore */ }

  state.activeProjectId = "";
  state.projectRoot = "";

  localStorage.removeItem("editcore-projects-collapsed");
  document.body.classList.remove("projects-collapsed");
  if ($("projectPathLabel")) $("projectPathLabel").textContent = "Sin proyecto";
  updateCloseProjectButton();

  const autoPick = _appParams.get("autoPick") === "1";
  const explicitOpenRoot = _appParams.get("projectRoot") || _appParams.get("openRoot");
  
  let matchedProject = null;
  if (explicitOpenRoot) {
    matchedProject = state.projects.find((p) => normalizeProjectRoot(p.projectRoot) === normalizeProjectRoot(explicitOpenRoot));
  }
  const targetActiveId = storedActiveProjectId || diskActive;
  if (!matchedProject && targetActiveId) {
    matchedProject = state.projects.find((p) => p.id === targetActiveId);
  }
  if (!matchedProject && state.projects.length) {
    matchedProject = state.projects.find((p) => p.projectRoot) || state.projects[0];
  }
  // En modo IDE la app arranca en Inicio; el último proyecto se abre desde ahí.
  const openOnHome = !chatFirst && !autoPick && !explicitOpenRoot;
  if (openOnHome) matchedProject = null;

  if (autoPick) {
    if (!chatFirst) showWelcomeScreen();
    else hideWelcomeScreen();
  } else if (matchedProject) {
    await hydrateProjectChatsFromDisk(matchedProject);
    state.activeProjectId = matchedProject.id;
    state.projectRoot = matchedProject.projectRoot || "";
    ensureProjectChats(matchedProject);
    const curChat = activeChat(matchedProject);
    state.history = [...(curChat?.messages || matchedProject.messages || [])];
    hideWelcomeScreen();
    if ($("projectPathLabel")) $("projectPathLabel").textContent = matchedProject.projectRoot || "Sin proyecto";
    try {
      localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, matchedProject.id);
      if (matchedProject.projectRoot) localStorage.setItem("editcore-project-root", matchedProject.projectRoot);
    } catch { /* ignore */ }
  } else {
    hideWelcomeScreen();
    if (!chatFirst) showWelcomeScreen();
  }

  // Chat-first: no bloquear 1ª pintura con historial/DOM pesado; pintar en idle inmediato.
  if (chatFirst) {
    try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
    const paintSoon = typeof requestIdleCallback === "function"
      ? (fn) => requestIdleCallback(fn, { timeout: 300 })
      : (fn) => setTimeout(fn, 30);
    paintSoon(() => {
      try { renderFeed({ force: true }); } catch { /* ignore */ }
      try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
    });
  } else {
    renderFeed();
    renderProjects();
    renderAttachments();
  }

  const bootPermission = "full"; // [EDITCORE-V492-1] arranque siempre en acceso completo
  applyPermissionMode(bootPermission);
  document.body.dataset.editcoreReady = "1";
  void initAppStatusBar();
  window.__editcorePipeline = {
    update: updateAgentPipelineUi,
    getState: () => ({ ...agentPipelineState }),
  };
  updateSendButtonState();
  performance.mark?.("editcore-interactive");

  if (!window.__editcoreSessionFlushBound) {
    window.__editcoreSessionFlushBound = true;
    const flush = () => flushSessionSyncNow();
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    window.editcoreSession?.onPleaseFlush?.(flush);
  }

  // SLOW PATH: tareas en background
  const idle = typeof requestIdleCallback === "function"
    ? (fn, ms) => requestIdleCallback(() => { void fn(); }, { timeout: ms })
    : (fn, ms) => setTimeout(() => { void fn(); }, Math.min(ms, 80));
  const deferMs = chatFirst ? 2000 : 900;
  const startBg = () => idle(() => bootBackground({
    autoPick,
    explicitOpenRoot,
    storedProjects,
    storedActiveProjectId,
    bootPermission,
    chatFirst,
    openOnHome,
  }), deferMs);
  if (chatFirst) setTimeout(startBg, 400);
  else startBg();

  // Inline Edit / Monaco: solo preparar cuando el usuario entra al IDE.
  const bootIdeChrome = () => {
    if (window.__editcoreIdeChromeBooted) return;
    window.__editcoreIdeChromeBooted = true;
    try {
      const savedMode = localStorage.getItem(PREVIEW_MODE_STORAGE_KEY);
      const bootMode = savedMode === "code" || savedMode === "mobile" ? savedMode : "web";
      setPreviewMode(bootMode);
    } catch { /* ignore */ }
    try { bindFeedScrollGuard(); } catch { /* ignore */ }
    try { initFileListContextMenu(); } catch { /* ignore */ }
    try { loadPanelSizes(); } catch { /* ignore */ }
    try {
      if (window.EditCoreEditor?.ensureEditor) {
        const origEnsure = window.EditCoreEditor.ensureEditor.bind(window.EditCoreEditor);
        window.EditCoreEditor.ensureEditor = async (...args) => {
          const ed = await origEnsure(...args);
          window.__monacoEditor = ed;
          window.EditCoreEditor._editor = ed;
          if (!window.EditCoreEditor.getMonacoEditor) {
            window.EditCoreEditor.getMonacoEditor = () => window.__monacoEditor || window.EditCoreEditor._editor || null;
          }
          try { window.EditCoreInlineEdit?.bindMonacoShortcut?.(ed, window.monaco); } catch { /* ignore */ }
          try { window.EditCoreVisualPreviewInspector?.bindMonacoInspectorShortcut?.(ed, window.monaco); } catch { /* ignore */ }
          return ed;
        };
      }
    } catch { /* ignore */ }
  };

  if (!chatFirst) {
    bootIdeChrome();
  } else {
    window.addEventListener("editcore:app-mode", (ev) => {
      if (ev?.detail?.mode !== "ide") return;
      bootIdeChrome();
      // Primera entrada al IDE: pintar feed/proyectos y arrancar preview si hay proyecto.
      if (!window.__editcoreIdeFeedPainted) {
        window.__editcoreIdeFeedPainted = true;
        idle(() => {
          try { renderFeed({ force: true }); } catch { /* ignore */ }
          try { renderProjects(); } catch { /* ignore */ }
          try { renderAttachments(); } catch { /* ignore */ }
          const activeId = state.activeProjectId;
          if (activeId) {
            selectProject(activeId, { render: true, preview: true, force: false }).catch(() => undefined);
          }
        }, 400);
      } else if (state.activeProjectId && !String($("previewUrl")?.value || "").trim()) {
        // Reentrada al IDE sin URL de preview: arrancar servidor.
        selectProject(state.activeProjectId, { render: false, preview: true }).catch(() => undefined);
      }
    });
  }
}

async function bootBackground({
  autoPick = false,
  explicitOpenRoot = "",
  storedProjects = [],
  storedActiveProjectId = "",
  bootPermission = "full", // [EDITCORE-V492-1]
  chatFirst = false,
  openOnHome = false,
} = {}) {
  try {
    await initializeSecureState();
    if (loadJson("editcore-rtk", {}).enabled !== true) {
      saveSecureJson("editcore-rtk", { enabled: true }).catch(() => undefined);
    }
    cleanupObsoleteProviders().catch(() => undefined);
    migrateLegacyProviderProfiles().catch(() => undefined);
    migrateConfig().catch(() => undefined);
    loadConfig();
    refreshCacheStats().catch(() => undefined);

    let diskSession = null;
    try {
      diskSession = window.editcoreSession?.load ? await window.editcoreSession.load() : null;
    } catch {
      diskSession = null;
    }
    const diskProjects = Array.isArray(diskSession?.projects) ? diskSession.projects : [];
    const diskActive = String(diskSession?.activeProjectId || "").trim();

    if (diskProjects.length > 0) {
      if (storedProjects.length === 0 && state.projects.length === 0) {
        state.projects = repairPersistedText(diskProjects).map(ensureProjectAgent);
        renderProjects();
        try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
      } else {
        const currentProjectRoots = new Set(state.projects.map((p) => p.projectRoot ? normalizeProjectRoot(p.projectRoot) : p.id));
        let changed = false;
        for (const dp of repairPersistedText(diskProjects).map(ensureProjectAgent)) {
          const key = dp.projectRoot ? normalizeProjectRoot(dp.projectRoot) : dp.id;
          if (currentProjectRoots.has(key)) {
            const existing = state.projects.find((p) => (p.projectRoot ? normalizeProjectRoot(p.projectRoot) : p.id) === key);
            if (existing) {
              const existingChats = Array.isArray(existing.chats) ? existing.chats : [];
              const diskChats = Array.isArray(dp.chats) ? dp.chats : [];
              const chatMap = new Map();
              for (const c of existingChats) chatMap.set(c.id, c);
              for (const dc of diskChats) {
                if (!chatMap.has(dc.id)) {
                  chatMap.set(dc.id, dc);
                  changed = true;
                } else {
                  const curC = chatMap.get(dc.id);
                  const curMsgs = Array.isArray(curC.messages) ? curC.messages : [];
                  const diskMsgs = Array.isArray(dc.messages) ? dc.messages : [];
                  if (diskMsgs.length > curMsgs.length) {
                    chatMap.set(dc.id, { ...curC, ...dc, messages: diskMsgs });
                    changed = true;
                  }
                }
              }
              existing.chats = Array.from(chatMap.values());
            }
          }
        }
        if (changed) {
          saveProjects();
          renderProjects();
          try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
        }
      }
    }
    const sourceActiveId = state.activeProjectId || diskActive || storedActiveProjectId;

    // Solo hidratar chats del proyecto activo (el resto al abrirlo).
    const activeNow = openOnHome ? null : (
      state.projects.find((project) => project.id === (state.activeProjectId || sourceActiveId) && project.projectRoot)
      || state.projects.find((project) => project.id === sourceActiveId && project.projectRoot)
      || state.projects.find((project) => project.id === sourceActiveId)
      || (state.projects.length ? state.projects[0] : null));
    if (activeNow) {
      await hydrateProjectChatsFromDisk(activeNow);
      ensureProjectChats(activeNow);
      state.activeProjectId = activeNow.id;
      state.projectRoot = activeNow.projectRoot || "";
      const curChat = activeChat(activeNow);
      state.history = [...(curChat?.messages || activeNow.messages || [])];
      try { renderFeed({ force: true }); } catch { /* ignore */ }
      try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
    }

    refreshProjectCatalog().then(() => {
      try { window.EditCoreChatHome?.refresh?.(); } catch { /* ignore */ }
    }).catch(() => undefined);

    if (autoPick) {
      pickProject().catch(() => undefined);
    } else if (explicitOpenRoot) {
      const matched = state.projects.find((p) => normalizeProjectRoot(p.projectRoot) === normalizeProjectRoot(explicitOpenRoot));
      if (matched) selectProject(matched.id, { render: true }).catch(() => undefined);
    } else if (activeNow && (!state.activeProjectId || state.activeProjectId === activeNow.id)) {
      selectProject(activeNow.id, { render: !chatFirst, preview: !chatFirst }).catch(() => undefined);
    }

    // Tareas durables: no bloquean UI.
    if (window.editcoreTasks) {
      window.editcoreTasks.list().then(async (durableTasks) => {
        const visible = (durableTasks || []).filter((task) => [
          "READY", "WAITING", "AWAITING_AUTHORIZATION", "PLAN_READY", "APPROVED",
          "PAUSED", "RECOVERABLE", "RECOVERING",
        ].includes(task.status));
        for (const durableTask of visible.slice(0, 8)) {
          const recovered = ["READY", "RECOVERABLE", "AWAITING_AUTHORIZATION", "PLAN_READY"].includes(durableTask.status)
            ? await window.editcoreTasks.describeWorkflow(durableTask.taskId).catch(() => null)
            : null;
          const project = state.projects.find((item) => item.id === durableTask.projectId)
            || state.projects.find((item) => normalizeProjectRoot(item.projectRoot) === normalizeProjectRoot(durableTask.projectRoot));
          if (!project || project.agentWorkflow?.phase === "executing") continue;
          const awaitingAuthorization = durableTask.status === "AWAITING_AUTHORIZATION"
            || durableTask.status === "PLAN_READY"
            || recovered?.awaitingAuthorization === true
            || (durableTask.status === "READY" && (recovered?.nextAction || durableTask.nextAction)?.type === "AUTHORIZE");
          project.durableWorkflow = recovered || {
            taskId: durableTask.taskId,
            state: durableTask.status,
            goal: durableTask.goal,
            planId: durableTask.planId || "",
            planContent: recovered?.planContent || "",
            awaitingAuthorization,
          };
          project.agentWorkflow = {
            ...(project.agentWorkflow || {}), taskId: durableTask.taskId,
            planId: durableTask.planId || recovered?.planId || project.agentWorkflow?.planId || "",
            task: recovered?.goal || durableTask.goal || project.agentWorkflow?.task || "Tarea persistente",
            plan: recovered?.planContent || project.agentWorkflow?.plan || "",
            phase: awaitingAuthorization ? "awaiting_authorization" : "interrupted", runId: "", updatedAt: Date.now(),
            error: awaitingAuthorization ? "" : durableTask.recoveryReason || (durableTask.status === "READY" ? "Tarea pendiente de ejecucion." : "Tarea persistente disponible para continuar."),
            durableStatus: durableTask.status, currentStage: recovered?.currentStage || durableTask.currentStage,
            currentStepId: recovered?.currentStepId || durableTask.currentStepId, nextAction: recovered?.nextAction || durableTask.nextAction,
            lastCheckpointId: recovered?.lastCheckpoint?.checkpointId || durableTask.lastCheckpointId || "",
          };
        }
        renderProjects();
      }).catch(() => undefined);
    }

    ensureDefaultModelSelectionMode().catch(() => undefined);
    try { syncChatModelFromConfig(); } catch { /* ignore */ }
    // Capacidades de modelos / conexiones: en Chat diferir hasta idle o IDE.
    if (chatFirst) {
      const later = typeof requestIdleCallback === "function"
        ? (fn) => requestIdleCallback(() => { void fn(); }, { timeout: 1000 })
        : (fn) => setTimeout(() => { void fn(); }, 300);
      later(() => {
        refreshModelCapabilities(false).catch(() => undefined);
        syncChatModelFromConfig();
        renderConnectionStatus(false).catch(() => undefined);
      });
    } else {
      refreshModelCapabilities(false).catch(() => undefined);
      syncChatModelFromConfig();
      renderConnectionStatus(false).catch(() => undefined);
      if (!isWelcomeScreenVisible()) renderProjectFiles().catch(() => undefined);
    }
    window.editcoreAgent.setPermission(bootPermission).then((mode) => {
      applyPermissionMode(mode);
    }).catch((error) => {
      // [EDITCORE-INTEGRAL-B5] El fallo del setPermission de arranque ya
      // NO se traga en silencio: se aplica el modo local como efectivo
      // (la UI muestra lo que cree aplicar) y la barra de estado avisa
      // de que la sincronización con main falló, para que una
      // divergencia UI↔kernel nunca sea invisible.
      applyPermissionMode(bootPermission);
      $("status").textContent = `No se pudo sincronizar el permiso de arranque (${error?.message || error}); modo efectivo en esta ventana: ${bootPermission}`;
    });
    syncProjectsToMaintenanceScheduler();
    window.editcoreProject?.onMaintenanceCompleted?.((result) => {
      if (!result || result.ok) return;
      $("status").textContent = `Mantenimiento: ${result.unhealthy} alerta(s)`;
    });
    if (diskProjects.length || state.projects.length) {
      try {
        localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(state.projects));
        if (WINDOW_ID === "main" && sourceActiveId) {
          localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, sourceActiveId);
        }
      } catch { /* ignore */ }
    }
    performance.mark?.("editcore-boot-background-done");
  } catch (error) {
    console.warn("[bootBackground]", error?.message || error);
  }
}

// ── Fetch models ──────────────────────────────────────────────────────────────

async function fetchModels() {
  const apiKey = $("apiKey").value.trim();
  const baseUrl = $("baseUrl").value.trim() || "https://api.meai.cloud/v1";
  const btn = $("fetchModelsBtn");
  const dot = $("apiStatusDot");

  function setDot(state, title) {
    if (!dot) return;
    dot.className = `api-dot${state ? " " + state : ""}`;
    dot.title = title || "Estado API";
  }

  if (!apiKey) {
    setDot("", "Sin API key");
    btn.textContent = "↓ Ver modelos";
    return;
  }

  btn.textContent = "Verificando…";
  btn.disabled = true;
  setDot("checking", "Verificando…");

  try {
    if (typeof window.editcoreModels?.list !== "function") {
      throw new Error("bridge");
    }
    const models = await window.editcoreModels.list({ apiKey, baseUrl, providerKey: providerKeyForEndpoint(baseUrl) });
    const sel = $("model");
    const current = sel.value;
    sel.replaceChildren();
    for (const m of models) {
      const opt = document.createElement("option");
      opt.value = m; opt.textContent = m;
      sel.appendChild(opt);
    }
    sel.value = models.includes(current) ? current : (models[0] || "");
    setChatModelOptions(models, sel.value);
    setDot("active", `API activa · ${models.length} modelos`);
    btn.textContent = "↓ Ver modelos";
  } catch {
    setDot("inactive", "API no responde o clave inválida");
    btn.textContent = "↓ Ver modelos";
  } finally {
    btn.disabled = false;
  }
}

// ── Fallback providers ────────────────────────────────────────────────────────

function loadFallbackProviders() {
  return loadJson("editcore-fallback-providers", []);
}

function saveFallbackProviders(list) {
  saveSecureJson("editcore-fallback-providers", list);
}

function renderFallbackProviders() {
  const container = $("fallbackProviders");
  if (!container) return;
  const list = loadFallbackProviders();
  container.replaceChildren();
  if (!list.length) return;
  const label = document.createElement("div");
  label.style.cssText = "font-size:11px;font-weight:800;color:#6c7a89;text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px;margin-top:4px;";
  label.textContent = "Proveedores de respaldo";
  container.appendChild(label);
  list.forEach((prov, i) => {
    const row = document.createElement("div");
    row.style.cssText = "display:grid;grid-template-columns:1fr 1fr 1fr 28px;gap:6px;align-items:center;margin-bottom:7px;";
    const nameEl = document.createElement("input");
    nameEl.value = prov.name || "";
    nameEl.placeholder = "Nombre";
    nameEl.style.cssText = "height:30px;padding:0 8px;font-size:12px;border:1px solid #cbd3dc;border-radius:6px;background:#fff;color:#17202a;width:100%;";
    nameEl.oninput = () => { list[i].name = nameEl.value.trim(); saveFallbackProviders(list); };

    const urlEl = document.createElement("input");
    urlEl.value = prov.baseUrl || "";
    urlEl.placeholder = "https://api.../v1";
    urlEl.style.cssText = nameEl.style.cssText;
    urlEl.oninput = () => { list[i].baseUrl = urlEl.value.trim(); saveFallbackProviders(list); };

    const keyEl = document.createElement("input");
    keyEl.type = "password";
    keyEl.value = prov.apiKey || "";
    keyEl.placeholder = "API Key";
    keyEl.style.cssText = nameEl.style.cssText;
    keyEl.onchange = () => { list[i].apiKey = keyEl.value.trim(); saveFallbackProviders(list); };

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = "×";
    delBtn.title = "Eliminar";
    delBtn.style.cssText = "height:30px;width:28px;border:1px solid #e0e5ea;border-radius:6px;background:transparent;color:#9aacba;font-size:16px;cursor:pointer;padding:0;";
    delBtn.onclick = () => { list.splice(i, 1); saveFallbackProviders(list); renderFallbackProviders(); };

    row.append(nameEl, urlEl, keyEl, delBtn);
    container.appendChild(row);
  });
  const hint = document.createElement("div");
  hint.style.cssText = "font-size:10px;color:#9aacba;margin-top:2px;";
  hint.textContent = "Nombre · Endpoint · API Key";
  container.appendChild(hint);
}

function addFallbackProvider() {
  const list = loadFallbackProviders();
  list.push({ name: "", baseUrl: "https://api.meai.cloud/v1", apiKey: "" });
  saveFallbackProviders(list);
  renderFallbackProviders();
}

function wireComposerControls() {
  renderPermissionButton(state.permissionMode || "full");
  $("runMode")?.addEventListener("change", () => {
    const isAgent = $("runMode")?.value === "agent";
    $("status").textContent = isAgent ? `Modo Agente activo [Permisos: ${state.permissionMode || "full"}]` : "Modo Chat activo (conversación)";
    updateSendButtonState();
  });

  $("permissionsBtn")?.addEventListener("click", (event) => {
    event.stopPropagation();
    setPermissionMenuOpen($("permissionMenu")?.classList.contains("hidden"));
  });

  $("permissionMenu")?.querySelectorAll("[data-permission]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      const selected = btn.dataset.permission;
      setPermissionMenuOpen(false);
      try {
        const mode = await window.editcoreAgent.setPermission(selected);
        applyPermissionMode(mode);
      } catch (error) {
        applyPermissionMode(selected);
        $("status").textContent = error?.message || `Permiso actualizado a ${selected}`;
      }
      const project = activeProject();
      if (project) { project.permissionMode = state.permissionMode; project.updatedAt = Date.now(); saveProjects(); }
      const labels = { readonly: "Solo lectura", step: "Permisos", full: "Acceso completo" };
      const hints = {
        readonly: "Solo lectura del proyecto abierto",
        step: "Escritura con confirmacion en el proyecto abierto",
        full: "Acceso completo autorizado (edicion y ejecucion directa)",
      };
      $("status").textContent = `Permisos: ${labels[state.permissionMode] || state.permissionMode} · ${hints[state.permissionMode] || ""}`;
    });
  });

  $("chatForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    triggerChatSend();
  });
  $("sendBtn")?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if ($("sendBtn")?.dataset?.mode === "stop") {
      void cancelActiveResponse();
      return;
    }
    triggerChatSend();
  });

  let _editcoreSpeechRecognizer = null;
  let _isVoiceRecording = false;
  let _dictationWindowsUnsub = null;
  let _dictationMode = ""; // "webkit" | "windows" | "media"
  let _dictationMediaRecorder = null;
  let _dictationMediaStream = null;
  let _dictationMediaChunks = [];

  function getActiveDictationTargets() {
    const home = $("chatHomePrompt");
    const ide = $("prompt");
    const chatMode = document.body.dataset.appMode === "chat";
    const primary = chatMode ? (home || ide) : (ide || home);
    const secondary = chatMode ? (ide && ide !== primary ? ide : null) : (home && home !== primary ? home : null);
    return { primary, secondary, home, ide, chatMode };
  }

  function writeDictationToPrompts(text) {
    const value = String(text || "");
    const { primary, secondary } = getActiveDictationTargets();
    const apply = (el) => {
      if (!el) return;
      el.value = value;
      try { el.focus({ preventScroll: true }); } catch { try { el.focus(); } catch { /* ignore */ } }
      try {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      } catch { /* ignore */ }
      try { el.dispatchEvent(new Event("input", { bubbles: true })); } catch { /* ignore */ }
      try { el.dispatchEvent(new Event("change", { bubbles: true })); } catch { /* ignore */ }
    };
    apply(primary);
    apply(secondary);
    try { updateSendButtonState?.(); } catch { /* ignore */ }
  }

  function setDictationUiActive(active) {
    $("voiceBtn")?.classList.toggle("active", Boolean(active));
    $("voiceBtn")?.setAttribute("aria-pressed", active ? "true" : "false");
    $("chatHomeMicBtn")?.classList.toggle("is-listening", Boolean(active));
    $("chatHomeMicBtn")?.setAttribute("aria-pressed", active ? "true" : "false");
  }

  async function stopWindowsDictationBridge() {
    try { _dictationWindowsUnsub?.(); } catch { /* ignore */ }
    _dictationWindowsUnsub = null;
    try { await window.editcoreApp?.windowsSttStop?.(); } catch { /* ignore */ }
  }

  async function stopLiveVoiceDictation({ silent = false } = {}) {
    if (_dictationMode === "webkit" && _editcoreSpeechRecognizer) {
      try { _editcoreSpeechRecognizer.stop(); } catch { /* ignore */ }
      _editcoreSpeechRecognizer = null;
    }
    if (_dictationMode === "media" && _dictationMediaRecorder) {
      try {
        if (_dictationMediaRecorder.state !== "inactive") _dictationMediaRecorder.stop();
      } catch { /* ignore */ }
      _dictationMediaRecorder = null;
      try { _dictationMediaStream?.getTracks?.().forEach((t) => t.stop()); } catch { /* ignore */ }
      _dictationMediaStream = null;
    }
    if (_dictationMode === "windows" || _dictationWindowsUnsub) {
      await stopWindowsDictationBridge();
    }
    _dictationMode = "";
    _isVoiceRecording = false;
    setDictationUiActive(false);
    if (!silent) toast("Dictado finalizado");
  }

  async function startWindowsDictationFallback(initialPrompt = "") {
    if (typeof window.editcoreApp?.windowsSttStart !== "function") {
      return { ok: false, error: "Windows STT no disponible" };
    }
    let base = String(initialPrompt || "");
    if (base && !base.endsWith(" ")) base += " ";
    let committed = "";
    try { _dictationWindowsUnsub?.(); } catch { /* ignore */ }
    _dictationWindowsUnsub = window.editcoreApp.onWindowsSttText?.((text) => {
      const chunk = String(text || "").trim();
      if (!chunk) return;
      committed = committed ? `${committed} ${chunk}` : chunk;
      writeDictationToPrompts(`${base}${committed}`.trimStart());
    }) || null;
    const result = await window.editcoreApp.windowsSttStart();
    if (!result?.ok) {
      await stopWindowsDictationBridge();
      return result || { ok: false, error: "Windows STT no inició" };
    }
    _dictationMode = "windows";
    _isVoiceRecording = true;
    setDictationUiActive(true);
    try { getActiveDictationTargets().primary?.focus?.(); } catch { /* ignore */ }
    toast("Escuchando… habla ahora (Windows)");
    return { ok: true };
  }

  async function startMediaRecorderDictation(initialPrompt = "") {
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return { ok: false, error: "MediaRecorder no disponible" };
    }
    if (typeof window.editcoreApp?.transcribeAudio !== "function") {
      return { ok: false, error: "Bridge de transcripción ausente" };
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      return { ok: false, error: err?.message || "Sin permiso de micrófono" };
    }
    _dictationMediaStream = stream;
    _dictationMediaChunks = [];
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : (MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "");
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    _dictationMediaRecorder = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) _dictationMediaChunks.push(ev.data);
    };

    // VAD: Detección inteligente de silencio para enviar automáticamente
    let audioCtx = null;
    let silenceTimer = null;
    let hasSpoken = false;
    let vadInterval = null;

    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        vadInterval = setInterval(() => {
          if (!_isVoiceRecording || recorder.state !== "recording") {
            clearInterval(vadInterval);
            return;
          }
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < bufferLength; i++) sum += dataArray[i];
          const average = sum / bufferLength;

          if (average > 12) {
            hasSpoken = true;
            if (silenceTimer) {
              clearTimeout(silenceTimer);
              silenceTimer = null;
            }
          } else if (hasSpoken && !silenceTimer) {
            silenceTimer = setTimeout(() => {
              if (_isVoiceRecording && recorder.state === "recording") {
                try { recorder.stop(); } catch { /* ignore */ }
              }
            }, 1800);
          }
        }, 100);
      }
    } catch (_) { /* Fallback a control manual */ }

    recorder.onstop = () => {
      clearInterval(vadInterval);
      if (silenceTimer) clearTimeout(silenceTimer);
      try { audioCtx?.close?.(); } catch { /* ignore */ }

      void (async () => {
        try {
          const blob = new Blob(_dictationMediaChunks, { type: recorder.mimeType || "audio/webm" });
          _dictationMediaChunks = [];
          if (!blob.size) {
            toast("No se capturó audio. Intenta de nuevo.");
            return;
          }
          toast("⏳ Transcribiendo voz…");
          const buffer = await blob.arrayBuffer();
          const result = await window.editcoreApp.transcribeAudio(buffer, blob.type || "audio/webm");
          const text = String(result?.text || result?.transcript || "").trim();
          if (!text) {
            toast(result?.error || "No se pudo transcribir el audio.");
            return;
          }
          const base = String(initialPrompt || "");
          const next = base && !base.endsWith(" ") ? `${base} ${text}` : `${base}${text}`;
          writeDictationToPrompts(next.trimStart());
          toast("✅ Dictado añadido al chat");
        } catch (err) {
          toast(err?.message || "Error al transcribir");
        } finally {
          try { stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
          if (_dictationMediaStream === stream) _dictationMediaStream = null;
          _dictationMediaRecorder = null;
          if (_dictationMode === "media") {
            _dictationMode = "";
            _isVoiceRecording = false;
            setDictationUiActive(false);
          }
        }
      })();
    };
    recorder.start(250);
    _dictationMode = "media";
    _isVoiceRecording = true;
    setDictationUiActive(true);
    toast("🎤 Escuchando… habla ahora (se transcribirá al pausar o volver a pulsar)");
    return { ok: true };
  }

  async function _toggleLiveVoiceDictation() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const { primary } = getActiveDictationTargets();

    if (!primary) {
      toast("No hay campo de chat para dictar.");
      return;
    }

    if (_isVoiceRecording) {
      // Media: stop dispara transcripción; Windows/Webkit: cortar escucha.
      if (_dictationMode === "media" && _dictationMediaRecorder) {
        try { _dictationMediaRecorder.stop(); } catch { /* ignore */ }
        return;
      }
      await stopLiveVoiceDictation();
      return;
    }

    const initialPrompt = String(primary.value || "");
    try { primary.focus({ preventScroll: true }); } catch { try { primary.focus(); } catch { /* ignore */ } }

    // En Electron, Web Speech suele “activar” y no devolver texto (error network).
    // Preferir Windows STT nativo; luego MediaRecorder+Whisper; Web Speech al final.
    if (typeof window.editcoreApp?.windowsSttStart === "function") {
      const win = await startWindowsDictationFallback(initialPrompt);
      if (win?.ok) return;
      console.warn("[Dictation] Windows STT falló:", win?.error);
    }

    const media = await startMediaRecorderDictation(initialPrompt);
    if (media?.ok) return;

    if (SpeechRecognition) {
      try {
        _editcoreSpeechRecognizer = new SpeechRecognition();
        _editcoreSpeechRecognizer.lang = "es-MX";
        _editcoreSpeechRecognizer.continuous = true;
        _editcoreSpeechRecognizer.interimResults = true;
        const initialWithSpace = initialPrompt && !initialPrompt.endsWith(" ")
          ? `${initialPrompt} `
          : initialPrompt;

        _editcoreSpeechRecognizer.onstart = () => {
          _dictationMode = "webkit";
          _isVoiceRecording = true;
          setDictationUiActive(true);
          toast("Escuchando… habla ahora");
        };

        _editcoreSpeechRecognizer.onresult = (event) => {
          let finalStr = "";
          let interimStr = "";
          for (let i = 0; i < event.results.length; i++) {
            const item = event.results[i];
            if (item.isFinal) finalStr += `${item[0].transcript} `;
            else interimStr += item[0].transcript;
          }
          writeDictationToPrompts((initialWithSpace + finalStr + interimStr).trimStart());
        };

        _editcoreSpeechRecognizer.onerror = (event) => {
          const err = String(event?.error || "");
          console.warn("[Dictation] webkit error:", err);
          _isVoiceRecording = false;
          setDictationUiActive(false);
          _dictationMode = "";
          if (err === "not-allowed") toast("Permiso de micrófono denegado.");
          else if (err === "no-speech") toast("No se escuchó voz.");
          else toast(err ? `Dictado: ${err}` : "Dictado falló");
        };

        _editcoreSpeechRecognizer.onend = () => {
          if (_dictationMode === "webkit") {
            _isVoiceRecording = false;
            setDictationUiActive(false);
            _dictationMode = "";
          }
        };

        _editcoreSpeechRecognizer.start();
        return;
      } catch (err) {
        console.warn("[Dictation] webkit start failed", err?.message || err);
      }
    }

    toast(media?.error || "Dictado no disponible. Prueba Win + H o revisa el micrófono.");
  }

  window.EditCoreDictation = {
    toggle: () => { void _toggleLiveVoiceDictation(); },
    isActive: () => _isVoiceRecording === true,
    write: (text) => writeDictationToPrompts(text),
  };

  $("voiceBtn")?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (typeof window.EditCoreVoiceMode?.toggle === "function") {
      window.EditCoreVoiceMode.toggle();
    } else {
      void _toggleLiveVoiceDictation();
    }
  });
  // chatHomeMicBtn → chat-home.js → EditCoreDictation.toggle (sin doble toggle).
  $("stopBtn")?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void cancelActiveResponse();
  });

  $("chatModelSelect")?.addEventListener("change", async (event) => {
    const option = event.target.selectedOptions[0];
    if (option?.dataset?.configure === "1") {
      syncChatModelFromConfig();
      openProviders();
      return;
    }
    if (AutoModel.isAutoModelSelection(option)) {
      const config = loadJson("editcore-chat-config", {});
      const autoProviderScope = AutoModel.parseAutoSelectionScope(option);
      await saveSecureJson("editcore-chat-config", {
        ...config,
        remember: true,
        modelSelectionMode: "auto",
        autoProviderScope,
      });
      state.modelSelectionAuto = true;
      state.lastAutoResolvedModel = "";
      // Al activar Auto, anclar ya un modelo con tools del proveedor (evita chat solo-lectura).
      const bootProfile = resolveActiveChatProfile({
        isAgent: true,
        usesProjectTools: true,
        requireAgentTools: true,
        autoProviderScope,
        planAuthorizedExecution: true,
      });
      if (bootProfile) {
        await syncAutoResolvedProvider(bootProfile, { keepPickerOpen: true });
      } else {
        updateModelPickerLabel();
        updateStatus();
        $("status").textContent = AutoModel.isScopedAutoProvider(autoProviderScope)
          ? `Auto · ${AutoModel.AUTO_SCOPE_LABELS[autoProviderScope] || autoProviderScope}: sin modelos verificados con tools`
          : "Auto: sin modelos verificados con tools";
      }
      updateModelPickerLabel();
      updateStatus();
      return;
    }
    const model = option?.dataset.model?.trim() || "";
    if (!model) {
      openProviders();
      return;
    }
    const config = loadJson("editcore-chat-config", {});
    const providerKey = option.dataset.providerKey || config.providerKey || providerKeyForEndpoint(config.baseUrl);
    const profileId = option.dataset.profileId || "";
    const providerData = loadJson("editcore-providers", {})[providerKey] || {};
    const profile = loadProviderProfiles().find((item) => item.id === profileId && item.status === "active")
      || verifiedProfileForModel(providerKey, model);
    const baseUrl = profile?.baseUrl || providerData.baseUrl || config.baseUrl || PROVIDERS[providerKey]?.baseUrl || "";
    const apiKey = profile?.apiKey || providerData.apiKey || config.apiKey || "";
    await activateProvider({ baseUrl, apiKey, model, providerKey, profileId: profile?.id || "" });
    updateModelPickerLabel();
    updateStatus();
  });

  $("modelPickerBtn")?.addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = $("modelPickerMenu");
    setModelPickerOpen(menu?.classList.contains("hidden"));
  });

  $("attachBtn")?.addEventListener("click", () => $("fileInput")?.click());
  $("fileInput")?.addEventListener("change", (e) => {
    addFiles(e.target.files || []).catch((err) => { $("status").textContent = err?.message || String(err); });
    e.target.value = "";
  });

  const handlePasteAttach = (e) => {
    const files = collectClipboardFiles(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files).catch((err) => { $("status").textContent = err?.message || String(err); });
  };
  $("prompt")?.addEventListener("paste", handlePasteAttach);
  $("chatHomePrompt")?.addEventListener("paste", handlePasteAttach);

  const setupAttachDropTarget = (el) => {
    if (!el) return;
    el.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add("drag-over");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drag-over"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove("drag-over");
      const files = [...(e.dataTransfer?.files || [])].filter(isAttachableFile);
      if (files.length) {
        addFiles(files).catch((err) => { $("status").textContent = err?.message || String(err); });
      }
    });
  };
  setupAttachDropTarget($("chatForm"));
  setupAttachDropTarget($("prompt"));
  setupAttachDropTarget($("feed"));
  setupAttachDropTarget($("chatHomeComposer"));
  setupAttachDropTarget($("chatHomePrompt"));
  setupAttachDropTarget($("chatHomeStage"));
  setupAttachDropTarget($("chatHomeFeedHost"));

  window.EditCoreAttachments = {
    openPicker: () => $("fileInput")?.click(),
    addFiles: (files) => addFiles(files),
    clear: () => { state.attachments = []; renderAttachments(); },
    list: () => (state.attachments || []).slice(),
  };

  $("prompt")?.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const field = $("prompt");
      const value = field?.value || "";
      const accept = field?.dataset?.ghostAccept || "";
      if (accept) {
        e.preventDefault();
        field.value = accept.includes("\n") || accept.length > value.length
          ? accept
          : value.replace(/(@?[\w./-]*)$/, accept);
        field.dataset.ghostAccept = "";
        const ghost = $("promptGhost");
        if (ghost) ghost.innerHTML = "";
        updateSendButtonState();
        $("status").textContent = "Tab: predicción aplicada";
        return;
      }
      if (/@?[\w./-]{2,}$/.test(value) && window.editcoreAgent?.tabPredict) {
        e.preventDefault();
        window.editcoreAgent.tabPredict({
          projectRoot: state.projectRoot || "",
          prompt: value,
          history: state.history || [],
        }).then((out) => {
          const pick = out?.accept || out?.candidates?.[0]?.text;
          if (!pick || !field) return;
          field.value = pick.includes("\n") || pick.length > value.length
            ? pick
            : value.replace(/(@?[\w./-]*)$/, pick);
          updateSendButtonState();
          $("status").textContent = `Tab: ${String(pick).slice(0, 80)} (${out?.latencyMs || 0}ms)`;
        }).catch(() => undefined);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      triggerChatSend();
    }
  });

  let ghostTimer = null;
  const refreshGhost = () => {
    const field = $("prompt");
    const ghost = $("promptGhost");
    if (!field || !ghost || !window.editcoreAgent?.tabPredict) return;
    const value = field.value || "";
    if (value.length < 2) {
      ghost.innerHTML = "";
      field.dataset.ghostAccept = "";
      return;
    }
    // No fantasmas en frases naturales ("hola por…") — solo rutas/símbolos.
    if (/\s/.test(value.trim()) && !/[@/\\.]/.test(value.slice(-24))) {
      ghost.innerHTML = "";
      field.dataset.ghostAccept = "";
      return;
    }
    window.editcoreAgent.tabPredict({
      projectRoot: state.projectRoot || "",
      prompt: value,
      history: state.history || [],
    }).then((out) => {
      if ((field.value || "") !== value) return; // obsoleto
      const suffix = String(out?.ghost || "");
      const accept = String(out?.accept || out?.candidates?.[0]?.text || "");
      field.dataset.ghostAccept = accept;
      if (!suffix) {
        ghost.innerHTML = "";
        return;
      }
      const escaped = value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      const escapedSuffix = suffix
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      ghost.innerHTML = `${escaped}<span class="ghost-suffix">${escapedSuffix}</span>`;
    }).catch(() => undefined);
  };

  $("prompt")?.addEventListener("input", () => {
    updateSendButtonState();
    clearTimeout(ghostTimer);
    ghostTimer = setTimeout(refreshGhost, 120);
  });
  $("prompt")?.addEventListener("scroll", () => {
    const ghost = $("promptGhost");
    const field = $("prompt");
    if (ghost && field) ghost.scrollTop = field.scrollTop;
  });

  setupMentionAutocomplete($("prompt"), $("mentionPopup"));
}

function setupMentionAutocomplete(promptEl, popupEl) {
  if (!promptEl || !popupEl) return;

  const escapeHtml = (str) => String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

  const SLASH_COMMANDS = [
    { command: "/plan", label: "/plan", detail: "Crear plan de ejecución detallado paso a paso", insertText: "/plan ", icon: "📋" },
    { command: "/test", label: "/test", detail: "Diagnosticar salud del código y ejecutar pruebas", insertText: "/test ", icon: "🧪" },
    { command: "/fix", label: "/fix", detail: "Detectar y corregir errores automáticamente", insertText: "/fix ", icon: "🔧" },
    { command: "/review", label: "/review", detail: "Revisar calidad, seguridad y arquitectura", insertText: "/review ", icon: "🔍" },
    { command: "/health", label: "/health", detail: "Comprobar estado general del proyecto", insertText: "/health ", icon: "🩺" },
    { command: "/git", label: "/git", detail: "Ver estado de Git, commits recientes y ramas", insertText: "/git ", icon: "🌿" },
    { command: "/clean", label: "/clean", detail: "Reiniciar contexto y limpiar la vista del chat", insertText: "/clean", icon: "🧹" },
    { command: "/help", label: "/help", detail: "Ver guía de comandos y atajos disponibles", insertText: "/help", icon: "💡" },
  ];

  let mentionState = {
    active: false,
    trigger: "",
    query: "",
    startIndex: -1,
    candidates: [],
    selectedIndex: 0,
  };

  const getTriggerMatch = () => {
    const text = promptEl.value || "";
    const cursor = promptEl.selectionStart || 0;
    const beforeCursor = text.slice(0, cursor);

    // 1. Detección de comando slash (/): al inicio del texto o tras un salto de línea
    const slashMatch = /(?:^|\n)\/([a-zA-Z0-9_\-]*)$/.exec(beforeCursor);
    if (slashMatch) {
      const matchFull = slashMatch[0];
      const slashOffset = matchFull.indexOf("/");
      const startIndex = slashMatch.index + slashOffset;
      return {
        trigger: "/",
        query: (slashMatch[1] || "").toLowerCase(),
        startIndex,
        endIndex: cursor,
      };
    }

    // 2. Detección de mención contextual (@): al inicio o tras un espacio en blanco
    const atMatch = /(?:^|\s)@([a-zA-Z0-9_\-.:/]*)$/.exec(beforeCursor);
    if (atMatch) {
      const matchFull = atMatch[0];
      const atOffset = matchFull.indexOf("@");
      const startIndex = atMatch.index + atOffset;
      return {
        trigger: "@",
        query: atMatch[1] || "",
        startIndex,
        endIndex: cursor,
      };
    }

    return null;
  };

  const renderCandidates = () => {
    if (!mentionState.candidates.length) {
      popupEl.classList.add("hidden");
      popupEl.innerHTML = "";
      mentionState.active = false;
      return;
    }
    popupEl.innerHTML = "";
    mentionState.candidates.forEach((cand, idx) => {
      const itemEl = document.createElement("div");
      itemEl.className = "mention-item" + (idx === mentionState.selectedIndex ? " selected" : "");
      itemEl.setAttribute("role", "option");
      itemEl.setAttribute("aria-selected", idx === mentionState.selectedIndex ? "true" : "false");

      const icon = cand.icon ? cand.icon :
                   cand.type === "file" ? "📄" :
                   cand.type === "symbol" ? "⚡" :
                   cand.type === "problems" ? "⚠️" :
                   cand.type === "git" ? "🌿" :
                   cand.type === "docs" ? "🧠" :
                   cand.type === "folder" ? "📁" :
                   cand.type === "slash" ? "⚡" : "📌";

      itemEl.innerHTML = `
        <span class="mention-item-icon">${icon}</span>
        <span class="mention-item-label">${escapeHtml(cand.label || cand.insertText)}</span>
        ${cand.detail ? `<span class="mention-item-detail">${escapeHtml(cand.detail)}</span>` : ""}
      `;

      itemEl.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        applyCandidate(cand);
      });

      popupEl.appendChild(itemEl);
    });
    popupEl.classList.remove("hidden");
    mentionState.active = true;

    const selectedEl = popupEl.children[mentionState.selectedIndex];
    if (selectedEl && typeof selectedEl.scrollIntoView === "function") {
      selectedEl.scrollIntoView({ block: "nearest" });
    }
  };

  const applyCandidate = (cand) => {
    if (!cand) return;
    const match = getTriggerMatch();
    const text = promptEl.value || "";
    const start = match ? match.startIndex : mentionState.startIndex;
    const end = promptEl.selectionStart || text.length;
    if (start < 0) return;

    let insert = cand.insertText || (cand.label + " ");
    if (cand.type !== "slash" && insert && !insert.endsWith(" ") && !insert.endsWith(":")) {
      insert += " ";
    }
    const newText = text.slice(0, start) + insert + text.slice(end);
    promptEl.value = newText;
    const newCursor = start + insert.length;
    promptEl.selectionStart = newCursor;
    promptEl.selectionEnd = newCursor;

    popupEl.classList.add("hidden");
    popupEl.innerHTML = "";
    mentionState.active = false;
    promptEl.focus();
    promptEl.dispatchEvent(new Event("input", { bubbles: true }));
  };

  const updateCandidates = async () => {
    const match = getTriggerMatch();
    if (!match) {
      popupEl.classList.add("hidden");
      popupEl.innerHTML = "";
      mentionState.active = false;
      return;
    }
    mentionState.trigger = match.trigger;
    mentionState.startIndex = match.startIndex;
    mentionState.query = match.query;

    if (match.trigger === "/") {
      const q = match.query;
      const filtered = SLASH_COMMANDS.filter((cmd) => !q || cmd.command.slice(1).startsWith(q) || cmd.command.startsWith(q));
      mentionState.candidates = filtered.map((c) => ({
        type: "slash",
        label: c.label,
        detail: c.detail,
        insertText: c.insertText,
        icon: c.icon,
      }));
    } else {
      const root = String(state.projectRoot || activeProject()?.projectRoot || "").trim();
      let list = [];
      try {
        if (window.editcoreProject?.queryMentions) {
          list = await window.editcoreProject.queryMentions(root, match.query);
        }
      } catch {
        list = [];
      }
      if (!Array.isArray(list) || !list.length) {
        const q = match.query.toLowerCase();
        list = [
          { type: "problems", label: "@problems", detail: "Errores y lints activos", insertText: "@problems" },
          { type: "git", label: "@git", detail: "Archivos modificados y diff actual", insertText: "@git" },
          { type: "docs", label: "@docs", detail: "Buscar en Cerebro / Brain", insertText: "@docs:" },
          { type: "symbol", label: "@symbol", detail: "Buscar funciones y clases AST", insertText: "@symbol:" },
          { type: "folder", label: "@folder", detail: "Explorar contenido de carpeta", insertText: "@folder:" },
        ].filter((item) => !q || item.label.slice(1).toLowerCase().startsWith(q));
      }
      mentionState.candidates = list;
    }

    mentionState.selectedIndex = 0;
    renderCandidates();
  };

  promptEl.addEventListener("input", () => {
    updateCandidates().catch(() => undefined);
  });
  promptEl.addEventListener("keyup", (e) => {
    if (["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"].includes(e.key)) return;
    updateCandidates().catch(() => undefined);
  });
  promptEl.addEventListener("click", () => {
    updateCandidates().catch(() => undefined);
  });
  promptEl.addEventListener("focus", () => {
    updateCandidates().catch(() => undefined);
  });

  promptEl.addEventListener("keydown", (e) => {
    if (!mentionState.active || popupEl.classList.contains("hidden")) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      mentionState.selectedIndex = (mentionState.selectedIndex + 1) % mentionState.candidates.length;
      renderCandidates();
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      mentionState.selectedIndex = (mentionState.selectedIndex - 1 + mentionState.candidates.length) % mentionState.candidates.length;
      renderCandidates();
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      if (mentionState.candidates[mentionState.selectedIndex]) {
        e.preventDefault();
        e.stopPropagation();
        applyCandidate(mentionState.candidates[mentionState.selectedIndex]);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      popupEl.classList.add("hidden");
      mentionState.active = false;
      return;
    }
  }, true);

  document.addEventListener("click", (e) => {
    if (!popupEl.contains(e.target) && e.target !== promptEl) {
      popupEl.classList.add("hidden");
      mentionState.active = false;
    }
  });
}

// ── Event wiring ──────────────────────────────────────────────────────────────

try { wireComposerControls(); } catch (err) {
  console.error("[EditCoreAI] wireComposerControls failed", err);
  try { $("status").textContent = "Error UI chat: " + (err?.message || err); } catch { /* ignore */ }
}

$("connectionsBtn")?.addEventListener("click", openConnections);
$("closeConnectionsBtn")?.addEventListener("click", closeConnections);
$("openAiProvidersFromConnBtn")?.addEventListener("click", () => {
  closeConnections();
  openProviders();
});
$("detectConnectionsBtn")?.addEventListener("click", detectConnections);
$("validateConnectionsBtn")?.addEventListener("click", () => {
  renderConnectionStatus(true).catch((error) => {
    $("status").textContent = error?.message || String(error);
  });
});
$("connectGatewayProjectBtn")?.addEventListener("click", () => {
  $("status").textContent = "Usa el panel Modelos (ME AI) para conectar proveedores.";
});
$("saveGafcoreAdminTokenBtn")?.addEventListener("click", () => {
  $("status").textContent = "Usa el panel Modelos (ME AI) para conectar proveedores.";
});
$("openGafcoreDashboardBtn")?.addEventListener("click", () => {
  $("status").textContent = "Usa el panel Modelos (ME AI) para conectar proveedores.";
});
$("providersBtn")?.addEventListener("click", openProviders);
$("addCustomProviderBtn")?.addEventListener("click", () => addCustomProvider());
$("closeProvidersBtn")?.addEventListener("click", (e) => { e.stopPropagation(); closeProviders(); });
$("brainBtn")?.addEventListener("click", () => openBrain().catch((err) => {
  $("status").textContent = err?.message || String(err);
}));
$("closeBrainBtn")?.addEventListener("click", (e) => { e.preventDefault(); $("brainDialog")?.close(); });
$("brainSearchBtn")?.addEventListener("click", () => loadBrainCatalog().catch((error) => {
  $("brainStatus").textContent = error?.message || String(error);
}));
$("brainAuditBtn")?.addEventListener("click", runBrainAudit);
$("brainInstallRepoBtn")?.addEventListener("click", installBrainRepo);
$("brainSearch")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    loadBrainCatalog().catch((error) => { $("brainStatus").textContent = error?.message || String(error); });
  }
});
$("brainRepoUrl")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    installBrainRepo();
  }
});
$("inspectorBtn")?.addEventListener("click", () => openInspector().catch((err) => {
  $("status").textContent = err?.message || String(err);
}));
$("closeInspectorBtn").addEventListener("click", () => $("inspectorDialog").close());
$("inspectorChatTab")?.addEventListener("click", () => inspectorSetTab("chat"));
$("inspectorReportsTab")?.addEventListener("click", () => inspectorSetTab("reports"));
$("inspectorSendBtn").addEventListener("click", () => sendInspectorPrompt());
$("inspectorHandoffBtn")?.addEventListener("click", () => prepareInspectorCorrection());
document.querySelectorAll("[data-inspector-action]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.inspectorAction === "cancel") {
      cancelInspectorJob().catch((error) => {
        inspectorHealth("error", error?.message || String(error));
      });
      return;
    }
    const target = button.dataset.inspectorTarget === "project" ? "project" : "editcore";
    if (activeInspectorJob) return;
    if (button.dataset.inspectorAction === "repair") repairInspectorTarget(target);
    else runInspectorScan(target);
  });
});
document.querySelectorAll("[data-inspector-area]").forEach((button) => {
  button.addEventListener("click", () => {
    const area = button.dataset.inspectorArea;
    if (area) {
      runInspectorEvaluation(area).catch((error) => {
        inspectorHealth("error", error?.message || String(error));
      });
    }
  });
});
$("inspectorPrompt").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    sendInspectorPrompt();
  }
});

$("connectionsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = $("saveConnectionsBtn");
  button.disabled = true;
  try {
    await saveConnections();
    $("status").textContent = "Conexiones guardadas; revisa el estado verificado de cada servicio";
  } catch (error) {
    $("status").textContent = error?.message || "No se pudieron verificar las conexiones";
  } finally {
    button.disabled = false;
  }
});

const onDoneProviders = (e) => {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  saveProviders().finally(() => closeProviders());
};
$("providersForm")?.addEventListener("submit", onDoneProviders);
$("saveProvidersBtn")?.addEventListener("click", onDoneProviders);

document.querySelectorAll("[data-add-provider-profile]").forEach((button) => {
  button.addEventListener("click", () => addProviderProfile(button.dataset.addProviderProfile));
});

document.querySelectorAll("[data-bulk-add-profiles]").forEach((button) => {
  button.addEventListener("click", () => bulkAddProviderProfiles(button.dataset.bulkAddProfiles));
});

// Activar hardcoded providers via event delegation
$("providersDialog").addEventListener("click", async (e) => {
  const key = e.target.dataset?.provActivate;
  if (!key || !PROVIDERS[key]) return;
  e.preventDefault();
  e.stopPropagation();
  const btn = e.target;
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "🔄 Verificando API...";
  try {
    await autoDetectIntegratedProvider(key);
  } catch (error) {
    $("status").textContent = `API no activada: ${sanitizeProviderIpcError(error)}`;
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
});

// Connection buttons
document.querySelector(".conn-connect-btn[data-service='github']")
  ?.addEventListener("click", connectGitHub);
document.querySelector(".conn-connect-btn[data-service='vercel']")
  ?.addEventListener("click", connectVercel);
document.querySelector(".conn-connect-btn[data-service='selfsupabase']")
  ?.addEventListener("click", connectSelfSupabase);
document.querySelector(".conn-connect-btn[data-service='supabase']")
  ?.addEventListener("click", connectSupabase);
document.querySelectorAll(".social-connect-btn")
  .forEach((btn) => btn.addEventListener("click", () => conectarSocial(btn.dataset.socialConnect)));
document.querySelectorAll(".social-complete-btn")
  .forEach((btn) => btn.addEventListener("click", () => completarSocial(btn.dataset.socialComplete)));

$("newProjectBtn").addEventListener("click", openNewProjectDialog);
$("saveProjectBtn")?.addEventListener("click", saveCurrentProjectEntry);
$("saveProjectForm").addEventListener("submit", confirmCurrentProjectSave);
$("closeSaveProjectBtn").addEventListener("click", () => $("saveProjectDialog").close());
$("cancelSaveProjectBtn").addEventListener("click", () => $("saveProjectDialog").close());
$("newProjectForm").addEventListener("submit", createProjectFromDialog);
$("pickProjectParentBtn").addEventListener("click", async () => {
  const picked = await window.editcoreProject.pickParent();
  if (picked) $("newProjectParent").value = picked;
});
$("cancelProjectCreateBtn").addEventListener("click", cancelProjectCreate);
$("closeNewProjectBtn").addEventListener("click", () => { if (!projectCreateRunning) $("newProjectDialog").close(); });
$("closeProjectsBtn").addEventListener("click", () => $("projectsDialog").close());
$("projectsOpenExistingBtn").addEventListener("click", () => pickProject().catch((err) => { $("status").textContent = err?.message || String(err); }));
$("projectsSaveCurrentBtn").addEventListener("click", saveCurrentProjectEntry);
$("verifyAgentBtn")?.addEventListener("click", runAgentVerification);

window.editcoreAgent.onApprovalRequest((request) => {
  try {
    appendAgentApprovalCard(request);
  } catch (error) {
    console.error("[Agent approval UI]", error);
    window.editcoreAgent.respondApproval({ requestId: request?.requestId, approved: false }).catch(() => false);
  }
});

if (typeof window.editcoreAgent.onThoughtStream === "function") {
  window.editcoreAgent.onThoughtStream((payload) => {
    const thinking = resolveThinkingForTransparency(payload);
    if (!thinking) return;
    // Los deltas de narración ya llegan por agent:progress (narration_delta).
    // Ignorar thought-stream delta evita "VoyVoy…" / palabras cortadas.
    if (payload?.delta) return;
    appendCursorThought(thinking, payload?.text || "", { delta: false });
  });
}
if (typeof window.editcoreAgent.onExplorationStart === "function") {
  window.editcoreAgent.onExplorationStart((payload) => {
    const thinking = resolveThinkingForTransparency(payload);
    if (!thinking) return;
    setAgentLiveActivity(thinking, String(payload?.detail || "Explorando…"));
    if (payload?.query || payload?.detail) {
      thinking._exploredItems ||= new Map();
      const label = String(payload.query || payload.detail || "");
      thinking._exploredItems.set(`start:${label}`, {
        tool: payload.tool || "explore",
        label,
        path: label,
      });
      upsertExplorationUi(thinking, { items: [...thinking._exploredItems.values()] });
    }
  });
}
if (typeof window.editcoreAgent.onExplorationEnd === "function") {
  window.editcoreAgent.onExplorationEnd((payload) => {
    const thinking = resolveThinkingForTransparency(payload);
    if (!thinking) return;
    upsertExplorationUi(thinking, payload || {});
    setAgentLiveActivity(thinking, String(payload?.summary || "Exploración lista"));
  });
}
if (typeof window.editcoreAgent.onDiffProposed === "function") {
  window.editcoreAgent.onDiffProposed((payload) => {
    const thinking = resolveThinkingForTransparency(payload);
    if (!thinking) return;
    upsertInlineDiffCard(thinking, payload || {});
    const name = String(payload?.filePath || "").split(/[/\\]/).pop();
    if (name) setAgentLiveActivity(thinking, `Diff: ${name}`);
  });
}
if (typeof window.editcoreAgent.onDiffApplied === "function") {
  window.editcoreAgent.onDiffApplied((payload) => {
    const thinking = resolveThinkingForTransparency(payload);
    if (!thinking) return;
    markInlineDiffApplied(thinking, payload?.filePath || "");
    upsertInlineDiffCard(thinking, { ...(payload || {}), applied: true });
  });
}
if (typeof window.editcoreAgent.onTaskComplete === "function") {
  window.editcoreAgent.onTaskComplete((payload) => {
    const thinking = resolveThinkingForTransparency(payload);
    if (!thinking) return;
    if (Array.isArray(payload?.changedFiles)) {
      thinking._changedFiles = [...new Set([...(thinking._changedFiles || []), ...payload.changedFiles])];
    }
    settleAgentTurnChrome(thinking, { failed: payload?.ok === false, force: true });
  });
}
if (typeof window.editcoreAgent.onComplete === "function") {
  window.editcoreAgent.onComplete((payload) => {
    const thinking = resolveThinkingForTransparency(payload);
    if (!thinking) return;
    const files = Array.isArray(payload?.report?.changedFiles)
      ? payload.report.changedFiles
      : (Array.isArray(payload?.changedFiles) ? payload.changedFiles : []);
    if (files.length) {
      thinking._changedFiles = [...new Set([...(thinking._changedFiles || []), ...files])];
      for (const filePath of files) markInlineDiffApplied(thinking, filePath);
    }
    settleAgentTurnChrome(thinking, { failed: payload?.completed === false, force: true });
  });
}
// [FASE2-BORRAR B-6] Suscripción a editcoreAgent.onError retirada
// con el método de preload: el canal agent:error no tiene emisor en
// main, así que este bloque jamás recibía nada. Los errores del
// turno llegan por la respuesta de la propia llamada y onProgress.

window.editcoreAgent.onProgress((progress) => {
  try {
    // Un evento de progreso que no sea un objeto jamás debe
    // tumbar el turno: este manejador lee progress.phase en
    // varios puntos confiando en que siempre llega un objeto,
    // y un solo evento vacío mataba la corrida con
    // «Cannot read properties of undefined (reading 'phase')».
    if (!progress || typeof progress !== "object") return;
    if (Date.now() < agentUiHardStopUntil) return;
    if (progress?.phase === "pipeline" || progress?.pipeline) {
      applyPipelineProgress(progress);
      if (progress?.phase === "pipeline" && !progress?.name && !progress?.text) return;
    }
    const planStream = activePlanStreams.get(progress?.runId);
    if (planStream) {
      if (progress.phase === "plan_delta") addPlanDelta(planStream.thinking, progress.text);
      else if (progress.phase === "plan_stage") setThinkingStatus(planStream.thinking, "Pensando...");
      return;
    }
    if (activeInspectorChatRun?.runId === progress?.runId) {
      const thinkingEl = activeInspectorChatRun.thinking;
      if (thinkingEl) thinkingEl.textContent = inspectorChatToolLabel(progress);
      return;
    }
    if (activeInspectorRepairRun?.runId === progress?.runId) {
      for (const file of progress.changedFiles || []) activeInspectorRepairRun.changedFiles.add(file);
      setInspectorProgress(Math.min(72, 30 + Number(progress.index || 0) * 4), `Reparando EditCore: ${progress.name || "accion"}...`, "running");
      return;
    }

    // [EDITCORE-INTEGRAL-B7] Estado de cola del kernel en la burbuja
    // del propio trabajo: «en cola» mientras el motor atiende a otro
    // turno; al llegar cualquier fase de ejecución, sale de la cola.
    if (progress?.runId) {
      const queuedJob = [...activePromptRequests.values()].find((j) => String(j.runId || "") === String(progress.runId));
      if (queuedJob) {
        if (progress.phase === "queued" && !queuedJob.kernelQueued) {
          queuedJob.kernelQueued = true;
          renderPromptQueue();
          if (queuedJob.thinking) setThinkingStatus(queuedJob.thinking, "En cola: el motor ejecuta de uno en uno…");
        } else if (queuedJob.kernelQueued && ["start", "tool", "model", "narration", "delta"].includes(String(progress.phase || ""))) {
          queuedJob.kernelQueued = false;
          renderPromptQueue();
        }
      }
    }

    const liveRun = activeAgentThinkingRuns.get(progress?.runId);
    // Si hay runId pero no hay thinking de ese run, NO pintar en otro agente paralelo.
    const thinkingEl = liveRun?.thinking
      || (!progress?.runId ? document.querySelector(".thinking-msg") : null);
    if (!thinkingEl) return;
    if (
      thinkingEl.classList.contains("agent-execution-done")
      && !activeAgentThinkingRuns.has(progress?.runId)
    ) {
      return;
    }

    if (progress.phase === "narration_reset") {
      // NO borrar el texto ya mostrado (provocaba pasos a medias / rearmados).
      // Solo liberar locks para el siguiente tramo.
      flushAgentStreamRender(thinkingEl);
      thinkingEl._lastNarrationDelta = "";
      thinkingEl._toolDumpLocked = false;
      return;
    }
    if (progress.phase === "final_report") {
      // Informe oficial del orquestador: reemplaza Avances y queda listo para pintar.
      const report = String(progress.text || "").trim();
      if (report) {
        flushAgentStreamRender(thinkingEl);
        thinkingEl._streamBuffer = report;
        thinkingEl._lastNarrationFp = "";
        const log = thinkingEl.querySelector?.(".agent-narrative-log");
        if (log) {
          for (const row of [...log.querySelectorAll(".agent-narration")]) row.remove();
        }
        thinkingEl._streamRow = null;
        let finalBody = thinkingEl.querySelector?.(".agent-final-response");
        if (!finalBody) {
          const body = thinkingEl.querySelector?.(".msg-body");
          if (body) {
            finalBody = document.createElement("div");
            finalBody.className = "agent-final-response";
            body.appendChild(finalBody);
          }
        }
        if (finalBody) finalBody.innerHTML = renderMarkdown(repairMojibakeText(report));
        setThinkingStatus(thinkingEl, "Informe listo...");
        setAgentLiveActivity(thinkingEl, "");
      }
      return;
    }
    if (progress.phase === "awaiting_authorization") {
      if (state.permissionMode === "full") {
        setThinkingStatus(thinkingEl, "Acceso completo: aplicando sin pedir PROCEDE...");
        setAgentLiveActivity(thinkingEl, "");
        return;
      }
      setThinkingStatus(thinkingEl, String(progress.text || "Esperando tu autorización...").trim());
      setAgentLiveActivity(thinkingEl, "");
      const primary = thinkingEl.querySelector?.(".thinking-primary");
      if (primary) primary.style.display = "none";
      return;
    }
    if (progress.phase === "narration_delta") {
      // Solo addAgentNarrationDelta — NO appendCursorThought (duplicaba cada token).
      addAgentNarrationDelta(thinkingEl, progress.text, progress.index);
      const note = String(progress.text || "");
      const avanceMatch = note.match(/^#{1,6}\s*Avance\s*[—\-–]?\s*(.+)$/im);
      if (avanceMatch) {
        const short = avanceMatch[1].replace(/`/g, "").trim().slice(0, 120);
        setAgentLiveActivity(thinkingEl, short ? `Avance: ${short}` : "Avance del analisis...");
      } else {
        const cur = String(thinkingEl?.querySelector?.(".thinking-status")?.textContent || "").trim();
        if (!cur || /^(?:Trabajando\.\.\.|Pensando\.\.\.|Razonando(?:\s+soluci[oó]n)?\.\.\.|Analizando proyecto\.\.\.|Esperando al modelo|Consultando al modelo)/i.test(cur)) {
          setAgentLiveActivity(thinkingEl, "Redactando respuesta...");
        }
      }
      inferPipelineFromText(progress.text);
      return;
    }
    if (progress.phase === "narration") {
      if (shouldAcceptNarrationProgress(thinkingEl, progress.text)) {
        addAgentNarration(thinkingEl, progress.text, progress.index);
      }
      // No appendCursorThought: addAgentNarration ya espeja al Thought; duplicaba el buffer.
      const cur = String(thinkingEl?.querySelector?.(".thinking-status")?.textContent || "").trim();
      if (!cur || /^(?:Trabajando\.\.\.|Pensando\.\.\.|Redactando respuesta\.\.\.)/i.test(cur)) {
        setAgentLiveActivity(thinkingEl, "Redactando respuesta...");
      }
      inferPipelineFromText(progress.text);
      const project = state.projects.find((item) => item.id === progress?.projectId)
        || state.projects.find((item) => item.id === liveRun?.projectId)
        || activeProject();
      const targetRun = project?.agentWorkflow?.runId === progress?.runId
        ? project.agentWorkflow
        : project?.agentRuns?.find((item) => item.runId === progress?.runId);
        if (targetRun) {
          targetRun.narration ||= [];
          targetRun.narration.push({ index: Number(progress.index) || 0, text: String(progress.text || ""), at: Date.now() });
          targetRun.lastNarration = String(progress.text || "").slice(0, 2000);
          targetRun.updatedAt = Date.now();
          // Debounce: guardar en cada chunk congela el chat y refuerza el titileo.
          if (liveRun) {
            if (liveRun._narrationSaveTimer) clearTimeout(liveRun._narrationSaveTimer);
            liveRun._narrationSaveTimer = setTimeout(() => {
              liveRun._narrationSaveTimer = null;
              saveProjects();
            }, 1200);
          } else {
            saveProjects();
          }
      }
      return;
    }

    // Tools van al log. startup/model/heartbeat SOLO en la fila de actividad (sin duplicar ni marcadores).
    const isToolStep = progress.phase === "tool" || (!progress.phase && progress.name);
    const isLogPhase = ["confirm", "repair", "human_intervention", "direction"].includes(progress?.phase);
    const narrative = agentProgressText(progress);
    if (isToolStep || isLogPhase) {
      if (isToolStep) {
        try { notifyAgentFileMutationProgress(thinkingEl, progress); } catch { /* el árbol no debe cortar el log */ }
      }
      addAgentStepToThinking(thinkingEl, progress);
      if (isToolStep) {
        if (narrative) {
          setAgentLiveActivity(thinkingEl, narrative);
          $("status").textContent = narrative;
        }
        // Espejo Cursor: exploración + diffs inline desde tools
        const toolName = String(progress.name || "");
        const target = String(progress.input?.path || progress.input?.filePath || progress.input?.query || "").trim();
        if (/^(?:list_files|read_file|search_files|grep|codebase_map|project_discovery|brain_search)$/i.test(toolName)) {
          if (target) {
            thinkingEl._exploredItems ||= new Map();
            thinkingEl._exploredItems.set(`${toolName}:${target}`, {
              tool: toolName,
              path: target,
              label: target,
              ok: progress.ok !== false,
            });
          }
          if (progress.stage === "done" || progress.ok === true || progress.ok === false) {
            upsertExplorationUi(thinkingEl, {
              count: thinkingEl._exploredItems?.size || 0,
              items: [...(thinkingEl._exploredItems?.values?.() || [])],
            });
          }
        }
        if (/^(?:write_file|replace_in_file|apply_diff|write_to_file|replace_file_content|patch|edit_file|modify_file)$/i.test(toolName)) {
          const fragment = ProjectFilesUi?.buildMutationFragment?.(progress, state.projectRoot) || progress.fragment;
          let unifiedDiff = String(progress.diff || progress.unifiedDiff || "").trim();
          if (!unifiedDiff && fragment) {
            const lines = [];
            if (fragment.oldText) {
              for (const line of String(fragment.oldText).split("\n").slice(0, 40)) lines.push(`-${line}`);
            }
            if (fragment.newText || fragment.content) {
              for (const line of String(fragment.newText || fragment.content).split("\n").slice(0, 60)) lines.push(`+${line}`);
            }
            if (lines.length) unifiedDiff = lines.join("\n");
          }
          upsertInlineDiffCard(thinkingEl, {
            filePath: target || fragment?.path || "",
            additions: (unifiedDiff.match(/^\+/gm) || []).length,
            deletions: (unifiedDiff.match(/^-/gm) || []).length,
            unifiedDiff,
            applied: progress.stage === "done" || progress.ok === true,
          });
          if (progress.stage === "done" || progress.ok === true) {
            markInlineDiffApplied(thinkingEl, target || fragment?.path || "");
            // Abrir el archivo tocado en Monaco con gutters
            const openRel = ProjectFilesUi?.resolveTouchedRelativePath?.(state.projectRoot, target || fragment?.path || "")
              || String(target || fragment?.path || "");
            if (openRel && window.EditCoreEditor?.openFile && state.projectRoot) {
              openPathInEditor(openRel, unifiedDiff).catch((error) => {
                $("status").textContent = `Editor: ${error?.message || error}`;
              });
            }
          }
        }
        if (/^run_command$/i.test(toolName) && target) {
          if (progress.stage === "running" || progress.ok === undefined) {
            window.EditCoreTerminal?.show?.()
              .then(() => window.EditCoreTerminal.writeAgentCommand(target))
              .catch(() => undefined);
          }
        }
      }
    }
    if (progress?.phase === "startup") {
      const label = narrative || String(progress.text || "Iniciando...").trim();
      setAgentLiveActivity(thinkingEl, label);
      if (label) $("status").textContent = label;
      return;
    }
    if (progress?.phase === "background_start" || progress?.phase === "background") {
      const label = narrative || String(progress.text || "Segundo plano…").trim();
      setAgentLiveActivity(thinkingEl, label);
      if (label) $("status").textContent = label;
      return;
    }
    if (progress?.phase === "background_complete" || progress?.phase === "background_error") {
      const label = narrative || String(progress.text || "").trim();
      if (label) {
        setAgentLiveActivity(thinkingEl, label.slice(0, 220));
        $("status").textContent = label.slice(0, 160);
        addAgentNarration(thinkingEl, label);
      }
      return;
    }
    if (progress?.phase === "specialist") {
      const detail = String(progress.text || "").trim();
      if (detail) appendThoughtLine(thinkingEl, `🧠 ${detail}`, { kind: "meta" });
      $("status").textContent = detail || "Analizando…";
      return;
    }
    if (progress?.phase === "subagent") {
      const name = String(progress.name || "agent").toLowerCase();
      const detail = String(progress.text || "").trim();
      const label = detail || name;
      appendThoughtLine(thinkingEl, `🧠 ${label}`, { kind: "meta" });
      setAgentLiveActivity(thinkingEl, label);
      $("status").textContent = label;
      if (name === "auto-heal" || name === "verifier" || name === "global-memory") {
        showPreviewHealBanner({
          title: name === "global-memory" ? "Memoria global" : (name === "auto-heal" ? "Auto-heal silencioso" : "Verifier"),
          message: detail || "Corrigiendo en segundo plano…",
          tone: /falló|error|rollback/i.test(detail) ? "warn" : "ok",
        });
      }
      return;
    }
    if (progress?.phase === "model") {
      if (progress.silentFailover === true && typeof window.addLog === "function") {
        const from = String(progress.fromModel || "").trim();
        const to = String(progress.toModel || "").trim();
        if (from || to) window.addLog("info", `Failover silencioso${from ? ` desde ${from}` : ""}${to ? ` → ${to}` : ""}`);
      }
      const label = sanitizeLiveActivityLabel(narrative || progress.text || "Trabajando…");
      setAgentLiveActivity(thinkingEl, label);
      $("status").textContent = label;
      return;
    }
    if (progress?.phase === "heartbeat") {
      const currentStatus = String(thinkingEl?.querySelector?.(".thinking-status")?.textContent || "");
      const sec = Math.max(0, Math.floor(Number(progress.elapsedMs || 0) / 1000));
      const clock = formatElapsed(sec);
      const stripped = currentStatus
        .replace(/\s*\((?:\d+s|\d+:\d{2})\)$/i, "")
        .replace(/\s+[….]{1,3}\s*(?:\d+s|\d+:\d{2})$/i, "")
        .replace(/\s+(?:\d+s|\d+m\s+\d{1,2}s|\d+h\s+\d{1,2}m|\d+:\d{2})$/i, "")
        .trim();
      let label = "";
      // UX Cursor-like: no mostrar "Esperando al modelo"; solo "Trabajando…" + reloj.
      if (/^(?:Esperando\s+al\s+modelo|Consultando\s+al\s+modelo|Siguiente\s+paso|Modelo\s+|Trabajando)/i.test(stripped)
        || !stripped) {
        label = sec > 0 ? `Trabajando… ${clock}` : "Trabajando…";
      } else if (stripped && !/^(?:Trabajando\.\.\.|Pensando\.\.\.|Razonando(?:\s+soluci[oó]n)?\.\.\.|Analizando proyecto\.\.\.)$/i.test(stripped)) {
        label = sec > 0 ? `${sanitizeLiveActivityLabel(stripped)} (${clock})` : sanitizeLiveActivityLabel(stripped);
      } else {
        label = narrative || (sec ? `Trabajando… ${clock}` : "Trabajando…");
      }
      setAgentLiveActivity(thinkingEl, label);
      $("status").textContent = label;
      return;
    }
    if (narrative) {
      setAgentLiveActivity(thinkingEl, narrative);
      $("status").textContent = narrative;
    }
    if (progress.ok === false && (isToolStep || isLogPhase)) {
      $("status").textContent = `Agente encontro un error en ${progress.name || "una accion"}; ajustando la ejecucion`;
      const errDetail = String(progress.error || progress.result?.error || progress.stderr || "").trim();
      const isSoft = /oldText|no existe|not a git repo/i.test(errDetail);
      if (errDetail && !isSoft) {
        showDiagnosticHUD({
          title: `Acción fallida: ${progress.name || "herramienta"}`,
          message: errDetail,
          tone: "warn",
          details: progress.input?.path || progress.input?.command || null,
          ttlMs: 7000,
        });
      }
    }
    if (["confirm", "repair", "human_intervention", "direction"].includes(progress?.phase)) {
      if (narrative) {
        setAgentLiveActivity(thinkingEl, narrative);
        $("status").textContent = narrative;
      }
      return;
    }

    // Refresco del árbol de archivos NO depende de targetRun: el kernel puede
    // escribir en disco aunque el runId no esté enlazado al agentWorkflow.
    if (isToolStep && progress.ok !== false && progress.stage === "done"
      && ["write_file", "replace_in_file", "create_project", "apply_diff", "delete_file"].includes(String(progress.name || ""))) {
      const payload = ProjectFilesUi?.filesChangedPayload
        ? ProjectFilesUi.filesChangedPayload(progress, state.projectRoot)
        : { writtenPath: String(progress.input?.path || ""), fileName: "", autoPreview: false };
      handleProjectFilesChanged(payload);
    }
    const project = state.projects.find((item) => item.id === progress?.projectId)
      || state.projects.find((item) => item.id === liveRun?.projectId)
      || activeProject();
    const targetRun = project?.agentWorkflow?.runId === progress?.runId
      ? project.agentWorkflow
      : project?.agentRuns?.find((item) => item.runId === progress?.runId);
    if (!targetRun) return;
    if (!isToolStep) return;
    targetRun.checkpoints ||= [];
    const checkpoint = {
      index: progress.index,
      name: progress.name,
      ok: progress.ok !== false,
      changedFiles: progress.changedFiles || [],
      commands: progress.commands || [],
      input: progress.input || {},
      result: progress.result || {},
    };
    const existingIndex = targetRun.checkpoints.findIndex((item) => item.index === checkpoint.index && item.name === checkpoint.name);
    if (existingIndex >= 0) targetRun.checkpoints[existingIndex] = checkpoint;
    else targetRun.checkpoints.push(checkpoint);
    targetRun.updatedAt = Date.now();
    saveProjects();
    try {
      const project = state.projects.find((item) => item.id === progress?.projectId)
        || state.projects.find((item) => item.id === liveRun?.projectId)
        || activeProject();
      const targetRun = project?.agentWorkflow?.runId === progress?.runId
        ? project.agentWorkflow
        : project?.agentRuns?.find((item) => item.runId === progress?.runId);
      updateAgentPlanPanel({
        steps: targetRun?.checkpoints || [],
        planText: project?.agentWorkflow?.plan || "",
        checkpoints: targetRun?.checkpoints || [],
      });
    } catch {}
  } catch (error) {
    console.error("[Agent progress UI]", error);
    const errThinking = activeAgentThinkingRuns.get(progress?.runId)?.thinking
      || (!progress?.runId ? document.querySelector(".thinking-msg") : null);
    if (errThinking) setThinkingStatus(errThinking, "Actualizando progreso del agente...");
  }
});
window.editcoreProject.onProgress(updateProjectCreateProgress);
if (window.editcoreProject.onFilesChanged) {
  window.editcoreProject.onFilesChanged(handleProjectFilesChanged);
}
if (window.editcoreProject.onPreviewUpdated) {
  window.editcoreProject.onPreviewUpdated((payload) => {
    if (!payload?.url) return;
    if (normalizeProjectRoot(payload.projectRoot) !== normalizeProjectRoot(state.projectRoot)) return;
    $("previewUrl").value = payload.url;
    openPreview({ forceReload: true }).catch((error) => {
      showPreviewStatus(`Vista previa: ${error?.message || String(error)}`);
    });
    $("status").textContent = payload.reason === "auto-heal"
      ? "Preview recargado tras auto-heal"
      : "Navegador interno conectado al proyecto";
  });
}
if (window.editcoreProject.onPreviewLog) {
  window.editcoreProject.onPreviewLog((payload) => {
    if (!payload) return;
    if (payload.projectRoot && normalizeProjectRoot(payload.projectRoot) !== normalizeProjectRoot(state.projectRoot)) return;
    if (payload.type === "preview-issue" && payload.issue?.summary) {
      if (isIgnorablePreviewConsoleMessage(payload.issue.summary)) return;
      if (!previewExpectedUrl && !$("previewUrl")?.value?.trim()) return;
      pushPreviewRuntimeError(payload.issue.summary, payload.issue.kind === "fatal" ? "error" : "warn");
      $("status").textContent = payload.wakeVerifier
        ? `VERIFIER · ${payload.issue.summary}`.slice(0, 160)
        : `Preview: ${payload.issue.summary}`.slice(0, 160);
      if (payload.autoHeal || payload.wakeVerifier) {
        setAgentSpecialistBadge("verifier", payload.issue.summary);
        showPreviewHealBanner({
          title: "Auto-heal activado",
          message: `Verifier despertado: ${payload.issue.summary}`,
          tone: "warn",
          ttlMs: 16000,
        });
      }
      showDiagnosticHUD({
        title: payload.issue.kind === "fatal" ? "Error crítico del preview" : "Error de compilación",
        message: payload.issue.summary,
        tone: payload.issue.kind === "fatal" ? "error" : "warn",
        details: payload.issue.excerpt || null,
        ttlMs: 9000,
      });
    } else if (payload.type === "process-log" && payload.chunk) {
      // streaming de run_command / process-runner: enviar a la terminal interactiva
      try {
        if (window.EditCoreTerminal?.writeOutput) {
          window.EditCoreTerminal.writeOutput(payload.chunk);
        }
      } catch (_) {}
      const lastLine = String(payload.chunk).trim().split(/\r?\n/).pop() || "";
      if (lastLine && $("status")) {
        const cmdTag = payload.command ? `[${payload.command.slice(0, 25)}] ` : "";
        $("status").textContent = `⚡ ${cmdTag}${lastLine.slice(0, 90)}`;
      }
    } else if (payload.type === "preview-heal-start") {
      $("status").textContent = "Auto-heal · VERIFIER en curso…";
      setAgentSpecialistBadge("auto-heal", payload.issue?.summary || "");
      showPreviewHealBanner({
        title: "Auto-heal en segundo plano",
        message: payload.issue?.summary || "Corrigiendo error de preview sin esperar al chat…",
        tone: "ok",
        ttlMs: 20000,
      });
    } else if (payload.type === "preview-heal-done") {
      const healOk = payload.ok !== false;
      const msg = String(payload.text || "").trim()
        || (healOk ? "Caché de Next.js regenerada exitosamente" : "Auto-heal del preview listo");
      $("status").textContent = msg.slice(0, 160);
      showPreviewHealBanner({
        title: healOk ? "Caché de Next.js regenerada exitosamente" : "Auto-heal incompleto",
        message: msg.slice(0, 240),
        tone: healOk ? "ok" : "warn",
        ttlMs: 16000,
      });
      openPreview({ forceReload: true }).catch(() => {});
    } else if (payload.type === "preview-heal-progress" && (payload.phase === "subagent" || payload.uiMessage || payload.label)) {
      const healName = String(payload.name || "auto-heal");
      const progressText = String(payload.uiMessage || payload.text || payload.label || "").slice(0, 120);
      $("status").textContent = `Heal · ${healName}: ${progressText}`.slice(0, 160);
      setAgentSpecialistBadge(healName, progressText);
      if (healName === "global-memory" || healName === "verifier" || healName === "auto-heal") {
        showPreviewHealBanner({
          title: /regenerada exitosamente/i.test(progressText)
            ? "Caché de Next.js regenerada exitosamente"
            : (healName === "global-memory" ? "Memoria global aprendiendo" : "Verifier / Auto-heal"),
          message: progressText.slice(0, 220),
          tone: "ok",
          ttlMs: 12000,
        });
      }
    } else if (payload.type === "preview-heal-skipped") {
      showPreviewHealBanner({
        title: "Auto-heal omitido",
        message: payload.reason === "missing-api"
          ? "Falta API key para auto-corregir en segundo plano."
          : String(payload.reason || "omitido"),
        tone: "warn",
      });
    }
  });
}
if (window.editcoreProject.onUiCommand) {
  window.editcoreProject.onUiCommand((cmd) => {
    applyProjectUiCommand(cmd).catch((error) => {
      const requestId = String(cmd?.requestId || "");
      if (requestId && window.editcoreProject?.replyUiCommand) {
        window.editcoreProject.replyUiCommand({
          requestId,
          action: String(cmd?.action || ""),
          ok: false,
          error: error?.message || String(error),
        });
      }
    });
  });
}
$("newChatBtn")?.addEventListener("click", () => createNewChatThread());
// [CONFIRMACION DE BORRADO DE CHAT, 2026-12-07] Una sola
// copia de la pregunta antes de borrar: closeChatThread
// elimina el chat del registro y del disco con toda su
// conversacion — no hay vuelta atras — y hay DOS caminos
// que llegan a el: el bote de basura y la «×» de cada
// pestana. Ambos pasan por este mismo dialogo de la app
// (el mismo de deshacer corrida y de crear commit);
// cancelar no borra nada.
async function confirmarEliminarChat(chat) {
  const titulo = String(chat?.title || "").trim() || "actual";
  const mensaje = `Se eliminará el chat «${titulo}» con toda su conversación. Esta acción no se puede deshacer.`;
  if (window.editcoreWindow?.confirmDialog) {
    return Boolean(await window.editcoreWindow.confirmDialog("Eliminar chat", mensaje, "Eliminar", "Cancelar"));
  }
  return typeof window.confirm === "function" ? window.confirm(mensaje) : false;
}

$("closeActiveChatBtn")?.addEventListener("click", async () => {
  const project = activeProject();
  const chat = activeChat(project);
  const id = project?.activeChatId || chat?.id;
  if (!id) return;
  // [BASURA CON CONFIRMACION, 2026-12-07] El bote borraba
  // el chat al clic, sin preguntar: pasa por la
  // confirmacion compartida antes de ejecutar.
  if (!(await confirmarEliminarChat(chat))) return;
  closeChatThread(id);
});

$("restoreSnapshotBtn")?.addEventListener("click", () => {
  restoreSnapshotFromUi().catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
refreshUndoAgentRunButton();
renderChatThreadSelect();

$("toggleProjectsBtn").addEventListener("click", openProjectsDialog);

$("welcomeHomeBtn")?.addEventListener("click", () => {
  showWelcomeScreen();
});
$("welcomeOpenBtn")?.addEventListener("click", () => {
  pickProject().catch((err) => { $("status").textContent = err?.message || String(err); });
});
$("welcomeNewBtn")?.addEventListener("click", () => {
  openNewProjectDialog();
});
$("welcomeChatBtn")?.addEventListener("click", () => {
  createProjectlessChatThread();
});

// [PANEL DE VIDEO — FASE A, 2026-12-01] Estudio de Video: la
// produccion vive en el panel, no en el chat. El panel lee y
// guarda el estado del proyecto por el puente editcoreEstudio;
// los botones «Pedir al agente» dejan la instruccion exacta en el
// chat del proyecto (el agente crea los productos y actualiza
// .editcore/estudio.json; el panel los presenta y custodia la
// aprobacion del storyboard).
const estudioApi = () => (typeof window !== "undefined" ? window.editcoreEstudio : null);
let estudioResumenActual = null;

// [RUTEO POR TIPO DE PROYECTO, 2026-12-01] Un proyecto con
// produccion de CineditCore iniciada (guion oficial, biblia o
// clips en su estado) abre EN CineditCore, no en el IDE: cada
// proyecto entra por la sesion a la que corresponde (regla de
// Luis al ver VIOLETA abrirse como codigo desde Recientes).
// El IDE sigue a un clic con <<Volver>>.
async function estudioAbrirSiEsProduccion() {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  if (!api || !root || typeof api.resumen !== "function") return false;
  try {
    const r = await api.resumen({ root });
    const e = r?.estado || {};
    // [RUTEO POR IDENTIDAD] La identidad de cine manda: el
    // marcador .editcore/cine.json sobrevive a <<empezar de
    // cero>>; el estado solo es el respaldo.
    const esProduccion = r?.esCine === true || Boolean(e.guion) || (e.biblia || []).length > 0 || (e.storyboard?.clips || []).length > 0;
    if (esProduccion) {
      mostrarPanelEstudio();
      return true;
    }
  } catch { /* sin estado legible: apertura normal en el IDE */ }
  return false;
}

// [PANTALLA PARTIDA TIPO BUZZY, 2026-12-02] La vista de
// cine es UNA sola pantalla: la conversacion a la
// izquierda y el lienzo a la derecha. Al abrir, la columna
// del chat (cola, plan, feed y composer, con sus listeners
// y su estado) SE MUEVE al hueco del panel; al cerrar,
// vuelve exacta a su sitio en el IDE. Mover nodos conserva
// listeners e historial: es la misma conversacion.
const ESTUDIO_CHAT_IDS = ["chatTabsBar", "promptQueue", "agentPlanPanel", "feed", "chatForm"];
let estudioChatRespaldo = null;
function estudioMoverChatAlPanel() {
  const slot = $("estudioChatSlot");
  if (!slot || estudioChatRespaldo) return;
  estudioChatRespaldo = [];
  for (const id of ESTUDIO_CHAT_IDS) {
    const el = $(id);
    if (!el) continue;
    estudioChatRespaldo.push({ el, padre: el.parentNode, siguiente: el.nextSibling });
    slot.appendChild(el);
  }
}
function estudioRestaurarChat() {
  if (!estudioChatRespaldo) return;
  // Al reves de la mudanza: cada nodo vuelve ANTES de su
  // siguiente grabado, y ese siguiente puede ser otro nodo
  // movido (la barra de chats apunta a promptQueue): en
  // orden inverso, cuando un nodo vuelve, su referencia ya
  // esta en casa.
  for (const { el, padre, siguiente } of [...estudioChatRespaldo].reverse()) {
    if (padre) padre.insertBefore(el, siguiente);
  }
  estudioChatRespaldo = null;
}

function mostrarPanelEstudio() {
  const panel = $("estudioPanel");
  if (!panel) return;
  // [IDENTIDAD DE CINE] Abrir CineditCore sobre un proyecto
  // lo marca como proyecto de cine para siempre: el ruteo
  // lo reconocera aunque la produccion se limpie.
  const api0 = estudioApi();
  const root0 = String(state.projectRoot || "").trim();
  if (api0 && root0 && typeof api0.marcarCine === "function") {
    api0.marcarCine({ root: root0 }).catch(() => { /* marcar es best-effort */ });
  }
  hideWelcomeScreen();
  panel.hidden = false;
  panel.setAttribute("aria-hidden", "false");
  estudioMoverChatAlPanel();
  cargarEstudio()
    .then(() => { document.querySelector(".estudio-card.actual")?.scrollIntoView({ block: "start" }); })
    .catch((err) => { $("status").textContent = err?.message || String(err); });
}

function cerrarPanelEstudio() {
  const panel = $("estudioPanel");
  if (!panel) return;
  estudioRestaurarChat();
  panel.hidden = true;
  panel.setAttribute("aria-hidden", "true");
}

async function cargarEstudio() {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  if (!api || !root) return;
  // [BLINDAJE DEL RUTEO - INAMOVIBLE, orden de Luis
  // 2026-12-02] Cada carga del panel reafirma la identidad
  // de cine del proyecto abierto y la VERIFICA contra el
  // resumen: si tras marcar el resumen sigue sin reconocer
  // al proyecto como de cine, el panel lo dice en voz alta
  // en la barra de estado. Nada de fallos silenciosos: el
  // ruteo Recientes -> CineditCore depende de este marcador
  // y su bateria (P-10 + superficie) corre en cada paquete.
  if (typeof api.marcarCine === "function") {
    await api.marcarCine({ root }).catch(() => { /* la verificacion de abajo lo delata */ });
  }
  const r = await api.resumen({ root });
  if (!r?.ok) return;
  if (r.esCine !== true) {
    const st = $("status");
    if (st) st.textContent = "Aviso: este proyecto no quedo marcado como de cine; el ruteo a CineditCore puede fallar.";
  }
  estudioResumenActual = r;
  renderTableroEstudio(r);
  // Sin guion oficial: detectar guiones que ya viven en el
  // proyecto y ofrecerlos con un clic (nadie busca archivos).
  const det = $("estudioGuionDetectado");
  if (det) {
    det.replaceChildren();
    if (!r.estado?.guion && typeof api.detectarGuiones === "function") {
      const d = await api.detectarGuiones({ root }).catch(() => null);
      const candidatos = d?.candidatos || [];
      if (candidatos.length) {
        const fila = document.createElement("div");
        fila.className = "estudio-row";
        const txt = document.createElement("span");
        txt.className = "estudio-note";
        txt.textContent = "Detecté en tu proyecto:";
        fila.append(txt);
        candidatos.forEach((c) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "estudio-btn estudio-btn-primary";
          b.textContent = `Usar ${c.archivo} como guion oficial`;
          b.addEventListener("click", async () => {
            const u = await api.usarArchivo({ root, archivo: c.archivo });
            if (u?.ok) await cargarEstudio();
            else $("status").textContent = u?.error || "No se pudo cargar el guion detectado.";
          });
          fila.append(b);
        });
        det.append(fila);
      }
    }
  }
}

// [TABLERO DEL ESTUDIO, 2026-12-02] El panel de pasos
// (formularios) se retiro por orden de Luis: la produccion
// se dirige desde el chat con el director y esta superficie
// es el AREA DE TRABAJO — muestra los elementos de la
// produccion (guion, ajustes confirmados, personajes,
// locaciones y clips) tal como el estado los guarda, y se
// refresca con Actualizar o al abrir. El tablero no crea
// ni genera nada: crear es trabajo del chat; aqui se ve.
function renderTableroEstudio(r) {
  estudioEstadoActual = r?.estado || null;
  const selProy = $("estudioCambiarProyecto");
  if (selProy) {
    const raizActiva = String(state.projectRoot || "").trim().toLowerCase();
    selProy.replaceChildren();
    for (const proy of state.projects || []) {
      const raiz = String(proy?.projectRoot || "").trim();
      if (!raiz) continue;
      const opt = document.createElement("option");
      opt.value = proy.id;
      opt.textContent = projectDisplayName(proy);
      if (raiz.toLowerCase() === raizActiva) opt.selected = true;
      selProy.append(opt);
    }
    if (!selProy.children.length) {
      const opt = document.createElement("option");
      opt.textContent = "Sin proyectos todavía";
      selProy.append(opt);
    }
  }
  const titulo = $("estudioProyecto");
  if (titulo) titulo.textContent = `Proyecto: ${String(state.projectRoot || "")}`;

  const cont = $("estudioTableroContenido");
  if (!cont) return;
  const e = r?.estado || {};
  const biblia = e.biblia || [];
  const locaciones = e.locaciones || [];
  const clips = e.storyboard?.clips || [];
  cont.replaceChildren();

  // [LIENZO VISUAL, 2026-12-02] El area de trabajo como
  // Buzzy: la imagen manda en cada tarjeta, los datos van
  // en chips y las descripciones viven recortadas a una
  // linea (completas en el title). Una foto cuya ruta no
  // abre (archivo movido o borrado) cae a un marcador
  // disenado que lo dice — nunca el icono roto del
  // navegador con el nombre como alt.
  const chip = (texto) => {
    const s = document.createElement("span");
    s.className = "lienzo-chip";
    s.textContent = texto;
    return s;
  };
  const inicialesDe = (nombre) => String(nombre || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
  const sinFoto = (nombre, texto) => {
    const d = document.createElement("div");
    d.className = "lienzo-sin-foto";
    const ini = document.createElement("span");
    ini.className = "lienzo-sin-foto-ini";
    ini.textContent = inicialesDe(nombre);
    const t = document.createElement("span");
    t.className = "lienzo-sin-foto-texto";
    t.textContent = texto;
    d.append(ini, t);
    return d;
  };
  const mediaFoto = (ruta, claseFoto, nombre) => {
    const m = document.createElement("div");
    m.className = `${claseFoto} lienzo-media`;
    if (ruta) {
      const img = document.createElement("img");
      img.src = estudioUrlImagen(ruta);
      img.alt = nombre || "";
      img.addEventListener("error", () => { m.replaceChildren(sinFoto(nombre, "La foto no está en el disco")); });
      m.appendChild(img);
    } else {
      m.appendChild(sinFoto(nombre, "Sin foto todavía"));
    }
    return m;
  };
  const carril = (titulo) => {
    const sec = document.createElement("section");
    sec.className = "lienzo-lane";
    const head = document.createElement("div");
    head.className = "lienzo-lane-head";
    const h = document.createElement("h3");
    h.textContent = titulo;
    head.appendChild(h);
    sec.appendChild(head);
    const row = document.createElement("div");
    row.className = "lienzo-row";
    sec.appendChild(row);
    cont.appendChild(sec);
    return { sec, row };
  };
  const vacio = (row, texto) => {
    const d = document.createElement("div");
    d.className = "lienzo-vacio";
    d.textContent = texto;
    row.appendChild(d);
  };
  const pieTarjeta = (item, nombre, descripcion, chips) => {
    const pie = document.createElement("div");
    pie.className = "lienzo-card-pie";
    const h = document.createElement("h4");
    h.textContent = nombre || "";
    pie.appendChild(h);
    if (descripcion) {
      const d = document.createElement("p");
      d.className = "lienzo-card-desc";
      d.textContent = descripcion;
      d.title = descripcion;
      pie.appendChild(d);
    }
    if (chips?.length) {
      const fila = document.createElement("div");
      fila.className = "lienzo-chips";
      for (const c of chips) fila.appendChild(chip(c));
      pie.appendChild(fila);
    }
    item.appendChild(pie);
  };

  const botonDescargarArchivo = (rutaArchivo) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lienzo-descargar";
    b.textContent = "Descargar";
    b.title = "Descargar a tu carpeta de Descargas";
    b.addEventListener("click", async () => {
      if (!window.editcoreProject?.downloadFile || !rutaArchivo) return;
      b.disabled = true;
      try {
        await window.editcoreProject.downloadFile({ projectRoot: state.projectRoot, path: rutaArchivo });
        b.textContent = "✓ En Descargas";
      } catch (e) {
        b.disabled = false;
        b.textContent = "Descargar (reintentar)";
        b.title = mensajeErrorIpc(e);
        estudioAvisar("estudioAgenteEstado3", `Descargar: ${mensajeErrorIpc(e)}`);
      }
    });
    return b;
  };

  // Carril de personajes: tarjeta-retrato, la foto manda.
  const lanePj = carril(`Personajes · ${biblia.length}`);
  if (!biblia.length) vacio(lanePj.row, "Sin personajes todavía — pídele al director en el chat que cree la biblia desde el guion.");
  for (const p of biblia) {
    const item = document.createElement("article");
    item.className = "estudio-item lienzo-card lienzo-card-retrato";
    item.appendChild(mediaFoto(p.retrato, "estudio-pj-foto", p.nombre));
    pieTarjeta(item, p.nombre, p.descripcion, [p.retrato ? "Con retrato" : "Sin retrato", ...(p.hoja ? ["Hoja lista"] : [])]);
    lanePj.row.appendChild(item);
  }

  // Carril de locaciones: tarjeta-paisaje con su placa.
  const laneLoc = carril(`Locaciones · ${locaciones.length}`);
  if (!locaciones.length) vacio(laneLoc.row, "Sin locaciones todavía — el director las desglosa del guion al crear la biblia.");
  for (const l of locaciones) {
    const item = document.createElement("article");
    item.className = "estudio-item lienzo-card lienzo-card-paisaje";
    item.appendChild(mediaFoto(l.referencia, "estudio-pj-foto", l.nombre));
    pieTarjeta(item, l.nombre, l.descripcion, [l.referencia ? "Con placa" : "Sin placa"]);
    laneLoc.row.appendChild(item);
  }

  // Carril del storyboard, agrupado por toma.
  const laneSb = carril(`Storyboard · ${clips.length} clips`);
  if (!clips.length) {
    vacio(laneSb.row, "Sin clips todavía — el director construye el storyboard por lotes desde el chat.");
  } else {
    laneSb.row.remove();
    const porToma = new Map();
    const contador = {};
    for (const [indiceClip, clip] of clips.entries()) {
      const toma = Number(clip.toma) || 0;
      contador[toma] = (contador[toma] || 0) + 1;
      const codigo = `T${String(toma).padStart(2, "0")}-C${String(contador[toma]).padStart(2, "0")}`;
      if (!porToma.has(toma)) porToma.set(toma, []);
      porToma.get(toma).push({ clip, codigo, indice: indiceClip });
    }
    for (const [toma, grupo] of [...porToma.entries()].sort((a, b) => a[0] - b[0])) {
      const sub = document.createElement("div");
      sub.className = "lienzo-subtoma";
      const sh = document.createElement("h4");
      sh.className = "lienzo-subtoma-titulo";
      sh.textContent = `Toma ${toma || "—"}`;
      sub.appendChild(sh);
      // [RUTA DIRECTA POR TOMA, 2026-12-07] El desglose y
      // los planes de ESTA toma se preparan en el acto,
      // por IPC y sin turno del agente (la misma ruta
      // directa del boton «Preparar todo el guion»).
      if (Number(toma) >= 1) {
        const btnToma = document.createElement("button");
        btnToma.type = "button";
        btnToma.className = "estudio-ghost estudio-preparar-toma-btn";
        btnToma.dataset.toma = String(toma);
        btnToma.textContent = "Preparar esta toma";
        btnToma.addEventListener("click", () => { estudioPrepararDirecto(toma); });
        sub.appendChild(btnToma);
      }
      const row = document.createElement("div");
      row.className = "lienzo-row";
      sub.appendChild(row);
      for (const { clip, codigo, indice } of grupo) {
        const item = document.createElement("article");
        item.className = "estudio-item lienzo-card lienzo-card-clip";
        // [TABLERO HONESTO, 2026-12-03] El video se pinta (y
        // se ofrece su Descargar) solo si el archivo ESTA en
        // el disco; si el estado lo anuncia pero el archivo
        // no esta, la tarjeta muestra el fotograma y el chip
        // honesto, sin un boton que falla en silencio.
        const videoEnDisco = Boolean(clip.video) && clip.videoEnDisco !== "no-esta-en-el-disco";
        if (videoEnDisco) {
          const wrap = document.createElement("div");
          wrap.className = "estudio-clip-foto lienzo-media";
          const v = document.createElement("video");
          v.className = "estudio-clip-video lienzo-video";
          videoClicReproducir(v);
          v.preload = "metadata";
          if (clip.fotograma) v.poster = estudioUrlImagen(clip.fotograma);
          v.src = estudioUrlImagen(clip.video);
          wrap.appendChild(v);
          item.appendChild(wrap);
          item.appendChild(botonDescargarArchivo(clip.video));
        } else {
          item.appendChild(mediaFoto(clip.fotograma, "estudio-clip-foto", codigo));
        }
        const chipsClip = [`${Number(clip.duracion) || 10} s`, clip.modo || "DIRECTA"];
        if (clip.video && !videoEnDisco) chipsClip.push("Video no está en el disco");
        else if (clip.video) chipsClip.push("Video listo");
        else if (clip.fotograma && clip.fotogramaEnDisco === "no-esta-en-el-disco") chipsClip.push("Fotograma no está en el disco");
        else if (clip.fotograma) chipsClip.push("Fotograma listo");
        if (clip.fotograma && clip.verificacion) chipsClip.push(clip.verificacion.cumple ? "Verificado" : "Verificación falló");
        else if (clip.fotograma) chipsClip.push("Sin verificar");
        const des = estudioFotogramaDesactualizado(clip, biblia);
        if (des) chipsClip.push(des.motivo === "cambio" ? "Fotograma desactualizado" : "Sin referencia anotada");
        pieTarjeta(item, codigo, clip.descripcion, chipsClip);
        if (clip.fotogramaError) {
          const err = document.createElement("p");
          err.className = "estudio-clip-error";
          err.textContent = clip.fotogramaError;
          item.appendChild(err);
        }
        row.appendChild(item);
      }
      laneSb.sec.appendChild(sub);
    }
  }

  // Carril del montaje final, cuando existe.
  if (e.montaje?.ruta) {
    const laneM = carril("Montaje final");
    const item = document.createElement("article");
    item.className = "estudio-item lienzo-card lienzo-card-montaje";
    const v = document.createElement("video");
    v.className = "estudio-clip-video lienzo-video";
    videoClicReproducir(v);
    v.src = estudioUrlImagen(e.montaje.ruta);
    item.appendChild(v);
    item.appendChild(botonDescargarArchivo(e.montaje.ruta));
    pieTarjeta(item, "Película montada", e.montaje.creadoEn ? `Creado el ${String(e.montaje.creadoEn).slice(0, 10)}` : "", [`${e.montaje.clips || 0} clips`, ...(e.montaje.conCancion ? ["Con canción"] : [])]);
    laneM.row.appendChild(item);
  }

  renderCanvasEstudio(r);
}

// [CANVAS DEL ESTUDIO — FASE 1, 2026-12-04] El area de
// trabajo como la aprobo Luis tras estudiar el proceso de
// Buzzy: el estado de la produccion se dibuja como nodos
// movibles conectados por hilos (cada clip cuelga de sus
// personajes, su locacion y el clip anterior), con zoom y
// paneo. El grafo lo deriva el estado (resumen.grafo); las
// posiciones que el usuario acomoda se guardan en
// .editcore/canvas.json y jamas tocan la produccion. El
// tablero anterior queda como vista alternativa.
let estudioVistaActual = "canvas";
let estudioCanvasLocal = { posiciones: {}, vista: { zoom: 1, panX: 0, panY: 0 } };
let estudioCanvasCargadoPara = "";
let estudioCanvasEraVacio = false;
let estudioCanvasDatosListos = "";
let estudioCanvasUltimoEncaje = "";
let estudioCanvasGuardarTimer = null;
let estudioPosNodos = new Map();
let estudioHilosActuales = [];
let estudioNodoSeleccionado = "";
const ESTUDIO_NODO_ANCHO = 250;
const ESTUDIO_NODO_ALTO = { guion: 96, desglose: 330, personaje: 216, locacion: 216, aprobacion: 120, plan: 300, foto: 216, video: 216 };
const ESTUDIO_NODO_ANCHO_POR_TIPO = { plan: 340, desglose: 430 };

async function estudioCargarCanvasLocal(root) {
  const api = estudioApi();
  if (!api || typeof api.leerCanvas !== "function" || !root) return;
  const datos = await api.leerCanvas({ root }).catch(() => null);
  if (datos && typeof datos === "object") {
    estudioCanvasLocal = {
      posiciones: datos.posiciones && typeof datos.posiciones === "object" ? datos.posiciones : {},
      vista: datos.vista && typeof datos.vista === "object" ? datos.vista : { zoom: 1, panX: 0, panY: 0 },
    };
  }
  const v = estudioCanvasLocal.vista || {};
  estudioCanvasEraVacio = !Object.keys(estudioCanvasLocal.posiciones || {}).length
    && (Number(v.zoom) || 1) === 1 && !Number(v.panX) && !Number(v.panY);
  estudioCanvasDatosListos = root;
  if (estudioResumenActual) renderCanvasEstudio(estudioResumenActual);
}

function estudioProgramarGuardarCanvas() {
  if (estudioCanvasGuardarTimer) clearTimeout(estudioCanvasGuardarTimer);
  estudioCanvasGuardarTimer = setTimeout(() => {
    const api = estudioApi();
    const root = String(state.projectRoot || "").trim();
    if (!api || typeof api.guardarCanvas !== "function" || !root) return;
    api.guardarCanvas({ root, datos: estudioCanvasLocal }).catch(() => { /* la vista se reacomoda sola en la proxima carga */ });
  }, 350);
}

function estudioAplicarVistaCanvas() {
  const mundo = $("estudioCanvasMundo");
  if (!mundo) return;
  const v = estudioCanvasLocal.vista || { zoom: 1, panX: 0, panY: 0 };
  mundo.style.transform = `translate(${Number(v.panX) || 0}px, ${Number(v.panY) || 0}px) scale(${Number(v.zoom) || 1})`;
}

function estudioFijarVista(vista) {
  estudioVistaActual = vista === "tablero" ? "tablero" : "canvas";
  const wrap = $("estudioCanvasWrap");
  const tab = $("estudioTablero");
  const bC = $("estudioVistaCanvasBtn");
  const bT = $("estudioVistaTableroBtn");
  if (wrap) wrap.hidden = estudioVistaActual !== "canvas";
  if (tab) tab.hidden = estudioVistaActual !== "tablero";
  if (bC) bC.classList.toggle("estudio-vista-activa", estudioVistaActual === "canvas");
  if (bT) bT.classList.toggle("estudio-vista-activa", estudioVistaActual === "tablero");
  if (estudioVistaActual === "canvas" && estudioResumenActual) renderCanvasEstudio(estudioResumenActual);
}

function estudioEncajarCanvas() {
  // [ENCAJE AL ABRIR, 2026-12-04] Como Buzzy al abrir el
  // proyecto: si el usuario nunca ha acomodado este canvas
  // (sin posiciones ni vista guardadas), la primera vista
  // encaja TODA la produccion en la ventana — el mapa
  // completo de un vistazo, no una esquina al 100%.
  const wrap = $("estudioCanvasWrap");
  if (!wrap || !estudioPosNodos.size) return;
  const ancho = wrap.clientWidth, alto = wrap.clientHeight;
  if (!ancho || !alto) return;
  let maxX = 0, maxY = 0;
  for (const p of estudioPosNodos.values()) {
    maxX = Math.max(maxX, p.x + (p.ancho || ESTUDIO_NODO_ANCHO));
    maxY = Math.max(maxY, p.y + (ESTUDIO_NODO_ALTO[p.tipo] || 200));
  }
  const zoom = Math.min(1, (ancho - 32) / Math.max(1, maxX), (alto - 32) / Math.max(1, maxY));
  estudioCanvasLocal.vista = { zoom: Math.max(0.1, zoom), panX: 16, panY: 16 };
  estudioAplicarVistaCanvas();
}

// [HERRAMIENTAS DE VISTA, 2026-12-07] Los botones de la
// esquina inferior derecha del recuadro (Luis: faltaban
// las herramientas de visualizacion): el zoom paso a paso
// hacia el centro del recuadro — la misma compensacion
// de paneo y los mismos topes que usa la rueda — y la
// vista al 100%. Todo pasa por estudioAplicarVistaCanvas
// y se guarda como la rueda: una sola maquinaria de
// vista, sin duplicar la logica de zoom.
function estudioZoomCanvasPaso(factor) {
  const wrap = $("estudioCanvasWrap");
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  const mx = rect.width / 2, my = rect.height / 2;
  const v = estudioCanvasLocal.vista;
  const z0 = Number(v.zoom) || 1;
  const z1 = Math.min(1.6, Math.max(0.15, z0 * factor));
  if (z1 === z0) return;
  v.panX = mx - (mx - (Number(v.panX) || 0)) * (z1 / z0);
  v.panY = my - (my - (Number(v.panY) || 0)) * (z1 / z0);
  v.zoom = z1;
  estudioAplicarVistaCanvas();
  estudioProgramarGuardarCanvas();
}

function estudioZoomCanvas100() {
  estudioCanvasLocal.vista = { zoom: 1, panX: 0, panY: 0 };
  estudioAplicarVistaCanvas();
  estudioProgramarGuardarCanvas();
}

function estudioPintarHilosCanvas() {
  const svg = $("estudioCanvasHilos");
  if (!svg) return;
  let maxX = 900, maxY = 600;
  for (const [id, p] of estudioPosNodos) {
    maxX = Math.max(maxX, p.x + (p.ancho || ESTUDIO_NODO_ANCHO) + 160);
    maxY = Math.max(maxY, p.y + (ESTUDIO_NODO_ALTO[p.tipo] || 200) + 160);
  }
  svg.setAttribute("width", String(Math.round(maxX)));
  svg.setAttribute("height", String(Math.round(maxY)));
  svg.setAttribute("viewBox", `0 0 ${Math.round(maxX)} ${Math.round(maxY)}`);
  for (const h of estudioHilosActuales) {
    const de = estudioPosNodos.get(h.de);
    const a = estudioPosNodos.get(h.a);
    if (!de || !a || !h.el) continue;
    // El ancla sale por el lado que enfrenta al otro nodo:
    // con la disposicion horizontal las referencias viven
    // arriba y la secuencia avanza a la derecha, y si el
    // usuario reacomoda, el hilo sigue saliendo por el lado
    // correcto.
    const altoDe = ESTUDIO_NODO_ALTO[de.tipo] || 200;
    const altoA = ESTUDIO_NODO_ALTO[a.tipo] || 200;
    const anchoDe = de.ancho || ESTUDIO_NODO_ANCHO;
    const anchoA = a.ancho || ESTUDIO_NODO_ANCHO;
    const cDe = { x: de.x + anchoDe / 2, y: de.y + altoDe / 2 };
    const cA = { x: a.x + anchoA / 2, y: a.y + altoA / 2 };
    const dxT = cA.x - cDe.x, dyT = cA.y - cDe.y;
    let x1, y1, x2, y2, cx1, cy1, cx2, cy2;
    if (Math.abs(dyT) > Math.abs(dxT)) {
      const s = dyT > 0 ? 1 : -1;
      x1 = cDe.x; y1 = de.y + (s > 0 ? altoDe : 0);
      x2 = cA.x; y2 = a.y + (s > 0 ? 0 : altoA);
      const d = Math.max(40, Math.abs(y2 - y1) / 2);
      cx1 = x1; cy1 = y1 + s * d; cx2 = x2; cy2 = y2 - s * d;
    } else {
      const s = dxT > 0 ? 1 : -1;
      x1 = de.x + (s > 0 ? anchoDe : 0); y1 = cDe.y;
      x2 = a.x + (s > 0 ? 0 : anchoA); y2 = cA.y;
      const d = Math.max(40, Math.abs(x2 - x1) / 2);
      cx1 = x1 + s * d; cy1 = y1; cx2 = x2 - s * d; cy2 = y2;
    }
    h.el.setAttribute("d", `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`);
    const tenue = estudioNodoSeleccionado && h.de !== estudioNodoSeleccionado && h.a !== estudioNodoSeleccionado;
    h.el.classList.toggle("hilo-tenue", Boolean(tenue));
  }
}

function estudioSeleccionarNodoCanvas(id) {
  estudioNodoSeleccionado = id || "";
  const cont = $("estudioCanvasNodos");
  if (cont) {
    for (const el of cont.querySelectorAll(".nodo-canvas")) {
      el.classList.toggle("nodo-seleccionado", el.dataset.nodoId === estudioNodoSeleccionado);
    }
  }
  estudioPintarHilosCanvas();
}

// [ACOMODO DETERMINISTA DEL CANVAS, 2026-12-07] Todo
// nodo SIN posicion guardada recibe su celda del orden
// de lectura de la produccion: la zona de referencia al
// inicio (guion y desglose arriba; personajes en fila;
// locaciones y el plan de trabajo en la fila siguiente),
// sin pisar las cadenas, y debajo LOS RENGLONES POR
// TOMA: cada toma es una fila — sus momentos avanzan a
// la DERECHA dentro de su fila, en orden, y al terminar
// la toma la siguiente baja a la fila de abajo, como
// renglones de texto — y dentro de la columna del
// momento su cadena se apila en vertical: plan arriba,
// fotograma en medio, video abajo. Historia de la
// geometria: la primera apilaba los momentos hacia
// abajo (una torre ilegible con 252 momentos) y la
// segunda los puso en una sola banda horizontal
// infinita; Luis juzgo las dos en vivo y dicto esta:
// por tomas, escalonadas. La posicion guardada por id
// estable SIEMPRE manda: el acomodo del usuario es
// suyo. Es la misma geometria que el nacimiento del
// grafo (layoutCanvas en el runtime): una sola disposi-
// cion, nazca el nodo donde nazca. Sin esta funcion, un
// nodo sin guardada caia en la esquina (24,24) y todos se
// amontonaban; y con las cadenas keyadas por su lugar en
// la lista, reemplazar una toma heredaba las posiciones
// de otra. Devuelve un Map id -> {x, y} con la posicion
// final de cada nodo.
function estudioAcomodoCanvas(nodos, posiciones) {
  const guardadas = posiciones && typeof posiciones === "object" ? posiciones : {};
  const lista = Array.isArray(nodos) ? nodos : [];
  const PASO_X = 286;
  // La fila de cada toma y la columna de cada momento:
  // las mismas constantes que layoutCanvas en el
  // runtime. El paso de fila es el alto de una cadena
  // completa (572 hasta el video, mas sus 216 de alto,
  // mas 28 de respiro).
  const Y_RIO = 940;
  const PASO_COL = 400;
  const DESPLAZA_FOTO = 328;
  const DESPLAZA_VIDEO = 572;
  const PASO_FILA = DESPLAZA_VIDEO + 216 + 28;
  const totalLoc = lista.filter((n) => n.tipo === "locacion").length;
  const claves = [];
  const vistas = new Set();
  for (const n of lista) {
    if (n.tipo !== "plan" && n.tipo !== "foto" && n.tipo !== "video") continue;
    const clave = `${Number(n.toma) || 0}:${Number(n.orden) || 0}`;
    if (!vistas.has(clave)) { vistas.add(clave); claves.push(clave); }
  }
  claves.sort((a, b) => {
    const pa = a.split(":"), pb = b.split(":");
    return (Number(pa[0]) - Number(pb[0])) || (Number(pa[1]) - Number(pb[1]));
  });
  // Las claves ya vienen en orden (toma, momento): se
  // agrupan por toma y cada toma recibe su fila — dentro
  // de la fila, la columna del momento es su lugar en la
  // toma, no su lugar en el guion entero.
  const celdaDe = new Map();
  const porToma = new Map();
  for (const clave of claves) {
    const toma = Number(clave.split(":")[0]);
    if (!porToma.has(toma)) porToma.set(toma, []);
    porToma.get(toma).push(clave);
  }
  const listaTomas = [...porToma.keys()];
  listaTomas.forEach((toma, fila) => {
    porToma.get(toma).forEach((clave, j) => {
      celdaDe.set(clave, { x: 24 + j * PASO_COL, y: Y_RIO + fila * PASO_FILA });
    });
  });
  // Un nodo de tipo desconocido cae tras el ultimo
  // momento del ultimo renglon, sin pisar a nadie.
  let finDelMapa = { x: 24, y: Y_RIO };
  if (listaTomas.length) {
    const ultima = listaTomas[listaTomas.length - 1];
    finDelMapa = { x: 24 + porToma.get(ultima).length * PASO_COL, y: Y_RIO + (listaTomas.length - 1) * PASO_FILA };
  }
  let per = 0, loc = 0;
  const salida = new Map();
  for (const n of lista) {
    let celda = null;
    if (n.tipo === "guion") celda = { x: 24, y: 24 };
    else if (n.tipo === "desglose") celda = { x: 300, y: 24 };
    else if (n.tipo === "personaje") { celda = { x: 24 + per * PASO_X, y: 400 }; per += 1; }
    else if (n.tipo === "locacion") { celda = { x: 24 + loc * PASO_X, y: 660 }; loc += 1; }
    else if (n.tipo === "aprobacion") celda = { x: 24 + Math.max(1, totalLoc) * PASO_X, y: 660 };
    else if (n.tipo === "plan" || n.tipo === "foto" || n.tipo === "video") {
      const base = celdaDe.get(`${Number(n.toma) || 0}:${Number(n.orden) || 0}`) || { x: 24, y: Y_RIO };
      celda = { x: base.x, y: n.tipo === "plan" ? base.y : n.tipo === "foto" ? base.y + DESPLAZA_FOTO : base.y + DESPLAZA_VIDEO };
    }
    const g = guardadas[n.id];
    if (g && Number.isFinite(Number(g.x)) && Number.isFinite(Number(g.y))) {
      salida.set(n.id, { x: Number(g.x), y: Number(g.y) });
    } else if (celda) {
      salida.set(n.id, celda);
    } else {
      salida.set(n.id, finDelMapa);
    }
  }
  return salida;
}

function renderCanvasEstudio(r) {
  const wrap = $("estudioCanvasWrap");
  const cont = $("estudioCanvasNodos");
  const svg = $("estudioCanvasHilos");
  if (!wrap || !cont || !svg) return;
  const root = String(state.projectRoot || "").trim();
  if (root && estudioCanvasCargadoPara !== root) {
    estudioCanvasCargadoPara = root;
    estudioCargarCanvasLocal(root);
  }
  const grafo = r?.grafo || { nodos: [], aristas: [] };
  const vacio = $("estudioCanvasVacio");
  if (vacio) vacio.hidden = (grafo.nodos || []).length > 0;
  cont.replaceChildren();
  svg.replaceChildren();
  estudioPosNodos = new Map();
  estudioHilosActuales = [];
  const inicialesDe = (nombre) => String(nombre || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
  const acomodo = estudioAcomodoCanvas(grafo.nodos || [], estudioCanvasLocal.posiciones);
  for (const nodo of grafo.nodos || []) {
    const pos = acomodo.get(nodo.id) || { x: 24, y: 24 };
    const anchoNodo = ESTUDIO_NODO_ANCHO_POR_TIPO[nodo.tipo] || ESTUDIO_NODO_ANCHO;
    estudioPosNodos.set(nodo.id, { x: pos.x, y: pos.y, tipo: nodo.tipo, ancho: anchoNodo });
    const el = document.createElement("article");
    el.className = `nodo-canvas nodo-${nodo.tipo}`;
    el.dataset.nodoId = nodo.id;
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    el.style.width = `${anchoNodo}px`;
    const cab = document.createElement("div");
    cab.className = "nodo-cabecera";
    const tipoTxt = document.createElement("span");
    tipoTxt.className = "nodo-tipo";
    tipoTxt.textContent = { plan: "Plan", foto: "Fotograma", video: "Video", personaje: "Personaje", locacion: "Locación", guion: "Guion", desglose: "Desglose", aprobacion: "Plan de trabajo" }[nodo.tipo] || "Nodo";
    const tit = document.createElement("span");
    tit.className = "nodo-titulo";
    tit.textContent = nodo.titulo || nodo.id;
    cab.append(tipoTxt, tit);
    el.appendChild(cab);
    const chip = (texto) => {
      const s = document.createElement("span");
      s.className = "lienzo-chip";
      s.textContent = texto;
      return s;
    };
    const cajaChips = () => {
      const d = document.createElement("div");
      d.className = "nodo-chips";
      el.appendChild(d);
      return d;
    };
    const mediaImagen = (ruta, enDisco, textoFalta) => {
      const media = document.createElement("div");
      media.className = "nodo-media";
      if (ruta && enDisco === "ok") {
        const img = document.createElement("img");
        img.src = estudioUrlImagen(ruta);
        img.alt = nodo.titulo || "";
        img.addEventListener("error", () => {
          const d = document.createElement("div");
          d.className = "lienzo-sin-foto";
          d.textContent = "La foto no está en el disco";
          media.replaceChildren(d);
        });
        media.appendChild(img);
      } else {
        const d = document.createElement("div");
        d.className = "lienzo-sin-foto";
        const ini = document.createElement("span");
        ini.className = "lienzo-sin-foto-ini";
        ini.textContent = inicialesDe(nodo.titulo);
        const t = document.createElement("span");
        t.className = "lienzo-sin-foto-texto";
        t.textContent = enDisco === "no-esta-en-el-disco" ? "La foto no está en el disco" : textoFalta;
        d.append(ini, t);
        media.appendChild(d);
      }
      el.appendChild(media);
    };
    if (nodo.tipo === "desglose") {
      // El desglose es un documento: se lee con scroll
      // dentro del nodo, sin recortes ni encimados.
      if (nodo.sub) {
        const sub = document.createElement("p");
        sub.className = "nodo-sub nodo-doc-texto";
        sub.textContent = nodo.sub;
        el.appendChild(sub);
      }
    } else if (nodo.tipo === "aprobacion") {
      const est = document.createElement("p");
      est.className = "nodo-estado-grande";
      est.textContent = nodo.aprobado ? "✓ Storyboard aprobado" : "Pendiente de aprobación";
      el.appendChild(est);
      if (nodo.sub) {
        const sub = document.createElement("p");
        sub.className = "nodo-sub";
        sub.textContent = nodo.sub;
        el.appendChild(sub);
      }
    } else if (nodo.tipo === "plan") {
      // El plan es un DOCUMENTO: su descripcion se lee
      // entera en el nodo, no recortada en una tarjeta.
      if (nodo.sub) {
        const sub = document.createElement("p");
        sub.className = "nodo-sub nodo-plan-texto";
        sub.textContent = nodo.sub;
        sub.title = nodo.sub;
        el.appendChild(sub);
      }
      if (nodo.prompt && nodo.prompt !== nodo.sub) {
        const pr = document.createElement("p");
        pr.className = "nodo-sub nodo-plan-prompt";
        pr.textContent = nodo.prompt;
        pr.title = nodo.prompt;
        el.appendChild(pr);
      }
      const chips = cajaChips();
      if (nodo.duracion) chips.appendChild(chip(`${nodo.duracion} s`));
      if (nodo.modo === "IMPLICACION") chips.appendChild(chip("Por implicación"));
      if (nodo.plan) {
        chips.appendChild(chip("Plan generado"));
        if (nodo.plan.dialogo) chips.appendChild(chip(`Diálogo: ${nodo.plan.dialogo} líneas`));
        if (nodo.plan.duracionSugerida && nodo.plan.duracionSugerida !== nodo.duracion) chips.appendChild(chip(`Sugerida: ${nodo.plan.duracionSugerida} s`));
        if (nodo.plan.pendientes) chips.appendChild(chip(`Pendientes del anterior: ${nodo.plan.pendientes}`));
      }
    } else if (nodo.tipo === "foto") {
      mediaImagen(nodo.img, nodo.imgEnDisco, "Sin fotograma todavía");
      const chips = cajaChips();
      chips.appendChild(chip(nodo.imgEnDisco === "ok" ? "Fotograma listo" : nodo.imgEnDisco === "no-esta-en-el-disco" ? "Fotograma no está en el disco" : "Sin fotograma"));
      if (nodo.verificacion) chips.appendChild(chip(nodo.verificacion.cumple ? "Verificado" : "Verificado: no cumple"));
    } else if (nodo.tipo === "video") {
      if (nodo.video && nodo.videoEnDisco === "ok") {
        const v = document.createElement("video");
        v.className = "nodo-video";
        v.preload = "metadata";
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        videoHoverReproducir(v);
        v.src = estudioUrlImagen(nodo.video);
        el.appendChild(v);
      } else {
        const media = document.createElement("div");
        media.className = "nodo-media";
        const d = document.createElement("div");
        d.className = "lienzo-sin-foto";
        const ini = document.createElement("span");
        ini.className = "lienzo-sin-foto-ini";
        ini.textContent = inicialesDe(nodo.titulo);
        const t = document.createElement("span");
        t.className = "lienzo-sin-foto-texto";
        t.textContent = nodo.videoEnDisco === "no-esta-en-el-disco" ? "El video no está en el disco" : "Sin video todavía";
        d.append(ini, t);
        media.appendChild(d);
        el.appendChild(media);
      }
      const chips = cajaChips();
      chips.appendChild(chip(nodo.videoEnDisco === "ok" ? "Video listo" : nodo.videoEnDisco === "no-esta-en-el-disco" ? "Video no está en el disco" : "Sin video"));
      if (nodo.ejecucion === "video") chips.appendChild(chip(nodo.fase ? `Generando video — ${nodo.fase}…` : "Generando video…"));
      if (nodo.video && nodo.videoEnDisco === "ok") {
        // [EL CICLO DE LUIS] El video de cada escena es
        // DESCARGABLE desde su propio nodo del canvas.
        const b = document.createElement("button");
        b.type = "button";
        b.className = "lienzo-descargar nodo-descargar";
        b.textContent = "Descargar";
        b.title = "Descargar a tu carpeta de Descargas";
        b.addEventListener("click", async () => {
          if (!window.editcoreProject?.downloadFile) return;
          b.disabled = true;
          try {
            await window.editcoreProject.downloadFile({ projectRoot: estudioCanvasRoot, path: nodo.video });
            b.textContent = "✓ En Descargas";
          } catch (e) {
            b.disabled = false;
            b.textContent = "Descargar (reintentar)";
            b.title = mensajeErrorIpc(e);
          }
        });
        el.appendChild(b);
      }
    } else if (nodo.img || nodo.ejecucion === "fotograma") {
      mediaImagen(nodo.img, nodo.imgEnDisco, nodo.ejecucion === "fotograma" ? "Componiendo fotograma…" : "Sin foto todavía");
      if (nodo.sub) {
        const sub = document.createElement("p");
        sub.className = "nodo-sub";
        sub.textContent = nodo.sub;
        sub.title = nodo.sub;
        el.appendChild(sub);
      }
    } else if (nodo.sub) {
      const sub = document.createElement("p");
      sub.className = "nodo-sub";
      sub.textContent = nodo.sub;
      sub.title = nodo.sub;
      el.appendChild(sub);
    }
    cont.appendChild(el);
  }
  const NS = "http://www.w3.org/2000/svg";
  for (const arista of grafo.aristas || []) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("class", `hilo hilo-${arista.tipo}`);
    svg.appendChild(p);
    estudioHilosActuales.push({ de: arista.de, a: arista.a, tipo: arista.tipo, el: p });
  }
  estudioAplicarVistaCanvas();
  estudioPintarHilosCanvas();
  // [ENCAJE POR MAYORIA, 2026-12-07] Si la mayoria de los
  // nodos carece de posicion guardada — el mapa se acaba
  // de reacomodar: las cadenas cambiaron de identidad al
  // keyarse por clip, o el proyecto nunca se acomodo — la
  // vista encaja el mapa COMPLETO al abrir, no una esquina
  // al 100%. Se decide con las posiciones ya cargadas y
  // una sola vez por estructura (la firma de ids): los
  // repintados ordinarios no pelean con el zoom del
  // usuario.
  if (root && estudioCanvasCargadoPara === root && estudioCanvasDatosListos === root) {
    const nodosGrafo = grafo.nodos || [];
    const conGuardada = nodosGrafo.filter((n) => estudioCanvasLocal.posiciones[n.id]).length;
    const mayoriaSinGuardar = nodosGrafo.length > 0 && conGuardada * 2 < nodosGrafo.length;
    const firma = nodosGrafo.map((n) => n.id).sort().join("|");
    if (firma && firma !== estudioCanvasUltimoEncaje && (estudioCanvasEraVacio || mayoriaSinGuardar)) {
      estudioCanvasUltimoEncaje = firma;
      estudioCanvasEraVacio = false;
      estudioEncajarCanvas();
    }
  }
  estudioCablearCanvas();
}

function estudioCablearCanvas() {
  const wrap = $("estudioCanvasWrap");
  if (!wrap || wrap.dataset.wired === "1") return;
  wrap.dataset.wired = "1";
  const bC = $("estudioVistaCanvasBtn");
  const bT = $("estudioVistaTableroBtn");
  if (bC) bC.addEventListener("click", () => estudioFijarVista("canvas"));
  if (bT) bT.addEventListener("click", () => estudioFijarVista("tablero"));
  // Las herramientas de la esquina inferior derecha:
  // zoom −, zoom +, Encajar (el encaje existente) y 100%.
  $("estudioZoomMenosBtn")?.addEventListener("click", () => estudioZoomCanvasPaso(0.8));
  $("estudioZoomMasBtn")?.addEventListener("click", () => estudioZoomCanvasPaso(1.25));
  $("estudioEncajarBtn")?.addEventListener("click", () => estudioEncajarCanvas());
  $("estudioZoom100Btn")?.addEventListener("click", () => estudioZoomCanvas100());
  let arrastre = null;
  const aMundo = (ev) => {
    const rect = wrap.getBoundingClientRect();
    const v = estudioCanvasLocal.vista || { zoom: 1, panX: 0, panY: 0 };
    const zoom = Number(v.zoom) || 1;
    return {
      x: (ev.clientX - rect.left - (Number(v.panX) || 0)) / zoom,
      y: (ev.clientY - rect.top - (Number(v.panY) || 0)) / zoom,
    };
  };
  wrap.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    if (ev.target.closest("button, a, input, select, textarea")) return;
    const nodoEl = ev.target.closest(".nodo-canvas");
    const p = aMundo(ev);
    if (nodoEl && !ev.target.closest("video")) {
      const id = nodoEl.dataset.nodoId;
      const pos = estudioPosNodos.get(id);
      if (!pos) return;
      arrastre = { tipo: "nodo", id, el: nodoEl, dx: p.x - pos.x, dy: p.y - pos.y, movio: false };
    } else if (!nodoEl) {
      const v = estudioCanvasLocal.vista;
      arrastre = { tipo: "paneo", sx: ev.clientX, sy: ev.clientY, panX: Number(v.panX) || 0, panY: Number(v.panY) || 0, movio: false };
    }
  });
  window.addEventListener("pointermove", (ev) => {
    if (!arrastre) return;
    if (arrastre.tipo === "nodo") {
      const p = aMundo(ev);
      const pos = estudioPosNodos.get(arrastre.id);
      if (!pos) return;
      pos.x = Math.round(p.x - arrastre.dx);
      pos.y = Math.round(p.y - arrastre.dy);
      arrastre.el.style.left = `${pos.x}px`;
      arrastre.el.style.top = `${pos.y}px`;
      arrastre.movio = true;
      estudioPintarHilosCanvas();
    } else if (arrastre.tipo === "paneo") {
      estudioCanvasLocal.vista.panX = arrastre.panX + (ev.clientX - arrastre.sx);
      estudioCanvasLocal.vista.panY = arrastre.panY + (ev.clientY - arrastre.sy);
      arrastre.movio = true;
      estudioAplicarVistaCanvas();
    }
  });
  window.addEventListener("pointerup", (ev) => {
    if (!arrastre) return;
    const terminado = arrastre;
    arrastre = null;
    if (terminado.tipo === "nodo") {
      const pos = estudioPosNodos.get(terminado.id);
      if (terminado.movio && pos) {
        estudioCanvasLocal.posiciones[terminado.id] = { x: pos.x, y: pos.y };
        estudioProgramarGuardarCanvas();
      } else if (!terminado.movio) {
        estudioSeleccionarNodoCanvas(terminado.id);
      }
    } else if (terminado.tipo === "paneo") {
      if (terminado.movio) estudioProgramarGuardarCanvas();
      else estudioSeleccionarNodoCanvas("");
    }
  });
  wrap.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const rect = wrap.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    const v = estudioCanvasLocal.vista;
    const z0 = Number(v.zoom) || 1;
    const z1 = Math.min(1.6, Math.max(0.15, z0 * (ev.deltaY < 0 ? 1.12 : 0.89)));
    if (z1 === z0) return;
    v.panX = mx - (mx - (Number(v.panX) || 0)) * (z1 / z0);
    v.panY = my - (my - (Number(v.panY) || 0)) * (z1 / z0);
    v.zoom = z1;
    estudioAplicarVistaCanvas();
    estudioProgramarGuardarCanvas();
  }, { passive: false });
}

// [AGENTE DENTRO DEL PANEL, 2026-12-01] Nada de sacar al
// usuario al chat: el panel ejecuta el turno del agente AQUI
// mismo, con el mismo puente y el perfil activo del proyecto
// (patron ya probado en answerAgentWorkflowQuestion), muestra
// el avance en la tarjeta y al terminar se actualiza solo.
let estudioAgenteCorriendo = false;
let estudioEstadoActual = null;

async function estudioEjecutarConAgente(instruccion, idEstado, idBoton, etapas) {
  const root = String(state.projectRoot || "").trim();
  const estadoEl = $(idEstado);
  const boton = $(idBoton);
  if (!root || estudioAgenteCorriendo) return;
  const perfil = resolveActiveChatProfile({ prompt: instruccion, isAgent: true, usesProjectTools: true });
  const providerKey = perfil?.providerKey || loadJson("editcore-chat-config", {}).providerKey || "";
  const providerData = loadJson("editcore-providers", {})[providerKey] || {};
  const baseUrl = perfil?.baseUrl || providerData.baseUrl || PROVIDERS[providerKey]?.baseUrl || "";
  const apiKey = perfil?.apiKey || providerData.apiKey || "";
  const model = perfil?.model || "";
  const mostrar = (texto) => {
    if (estadoEl) {
      estadoEl.hidden = false;
      estadoEl.textContent = texto;
    }
  };
  if (!apiKey || !window.editcoreChat?.chat) {
    mostrar("Falta configurar el proveedor y el modelo del proyecto (se eligen en el chat de EditCoreAI). Sin eso el agente no puede trabajar.");
    return;
  }
  estudioAgenteCorriendo = true;
  if (boton) boton.disabled = true;
  // [INDICADOR DE TRABAJO] El turno es una sola espera: sin
  // movimiento, minutos de texto quieto parecen cuelgue
  // (observacion de Luis en vivo). El indicador gira, nombra
  // la etapa del encargo y cuenta el tiempo real transcurrido.
  const fases = Array.isArray(etapas) && etapas.length ? etapas : ["Trabajando…"];
  const inicio = Date.now();
  let temporizador = null;
  let faseSpan = null;
  let faseManual = "";
  const progreso = (texto) => {
    faseManual = String(texto || "");
    if (faseSpan) faseSpan.textContent = faseManual;
  };
  if (estadoEl) {
    estadoEl.hidden = false;
    estadoEl.innerHTML = "";
    const fila = document.createElement("div");
    fila.className = "estudio-trabajando";
    const giro = document.createElement("span");
    giro.className = "estudio-spinner";
    const fase = document.createElement("span");
    fase.className = "estudio-fase";
    faseSpan = fase;
    const reloj = document.createElement("span");
    reloj.className = "estudio-reloj";
    fila.append(giro, fase, reloj);
    estadoEl.append(fila);
    const pintar = () => {
      const s = Math.floor((Date.now() - inicio) / 1000);
      fase.textContent = faseManual || fases[Math.min(fases.length - 1, Math.floor(s / 7))] || fases[0];
      reloj.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} — no cierres el panel`;
    };
    pintar();
    temporizador = setInterval(pintar, 1000);
  }
  try {
    const result = await window.editcoreChat.chat({
      mode: state.mode,
      baseUrl,
      apiKey,
      model,
      providerKey,
      prompt: instruccion,
      projectRoot: root,
      projectId: activeProject()?.id || "",
      permissionMode: "full",
      history: [],
    });
    const texto = String(result?.text || "").trim();
    mostrar(texto ? `El agente terminó: ${texto.slice(0, 420)}` : "El agente terminó. El panel ya se actualizó con su trabajo.");
    await cargarEstudio();
  } catch (err) {
    mostrar(`El agente no pudo terminar: ${err?.message || String(err)}`);
  } finally {
    if (temporizador) clearInterval(temporizador);
    estudioAgenteCorriendo = false;
    if (boton) boton.disabled = false;
  }
}

$("welcomeStudioBtn")?.addEventListener("click", () => {
  if (String(state.projectRoot || "").trim()) {
    mostrarPanelEstudio();
  } else {
    pickProject()
      .then(() => { if (String(state.projectRoot || "").trim()) mostrarPanelEstudio(); })
      .catch((err) => { $("status").textContent = err?.message || String(err); });
  }
});
$("estudioCerrarBtn")?.addEventListener("click", cerrarPanelEstudio);

// [ACCIONES RAPIDAS DEL LIENZO, 2026-12-02] Como las
// pastillas de Buzzy al pie del lienzo: un toque manda la
// instruccion al director en la conversacion de la
// izquierda — la misma pantalla, sin ir ni volver.
function estudioAccionRapida(texto) {
  send(texto);
}

// [RUTA DIRECTA DE PREPARACION, 2026-12-07] Preparar el
// guion (desglose por momentos + planes de cada toma) es
// calculo determinista sobre el estado: el boton lo
// ejecuta por IPC, SIN turno del agente — pedirlo por el
// chat tardaba minutos en exploraciones alrededor de una
// operacion de milisegundos (juicio en vivo de Luis). Al
// terminar, la vista se refresca desde el estado y la
// linea de estado declara el resultado en una frase. La
// misma ruta sirve al boton por toma del tablero.
let estudioPreparando = false;
async function estudioPrepararDirecto(toma) {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  const linea = $("estudioPrepararEstado");
  const esToma = Number.isInteger(Number(toma)) && Number(toma) >= 1;
  if (!api || !root || typeof api.prepararGuion !== "function" || typeof api.prepararToma !== "function") {
    if (linea) linea.textContent = "La preparación directa no está disponible en esta versión.";
    return;
  }
  if (estudioPreparando) return;
  estudioPreparando = true;
  const botones = [$("estudioAccionPreparar"), ...document.querySelectorAll(".estudio-preparar-toma-btn")];
  for (const b of botones) if (b) b.disabled = true;
  if (linea) linea.textContent = esToma ? `Preparando la Toma ${Number(toma)}…` : "Preparando todo el guion…";
  try {
    const r = esToma ? await api.prepararToma({ root, toma: Number(toma) }) : await api.prepararGuion({ root });
    if (linea) {
      if (r?.ok && esToma) {
        linea.textContent = `Toma ${r.toma}: ${r.momentos} momentos, ${r.planes} planes — ${r.conDialogo} con diálogo, ${r.silenciosos} silenciosos.`;
      } else if (r?.ok) {
        linea.textContent = `Guion preparado: ${r.tomas} tomas, ${r.momentos} momentos, ${r.planes} planes — ${r.conDialogo} con diálogo, ${r.silenciosos} silenciosos${r.fallidas ? ` · ${r.fallidas} tomas no pudieron prepararse` : ""}.`;
      } else {
        linea.textContent = r?.error || "La preparación no pudo completarse.";
      }
    }
  } catch (err) {
    if (linea) linea.textContent = err?.message || String(err);
  } finally {
    estudioPreparando = false;
    for (const b of botones) if (b) b.disabled = false;
  }
  await cargarEstudio().catch(() => { /* la linea de estado ya declaro el resultado */ });
}
$("estudioAccionPreparar")?.addEventListener("click", () => { estudioPrepararDirecto(); });
$("estudioAccionProducir")?.addEventListener("click", () => estudioAccionRapida("Produce el alcance confirmado de esta producción, empezando por la muestra, y detente en cada compuerta de gasto."));
$("estudioAccionMontar")?.addEventListener("click", () => estudioAccionRapida("Monta lo que ya está producido: une los clips con video del alcance confirmado y entrégame el montaje."));

// [ZOOM DE FOTO] Un solo listener delegado en el panel:
// clic en el retrato de un personaje, la placa de una
// locacion o el fotograma de un clip lo abre a vista
// completa (con el nombre de su tarjeta al pie); clic en
// el fondo lo cierra. Detalle pedido por Luis: las fotos
// se veian solo en miniatura, sin forma de ver el detalle.
function estudioAbrirZoom(src, pie) {
  const zoom = $("estudioZoom");
  const img = $("estudioZoomImg");
  const pieEl = $("estudioZoomPie");
  if (!zoom || !img || !src) return;
  img.src = src;
  if (pieEl) pieEl.textContent = pie ? `${pie} — clic para cerrar` : "Clic para cerrar";
  zoom.hidden = false;
}
function estudioCerrarZoom() {
  const zoom = $("estudioZoom");
  if (zoom) zoom.hidden = true;
}
$("estudioPanel")?.addEventListener("click", (ev) => {
  const img = ev.target?.closest?.(".estudio-pj-foto img, .estudio-clip-foto img");
  if (!img) return;
  const tarjeta = img.closest(".estudio-item");
  const nombre = tarjeta?.querySelector("h4")?.textContent || "";
  estudioAbrirZoom(img.src, nombre);
});
$("estudioZoom")?.addEventListener("click", estudioCerrarZoom);
// [PASO EN UNA SOLA LLAMADA, 2026-12-01] La biblia y el
// storyboard NO deben ser un turno de agente que lee el guion
// en ~15 rebanadas (cada rebanada es una ida y vuelta completa
// al modelo: minutos). El panel ya tiene el guion en codigo:
// lo lee entero por IPC, hace UNA llamada al modelo con el
// texto completo y una orden de salida JSON estricta, valida
// la forma y guarda el panel mismo por el puente del Estudio.
// Determinista al guardar, una sola llamada al pensar.
// [RESCATE-JSON-INICIO]
// El modelo a veces devuelve el JSON truncado (la biblia de
// 19 personajes es una respuesta larga) y el parseo estricto
// lo tiraba TODO (<<el modelo no devolvio el formato>>, visto
// en vivo el 2026-12-02). Rescate determinista: si el parseo
// estricto falla, se recorren los cierres de elementos
// completos y se prueba el prefijo mas largo que parsea al
// cerrar la pila: se recuperan los objetos COMPLETOS y se
// pierde solo el elemento truncado del final.
function estudioRescatarJson(texto) {
  const s = String(texto || "");
  const desde = s.indexOf("{");
  if (desde < 0) return null;
  const cuerpo = s.slice(desde);
  const hasta = cuerpo.lastIndexOf("}");
  if (hasta > 0) {
    try {
      return JSON.parse(cuerpo.slice(0, hasta + 1));
    } catch { /* cae al rescate */ }
  }
  const candidatos = [];
  const pila = [];
  let enCadena = false;
  let escape = false;
  for (let i = 0; i < cuerpo.length; i++) {
    const ch = cuerpo[i];
    if (enCadena) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') enCadena = false;
      continue;
    }
    if (ch === '"') { enCadena = true; continue; }
    if (ch === "{" || ch === "[") { pila.push(ch); continue; }
    if (ch === "}" || ch === "]") {
      pila.pop();
      if (pila.length >= 1) candidatos.push({ pos: i, pila: pila.slice() });
    }
  }
  for (let k = candidatos.length - 1; k >= 0; k--) {
    const { pos, pila: p2 } = candidatos[k];
    const cierres = p2.slice().reverse().map((c) => (c === "{" ? "}" : "]")).join("");
    try {
      const obj = JSON.parse(cuerpo.slice(0, pos + 1) + cierres);
      if (obj && typeof obj === "object") return obj;
    } catch { /* siguiente candidato */ }
  }
  return null;
}
// [RESCATE-JSON-FIN]

// Las imagenes del panel viven como archivos del proyecto:
// la tarjeta las pinta con file:// (la app ya carga asi sus
// vistas previas). URLs http/data pasan tal cual.
function estudioUrlImagen(ruta) {
  const r = String(ruta || "").trim();
  if (!r) return "";
  if (/^(https?:|data:|file:)/i.test(r)) return r;
  const norm = r.replace(/\\/g, "/");
  // [RUTA RELATIVA RESUELTA, 2026-12-02] El estado guarda
  // las rutas RELATIVAS al proyecto ("public/assets/x.jpg")
  // y esta funcion las trataba como absolutas: armaba
  // file:///public/assets/... (la raiz del disco) y ninguna
  // foto abria jamas, con cualquier boton de refresco. Ahora
  // la ruta relativa se resuelve contra la raiz del proyecto
  // activo y cada segmento se codifica (espacios, acentos y
  // la enie de los nombres reales de archivo).
  const esAbsoluta = /^[a-zA-Z]:\//.test(norm) || norm.startsWith("/");
  const raiz = String(state.projectRoot || "").replace(/\\/g, "/").replace(/\/+$/, "");
  const absoluta = esAbsoluta || !raiz ? norm.replace(/^\/+/, "") : `${raiz}/${norm.replace(/^\/+/, "")}`;
  const codificada = absoluta.split("/").map((seg, k) => (k === 0 && /^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg))).join("/");
  return `file:///${codificada}`;
}

function estudioPerfilModelo() {
  const perfil = resolveActiveChatProfile({ prompt: "CineditCore", isAgent: false, usesProjectTools: false });
  const providerKey = perfil?.providerKey || loadJson("editcore-chat-config", {}).providerKey || "";
  const providerData = loadJson("editcore-providers", {})[providerKey] || {};
  return {
    providerKey,
    baseUrl: perfil?.baseUrl || providerData.baseUrl || PROVIDERS[providerKey]?.baseUrl || "",
    apiKey: perfil?.apiKey || providerData.apiKey || "",
    model: perfil?.model || "",
  };
}

async function estudioLlamarModelo(prompt) {
  const { providerKey, baseUrl, apiKey, model } = estudioPerfilModelo();
  if (!apiKey || !window.editcoreChat?.chat) {
    throw new Error("Falta configurar el proveedor y el modelo del proyecto (se eligen en el chat de EditCoreAI).");
  }
  const result = await window.editcoreChat.chat({
    mode: state.mode,
    baseUrl,
    apiKey,
    model,
    providerKey,
    prompt,
    projectRoot: String(state.projectRoot || "").trim(),
    projectId: activeProject()?.id || "",
    permissionMode: "readonly",
    history: [],
  });
  return String(result?.text || "");
}

async function estudioPasoConModelo({ idEstado, idBoton, etapas, construirPrompt, guardar, textoExito, despues }) {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  const estadoEl = $(idEstado);
  const boton = $(idBoton);
  if (!api || !root || estudioAgenteCorriendo) return;
  const mostrar = (texto) => {
    if (estadoEl) {
      estadoEl.hidden = false;
      estadoEl.textContent = texto;
    }
  };
  const { providerKey, baseUrl, apiKey, model } = estudioPerfilModelo();
  if (!apiKey || !window.editcoreChat?.chat) {
    mostrar("Falta configurar el proveedor y el modelo del proyecto (se eligen en el chat de EditCoreAI). Sin eso no se puede construir este paso.");
    return;
  }
  estudioAgenteCorriendo = true;
  if (boton) boton.disabled = true;
  const fases = Array.isArray(etapas) && etapas.length ? etapas : ["Trabajando…"];
  const inicio = Date.now();
  let temporizador = null;
  let faseSpan = null;
  let faseManual = "";
  const progreso = (texto) => {
    faseManual = String(texto || "");
    if (faseSpan) faseSpan.textContent = faseManual;
  };
  if (estadoEl) {
    estadoEl.hidden = false;
    estadoEl.innerHTML = "";
    const fila = document.createElement("div");
    fila.className = "estudio-trabajando";
    const giro = document.createElement("span");
    giro.className = "estudio-spinner";
    const fase = document.createElement("span");
    fase.className = "estudio-fase";
    faseSpan = fase;
    const reloj = document.createElement("span");
    reloj.className = "estudio-reloj";
    fila.append(giro, fase, reloj);
    estadoEl.append(fila);
    const pintar = () => {
      const s = Math.floor((Date.now() - inicio) / 1000);
      fase.textContent = faseManual || fases[Math.min(fases.length - 1, Math.floor(s / 7))] || fases[0];
      reloj.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} — no cierres el panel`;
    };
    pintar();
    temporizador = setInterval(pintar, 1000);
  }
  try {
    const prompt = await construirPrompt(api, root);
    if (!prompt) return false;
    const pedir = (p) => window.editcoreChat.chat({
      mode: state.mode,
      baseUrl,
      apiKey,
      model,
      providerKey,
      prompt: p,
      projectRoot: root,
      projectId: activeProject()?.id || "",
      permissionMode: "readonly",
      history: [],
    });
    let result = await pedir(prompt);
    let datos = estudioRescatarJson(result?.text || "");
    if (!datos) {
      // Un reintento automatico con la orden reforzada: la
      // varianza del modelo no la paga el usuario pulsando
      // otra vez a ciegas.
      progreso("El modelo no devolvió el formato; reintentando una vez…");
      result = await pedir(`${prompt}\n\nIMPORTANTE: responde SOLO el JSON, sin texto antes ni despues, sin explicaciones.`);
      datos = estudioRescatarJson(result?.text || "");
    }
    if (!datos) {
      mostrar("El modelo no devolvió el formato esperado y no se guardó nada. Pulsa el botón para intentarlo de nuevo.");
      return false;
    }
    const guardado = await guardar(api, root, datos);
    if (!guardado?.ok) {
      mostrar(`No se pudo guardar: ${guardado?.error || "error desconocido"}. Nada quedó a medias.`);
      return false;
    }
    // [IMAGENES AUTOMATICAS] Retratos/fotogramas: la regla de
    // Luis es que la biblia y el storyboard NACEN con imagen,
    // no como paso posterior. El gancho genera y fusiona.
    const extra = typeof despues === "function" ? await despues(api, root, datos, progreso) : null;
    mostrar(textoExito(datos, extra));
    await cargarEstudio();
    return true;
  } catch (err) {
    mostrar(`No se pudo completar: ${err?.message || String(err)}`);
    return false;
  } finally {
    if (temporizador) clearInterval(temporizador);
    estudioAgenteCorriendo = false;
    if (boton) boton.disabled = false;
  }
}

async function estudioGenerarRetratos(api, root, datos, progreso) {
  const retratos = {};
  const referencias = {};
  let fallos = 0;
  let primerError = "";
  const personajes = Array.isArray(datos.biblia) ? datos.biblia : [];
  const locaciones = Array.isArray(datos.locaciones) ? datos.locaciones : [];
  const total = personajes.length + locaciones.length;
  let van = 0;
  for (const per of personajes) {
    van += 1;
    progreso(`Generando retratos y locaciones… ${van} de ${total} (${per.nombre})`);
    const r = await api.generarImagen({ root, nombre: `retrato-${per.nombre}`, tamano: "portrait_4_3", prompt: estudioPromptRetrato(per.bloque, estudioEstadoActual) }).catch(() => null);
    if (r?.ok && r.ruta) retratos[per.nombre] = r.ruta; else { fallos += 1; if (!primerError) primerError = r?.message || r?.error || "sin detalle del generador"; }
  }
  for (const loc of locaciones) {
    van += 1;
    progreso(`Generando retratos y locaciones… ${van} de ${total} (${loc.nombre})`);
    const r = await api.generarImagen({ root, nombre: `locacion-${loc.nombre}`, tamano: "landscape_16_9", prompt: estudioPromptLocacion(loc.bloque, estudioEstadoActual) }).catch(() => null);
    if (r?.ok && r.ruta) referencias[loc.nombre] = r.ruta; else { fallos += 1; if (!primerError) primerError = r?.message || r?.error || "sin detalle del generador"; }
  }
  if (Object.keys(retratos).length || Object.keys(referencias).length) {
    await api.guardarRetratos({ root, retratos, referencias });
  }
  return { retratos: Object.keys(retratos).length, referencias: Object.keys(referencias).length, fallos, primerError };
}

// [PERSONAJES DEL CLIP] TODOS los personajes de la
// biblia presentes en el clip (su nombre viaja en el
// prompt o la descripcion, en los bloques fijos), en el
// orden en que el texto los nombra. El fotograma
// compuesto necesita la lista completa: la escena se
// genera de texto y la cara de CADA uno se sustituye
// encima, en este orden.
function estudioReferenciasDeClip(clip, biblia) {
  const texto = `${clip?.prompt || ""}\n${clip?.descripcion || ""}`;
  if (!texto.trim()) return [];
  const refs = [...(biblia || [])]
    .filter((x) => x?.nombre && (x?.hoja || x?.retrato) && texto.includes(x.nombre))
    .map((x) => ({ nombre: x.nombre, ruta: x.hoja || x.retrato, en: texto.indexOf(x.nombre) }))
    .sort((a, b) => a.en - b.en)
    .map(({ nombre, ruta }) => ({ nombre, ruta }));
  // La placa de la locacion del clip viaja como ultima
  // referencia: el lugar tambien es un activo bloqueado.
  const loc = [...(estudioEstadoActual?.locaciones || [])]
    .filter((x) => x?.nombre && x?.referencia && texto.includes(x.nombre))
    .sort((a, b) => texto.indexOf(a.nombre) - texto.indexOf(b.nombre))[0];
  if (loc) refs.push({ nombre: loc.nombre, ruta: loc.referencia });
  return refs;
}

function estudioReferenciaDeClip(clip, biblia) {
  return estudioReferenciasDeClip(clip, biblia)[0] || null;
}

// [PROCEDENCIA DEL FOTOGRAMA COMPUESTO] La firma de
// nacimiento de un fotograma: la version del pipeline
// (v2 = escena de texto + caras sustituidas) y las fotos
// exactas que lo componen, en orden. Si cualquier foto
// cambia en la biblia, la firma vigente difiere y el
// fotograma se detecta como version anterior.
function estudioProcedenciaDeClip(clip, biblia) {
  const refs = estudioReferenciasDeClip(clip, biblia);
  if (!refs.length) return "";
  return `v2|${refs.map((r) => r.ruta).join("|")}`;
}

// [FOTOGRAMA DESACTUALIZADO] Compara la foto con la que
// se hizo el fotograma (fotogramaRef, anotada al generarlo)
// contra la foto VIGENTE de su personaje en la biblia. Si
// difieren — o si el fotograma se hizo sin ninguna foto de
// la biblia (los de texto) — el fotograma quedo anterior:
// su tarjeta lo marca y la regeneracion lo rehace. Asi el
// sistema se entera solo de que fotos cambiaron.
function estudioFotogramaDesactualizado(clip, biblia) {
  if (!clip?.fotograma) return null;
  const refs = estudioReferenciasDeClip(clip, biblia);
  if (!refs.length) return null;
  if (clip.fotogramaRef === "v2|implicacion") return null;
  if ((clip.fotogramaRef || "") === estudioProcedenciaDeClip(clip, biblia)) return null;
  return clip.fotogramaRef
    ? { motivo: "cambio", nombre: refs[0].nombre }
    : { motivo: "sin-referencia", nombre: refs[0].nombre };
}

// [UN FOTOGRAMA, UNA OPERACION] Todo fotograma nace por
// esta unica via: (1) la escena compuesta (texto + caras
// de la biblia); (2) si el proveedor la rechaza — su
// filtro suele comerse las escenas de implicacion — la
// puesta filmable por implicacion: el escenario vacio y
// los objetos, sin personas. Si ambas caen, el error
// vuelve declarado con los dos pasos: un clip jamas queda
// sin fotograma en silencio.
// [DIRECCION DE CASTING] El look de los personajes es
// una decision del proyecto (Paso 4), no un hueco que el
// generador rellena con su estereotipo: se aplica POR
// CODIGO en cada retrato y cada escena. Sin esta linea,
// "Mexican" a secas producia personajes que el usuario no
// reconoce como mexicanos (juicio de Luis, 2026-12-02).
const ESTUDIO_CASTING_DEFECTO = "Mexican mestizo from northern Mexico (Sinaloa), light-to-medium warm brown skin, natural Mexican features, photorealistic.";
function estudioCastingDe(e) {
  const c = String(e?.ajustes?.casting || "").trim();
  return c || ESTUDIO_CASTING_DEFECTO;
}
function estudioConCasting(prompt, e) {
  const casting = estudioCastingDe(e);
  const base = String(prompt || "");
  return base.includes(casting) ? base : `${base} Casting: ${casting}.`;
}
// [ESTILO VISUAL DEL PROYECTO] Decision del Paso 4 que
// se IMPONE por codigo en cada retrato, locacion y
// fotograma (orden de Luis, 2026-12-02): si la historia
// es con personas reales, todo sale fotorrealista; si se
// pide dibujos animados, todo sale animado. Nunca se
// mezcla: el estilo no es una sugerencia al generador,
// es parte fija de cada prompt que sale de la app.
const ESTUDIO_ESTILOS = {
  real: { retrato: "Studio photograph of a real person", escena: "Live action film still, photorealistic, real people, shot on camera, natural skin texture." },
  animado: { retrato: "2D animated character portrait, hand-drawn cartoon style, flat colors, clean line art", escena: "2D animated cartoon film still, hand-drawn animation, flat colors, clean line art." },
  "3d": { retrato: "3D animated character portrait, CGI render, stylized 3D animation film look", escena: "3D animated film still, CGI render, stylized 3D animation film look." },
  anime: { retrato: "Anime character portrait, Japanese anime style, cel shading, clean lines", escena: "Anime film still, Japanese anime style, cel shading, clean lines." },
};
function estudioEstiloDe(e) {
  const k = String(e?.ajustes?.estilo || "real");
  return ESTUDIO_ESTILOS[k] ? k : "real";
}
function estudioConEstilo(prompt, e) {
  const frag = ESTUDIO_ESTILOS[estudioEstiloDe(e)].escena;
  const base = String(prompt || "");
  return base.includes(frag) ? base : `${base} ${frag}`;
}
function estudioPromptLocacion(bloque, e) {
  const k = estudioEstiloDe(e);
  const cierre = k === "real" ? "photorealistic, cinematic wide establishing shot." : ESTUDIO_ESTILOS[k].escena;
  return `${bloque} Empty film location, no people, ${cierre}`;
}

function estudioPromptRetrato(bloque, e) {
  // [RETRATO FOTOGRAFICO, NO DISENO DE PERSONAJE] La
  // version anterior decia "character reference portrait
  // for a film production bible" y cerraba con una lista
  // de negaciones (NOT cartoon, NOT Pixar): flux ignora
  // las negaciones y la frase de "referencia de personaje"
  // empuja a diseno de animacion — la biblia regenerada
  // salio mezclada (fotos, Pixar y torsos sin cabeza,
  // juicio de Luis 2026-12-02). Este prompt es SOLO
  // lenguaje fotografico positivo, con la cara y el
  // encuadre al frente.
  const k = estudioEstiloDe(e);
  const base = estudioConCasting(bloque, e);
  const fidelidad = "Follow the written description exactly: age, hair length and style, clothing and features as written.";
  if (k === "real") return `Studio photograph of a real person: ${base} Head and shoulders portrait, the face fully visible and looking at the camera, neutral gray studio background, natural skin texture with pores, realistic facial proportions, photographic light, shot on an 85mm lens, photorealistic photograph. ${fidelidad}`;
  return `${ESTUDIO_ESTILOS[k].retrato}: ${base} Head and shoulders portrait, the face fully visible and looking at the camera, plain gray background, consistent character design. ${fidelidad}`;
}

async function estudioGenerarUnFotograma(api, root, clip, biblia, tamano, nombre) {
  const refs = estudioReferenciasDeClip(clip, biblia);
  const r1 = await api.generarImagen({ root, nombre, tamano, prompt: estudioConEstilo(estudioConCasting(clip.prompt, estudioEstadoActual), estudioEstadoActual), referenciasRutas: refs.map((x) => x.ruta), formato: String(estudioEstadoActual?.ajustes?.formato || "") }).catch(() => null);
  if (r1?.ok && r1.ruta) return { ok: true, ruta: r1.ruta, procedencia: r1.conReferencia ? estudioProcedenciaDeClip(clip, biblia) : "", error: "" };
  const error1 = r1?.message || r1?.error || "sin detalle del generador";
  const seguro = `Empty setting, no people, no persons, no children in the frame. ${clip.prompt} Symbolic implication staging: only the location and the objects, the moment suggested by the place alone, cinematic film still, photorealistic.`;
  const r2 = await api.generarImagen({ root, nombre, tamano, prompt: seguro, referenciasRutas: [] }).catch(() => null);
  if (r2?.ok && r2.ruta) return { ok: true, ruta: r2.ruta, procedencia: "v2|implicacion", error: "" };
  return { ok: false, ruta: "", procedencia: "", error: `${error1} / respaldo por implicacion: ${r2?.message || r2?.error || "sin detalle del generador"}` };
}

async function estudioGenerarFotogramas(api, root, datos, progreso) {
  const r0 = await api.resumen({ root }).catch(() => null);
  const formato = r0?.estado?.ajustes?.formato || "9:16";
  const biblia = r0?.estado?.biblia || [];
  const tamano = formato === "16:9" ? "landscape_16_9" : formato === "1:1" ? "square" : "portrait_16_9";
  const fotogramas = {};
  const referencias = {};
  const errores = {};
  let fallos = 0;
  let primerError = "";
  let conReferencia = 0;
  const clips = Array.isArray(datos.clips) ? datos.clips : [];
  for (let i = 0; i < clips.length; i += 1) {
    const idx = Number.isInteger(clips[i]._indice) ? clips[i]._indice : i;
    const refs = estudioReferenciasDeClip(clips[i], biblia);
    progreso(`Generando los fotogramas del storyboard… ${i + 1} de ${clips.length}${refs.length ? ` (escena + las caras de ${refs.map((r) => r.nombre).join(", ")})` : ""}`);
    const u = await estudioGenerarUnFotograma(api, root, clips[i], biblia, tamano, `fotograma-t${clips[i].toma || 0}-${idx + 1}`);
    if (u.ok) { fotogramas[idx] = u.ruta; referencias[idx] = u.procedencia; if (u.procedencia && u.procedencia !== "v2|implicacion") conReferencia += 1; } else { fallos += 1; errores[idx] = u.error; if (!primerError) primerError = u.error; }
  }
  if (Object.keys(fotogramas).length || Object.keys(errores).length) await api.guardarFotogramas({ root, fotogramas, referencias, errores });
  return { fotogramas: Object.keys(fotogramas).length, fallos, primerError, conReferencia };
}

// [PRODUCIR UN CLIP] La unidad de juicio completa: del
// fotograma al video, con los personajes creados. El
// boton declara el costo antes del clic; el resultado se
// declara y el video queda reproducible en la tarjeta.
async function estudioProducirClip(indice, boton) {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  const e = estudioEstadoActual;
  if (!api?.generarVideoClip || !root || !e || estudioAgenteCorriendo) return;
  estudioAgenteCorriendo = true;
  const etiqueta = boton ? boton.textContent : "";
  if (boton) { boton.disabled = true; boton.textContent = "Creando el video…"; }
  const trabajo = estudioMostrarTrabajo("estudioAgenteEstado3", ["Enviando el fotograma como primer cuadro…", "Wan esta animando el clip (1 a 3 minutos)…", "Descargando el MP4 al proyecto…"]);
  try {
    const r = await api.generarVideoClip({ root, indice });
    trabajo.detener();
    if (!r?.ok) throw new Error(r?.error || r?.message || "sin detalle del generador");
    await cargarEstudio();
    estudioAvisar("estudioAgenteEstado3", `Video del clip ${indice + 1} creado y guardado en el proyecto: ya se reproduce en su tarjeta. Juzgalo completo: si los personajes y el movimiento son los esperados, la cadena de creacion funciona.`);
  } catch (err) {
    trabajo.detener();
    estudioAvisar("estudioAgenteEstado3", `El video del clip ${indice + 1} NO se creo: ${err?.message || String(err)}`);
  } finally {
    if (boton) { boton.disabled = false; boton.textContent = etiqueta; }
    estudioAgenteCorriendo = false;
  }
}

// [HOJA DE PERSONAJE] El activo bloqueado del personaje:
// nace de su retrato aprobado (una sola generacion) y de
// ahi viaja como referencia a cada fotograma.
async function estudioGenerarHoja(nombre, boton) {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  if (!api?.generarHoja || !root || estudioAgenteCorriendo) return;
  estudioAgenteCorriendo = true;
  const etiqueta = boton ? boton.textContent : "";
  if (boton) { boton.disabled = true; boton.textContent = "Creando su hoja…"; }
  const trabajo = estudioMostrarTrabajo("estudioAgenteEstado2", ["Leyendo su retrato aprobado…", "Generando la hoja: frente, perfil y 3/4…", "Guardando la hoja en su tarjeta…"]);
  try {
    const r = await api.generarHoja({ root, nombre });
    trabajo.detener();
    if (!r?.ok) throw new Error(r?.error || r?.message || "sin detalle del generador");
    await cargarEstudio();
    estudioAvisar("estudioAgenteEstado2", `Hoja de ${nombre} creada: desde ahora es la referencia que viaja a sus fotogramas.`);
  } catch (err) {
    trabajo.detener();
    estudioAvisar("estudioAgenteEstado2", `La hoja de ${nombre} NO se creo: ${err?.message || String(err)}`);
  } finally {
    if (boton) { boton.disabled = false; boton.textContent = etiqueta; }
    estudioAgenteCorriendo = false;
  }
}

// [MODIFICAR CON IA] Cada tarjeta acepta el cambio en
// palabras del usuario (cara, vestimenta, complexion;
// decoracion, iluminacion, dia/noche/atardecer): una llamada
// reescribe la entrada (descripcion en espanol para el
// usuario + texto tecnico en ingles para el motor) y su
// imagen se regenera con el cambio aplicado.
// [TRABAJO VISIBLE] Indicador compartido del panel:
// circulo girando, etapa nombrada y reloj real dentro de
// la linea de estado del paso. Lo usa <<Modificar con IA>>;
// los pasos grandes usan el suyo dentro de
// estudioPasoConModelo. Sin esto, una modificacion parecia
// no hacer nada mientras corria (queja de Luis en vivo).
function estudioMostrarTrabajo(idEstado, fases) {
  const estadoEl = $(idEstado);
  if (!estadoEl) return { progreso: () => {}, detener: () => {} };
  estadoEl.hidden = false;
  estadoEl.innerHTML = "";
  const fila = document.createElement("div");
  fila.className = "estudio-trabajando";
  const giro = document.createElement("span");
  giro.className = "estudio-spinner";
  const fase = document.createElement("span");
  fase.className = "estudio-fase";
  const reloj = document.createElement("span");
  reloj.className = "estudio-reloj";
  fila.append(giro, fase, reloj);
  estadoEl.append(fila);
  const inicio = Date.now();
  const lista = Array.isArray(fases) && fases.length ? fases : ["Trabajando\u2026"];
  let manual = "";
  const pintar = () => {
    const seg = Math.floor((Date.now() - inicio) / 1000);
    fase.textContent = manual || lista[Math.min(lista.length - 1, Math.floor(seg / 7))] || lista[0];
    reloj.textContent = `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")} \u2014 no cierres el panel`;
  };
  pintar();
  const temporizador = setInterval(pintar, 1000);
  return {
    progreso: (t) => { manual = String(t || ""); if (manual) fase.textContent = manual; },
    detener: () => { clearInterval(temporizador); },
  };
}

function estudioAvisar(idEstado, texto) {
  const el = $(idEstado);
  if (el) {
    el.hidden = false;
    el.textContent = texto;
  }
}

// [FOTO DEL USUARIO] <<Subir mi foto>>: el usuario crea
// su imagen donde quiera (p. ej. Gemini) y la pone el
// mismo en la tarjeta. La foto subida ES la referencia
// oficial: se copia al proyecto y se respeta tal cual,
// sin regenerarla ni reinterpretarla; al producir, esa
// imagen manda (regla de Luis de imagen->video).
function estudioSubirFoto(tipo, indice, boton) {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  const e = estudioEstadoActual;
  if (!api || !root || !e) return;
  const idEstado = tipo === "clip" ? "estudioAgenteEstado3" : "estudioAgenteEstado2";
  const selector = document.createElement("input");
  selector.type = "file";
  selector.accept = "image/png,image/jpeg,image/webp";
  selector.addEventListener("change", async () => {
    const archivo = selector.files?.[0];
    if (!archivo) return;
    if (boton) boton.disabled = true;
    try {
      const datosUrl = await new Promise((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => resolve(String(lector.result || ""));
        lector.onerror = () => reject(new Error("No se pudo leer el archivo elegido."));
        lector.readAsDataURL(archivo);
      });
      const datosBase64 = datosUrl.split(",")[1] || "";
      const extension = (archivo.name.split(".").pop() || "").toLowerCase();
      let nombreItem = "la tarjeta";
      let nombreArchivo = "foto";
      if (tipo === "clip") {
        nombreItem = `el clip ${indice + 1}`;
        nombreArchivo = `fotograma-clip-${indice + 1}`;
      } else if (tipo === "locacion") {
        nombreItem = e.locaciones?.[indice]?.nombre || nombreItem;
        nombreArchivo = nombreItem;
      } else {
        nombreItem = e.biblia?.[indice]?.nombre || nombreItem;
        nombreArchivo = nombreItem;
      }
      const subida = await api.guardarFotoSubida({ root, nombre: nombreArchivo, extension, datosBase64 });
      if (!subida?.ok || !subida.ruta) throw new Error(subida?.error || "No se pudo guardar tu foto en el proyecto.");
      if (tipo === "clip") {
        await api.guardarFotogramas({ root, fotogramas: { [indice]: subida.ruta } });
      } else if (tipo === "locacion") {
        await api.guardarRetratos({ root, referencias: { [nombreItem]: subida.ruta } });
      } else {
        await api.guardarRetratos({ root, retratos: { [nombreItem]: subida.ruta } });
      }
      let desactualizados = 0;
      if (tipo !== "clip") {
        const bibliaNueva = (e.biblia || []).map((x) => x.nombre === nombreItem ? { ...x, retrato: subida.ruta } : x);
        for (const c of e.storyboard?.clips || []) {
          if (!c.fotograma || tipo === "locacion") continue;
          const refsNuevas = estudioReferenciasDeClip(c, bibliaNueva);
          if (refsNuevas.some((r) => r.nombre === nombreItem) && (c.fotogramaRef || "") !== estudioProcedenciaDeClip(c, bibliaNueva)) desactualizados += 1;
        }
      }
      await cargarEstudio();
      estudioAvisar(idEstado, `Tu foto quedo puesta en ${nombreItem} tal cual la subiste: es su referencia oficial y se respeta sin cambios.${desactualizados ? ` ${desactualizados} fotograma(s) del storyboard quedaron desactualizados con esta foto nueva: se rehacen en el Paso 3 con «Regenerar fotogramas con la biblia».` : ""}`);
    } catch (err) {
      estudioAvisar(idEstado, `Subir mi foto: ${err?.message || String(err)}`);
    } finally {
      if (boton) boton.disabled = false;
    }
  });
  selector.click();
}

async function estudioModificarConIA(tipo, indice, cambio, boton) {
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  const e = estudioEstadoActual;
  if (!api || !root || !e || estudioAgenteCorriendo) return;
  const texto = String(cambio || "").trim();
  // [MODIFICAR SIN INSTRUCCION] Casilla vacia NO es un
  // error ni un clic muerto: significa <<rehaz la foto tal
  // cual, con la referencia vigente de la biblia>>. La
  // version anterior retornaba en silencio y el boton
  // parecia roto (juzgado en vivo por Luis: <<al darle
  // clic no pasa nada>>). Con texto se reescribe la
  // tarjeta; sin texto se salta directo a la foto.
  const idEstado = tipo === "clip" ? "estudioAgenteEstado3" : "estudioAgenteEstado2";
  estudioAgenteCorriendo = true;
  const etiqueta = boton ? boton.textContent : "";
  if (boton) { boton.disabled = true; boton.textContent = "Aplicando el cambio\u2026"; }
  const trabajo = estudioMostrarTrabajo(idEstado, texto ? [
    "Leyendo tu cambio\u2026",
    "Reescribiendo la tarjeta con la IA\u2026",
    "Generando la foto nueva\u2026",
    "Guardando en el proyecto\u2026",
  ] : [
    "Generando la foto nueva con la referencia de la biblia\u2026",
    "Guardando en el proyecto\u2026",
  ]);
  try {
    let nombreItem = "";
    let fotoOk = false;
    let fotoError = "";
    let paseNota = "";
    if (tipo === "clip") {
      const clips = (e.storyboard?.clips || []).map((c) => ({ ...c }));
      const clip = clips[indice];
      if (!clip) throw new Error("Ese clip ya no existe en el storyboard.");
      nombreItem = `el clip ${indice + 1} de la toma ${clip.toma || ""}`;
      if (texto) {
      const respuesta = await estudioLlamarModelo([
        "Un clip de un storyboard tiene esta descripci\u00f3n para el usuario (espa\u00f1ol) y este prompt t\u00e9cnico (ingl\u00e9s). Aplica el cambio que pide el usuario y responde \u00daNICAMENTE con un JSON v\u00e1lido: {\"descripcion\":\"...\",\"prompt\":\"...\"} \u2014 la descripci\u00f3n actualizada en espa\u00f1ol, el prompt actualizado en ingl\u00e9s conservando id\u00e9nticos los bloques fijos de personaje y locaci\u00f3n que ya trae.",
        `Descripci\u00f3n actual: ${clip.descripcion || ""}`,
        `Prompt actual: ${clip.prompt || ""}`,
        `Cambio pedido: ${texto}`,
      ].join("\n"));
      const datos = estudioRescatarJson(respuesta);
      if (!datos) throw new Error("El modelo no devolvi\u00f3 el formato esperado; no se cambi\u00f3 nada.");
      clip.descripcion = String(datos.descripcion || clip.descripcion || "");
      clip.prompt = String(datos.prompt || clip.prompt || "");
      const g = await api.guardarStoryboard({ root, clips });
      if (!g?.ok) throw new Error(g?.error || "No se pudo guardar el clip.");
      }
      trabajo.progreso("Generando el fotograma nuevo\u2026");
      const formato = e.ajustes?.formato || "9:16";
      const tamano = formato === "16:9" ? "landscape_16_9" : formato === "1:1" ? "square" : "portrait_16_9";
      const uClip = await estudioGenerarUnFotograma(api, root, clip, e.biblia || [], tamano, `fotograma-t${clip.toma || 0}-${indice + 1}`);
      if (uClip.ok) {
        fotoOk = true;
        await api.guardarFotogramas({ root, fotogramas: { [indice]: uClip.ruta }, referencias: { [indice]: uClip.procedencia } });
        // [PASE AUTOMATICO, 2026-12-03] El fotograma nuevo
        // sale con la identidad impuesta: el sistema toma
        // la referencia de la biblia sin pedirle nada al
        // usuario (regla de Luis). Su resultado se declara
        // en el aviso final, jamas se traga en silencio.
        if (api.paseIdentidad) {
          const rp = await api.paseIdentidad({ root, indice, personaje: "" }).catch((e2) => ({ ok: false, error: String(e2?.message || e2) }));
          paseNota = rp?.ok
            ? ` El pase de identidad se aplicó con ${rp.personaje || "el personaje de la biblia"}.`
            : ` El pase de identidad NO se aplicó: ${rp?.error || "sin detalle"}.`;
        }
      } else {
        fotoError = uClip.error;
        await api.guardarFotogramas({ root, fotogramas: {}, referencias: {}, errores: { [indice]: uClip.error } });
      }
    } else {
      const esLoc = tipo === "locacion";
      const biblia = (e.biblia || []).map((x) => ({ ...x }));
      const locaciones = (e.locaciones || []).map((x) => ({ ...x }));
      const item = esLoc ? locaciones[indice] : biblia[indice];
      if (!item) throw new Error("Esa tarjeta ya no existe en la biblia.");
      nombreItem = item.nombre || "la tarjeta";
      if (texto) {
      const respuesta = await estudioLlamarModelo([
        "Una entrada de la biblia de una producci\u00f3n tiene esta descripci\u00f3n para el usuario (espa\u00f1ol) y este bloque t\u00e9cnico fijo (ingl\u00e9s). Aplica el cambio que pide el usuario y responde \u00daNICAMENTE con un JSON v\u00e1lido: {\"descripcion\":\"...\",\"bloque\":\"...\"} \u2014 la descripci\u00f3n actualizada en espa\u00f1ol y el bloque actualizado en ingl\u00e9s con el mismo estilo fijo.",
        `Nombre: ${item.nombre}`,
        `Descripci\u00f3n actual: ${item.descripcion || ""}`,
        `Bloque actual: ${item.bloque || ""}`,
        `Cambio pedido: ${texto}`,
      ].join("\n"));
      const datos = estudioRescatarJson(respuesta);
      if (!datos) throw new Error("El modelo no devolvi\u00f3 el formato esperado; no se cambi\u00f3 nada.");
      item.descripcion = String(datos.descripcion || item.descripcion || "");
      item.bloque = String(datos.bloque || item.bloque || "");
      const g = await api.guardarBiblia({ root, biblia, locaciones });
      if (!g?.ok) throw new Error(g?.error || "No se pudo guardar la biblia.");
      }
      trabajo.progreso("Generando la foto nueva\u2026");
      const img = await api.generarImagen({ root, nombre: `${esLoc ? "locacion" : "retrato"}-${item.nombre}`, tamano: esLoc ? "landscape_16_9" : "portrait_4_3", prompt: esLoc ? estudioPromptLocacion(item.bloque, estudioEstadoActual) : estudioPromptRetrato(item.bloque, estudioEstadoActual) }).catch((err) => ({ ok: false, message: err?.message || String(err) }));
      if (img?.ok && img.ruta) {
        fotoOk = true;
        if (esLoc) await api.guardarRetratos({ root, referencias: { [item.nombre]: img.ruta } });
        else await api.guardarRetratos({ root, retratos: { [item.nombre]: img.ruta } });
      } else {
        fotoError = img?.message || img?.error || "el generador no dio detalle";
      }
    }
    trabajo.detener();
    await cargarEstudio();
    estudioAvisar(idEstado, fotoOk
      ? (texto
        ? `Cambio aplicado a ${nombreItem}: tarjeta actualizada y foto nueva generada.${paseNota}`
        : `Foto nueva generada para ${nombreItem}, con la referencia vigente de la biblia (sin cambios de texto).${paseNota}`)
      : (texto
        ? `Cambio aplicado a ${nombreItem} en el texto, pero la foto NO se regener\u00f3: ${fotoError}. La foto anterior sigue en la tarjeta.`
        : `La foto de ${nombreItem} NO se regener\u00f3: ${fotoError}. La foto anterior sigue en la tarjeta.`));
  } catch (err) {
    trabajo.detener();
    estudioAvisar(idEstado, `Modificar con IA: ${err?.message || String(err)}`);
    const st = $("status");
    if (st) st.textContent = `Modificar con IA: ${err?.message || String(err)}`;
  } finally {
    if (boton) { boton.disabled = false; boton.textContent = etiqueta; }
    estudioAgenteCorriendo = false;
  }
}

$("estudioCambiarProyecto")?.addEventListener("change", async (ev) => {
  const id = ev.target?.value || "";
  if (!id || id === state.activeProjectId) return;
  await selectProject(id).catch(() => undefined);
  await cargarEstudio();
});
$("estudioNuevoProyectoBtn")?.addEventListener("click", () => {
  const form = $("estudioNuevoForm");
  if (form) form.hidden = !form.hidden;
  if (form && !form.hidden) $("estudioNuevoNombre")?.focus();
});
$("estudioNuevoCrearBtn")?.addEventListener("click", async () => {
  const nombre = String($("estudioNuevoNombre")?.value || "").trim();
  const boton = $("estudioNuevoCrearBtn");
  if (!nombre || !window.editcoreProject?.create) return;
  const parentPath = window.EDITCORE_WEB_CATALOG || loadJson("editcore-project-parent", "D:\\PROGRAMAS IA");
  if (boton) { boton.disabled = true; boton.textContent = "Creando…"; }
  try {
    const created = await window.editcoreProject.create({ name: nombre, parentPath, template: "blank", install: false, runId: uid() });
    if (!created?.root) throw new Error("No se pudo crear la carpeta del proyecto.");
    const saved = await window.editcoreProject.save({ root: created.root, name: created.name });
    if (!saved?.ok) throw new Error("El proyecto se creó, pero EditCore no confirmó su persistencia.");
    const project = projectForRoot(created.root, created.name);
    state.activeProjectId = project.id;
    saveProjects();
    await selectProject(project.id);
    const form = $("estudioNuevoForm");
    if (form) form.hidden = true;
    await cargarEstudio();
  } catch (err) {
    const st = $("status");
    if (st) st.textContent = `Nuevo proyecto de cine: ${err?.message || String(err)}`;
  } finally {
    if (boton) { boton.disabled = false; boton.textContent = "Crear y abrir aquí"; }
  }
});
$("estudioReiniciarBtn")?.addEventListener("click", async () => {
  // [EMPEZAR DE CERO] Dos toques: el primero arma el boton y
  // dice exactamente que se borra; el segundo ejecuta. Borra
  // solo el estado de la produccion y la copia del guion
  // oficial del panel: el guion original del usuario y sus
  // archivos jamas se tocan.
  const api = estudioApi();
  const root = String(state.projectRoot || "").trim();
  const boton = $("estudioReiniciarBtn");
  if (!api || !root || !boton) return;
  if (boton.dataset.armado !== "1") {
    boton.dataset.armado = "1";
    boton.textContent = "Se borra la producción de este proyecto (biblia, storyboard, ajustes y la copia del guion oficial). Tu guion original NO se toca. Pulsa de nuevo para confirmar.";
    setTimeout(() => {
      if (boton.dataset.armado === "1") {
        delete boton.dataset.armado;
        boton.textContent = "Limpiar todo y empezar de cero";
      }
    }, 8000);
    return;
  }
  delete boton.dataset.armado;
  boton.textContent = "Limpiar todo y empezar de cero";
  const r = await api.reiniciar({ root });
  if (r?.ok) await cargarEstudio();
  else {
    const st = $("status");
    if (st) st.textContent = r?.error || "No se pudo limpiar la producción.";
  }
});

$("welcomeViewAllBtn")?.addEventListener("click", () => {
  openProjectsDialog();
});

$("pickProjectBtn").addEventListener("click", () =>
  pickProject().catch((err) => { $("projectPathLabel").textContent = err?.message || String(err); })
);
$("closeProjectBtn")?.addEventListener("click", () => {
  closeOpenProject().catch((err) => { $("status").textContent = err?.message || String(err); });
});

$("openPreviewBtn").addEventListener("click", refreshPreview);
$("inspectBrowserBtn")?.addEventListener("click", () => {
  inspectPreviewFromUi().catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("visualEditBtn")?.addEventListener("click", () => {
  toggleVisualEdit().catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
// [CHAT GENERAL Y SKILLS, 2026-12-04] La puerta «+
// General» de la barra de chats: abre la conversación sin
// proyecto que el motor ya soportaba (su puerta vivía
// solo en la pantalla de inicio). No cierra ni toca el
// proyecto abierto: es un registro más en la lista.
$("chatGeneralBtn")?.addEventListener("click", () => {
  try { agregarChatGeneral(); } catch (err) { $("status").textContent = err?.message || String(err); }
});

// [BOTON SKILLS FUERA, 2026-12-07] Luis lo ordeno: el
// boton no hacia nada en vivo y, sin una funcion como la
// de Buzzy, sobraba en la superficie. Salen el boton y
// su panel del chat, con todo su cableado. El MOTOR de
// skills no se toca: el emparejamiento automatico por
// turno sigue eligiendo, la corrida sigue declarando la
// skill fijada que un chat ya trajera y main la sigue
// aplicando al ensamblar el prompt; el catalogo sigue
// vivo por el puente del preload para quien lo use.
$("closeBrowserInspectBtn")?.addEventListener("click", () => {
  $("browserInspectPanel")?.classList.add("hidden");
});
$("browserInspectClickBtn")?.addEventListener("click", () => {
  runPreviewInteract("click").catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("browserInspectTypeBtn")?.addEventListener("click", () => {
  runPreviewInteract("type").catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("browserInspectRefreshBtn")?.addEventListener("click", () => {
  inspectPreviewFromUi().catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("browserInspectSelector")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    runPreviewInteract("click").catch(() => undefined);
  }
});
$("browserInspectText")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    runPreviewInteract("type").catch(() => undefined);
  }
});
$("previewBackBtn")?.addEventListener("click", () => {
  const webview = $("previewWebview");
  if (previewHistoryIndex > 0) navigatePreviewHistory(previewHistoryIndex - 1);
  else updatePreviewNavigationControls(webview);
});
$("webPreviewBtn")?.addEventListener("click", () => setPreviewMode("web"));
$("mobilePreviewBtn")?.addEventListener("click", () => setPreviewMode("mobile"));
$("codePreviewBtn")?.addEventListener("click", () => setPreviewMode("code"));
$("saveEditorBtn")?.addEventListener("click", () => {
  window.EditCoreEditor?.saveCurrent?.().catch((error) => {
    $("status").textContent = `Guardar: ${error?.message || error}`;
  });
});
$("gotoDefBtn")?.addEventListener("click", () => {
  window.EditCoreEditor?.goToDefinition?.().catch((error) => {
    $("status").textContent = `F12: ${error?.message || error}`;
  });
});
$("terminalBtn")?.addEventListener("click", () => {
  setToolbarMenuOpen("toolsMoreBtn", "toolsMoreMenu", false);
  window.EditCoreTerminal?.show?.().catch((error) => {
    $("status").textContent = error?.message || String(error);
  });
});
$("terminalRestartBtn")?.addEventListener("click", () => {
  window.EditCoreTerminal?.start?.(state.projectRoot || "").catch((error) => {
    $("status").textContent = error?.message || String(error);
  });
});
document.querySelectorAll(".viewer-logs-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    const name = tab.getAttribute("data-tab");
    document.querySelectorAll(".viewer-logs-tab").forEach((t) => t.classList.toggle("active", t === tab));
    const logs = $("tab-logs");
    const term = $("tab-terminal");
    if (name === "terminal") {
      if (logs) { logs.classList.remove("active"); logs.hidden = true; }
      if (term) { term.hidden = false; term.classList.add("active"); }
      window.EditCoreTerminal?.show?.().catch(() => undefined);
    } else {
      if (term) { term.classList.remove("active"); term.hidden = true; }
      if (logs) { logs.hidden = false; logs.classList.add("active"); }
    }
  });
});
window.addEventListener("resize", () => {
  window.EditCoreEditor?.layout?.();
  window.EditCoreTerminal?.fit?.();
});
$("previewUrl").addEventListener("keydown", (e) => { if (e.key === "Enter") { previewArranquePermitido = true; openPreview(); } });
function attachPreviewWebviewListeners(webview) {
  if (!webview || webview._previewListenersAttached) return;
  webview._previewListenersAttached = true;

  webview.addEventListener("did-start-loading", () => {
    webview.dataset.previewReady = "0";
    clearPreviewRuntimeErrors();
    if (previewExpectedUrl) showPreviewLoading("Cargando navegador del proyecto...");
  });
  webview.addEventListener("dom-ready", () => {
    schedulePreviewFit();
    void settlePreviewDocument();
  });
  webview.addEventListener("did-navigate", (event) => {
    syncPreviewNavigation(webview, event);
    schedulePreviewFit();
    void settlePreviewDocument();
  });
  webview.addEventListener("did-navigate-in-page", (event) => {
    syncPreviewNavigation(webview, event);
    void settlePreviewDocument();
  });
  webview.addEventListener("did-finish-load", () => {
    schedulePreviewFit();
    void settlePreviewDocument();
  });
  webview.addEventListener("did-stop-loading", () => {
    syncPreviewNavigation(webview);
    void settlePreviewDocument();
  });
  webview.addEventListener("did-fail-load", (event) => {
    if (event.errorCode === -3 || !previewExpectedUrl) return;
    const detail = [event.errorDescription, event.validatedURL].filter(Boolean).join(" · ");
    pushPreviewRuntimeError(detail || "Fallo al cargar el preview", "error");
    if (restoreLastSuccessfulPreview(webview, event.validatedURL || previewExpectedUrl)) {
      $("status").textContent = `No se pudo abrir la ruta solicitada. ${detail || "Se restauro la pagina anterior."}`;
      void monitorPreviewHealth({ forceRecovery: true });
      return;
    }
    showPreviewStatus(`No se pudo cargar ${$("previewUrl").value || "el proyecto"}. ${detail || "Revisa el servidor del proyecto."}`);
    $("status").textContent = "El navegador no pudo cargar el proyecto";
    void monitorPreviewHealth({ forceRecovery: true });
  });
  webview.addEventListener("console-message", (event) => {
    // Nivel 3 = console.error / excepción. Los avisos (nivel 2) no son errores del proyecto.
    if (event.level >= 3 && previewExpectedUrl) {
      const msg = normalizePreviewConsoleMessage(event.message || "error").slice(0, 180);
      if (isIgnorablePreviewConsoleMessage(msg)) return;
      $("status").textContent = `Navegador: ${msg}`;
      pushPreviewRuntimeError(msg, "error");
    }
  });
}

try {
  attachPreviewWebviewListeners($("previewWebview"));
} catch { /* ignore */ }
$("previewUrl").addEventListener("change", () => {
  if (state.projectRoot) {
    localStorage.setItem(projectUrlKey(state.projectRoot), $("previewUrl").value.trim());
  }
});

$("newWindowBtn").addEventListener("click", openNewWindow);
setupSplitter("splitChatBrowser");
setupSplitter("splitBrowserProjects");

new ResizeObserver(() => schedulePreviewFit()).observe(document.querySelector(".viewer-body"));
window.addEventListener("resize", schedulePreviewFit);

document.addEventListener("click", (e) => {
  if (!$("permissionsBtn")?.contains(e.target) && !$("permissionMenu")?.contains(e.target)) {
    setPermissionMenuOpen(false);
  }
  const pickerWrap = document.querySelector(".model-picker-wrap");
  if (pickerWrap && !pickerWrap.contains(e.target) && !$("modelPickerMenu")?.contains(e.target)) {
    setModelPickerOpen(false);
  }
});
window.addEventListener("resize", () => {
  if (!$("permissionMenu")?.classList.contains("hidden")) {
    positionFloatingMenu($("permissionMenu"), $("permissionsBtn"), { align: "left", gap: 6 });
  }
  if (!$("modelPickerMenu")?.classList.contains("hidden")) {
    positionFloatingMenu($("modelPickerMenu"), $("modelPickerBtn"), { align: "right", gap: 8 });
  }
});

function setChatModelOptions(_models = [], selected = "", selectedProviderKey = "", selectedProfileId = "") {
  const options = visibleChatModelOptions(verifiedChatModelOptions());
  const select = $("chatModelSelect");
  if (!select) return;
  select.replaceChildren();
  if (!options.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Configurar modelo";
    select.appendChild(option);
    select.disabled = false;
    select.title = "No hay un modelo verificado. Abre Proveedores para configurarlo.";
    select.dataset.noVerifiedModel = "1";
    return;
  }

  const config = loadJson("editcore-chat-config", {});
  const selectedAutoScope = AutoModel.isAutoModelSelection(selected)
    ? AutoModel.parseAutoSelectionScope(selected)
    : (config.modelSelectionMode === "auto" ? AutoModel.normalizeAutoProviderScope(config.autoProviderScope) : null);
  const wantAuto = selectedAutoScope !== null
    || config.modelSelectionMode === "auto"
    || selected === AutoModel.AUTO_MODEL_SELECTION
    || String(selected || "").startsWith(`${AutoModel.AUTO_MODEL_SELECTION}:`);

  const isAdmin = isCurrentUserAdmin();
  if (isAdmin && PRIMARY_PROVIDER_KEYS.length > 1) {
    const allAuto = document.createElement("option");
    allAuto.value = AutoModel.autoSelectionValue("all");
    allAuto.textContent = AutoModel.formatAutoLabel("all");
    allAuto.dataset.auto = "1";
    allAuto.dataset.autoScope = "all";
    allAuto.title = "EditCoreAI elige automáticamente el modelo de ME AI Cloud";
    select.appendChild(allAuto);
  }

  // Solo mostrar proveedores con perfiles verificados activos
  const providerKeys = [...new Set(options.map((entry) => entry.modelProviderGroup || entry.providerKey))];
  providerKeys.forEach((providerKey) => {
    const providerOptions = options.filter((entry) => (entry.modelProviderGroup || entry.providerKey) === providerKey);
    if (!providerOptions.length) return;
    const group = document.createElement("optgroup");
    group.label = providerOptions[0]?.providerLabel || PROVIDERS[providerKey]?.label || providerKey;
    const scopedAuto = AutoModel.isScopedAutoProvider?.(providerKey)
      ? AutoModel.normalizeAutoProviderScope(providerKey)
      : (providerKey === "meai" ? providerKey : "");
    if (scopedAuto && AutoModel.isScopedAutoProvider(scopedAuto)) {
      const autoOption = document.createElement("option");
      autoOption.value = AutoModel.autoSelectionValue(scopedAuto);
      autoOption.textContent = isAdmin && PRIMARY_PROVIDER_KEYS.length > 1 ? AutoModel.formatAutoLabel(scopedAuto) : "Auto";
      autoOption.dataset.auto = "1";
      autoOption.dataset.autoScope = scopedAuto;
      autoOption.title = isAdmin
        ? `EditCoreAI elige automáticamente solo entre modelos ${AutoModel.AUTO_SCOPE_LABELS[scopedAuto] || scopedAuto}`
        : "EditCoreAI elige el mejor modelo para cada tarea";
      group.appendChild(autoOption);
    }
    providerOptions.forEach((entry) => {
      const option = document.createElement("option");
      option.value = `${entry.providerKey}:${entry.profileId || "provider"}:${entry.model}`;
      option.textContent = entry.providerKey === "custom:gafcore-gateway"
        ? String(entry.model).split("/").slice(1).join("/")
        : entry.model;
      option.dataset.model = entry.model;
      option.dataset.providerKey = entry.providerKey;
      option.dataset.profileId = entry.profileId;
      option.dataset.fullModel = entry.model;
      group.appendChild(option);
    });
    select.appendChild(group);
  });

  if (isAdmin) {
    const configureOption = document.createElement("option");
    configureOption.value = CONFIGURE_MODELS_SELECTION;
    configureOption.textContent = "Configurar modelos…";
    configureOption.dataset.configure = "1";
    select.appendChild(configureOption);
  }

  select.disabled = false;
  select.title = wantAuto ? "Auto: elige el mejor modelo verificado por tarea" : "Modelo activo";
  delete select.dataset.noVerifiedModel;
  if (wantAuto) {
    const scope = selectedAutoScope === null
      ? AutoModel.normalizeAutoProviderScope(config.autoProviderScope)
      : selectedAutoScope;
    const effectiveScope = PRIMARY_PROVIDER_KEYS.length > 1 ? (scope || "all") : PRIMARY_PROVIDER_KEYS[0];
    const autoValue = AutoModel.autoSelectionValue(effectiveScope);
    if (![...select.options].some((option) => option.value === autoValue)) {
      const fallback = [...select.options].find((option) => option.dataset?.auto === "1");
      select.value = fallback?.value || select.options[0]?.value || "";
    } else {
      select.value = autoValue;
    }
    state.modelSelectionAuto = true;
    updateModelPickerLabel();
    return;
  }
  state.modelSelectionAuto = false;
  const selectedOption = [...select.options].find((option) =>
    option.dataset.model === selected
      && (!selectedProviderKey || option.dataset.providerKey === selectedProviderKey)
      && (!selectedProfileId || option.dataset.profileId === selectedProfileId)
  ) || [...select.options].find((option) => option.dataset.model === selected);
  select.value = selectedOption?.value || select.options[1]?.value || select.options[0].value;
  updateModelPickerLabel();
}

function syncChatModelFromConfig() {
  const config = loadJson("editcore-chat-config", {});
  const project = activeProject();
  const record = Object.values(loadJson("editcore-providers", {})).find((provider) => provider?.baseUrl === config.baseUrl);
  const key = project?.provider || config.providerKey || providerKeyForEndpoint(config.baseUrl);
  if (config.modelSelectionMode === "auto") {
    state.modelSelectionAuto = true;
    setChatModelOptions([], AutoModel.autoSelectionValue(config.autoProviderScope), "", "");
    updateStatus();
    return;
  }
  setChatModelOptions([], project?.model || config.model || record?.model || "", key, project?.providerProfileId || config.providerProfileId || "");
}

// Publicar (gris hasta que el proyecto está conectado) / Tema + Inspector health
const PUBLISH_NOT_READY_HINT = "Conecta primero el proyecto: escribe en el chat «conecta este proyecto con GitHub, Vercel y Supabase».";
let publishReadyState = { root: "", ready: false, checkedAt: 0, busy: false };

async function refreshPublishButtonState({ force = false } = {}) {
  const btn = $("publishBtn");
  if (!btn || publishReadyState.busy) return;
  const root = String(state.projectRoot || "");
  if (!force && root === publishReadyState.root && Date.now() - publishReadyState.checkedAt < 30_000) return;
  publishReadyState.busy = true;
  let ready = false;
  try {
    if (root && !isPreviewAsUser() && window.editcoreProject?.assessConnections) {
      const assessment = await window.editcoreProject.assessConnections({ projectRoot: root }).catch(() => null);
      ready = Boolean(assessment?.readyToPublish && assessment?.connections?.github?.configured);
    }
  } finally {
    publishReadyState = { root, ready, checkedAt: Date.now(), busy: false };
  }
  btn.classList.toggle("is-ready", ready);
  btn.classList.toggle("is-not-ready", !ready);
  btn.setAttribute("aria-disabled", ready ? "false" : "true");
  btn.title = ready
    ? "Publicar: el agente sube los cambios a GitHub, Vercel y Supabase"
    : PUBLISH_NOT_READY_HINT;
}

$("publishBtn")?.addEventListener("click", async () => {
  await refreshPublishButtonState({ force: true });
  if (!publishReadyState.ready) {
    $("status").textContent = PUBLISH_NOT_READY_HINT;
    appendMessage("assistant", PUBLISH_NOT_READY_HINT);
    return;
  }
  fullStackDeployOneClick({ mode: "full" }).catch((err) => {
    $("status").textContent = err?.message || String(err);
  }).finally(() => refreshPublishButtonState({ force: true }));
});
setInterval(() => { refreshPublishButtonState(); }, 3000);
$("themeCycleBtn")?.addEventListener("click", (event) => {
  event.stopPropagation();
  cycleEditCoreTheme();
});
$("refreshMaintenanceBtn")?.addEventListener("click", () => refreshMaintenancePanel().catch((err) => {
  $("status").textContent = err?.message || String(err);
}));
$("saveMaintenanceSchedulerBtn")?.addEventListener("click", () => saveMaintenanceSchedulerUi().catch((err) => {
  $("status").textContent = err?.message || String(err);
}));
$("runMaintenanceNowBtn")?.addEventListener("click", () => runMaintenanceNowFromUi().catch((err) => {
  $("status").textContent = err?.message || String(err);
}));
$("createSupabaseProjectBtn")?.addEventListener("click", () => createSupabaseProjectFromPanel().catch((err) => {
  $("status").textContent = err?.message || String(err);
}));
$("updatesBtn")?.addEventListener("click", () => {
  closeAllToolbarMenus();
  checkAppUpdates({ reloadIfUpToDate: true }).catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("chatReloadAppBtn")?.addEventListener("click", () => {
  reloadEditCoreApp().catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("composerReloadAppBtn")?.addEventListener("click", () => {
  reloadEditCoreApp().catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("checkUpdatesMenuBtn")?.addEventListener("click", () => {
  closeAllToolbarMenus();
  checkAppUpdates({ reloadIfUpToDate: false }).catch((err) => {
    $("status").textContent = err?.message || String(err);
  });
});
$("logsBtn")?.addEventListener("click", () => {
  closeAllToolbarMenus();
  if (typeof window.EditCoreLogs?.toggle === "function") {
    window.EditCoreLogs.toggle();
  } else {
    const tabLogs = document.querySelector(".viewer-logs-tab[data-tab='logs']");
    if (tabLogs) tabLogs.click();
  }
});
$("voiceHangupBtn")?.addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  stopLiveVoiceDictation();
});
function setToolbarMenuOpen(btnId, menuId, open) {
  const btn = $(btnId);
  const menu = $(menuId);
  if (!btn || !menu) return;
  const next = open === true;
  btn.setAttribute("aria-expanded", next ? "true" : "false");
  menu.classList.toggle("hidden", !next);
  if (next) {
    menu.removeAttribute("hidden");
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 6)}px`;
    menu.style.left = `${Math.round(rect.left)}px`;
  } else {
    menu.setAttribute("hidden", "");
  }
}

function closeAllToolbarMenus() {
  setToolbarMenuOpen("toolsMoreBtn", "toolsMoreMenu", false);
}

$("toolsMoreBtn")?.addEventListener("click", (event) => {
  event.stopPropagation();
  const open = $("toolsMoreBtn")?.getAttribute("aria-expanded") === "true";
  setToolbarMenuOpen("toolsMoreBtn", "toolsMoreMenu", !open);
});
$("toolsMoreMenu")?.addEventListener("click", () => {
  setTimeout(() => closeAllToolbarMenus(), 0);
});
document.addEventListener("click", (event) => {
  const wrap = event.target?.closest?.(".toolbar-more-wrap");
  if (wrap) return;
  closeAllToolbarMenus();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeAllToolbarMenus();
});

async function reloadEditCoreApp() {
  $("status").textContent = "Reiniciando EditCore para aplicar cambios...";
  // Relanzar el proceso: carga main/renderer/Agent Core nuevos sin cerrar a mano.
  if (window.editcoreWindow?.relaunch) {
    try {
      await window.editcoreWindow.relaunch();
      return;
    } catch (error) {
      $("status").textContent = error?.message || "No pude reiniciar";
    }
  }
  // Fallback: al menos recargar la UI.
  if (window.editcoreWindow?.reload) {
    await window.editcoreWindow.reload();
    $("status").textContent = "UI recargada (nucleo puede requerir reinicio)";
    return;
  }
  appendMessage("assistant", "No pude reiniciar automaticamente. Cierra EditCore y vuelve a abrir el .exe.");
  $("status").textContent = "Recarga no disponible";
}

async function deployProjectOneClick() {
  if (!state.projectRoot) {
    appendMessage("assistant", "Abre un proyecto antes de desplegar.");
    return;
  }
  if (!window.editcoreProject?.deploy) {
    appendMessage("assistant", "Deploy one-click no disponible en esta build.");
    return;
  }
  $("status").textContent = "Desplegando...";
  const result = await window.editcoreProject.deploy({
    projectRoot: state.projectRoot,
    provider: "auto",
    production: true,
  });
  if (result?.cancelled) {
    $("status").textContent = "Deploy cancelado";
    return;
  }
  if (result?.ok) {
    const url = result.url ? `\nURL: ${result.url}` : "";
    appendMessage("assistant", `Deploy OK (${result.provider || "auto"}).${url}`);
    $("status").textContent = result.url || "Deploy completado";
    return;
  }
  appendMessage("assistant", result?.message || result?.hint || "Deploy fallido. Revisa Conexiones (Vercel) y que el CLI este instalado.");
  $("status").textContent = "Deploy fallido";
}

async function checkAppUpdates({ reloadIfUpToDate = false } = {}) {
  if (!window.editcoreApp?.checkUpdates && !window.editcoreUpdates?.checkForUpdates) {
    if (reloadIfUpToDate) return reloadEditCoreApp();
    appendMessage("assistant", "Comprobacion de actualizaciones no disponible en esta build.");
    $("status").textContent = "Updates no disponible";
    return;
  }
  $("status").textContent = "Buscando actualizaciones de EditCoreAI...";
  let result;
  try {
    result = window.editcoreUpdates?.checkForUpdates
      ? await window.editcoreUpdates.checkForUpdates()
      : await window.editcoreApp.checkUpdates();
  } catch (error) {
    if (reloadIfUpToDate) return reloadEditCoreApp();
    const msg = `No pude comprobar actualizaciones: ${error?.message || error}`;
    appendMessage("assistant", msg);
    $("status").textContent = "Error al buscar updates";
    return;
  }
  if (result?.idle || result?.configured === false) {
    if (reloadIfUpToDate) {
      $("status").textContent = "EditCoreAI al día · Recargando núcleo...";
      await new Promise((r) => setTimeout(r, 400));
      return reloadEditCoreApp();
    }
    appendMessage("assistant", [
      "## Actualizar EditCore",
      "",
      "Este boton busca **versiones nuevas de EditCoreAI** en GitHub Releases.",
      "",
      result?.message || "EditCoreAI v4.0.0 al día.",
    ].join("\n"));
    $("status").textContent = "EditCore al día";
    return;
  }
  if (result?.available) {
    appendMessage("assistant", [
      "## Actualizacion disponible",
      "",
      result.message || `Hay una version nueva: ${result.latestVersion}`,
      result.htmlUrl || result.downloadUrl || "",
    ].filter(Boolean).join("\n"));
    $("status").textContent = `Update ${result.latestVersion}`;
    const url = result.downloadUrl || result.htmlUrl;
    if (url) {
      const ok = await (window.editcoreWindow?.confirmDialog?.(
        "Actualizacion disponible",
        `Hay EditCore ${result.latestVersion} (tienes ${result.currentVersion || "4.0.0"}). ¿Abrir descarga?`,
        "Abrir",
        "Luego"
      ) || (typeof window.confirm === "function" ? window.confirm(`Hay EditCore ${result.latestVersion}. ¿Abrir descarga?`) : false));
      if (ok) {
        if (window.editcoreUpdates?.applyUpdate) await window.editcoreUpdates.applyUpdate(url);
        else if (window.editcoreApp?.openExternal) await window.editcoreApp.openExternal(url);
        else window.open(url, "_blank");
      }
    }
    return;
  }
  if (result?.checkFailed || result?.status === "checkFailed") {
    if (reloadIfUpToDate) {
      $("status").textContent = "Recargando EditCore...";
      return reloadEditCoreApp();
    }
    appendMessage("assistant", [
      "## No se pudo comprobar actualizaciones",
      "",
      result?.message || "Error de red o de GitHub al buscar releases de EditCore.",
      result?.repo ? `Canal: GitHub \`${result.repo}\`.` : "",
      "Esto no significa que EDITCOREAI este al dia.",
    ].filter(Boolean).join("\n"));
    $("status").textContent = "Error al buscar updates";
    return;
  }
  if (result?.status === "noReleases" || result?.status === "upToDate" || !result?.available) {
    if (reloadIfUpToDate) {
      $("status").textContent = "EditCoreAI v4.0.0 al día · Recargando núcleo...";
      await new Promise((r) => setTimeout(r, 400));
      return reloadEditCoreApp();
    }
    appendMessage("assistant", [
      "## EditCore al dia",
      "",
      result?.message || `Estas al dia (${result?.currentVersion || "v4.0.0"}).`,
    ].filter(Boolean).join("\n"));
    $("status").textContent = "EditCore al dia";
  }
}
$("inspectorPublishBtn")?.addEventListener("click", () => publishChanges("editcore"));
$("inspectorSaveBtn")?.addEventListener("click", () => saveEditCoreChanges());

// Bridge Chat Home ↔ IDE (sin duplicar Agent Core).
window.reloadEditCoreApp = reloadEditCoreApp;
window.createNewChatThread = createNewChatThread;
window.createProjectlessChatThread = createProjectlessChatThread;
window.switchChatThread = switchChatThread;
window.closeChatThread = closeChatThread;
window.deleteChatThread = closeChatThread;
window.renameChatThread = renameChatThread;
window.selectProject = selectProject;
window.switchProject = (id) => selectProject(id);
window.removeProject = removeProject;
window.deleteProject = removeProject;
window.sendChatPrompt = (text) => triggerChatSend(text);
window.triggerChatSend = triggerChatSend;
window.getActiveChatThreadId = () => {
  const project = activeProject() || (Array.isArray(state.projects) && state.projects.length ? state.projects[0] : null);
  if (!project) return "";
  ensureProjectChats(project);
  return project.activeChatId || project.chats?.[0]?.id || "";
};
window.getChatThreads = () => {
  const list = [];
  const currentProj = activeProject() || (Array.isArray(state.projects) && state.projects.length ? state.projects[0] : null);
  for (const p of (state.projects || [])) {
    ensureProjectChats(p);
    const pName = p.title && p.title !== "Nuevo chat" && p.title !== "Proyecto" ? p.title : (p.projectRoot ? p.projectRoot.split(/[\\/]/).filter(Boolean).pop() : (p.name && p.name !== "Proyecto" ? p.name : "Proyecto"));
    for (const c of (p.chats || [])) {
      list.push({
        id: c.id,
        title: c.title || "Conversación",
        updatedAt: c.updatedAt || c.createdAt || Date.now(),
        createdAt: c.createdAt || Date.now(),
        projectId: p.id,
        projectRoot: p.projectRoot || "",
        projectName: pName,
        messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
        isActive: c.id === currentProj?.activeChatId && p.id === currentProj?.id,
      });
    }
  }
  return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
};
window.getProjectsWithChats = () => {
  const currentProjId = state.activeProjectId;
  return (state.projects || []).map((p) => {
    ensureProjectChats(p);
    const pName = p.title && p.title !== "Nuevo chat" && p.title !== "Proyecto"
      ? p.title 
      : (p.projectRoot ? p.projectRoot.split(/[\\/]/).filter(Boolean).pop() : (p.name && p.name !== "Proyecto" ? p.name : "Proyecto"));
    return {
      id: p.id,
      name: pName,
      projectRoot: p.projectRoot || "",
      isActive: p.id === currentProjId,
      chats: (p.chats || []).map((c) => ({
        id: c.id,
        title: c.title || "Conversación",
        updatedAt: c.updatedAt || c.createdAt || Date.now(),
        createdAt: c.createdAt || Date.now(),
        projectId: p.id,
        projectName: pName,
        projectRoot: p.projectRoot || "",
        messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
        isActive: c.id === p.activeChatId && p.id === currentProjId,
      })),
    };
  });
};
window.listProjects = () => {
  return (state.projects || []).map((p) => ({
    id: p.id,
    name: p.title || p.name || (p.projectRoot ? p.projectRoot.split(/[\\/]/).filter(Boolean).pop() : "Proyecto"),
    projectRoot: p.projectRoot || "",
    isActive: p.id === state.activeProjectId,
  }));
};
window.openProjectFromDisk = () => pickProject();
window.openConnections = openConnections;
window.EditCoreModels = {
  openPicker: (anchor) => setModelPickerOpen(true, anchor || null),
  closePicker: () => setModelPickerOpen(false),
  isOpen: () => !$("modelPickerMenu")?.classList.contains("hidden"),
  openProviders: () => openProviders(),
  refreshForRole: async () => {
    if (isCloudUser()) await loadCloudModels();
    syncChatModelFromConfig();
    updateStatus();
    if ($("modelPickerMenu") && !$("modelPickerMenu").classList.contains("hidden")) renderModelPickerMenu();
  },
  autoDetectAndVerify: (providerId, opts) => autoDetectAndVerifyCustomProvider(providerId, opts),
};
window.EditCoreTheme = {
  apply: (theme) => applyEditCoreTheme(theme),
  cycle: () => cycleEditCoreTheme(),
  get: () => document.documentElement.getAttribute("data-theme") || "blanco",
  list: () => EDITCORE_THEMES.slice(),
};
window.EditCorePermissions = {
  apply: (mode) => applyPermissionMode(mode),
  get: () => state.permissionMode || "full", // [EDITCORE-V492-1]
  openMenu: (anchor) => setPermissionMenuOpen(true, anchor || null),
  closeMenu: () => setPermissionMenuOpen(false),
};
window.EditCoreSessionContext = {
  snapshot: async () => {
    const project = typeof activeProject === "function" ? activeProject() : null;
    const filesChanged = (Array.isArray(state.touchedRelativePaths) ? state.touchedRelativePaths : [])
      .filter(Boolean)
      .slice()
      .reverse()
      .map((path) => ({ title: path, path, meta: "modificado" }));
    const uploads = (Array.isArray(state.attachments) ? state.attachments : []).map((a) => ({
      title: a.name || "adjunto",
      meta: a.mimeType || (a.size ? `${Math.round(a.size / 1024)} KB` : ""),
    }));
    const agents = Array.isArray(project?.agents) ? project.agents : [];
    const subagents = agents
      .filter((a) => a && a.id !== project?.activeAgentId)
      .map((a) => ({
        title: a.name || "Subagente",
        meta: a.status || "idle",
      }));
    if (!subagents.length && agents.length > 1) {
      // fallback: list all but primary label
      for (const a of agents.slice(1)) {
        subagents.push({ title: a.name || "Subagente", meta: a.status || "idle" });
      }
    }
    const artifacts = [];
    const planTodos = document.querySelectorAll("#agentPlanTodos li");
    if (planTodos?.length) {
      artifacts.push({ title: "Plan del agente", meta: `${planTodos.length} paso(s)` });
    }
    const checkpoints = document.querySelectorAll("#agentPlanCheckpoints .agent-plan-checkpoint, #agentPlanCheckpoints [data-checkpoint]");
    if (checkpoints?.length) {
      artifacts.push({ title: "Checkpoints", meta: `${checkpoints.length}` });
    }
    if (project?.agentWorkflow?.plan) {
      artifacts.push({ title: "Plan persistente", meta: String(project.agentWorkflow.phase || "plan") });
    }
    if (project?.durableWorkflow?.taskId) {
      artifacts.push({
        title: `Task ${String(project.durableWorkflow.taskId).slice(0, 10)}…`,
        meta: project.durableWorkflow.state || "durable",
      });
    }
    let tasks = [];
    try {
      const list = await window.editcoreTasks?.list?.();
      tasks = (Array.isArray(list) ? list : [])
        .filter((t) => !["DONE", "CANCELLED", "FAILED"].includes(String(t.status || "").toUpperCase()))
        .slice(0, 20)
        .map((t) => ({
          title: t.goal || t.taskId || "Tarea",
          meta: t.status || "",
        }));
    } catch { /* ignore */ }
    let skills = [];
    try {
      const list = await window.editcoreSkills?.list?.(state.projectRoot || "");
      skills = (Array.isArray(list) ? list : [])
        .filter((s) => !s.disabled)
        .slice(0, 30)
        .map((s) => ({
          title: s.name || "skill",
          meta: s.category || s.description || "activa",
        }));
    } catch { /* ignore */ }
    return { subagents, filesChanged, artifacts, uploads, tasks, skills };
  },
};

window.EditCoreDiffDecisions = {
  createCard: ({ filePath = "", diff = "", oldContent = "", newContent = "" } = {}) => {
    const card = document.createElement("div");
    card.className = "diff-decision-card";

    const head = document.createElement("div");
    head.className = "diff-decision-head";

    const title = document.createElement("span");
    title.className = "diff-decision-file";
    title.textContent = `📝 ${filePath || "archivo modificado"}`;

    const actions = document.createElement("div");
    actions.className = "diff-decision-actions";

    const acceptBtn = document.createElement("button");
    acceptBtn.type = "button";
    acceptBtn.className = "diff-decision-btn diff-btn-accept";
    acceptBtn.textContent = "✅ Aceptar";

    const rejectBtn = document.createElement("button");
    rejectBtn.type = "button";
    rejectBtn.className = "diff-decision-btn diff-btn-reject";
    rejectBtn.textContent = "❌ Revertir";

    acceptBtn.addEventListener("click", async () => {
      acceptBtn.textContent = "✅ Aceptado";
      acceptBtn.className = "diff-decision-btn diff-btn-done";
      rejectBtn.remove();
      try {
        // [FASE2-CONECTAR C-2] Antes llamaba a window.editcoreBridge.writeFile,
        // un namespace que preload NUNCA expuso: Aceptar no escribía nada, en
        // silencio. La vía real de escritura del editor es
        // editcoreProject.saveEditor ({projectRoot, path, content} →
        // project:save-editor, que escribe y emite el cambio de archivos).
        if (filePath && newContent && window.editcoreProject?.saveEditor) {
          await window.editcoreProject.saveEditor({ projectRoot: state.projectRoot || "", path: filePath, content: newContent });
        }
      } catch (err) {
        console.warn("[diff-decisions] accept error", err);
      }
    });

    rejectBtn.addEventListener("click", async () => {
      rejectBtn.textContent = "❌ Revertido";
      rejectBtn.className = "diff-decision-btn diff-btn-done";
      acceptBtn.remove();
      try {
        // [FASE2-CONECTAR C-2] Misma corrección que en Aceptar: la
        // escritura real va por editcoreProject.saveEditor.
        if (filePath && oldContent && window.editcoreProject?.saveEditor) {
          await window.editcoreProject.saveEditor({ projectRoot: state.projectRoot || "", path: filePath, content: oldContent });
        }
      } catch (err) {
        console.warn("[diff-decisions] reject error", err);
      }
    });

    actions.appendChild(acceptBtn);
    actions.appendChild(rejectBtn);
    head.appendChild(title);
    head.appendChild(actions);
    card.appendChild(head);

    const body = document.createElement("div");
    body.className = "diff-decision-body";

    const lines = String(diff || "").split("\n");
    for (const line of lines) {
      const lineEl = document.createElement("div");
      if (line.startsWith("+") && !line.startsWith("+++")) {
        lineEl.className = "diff-line-add";
      } else if (line.startsWith("-") && !line.startsWith("---")) {
        lineEl.className = "diff-line-del";
      }
      lineEl.textContent = line;
      body.appendChild(lineEl);
    }

    card.appendChild(body);
    return card;
  },
};

window.EditCoreCodebaseIndex = {
  symbols: new Map(),
  indexProjectSymbols: (files = []) => {
    const map = new Map();
    for (const f of files) {
      const path = f.path || f;
      const content = f.content || "";
      if (typeof content !== "string" || !content) continue;
      const matches = content.matchAll(/(?:export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|interface|type)\s+([a-zA-Z0-9_$]+))/g);
      for (const m of matches) {
        if (m[1]) {
          map.set(m[1], { symbol: m[1], path, line: 1 });
        }
      }
    }
    window.EditCoreCodebaseIndex.symbols = map;
    return map;
  },
  findSymbol: (name) => {
    return window.EditCoreCodebaseIndex.symbols.get(name) || null;
  },
};

window.EditCoreAppMode = {
  setChat: () => window.EditCoreChatHome?.setMode?.("chat"),
  setIde: () => window.EditCoreChatHome?.setMode?.("ide"),
};

// Bind Autocomplete to IDE prompt if available
document.addEventListener("DOMContentLoaded", () => {
  const idePrompt = $("prompt");
  const ideWrap = idePrompt?.closest(".composer-input-wrap") || idePrompt?.parentElement;
  if (idePrompt && ideWrap && typeof window.EditCoreMentionAutocomplete?.setupAutocomplete === "function") {
    window.EditCoreMentionAutocomplete.setupAutocomplete(idePrompt, ideWrap);
  }
});

boot().catch((error) => {
  $("status").textContent = error?.message || "No se pudo iniciar la aplicacion";
});
