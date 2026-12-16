"use strict";

/**
 * Chat Agent Home — UI tipo Cursor (sin recuadros).
 * Composer propio → Agent Core. Model picker real. Mic + Settings.
 */
(function initChatHome() {
  const STORAGE_KEY = "editcore-chat-home-v1";
  const MODE_KEY = "editcore-app-mode";

  function $(id) {
    return document.getElementById(id);
  }

  function loadStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        threads: Array.isArray(raw.threads) ? raw.threads : [],
        activeId: String(raw.activeId || ""),
        language: String(raw.language || "es"),
        search: "",
      };
    } catch {
      return { threads: [], activeId: "", language: "es", search: "" };
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        threads: store.threads.slice(0, 80),
        activeId: store.activeId,
        language: store.language || "es",
      }));
    } catch { /* ignore */ }
  }

  const store = loadStore();

  const UI_I18N = {
    es: {
      updateBtn: "Actualizar",
      connectFolder: "Conectar carpeta",
      ideBtn: "IDE",
      sidebarHeading: "Consultas",
      newChat: "+ Nuevo Chat",
      searchPlaceholder: "Buscar…",
      navChats: "Chats",
      navCodebase: "Código base",
      navSettings: "⚙ Configuración",
      sectionProjects: "Proyectos",
      sectionConversations: "Conversaciones",
      noProjects: "Sin proyectos conectados",
      noConversations: "No hay conversaciones aún",
      welcomeGreeting: "¿En qué puedo ayudarte?",
      welcomeSub: "Escribe lo que necesitas. EditCore decide cómo resolverlo.",
      composerPlaceholder: "Pide a EditCore crear, depurar, explorar…",
      categoriesHeading: "CATEGORÍAS",
      projectsHeading: "PROYECTOS",
      searchSettings: "Buscar configuración...",
      tabGeneral: "General",
      tabApplication: "Aplicación",
      tabAppearance: "Apariencia",
      tabModels: "Modelos",
      tabCredits: "Saldo y uso",
      tabCustomizations: "Personalizaciones",
      tabBrowser: "Navegador",
      langCardTitle: "Idioma de la Interfaz",
      langCardDesc: "Selecciona el idioma principal de EditCoreAI.",
      indexCardTitle: "Indexación Continua del Repositorio",
      indexCardDesc: "Mantiene un grafo en tiempo real de funciones, símbolos y referencias.",
      permCardTitle: "Permisos del Agente",
      permCardDesc: "Define cómo interactúa el agente con tus archivos y consola.",
      permReadonly: "Solo lectura",
      permStep: "Paso a paso",
      permFull: "Acceso completo",
    },
    en: {
      updateBtn: "Update",
      connectFolder: "Connect folder",
      ideBtn: "IDE",
      sidebarHeading: "Queries",
      newChat: "+ New Chat",
      searchPlaceholder: "Search…",
      navChats: "Chats",
      navCodebase: "Codebase",
      navSettings: "⚙ Settings",
      sectionProjects: "Projects",
      sectionConversations: "Conversations",
      noProjects: "No projects connected",
      noConversations: "No conversations yet",
      welcomeGreeting: "How can I help you?",
      welcomeSub: "Type what you need. EditCore decides how to solve it.",
      composerPlaceholder: "Ask EditCore to create, debug, explore…",
      categoriesHeading: "CATEGORIES",
      projectsHeading: "PROJECTS",
      searchSettings: "Search settings...",
      tabGeneral: "General",
      tabApplication: "Application",
      tabAppearance: "Appearance",
      tabModels: "Models",
      tabCredits: "Balance & usage",
      tabCustomizations: "Customizations",
      tabBrowser: "Browser",
      langCardTitle: "Interface Language",
      langCardDesc: "Select the primary language for EditCoreAI.",
      indexCardTitle: "Continuous Repository Indexing",
      indexCardDesc: "Maintains a real-time graph of functions, symbols, and references.",
      permCardTitle: "Agent Permissions",
      permCardDesc: "Defines how the agent interacts with your files and console.",
      permReadonly: "Read only",
      permStep: "Step by step",
      permFull: "Full access",
    },
  };

  function applyI18nLanguage(lang = "es") {
    const selected = ["es", "en"].includes(lang) ? lang : "es";
    store.language = selected;
    saveStore(store);
    const dict = UI_I18N[selected] || UI_I18N.es;

    const langSel = $("settingsLangSelect");
    if (langSel && langSel.value !== selected) {
      langSel.value = selected;
    }

    const reloadSpan = $("chatHomeReloadAppBtn")?.querySelector("span");
    if (reloadSpan) reloadSpan.textContent = dict.updateBtn;
    if ($("chatHomeFolderBtn")) $("chatHomeFolderBtn").textContent = dict.connectFolder;
    if ($("chatHomeIdeBtn")) $("chatHomeIdeBtn").textContent = dict.ideBtn;

    const sideH2 = document.querySelector(".chat-home-sidebar-head h2");
    if (sideH2) sideH2.textContent = dict.sidebarHeading;
    if ($("chatHomeNewBtn")) $("chatHomeNewBtn").textContent = dict.newChat;
    $("chatHomeSearch")?.setAttribute("placeholder", dict.searchPlaceholder);
    if ($("chatHomeNavChats")) $("chatHomeNavChats").textContent = dict.navChats;
    if ($("chatHomeNavFolder")) $("chatHomeNavFolder").textContent = dict.navCodebase;
    if ($("chatHomeSettingsBtn")) $("chatHomeSettingsBtn").textContent = dict.navSettings;

    const emptyH1 = document.querySelector(".chat-home-empty h1");
    if (emptyH1) emptyH1.textContent = dict.welcomeGreeting;
    const emptyP = document.querySelector(".chat-home-empty p");
    if (emptyP) emptyP.textContent = dict.welcomeSub;
    $("chatHomePrompt")?.setAttribute("placeholder", dict.composerPlaceholder);

    const headings = document.querySelectorAll(".ec-settings-section-heading");
    if (headings[0]) headings[0].textContent = dict.categoriesHeading;
    const projHeadingLabel = document.querySelector("#settingsProjectsToggle .ec-proj-heading-label");
    if (projHeadingLabel) projHeadingLabel.textContent = dict.projectsHeading;
    $("settingsSearchInput")?.setAttribute("placeholder", dict.searchSettings);

    const navMap = {
      general: dict.tabGeneral,
      application: dict.tabApplication,
      appearance: dict.tabAppearance,
      models: dict.tabModels,
      credits: dict.tabCredits,
      customizations: dict.tabCustomizations,
      browser: dict.tabBrowser,
    };
    Object.entries(navMap).forEach(([tab, text]) => {
      const el = document.querySelector(`[data-settings-tab="${tab}"] .ec-settings-nav-label`);
      if (el) el.textContent = text;
    });

    // Las tarjetas se etiquetan por su control, NUNCA por posición:
    // el etiquetado por índice rebautizó la tarjeta de reportes de
    // la v5.6.0 como «Indexación» en cuanto entró una tarjeta nueva.
    const paneGeneral = document.querySelector("#settingsPaneGeneral");
    const cardOf = (selector) => {
      const ctrl = paneGeneral ? paneGeneral.querySelector(selector) : null;
      return ctrl ? ctrl.closest(".ec-settings-group-card") : null;
    };
    const setCardText = (card, title, desc) => {
      if (!card) return;
      const h4 = card.querySelector("h4");
      const p = card.querySelector("p");
      if (h4) h4.textContent = title;
      if (p) p.textContent = desc;
    };
    setCardText(cardOf("#settingsLangSelect"), dict.langCardTitle, dict.langCardDesc);
    setCardText(cardOf("#settingsDeepIndexToggle"), dict.indexCardTitle, dict.indexCardDesc);
    const permCard = $("chatHomeSettingsPerms");
    setCardText(permCard, dict.permCardTitle, dict.permCardDesc);
    if (permCard) {
      // v4.9.2: queda un solo botón (acceso completo); la etiqueta va por atributo, no por posición.
      const fullPermBtn = permCard.querySelector('[data-ch-perm="full"]');
      if (fullPermBtn) fullPermBtn.textContent = dict.permFull;
    }

    renderThreadList();
  }

  const SVG_ICONS = {
    folder: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg>`,
    file: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    git: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 9v12"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>`,
    docs: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
    web: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
    test: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 2-8.5 8.5a4.95 4.95 0 0 0 0 7 4.95 4.95 0 0 0 7 0L21.5 9"/><path d="m8.5 8 7 7"/></svg>`,
    commit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><line x1="1.05" y1="12" x2="8" y2="12"/><line x1="16" y1="12" x2="22.95" y2="12"/></svg>`,
    explain: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`,
    refactor: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    fix: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
    audit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    db: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>`,
    sparkle: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>`,
  };

  function createSvgIcon(type, size = 14) {
    const raw = SVG_ICONS[type] || SVG_ICONS.sparkle;
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, "image/svg+xml");
    const svg = doc.querySelector("svg");
    if (svg) {
      if (size) {
        svg.setAttribute("width", String(size));
        svg.setAttribute("height", String(size));
      }
      svg.setAttribute("aria-hidden", "true");
      return svg;
    }
    const span = document.createElement("span");
    return span;
  }

  function uid() {
    return `ch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getThreads() {
    if (typeof window.getChatThreads === "function") {
      try {
        const fromRenderer = window.getChatThreads();
        if (Array.isArray(fromRenderer) && fromRenderer.length) {
          return fromRenderer;
        }
      } catch { /* ignore */ }
    }
    const projects = window.state?.projects || [];
    const list = [];
    const currentProjId = window.state?.activeProjectId;
    for (const p of projects) {
      const pName = p.title && p.title !== "Nuevo chat" ? p.title : (p.projectRoot ? p.projectRoot.split(/[\\/]/).filter(Boolean).pop() : "");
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
          isActive: c.id === p.activeChatId && p.id === currentProjId,
        });
      }
    }
    if (list.length) return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return store.threads;
  }

  function getActiveThreadId() {
    if (typeof window.getActiveChatThreadId === "function") {
      try {
        const id = window.getActiveChatThreadId();
        if (id) return id;
      } catch { /* ignore */ }
    }
    const curProj = window.state?.projects?.find?.((p) => p.id === window.state?.activeProjectId);
    return curProj?.activeChatId || store.activeId || (store.threads[0]?.id) || "";
  }

  function ensureThread(createIfEmpty = false) {
    const list = getThreads();
    if (!list.length) {
      if (!createIfEmpty) {
        store.activeId = "";
        saveStore(store);
        return null;
      }
      const t = {
        id: uid(),
        title: "Nueva conversación",
        updatedAt: Date.now(),
        createdAt: Date.now(),
      };
      store.threads.unshift(t);
      store.activeId = t.id;
      saveStore(store);
      return t;
    }
    const activeId = getActiveThreadId();
    if (!store.activeId || !list.some((t) => t.id === store.activeId)) {
      store.activeId = activeId || list[0]?.id || "";
      saveStore(store);
    }
    return list.find((t) => t.id === store.activeId) || list[0] || null;
  }

  function setMode(mode) {
    const next = mode === "ide" ? "ide" : "chat";
    const prev = document.body.dataset.appMode || "chat";
    if (prev === next && document.body.dataset.editcoreReady === "1") {
      // Ya estamos en ese modo: solo asegurar mount mínimo.
      if (next === "chat") {
        mountFeedIntoHome();
        remountIdeComposer();
      } else {
        remountFeedIntoIde();
      }
      return;
    }
    document.body.dataset.appMode = next;
    try { localStorage.setItem(MODE_KEY, next); } catch { /* ignore */ }
    const shell = $("chatHomeShell");
    if (shell) {
      shell.hidden = next !== "chat";
      shell.setAttribute("aria-hidden", next === "chat" ? "false" : "true");
    }
    if (next === "chat") {
      mountFeedIntoHome();
      remountIdeComposer();
      syncFolderChip();
      syncModelPill();
      syncCrumb();
      renderThreadList();
      syncEmptyState();
      closeSettings();
      setContextPanelOpen(true);
      $("chatHomePrompt")?.focus();
    } else {
      remountFeedIntoIde();
      closeSettings();
      setContextPanelOpen(false);
      try { window.EditCoreModels?.closePicker?.(); } catch { /* ignore */ }
    }
    window.dispatchEvent(new CustomEvent("editcore:app-mode", { detail: { mode: next } }));
  }

  function mountFeedIntoHome() {
    const feedHost = $("chatHomeFeedHost");
    const feed = $("feed");
    if (feedHost && feed && feed.parentElement !== feedHost) feedHost.appendChild(feed);
  }

  function remountFeedIntoIde() {
    const main = document.querySelector("body > main");
    const feed = $("feed");
    const form = $("chatForm");
    if (!main || !feed) return;
    if (feed.parentElement !== main) {
      if (form && form.parentElement === main) main.insertBefore(feed, form);
      else main.appendChild(feed);
    }
  }

  function remountIdeComposer() {
    const main = document.querySelector("body > main");
    const form = $("chatForm");
    if (main && form && form.parentElement !== main) main.appendChild(form);
  }

  function syncEmptyState() {
    const stage = $("chatHomeStage");
    const feed = $("feed");
    if (!stage) return;
    const hasMsgs = Boolean(feed && feed.children && feed.children.length > 0);
    stage.classList.toggle("has-messages", hasMsgs);
  }

  function fillContextList(listEl, countEl, items, emptyLabel) {
    if (!listEl) return;
    listEl.replaceChildren();
    const rows = Array.isArray(items) ? items : [];
    if (countEl) countEl.textContent = String(rows.length);
    if (!rows.length) {
      const li = document.createElement("li");
      li.className = "ctx-empty";
      li.textContent = emptyLabel || "Ninguno";
      listEl.appendChild(li);
      return;
    }
    for (const item of rows.slice(0, 40)) {
      const li = document.createElement("li");
      const title = document.createElement("span");
      title.textContent = item.title || item.name || item.path || String(item);
      li.appendChild(title);
      if (item.meta) {
        const meta = document.createElement("span");
        meta.className = "ctx-meta";
        meta.textContent = item.meta;
        li.appendChild(meta);
      }
      if (typeof item.onClick === "function") {
        li.style.cursor = "pointer";
        li.addEventListener("click", item.onClick);
      }
      listEl.appendChild(li);
    }
  }

  async function refreshContextPanel() {
    const snap = typeof window.EditCoreSessionContext?.snapshot === "function"
      ? await window.EditCoreSessionContext.snapshot()
      : {};
    fillContextList(
      $("chatHomeCtxSubagents"),
      $("chatHomeCtxSubagentsCount"),
      snap.subagents || [],
      "Sin subagentes activos",
    );
    fillContextList(
      $("chatHomeCtxFiles"),
      $("chatHomeCtxFilesCount"),
      snap.filesChanged || [],
      "Sin archivos modificados en esta sesión",
    );
    fillContextList(
      $("chatHomeCtxArtifacts"),
      $("chatHomeCtxArtifactsCount"),
      snap.artifacts || [],
      "Sin artefactos",
    );
    fillContextList(
      $("chatHomeCtxUploads"),
      $("chatHomeCtxUploadsCount"),
      snap.uploads || [],
      "Sin adjuntos",
    );
    fillContextList(
      $("chatHomeCtxTasks"),
      $("chatHomeCtxTasksCount"),
      snap.tasks || [],
      "Sin tareas en segundo plano",
    );
    fillContextList(
      $("chatHomeCtxSkills"),
      $("chatHomeCtxSkillsCount"),
      snap.skills || [],
      "Sin skills activas",
    );
  }

  function setContextPanelOpen(open) {
    const panel = $("chatHomeContextPanel");
    const btn = $("chatHomeContextBtn");
    const dock = $("chatHomeContextDock");
    if (!panel) return;
    const next = open === true;
    panel.hidden = !next;
    panel.setAttribute("aria-hidden", next ? "false" : "true");
    btn?.classList.toggle("is-active", next);
    btn?.setAttribute("aria-selected", next ? "true" : "false");
    if (dock) {
      dock.classList.toggle("is-active", next);
      dock.setAttribute("aria-expanded", next ? "true" : "false");
      dock.title = next ? "Cerrar panel de sesión" : "Abrir panel de sesión";
    }
    try { localStorage.setItem("editcore-session-panel-open", next ? "true" : "false"); } catch { /* ignore */ }
    if (next) void refreshContextPanel();
  }

  function initContextPanelState() {
    let saved = false;
    try { saved = localStorage.getItem("editcore-session-panel-open") === "true"; } catch { saved = false; }
    setContextPanelOpen(saved);
  }

  function toggleContextPanel() {
    const panel = $("chatHomeContextPanel");
    setContextPanelOpen(Boolean(panel?.hidden));
  }

  function selectContextTab(tab) {
    const key = String(tab || "session");
    const title = $("chatHomeContextTitle");
    const labels = {
      session: "Sesión",
      files: "Files Changed",
      tasks: "Background Tasks",
    };
    document.querySelectorAll(".chat-home-context-tab").forEach((el) => {
      const on = el.getAttribute("data-ctx-tab") === key;
      el.classList.toggle("is-active", on);
      el.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (title) title.textContent = labels[key] || "Sesión";
    setContextPanelOpen(true);
    const map = {
      session: "chatHomeCtxSecSubagents",
      files: "chatHomeCtxSecFiles",
      tasks: "chatHomeCtxSecTasks",
    };
    const target = $(map[key] || map.session);
    try { target?.scrollIntoView?.({ block: "start", behavior: "smooth" }); } catch { /* ignore */ }
  }

  function syncCrumb() {
    const crumb = $("chatHomeCrumb");
    if (!crumb) return;
    const curProj = window.state?.projects?.find?.((p) => p.id === window.state?.activeProjectId)
      || (Array.isArray(window.state?.projects) ? window.state.projects[0] : null);
    const root = String(window.state?.projectRoot || curProj?.projectRoot || "").trim();
    const projectName = curProj?.title && curProj.title !== "Nuevo chat" && curProj.title !== "Proyecto"
      ? curProj.title 
      : (root ? (root.split(/[\\/]/).filter(Boolean).pop() || root) : (curProj?.name && curProj.name !== "Proyecto" ? curProj.name : ""));
    const activeId = getActiveThreadId();
    const thread = getThreads().find((t) => t.id === activeId) || getThreads().find((t) => t.id === store.activeId);
    const chatTitle = String(thread?.title || "Nueva conversación").trim() || "Nueva conversación";

    crumb.replaceChildren();
    if (projectName) {
      const folderBadge = document.createElement("span");
      folderBadge.className = "chat-home-crumb-folder";
      folderBadge.title = root ? `Carpeta: ${root}` : `Proyecto: ${projectName}`;
      const folderIcon = document.createElement("span");
      folderIcon.className = "chat-home-crumb-folder-icon";
      folderIcon.replaceChildren(createSvgIcon("folder", 13));
      const folderName = document.createElement("span");
      folderName.textContent = projectName;
      folderBadge.appendChild(folderIcon);
      folderBadge.appendChild(folderName);
      folderBadge.addEventListener("click", () => void connectFolder());

      const slash = document.createElement("span");
      slash.className = "chat-home-crumb-slash";
      slash.textContent = "/";

      const titleEl = document.createElement("span");
      titleEl.className = "chat-home-crumb-title";
      titleEl.textContent = chatTitle;

      crumb.append(folderBadge, slash, titleEl);
      crumb.title = root ? `${root} / ${chatTitle}` : `${projectName} / ${chatTitle}`;
    } else {
      const titleEl = document.createElement("span");
      titleEl.className = "chat-home-crumb-title";
      titleEl.textContent = chatTitle;
      crumb.appendChild(titleEl);
      crumb.title = chatTitle;
    }
  }

  function syncFolderChip() {
    const chip = $("chatHomeFolderChip");
    if (!chip) return;
    const root = String(window.state?.projectRoot || "").trim();
    if (root) {
      chip.classList.add("is-on");
      chip.replaceChildren();
      const icon = document.createElement("span");
      icon.className = "chat-home-folder-chip-icon";
      icon.replaceChildren(createSvgIcon("folder", 13));
      const nameEl = document.createElement("span");
      nameEl.className = "chat-home-folder-chip-name";
      const name = root.split(/[\\/]/).filter(Boolean).pop() || root;
      nameEl.textContent = name;
      chip.appendChild(icon);
      chip.appendChild(nameEl);
      chip.title = `Carpeta: ${root} (Clic para conectar otra)`;
      chip.onclick = () => void connectFolder();
    } else {
      chip.classList.remove("is-on");
      chip.replaceChildren();
    }
    syncCrumb();
  }

  function syncModelPill() {
    const pill = $("chatHomeModelPill");
    const label = String(
      $("modelPickerLabel")?.textContent
      || document.querySelector("#model option:checked")?.textContent
      || "Auto"
    ).trim();
    if (pill) pill.textContent = `${label.slice(0, 34)} ▾`;
  }

  function openModelPicker() {
    const anchor = $("chatHomeModelPill");
    if (typeof window.EditCoreModels?.openPicker === "function") {
      window.EditCoreModels.openPicker(anchor);
      return;
    }
    // Fallback: click del picker del IDE (oculto pero funcional)
    $("modelPickerBtn")?.click();
  }

  const PREVIEW_BALANCE_USD = 999999;
  let previewAsUser = false;

  // "Ver como usuario": con la vista activa, la sesión EFECTIVA es la de un
  // usuario normal (sin admin, sin ilimitado) para que el administrador vea
  // la app como la ven sus usuarios. La sesión real no se toca.
  // (Estuvo neutralizado: devolvía siempre la sesión admin con saldo
  // infinito y la vista previa no existía.)
  function viewSessionFor(realSession) {
    if (!realSession) return null;
    if (!previewAsUser || realSession.user?.isAdmin !== true) return realSession;
    return {
      ...realSession,
      previewAsUser: true,
      user: {
        ...realSession.user,
        isAdmin: false,
        role: "user",
        is_unlimited: false,
      },
    };
  }

  function syncAdminShortcuts() {
    const realAdmin = window.__editcoreRealSession?.user?.isAdmin === true;
    for (const id of ["chatHomeAdminBtn", "chatHomePreviewBtn", "ideAdminBtn", "idePreviewBtn"]) {
      const btn = $(id);
      if (btn) btn.hidden = !realAdmin || previewAsUser;
    }
    for (const id of ["chatHomeExitPreviewBtn", "ideExitPreviewBtn"]) {
      const btn = $(id);
      if (btn) btn.hidden = !(realAdmin && previewAsUser);
    }
    document.body.classList.toggle("is-preview-as-user", previewAsUser);
  }

  async function setPreviewAsUser(on) {
    previewAsUser = on === true;
    window.__editcoreSession = viewSessionFor(window.__editcoreRealSession);
    syncAdminShortcuts();
    closeSettings();
    await refreshCreditsAndProfileUI();
    syncModelPill();
  }

  function openAdminPanel() {
    openSettings("credits");
    setTimeout(() => $("settingsAdminMasterDashboard")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }

  async function refreshCreditsAndProfileUI() {
    try {
      let balance = { balance: 0, role: "user", name: "", email: "", isUnlimited: false, status: "unknown" };
      if (window.editcoreAuth?.getSession) {
        try {
          const realSession = await window.editcoreAuth.getSession({ refresh: true });
          window.__editcoreRealSession = realSession?.isAuthenticated ? realSession : null;
          const authData = viewSessionFor(window.__editcoreRealSession);
          window.__editcoreSession = authData;
          syncAdminShortcuts();
          if (authData?.user) {
            balance.name = authData.user.name || authData.user.email || "";
            balance.email = authData.user.email || "";
            balance.role = authData.user.isAdmin ? "admin" : "user";
            balance.balance = Number(authData.user.credits_balance || 0);
            balance.topupBase = Number(authData.user.topup_base || 0);
            balance.isUnlimited = Boolean(authData.user.is_unlimited);
            balance.status = authData.user.status || "unknown";
            balance.avatarUrl = authData.user.avatarUrl || "";
          }
        } catch {}
      }
      const avatar = $("settingsUserAvatar");
      const nameEl = $("settingsUserName");
      const emailEl = $("settingsUserEmail");
      const roleEl = $("settingsUserRole");
      const creditsBadge = $("settingsCreditsBadge");
      const creditsBigNum = $("settingsCreditsBigNum");
      const creditsPlanTag = $("settingsCreditsPlanTag");
      const profileNameInput = $("settingsProfileName");
      const profileEmailInput = $("settingsProfileEmail");

      if (avatar) {
        const initials = (balance.name || "?").split(/[\s@.]+/).filter(Boolean).map(w => w[0]).slice(0, 2).join("").toUpperCase();
        avatar.textContent = initials || "?";
      }
      if (nameEl) nameEl.textContent = balance.name || "Sin sesión";
      if (emailEl) emailEl.textContent = balance.email || "";
      if (profileNameInput) profileNameInput.value = balance.name || "";
      if (profileEmailInput) profileEmailInput.value = balance.email || "";

      const isAdm = balance.role === "admin";
      const unlimited = isAdm || balance.isUnlimited;
      const suspended = balance.status === "suspended";
      if (roleEl) roleEl.textContent = suspended ? "⛔ Cuenta suspendida" : (isAdm ? "👑 Administrador" : (balance.email ? "💻 Usuario" : ""));

      const balStr = unlimited ? "∞ Ilimitado" : fmtUsd(balance.balance);
      if (creditsBadge) creditsBadge.textContent = unlimited ? "∞" : fmtUsd(balance.balance);
      if (creditsBigNum) creditsBigNum.textContent = balance.email ? balStr : "—";
      if (creditsPlanTag) creditsPlanTag.textContent = suspended ? "Cuenta suspendida" : (isAdm ? "Administrador · sin límite de uso" : (unlimited ? "Plan ilimitado" : "Saldo prepago · se descuenta según el uso de la IA"));
      renderUsageMeters({ ...balance, unlimited, signedIn: Boolean(balance.email) });
      promptTopupIfEmpty({ balance: balance.balance, unlimited, signedIn: Boolean(balance.email), suspended });

      // Administrador Maestro vs Usuario Estándar:
      const buyCreditsBtn = $("settingsBuyCreditsBtn");
      const creditsBannerCta = $("settingsCreditsBannerCta");
      const adminMasterDashboard = $("settingsAdminMasterDashboard");
      const creditsUsdNum = $("settingsCreditsUsdNum");

      if (isAdm) {
        // Ocultar botón de compra para el Administrador Maestro
        if (buyCreditsBtn) buyCreditsBtn.style.display = "none";
        if (creditsBannerCta) creditsBannerCta.style.display = "none";
        if (creditsUsdNum) creditsUsdNum.hidden = true;

        // Panel de administración: datos reales del servidor de cuentas
        if (adminMasterDashboard) {
          adminMasterDashboard.hidden = false;
          adminMasterDashboard.removeAttribute("hidden");
        }
        void refreshAdminPanel();

      } else {
        // Usuario Normal: mostrar compra de créditos y marcador personal en dólares y créditos
        if (buyCreditsBtn) buyCreditsBtn.style.display = "";
        if (creditsBannerCta) creditsBannerCta.style.display = "";
        if (adminMasterDashboard) adminMasterDashboard.hidden = true;
        if (creditsUsdNum) creditsUsdNum.hidden = true;
      }

      // RBAC: Ocultar o blindar configuración de proveedores si no es administrador
      const modelsNavTab = document.querySelector('[data-settings-tab="models"]');
      if (modelsNavTab) {
        if (!isAdm) {
          modelsNavTab.style.display = "none";
        } else {
          modelsNavTab.style.display = "";
        }
      }
      ["providersBtn", "settingsOpenModelsDialogBtn"].forEach((id) => {
        const el = $(id);
        if (el) el.style.display = isAdm ? "" : "none";
      });
      window.EditCoreModels?.refreshForRole?.();

      const projBox = $("settingsProjectsList");
      if (projBox) {
        const allProjs = typeof window.listProjects === "function" ? window.listProjects() : (window.state?.projects || []);
        const validProjs = (Array.isArray(allProjs) ? allProjs : []).filter((p) => p.projectRoot || (p.name && p.name !== "Conversaciones" && p.name !== "Proyecto"));
        projBox.replaceChildren();
        if (!validProjs.length) {
          const root = String(window.state?.projectRoot || "").trim();
          if (root) {
            const row = document.createElement("div");
            row.className = "ec-settings-project-row is-active";
            const icon = document.createElement("span");
            icon.className = "ec-proj-icon";
            icon.textContent = "📁";
            const nameEl = document.createElement("span");
            nameEl.className = "ec-proj-name";
            nameEl.textContent = root.split(/[\\/]/).filter(Boolean).pop() || "EDITCOREAI";
            row.appendChild(icon);
            row.appendChild(nameEl);
            projBox.appendChild(row);
          } else {
            const emptyRow = document.createElement("div");
            emptyRow.className = "ec-settings-project-row";
            emptyRow.style.color = "var(--ec-text-muted)";
            emptyRow.textContent = "Sin proyectos conectados";
            projBox.appendChild(emptyRow);
          }
        } else {
          for (const p of validProjs) {
            const pName = p.name || p.title || (p.projectRoot ? p.projectRoot.split(/[\\/]/).filter(Boolean).pop() : "Proyecto");
            const row = document.createElement("div");
            row.className = `ec-settings-project-row${p.isActive ? " is-active" : ""}`;
            row.title = p.projectRoot ? `Proyecto: ${p.projectRoot}` : `Proyecto: ${pName}`;
            const icon = document.createElement("span");
            icon.className = "ec-proj-icon";
            icon.textContent = "📁";
            const nameEl = document.createElement("span");
            nameEl.className = "ec-proj-name";
            nameEl.textContent = pName;
            row.appendChild(icon);
            row.appendChild(nameEl);
            if (p.id) {
              row.style.cursor = "pointer";
              row.onclick = () => {
                if (typeof window.selectProject === "function") {
                  window.selectProject(p.id);
                  refreshCreditsAndProfileUI();
                }
              };
            }
            projBox.appendChild(row);
          }
        }
      }
    } catch (err) {
      console.warn("Failed to refresh credits UI", err);
    }
  }

  async function showOutOfCreditsModal(reason = "recharge") {
    const modal = $("outOfCreditsModal");
    if (!modal) return;

    let isAdm = false;
    let balance = 0;
    let suspended = false;
    if (window.editcoreCredits?.getBalance) {
      try {
        const bal = await window.editcoreCredits.getBalance();
        isAdm = bal.ok !== false && (bal.role === "admin" || bal.isUnlimited) && !previewAsUser;
        balance = previewAsUser ? PREVIEW_BALANCE_USD : Number(bal.balance || 0);
        suspended = bal.status === "suspended" || reason === "ACCOUNT_SUSPENDED";
      } catch {}
    }

    const titleEl = $("outOfCreditsTitle");
    const descEl = modal.querySelector("p");
    const iconEl = modal.querySelector(".ec-credits-lock-icon");

    if (suspended) {
      if (iconEl) iconEl.textContent = "⛔";
      if (titleEl) titleEl.textContent = "Cuenta suspendida";
      if (descEl) descEl.textContent = "Tu cuenta está suspendida. Contacta al administrador de EditCoreAI.";
    } else if (isAdm) {
      if (iconEl) iconEl.textContent = "💎";
      if (titleEl) titleEl.textContent = "Saldo y recargas";
      if (descEl) descEl.textContent = "Tu cuenta de administrador no tiene límite de uso. El saldo de los usuarios se gestiona en Configuración › Saldo.";
    } else {
      const offer = await syncTopupCard();
      const credit = fmtUsd(Number(offer?.credit_usd || 20));
      const how = offer?.mode === "auto"
        ? `Recarga ${credit} con Mercado Pago; el saldo se agrega solo en cuanto se confirma el pago.`
        : "La recarga con Mercado Pago no está disponible en este momento. Inténtalo en unos minutos.";
      if (reason === "out_of_credits" || reason === "OUT_OF_CREDITS" || balance <= 0) {
        if (iconEl) iconEl.textContent = "⚠️";
        if (titleEl) titleEl.textContent = "Tu saldo se agotó";
        if (descEl) descEl.innerHTML = `Tu saldo llegó a <strong>$0.00</strong>. Para seguir usando la IA de EditCoreAI, recarga saldo. ${how}`;
      } else {
        if (iconEl) iconEl.textContent = "💳";
        if (titleEl) titleEl.textContent = "Recargar saldo";
        if (descEl) descEl.innerHTML = `Tu saldo disponible es de <strong>${fmtUsd(balance)}</strong>. ${how}`;
      }
    }

    modal.hidden = false;
    modal.removeAttribute("hidden");
    modal.setAttribute("aria-hidden", "false");
  }

  // Solo abre el modal si el usuario lo solicita explícitamente o si la API bloquea la petición
  function promptTopupIfEmpty() {
    // Intencionalmente no-op para evitar modales invasivos al abrir proyectos o iniciar la app
  }

  let topupOfferCache = { at: 0, value: null };

  async function loadTopupOffer({ force = false } = {}) {
    if (!force && topupOfferCache.value && Date.now() - topupOfferCache.at < 60_000) return topupOfferCache.value;
    try {
      const offer = await window.editcoreCredits?.topupOffer?.();
      topupOfferCache = { at: Date.now(), value: offer?.ok ? offer : null };
    } catch {
      topupOfferCache = { at: Date.now(), value: null };
    }
    return topupOfferCache.value;
  }

  const fmtLocal = (amount, currency) =>
    `$${Number(amount || 0).toLocaleString("es-MX", { maximumFractionDigits: 2 })} ${currency || ""}`.trim();

  async function syncTopupCard() {
    const offer = await loadTopupOffer();
    const card = document.querySelector("#outOfCreditsModal .ec-credits-pack-card");
    if (!card) return offer;
    const creditsEl = card.querySelector(".ec-pack-credits");
    const priceEl = card.querySelector(".ec-pack-price");
    const btn = card.querySelector(".ec-pack-btn");
    const creditUsd = Number(offer?.credit_usd || 20);
    if (creditsEl) creditsEl.textContent = `${fmtUsd(creditUsd)} de saldo`;
    if (priceEl) priceEl.textContent = offer?.price ? fmtLocal(offer.price, offer.currency) : `${fmtUsd(creditUsd)} USD`;
    if (btn) btn.textContent = "Pagar con Mercado Pago";
    return offer;
  }

  let checkoutWatch = null;

  // Después de abrir Mercado Pago, revisa el saldo hasta que llegue la recarga (máx. 15 min).
  function watchForTopup(startBalance, statusEl) {
    clearInterval(checkoutWatch);
    const until = Date.now() + 15 * 60_000;
    checkoutWatch = setInterval(async () => {
      if (Date.now() > until) return clearInterval(checkoutWatch);
      const bal = await window.editcoreCredits?.getBalance?.().catch(() => null);
      if (!bal || bal.ok === false || !(Number(bal.balance) > startBalance + 0.000001)) return;
      clearInterval(checkoutWatch);
      showStatus(statusEl, true, `¡Recarga acreditada! Tu saldo ahora es ${fmtUsd(bal.balance)}.`);
      await refreshCreditsAndProfileUI();
      setTimeout(closeOutOfCreditsModal, 2500);
    }, 5000);
  }

  async function startCheckout(statusEl, btn) {
    if (btn) btn.disabled = true;
    showStatus(statusEl, true, "Abriendo Mercado Pago…");
    try {
      const before = await window.editcoreCredits?.getBalance?.().catch(() => null);
      const res = await window.editcoreCredits?.checkout?.();
      if (!res?.ok) {
        showStatus(statusEl, false, res?.error || "No se pudo iniciar el pago.");
        return;
      }
      showStatus(statusEl, true, `Se abrió Mercado Pago en tu navegador (${fmtLocal(res.amount, res.currency)}). Cuando termines de pagar, tu saldo aparece aquí solo.`);
      watchForTopup(Number(before?.balance || 0), statusEl);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function closeOutOfCreditsModal() {
    const modal = $("outOfCreditsModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("hidden", "");
    modal.setAttribute("aria-hidden", "true");
  }

  function showStatus(el, ok, text) {
    if (!el) return;
    el.hidden = false;
    el.removeAttribute("hidden");
    el.className = `ec-status-msg ${ok ? "ec-tag-success" : "ec-tag-danger"}`;
    el.textContent = text;
  }

  const fmtNum = (n) => Number(n || 0).toLocaleString("es-MX", { maximumFractionDigits: 2 });

  function fmtUsd(n) {
    return `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  // Barra de uso estilo Cursor: cuánto se gastó desde la última recarga.
  function renderUsageMeters({ balance = 0, topupBase = 0, unlimited = false, signedIn = false } = {}) {
    const bal = Math.max(0, Number(balance) || 0);
    const base = Math.max(bal, Number(topupBase) || 0);
    const used = Math.max(0, base - bal);
    const pct = base > 0 ? Math.min(100, (used / base) * 100) : (bal > 0 ? 0 : 100);
    const pctText = `${Math.round(pct)}% usado`;
    const level = pct >= 90 ? "is-critical" : (pct >= 70 ? "is-warning" : "");
    const meters = [
      { box: "settingsUsageMeter", fill: "settingsUsageFill", text: "settingsUsageText", pct: "settingsUsagePct" },
      { box: "chatHomeUsage", fill: "chatHomeUsageFill", text: "chatHomeUsageLabel", pct: "chatHomeUsagePct" },
    ];
    for (const m of meters) {
      const box = $(m.box);
      if (!box) continue;
      box.hidden = !signedIn;
      box.classList.toggle("is-unlimited", unlimited);
      box.classList.remove("is-warning", "is-critical");
      if (level && !unlimited) box.classList.add(level);
      const fill = $(m.fill);
      const textEl = $(m.text);
      const pctEl = $(m.pct);
      if (unlimited) {
        if (fill) fill.style.width = "0%";
        if (textEl) textEl.textContent = "Uso ilimitado";
        if (pctEl) pctEl.textContent = "∞";
        box.title = "Cuenta de administrador: sin límite de uso";
        continue;
      }
      if (fill) fill.style.width = `${pct.toFixed(1)}%`;
      if (textEl) {
        textEl.textContent = m.box === "chatHomeUsage"
          ? `Saldo ${fmtUsd(bal)}`
          : `${fmtUsd(used)} de ${fmtUsd(base)} usado · quedan ${fmtUsd(bal)}`;
      }
      if (pctEl) pctEl.textContent = pctText;
      box.title = `${fmtUsd(used)} de ${fmtUsd(base)} usado · quedan ${fmtUsd(bal)}`;
    }
  }

  async function refreshAdminPanel() {
    const credits = window.editcoreCredits;
    if (!credits?.adminOverview) return;
    const res = await credits.adminOverview();
    if (!res?.ok) return;
    const o = res.overview || {};
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    set("adminUsersTotal", fmtNum(o.users_total));
    set("adminUsersSub", `Activos: ${fmtNum(o.users_active)} · Suspendidos: ${fmtNum(o.users_suspended)}`);
    set("adminCreditsCirculation", fmtUsd(o.credits_in_circulation));
    set("adminConsumedToday", fmtUsd(o.credits_consumed_today));
    set("adminConsumedSub", `Hoy (${fmtNum(o.requests_today)} consultas) · Te costó ${fmtUsdFine(o.real_cost_today)} reales (${fmtUsd(o.provider_cost_today)} de panel) · Margen ${fmtNum(o.markup || 2)}x · Total cobrado: ${fmtUsd(o.credits_consumed_total)}`);
    await Promise.all([renderMeaiCard(), renderAdminUsers(), renderAdminPayments()]);
  }

  function fmtUsdFine(n) {
    const v = Number(n || 0);
    const abs = Math.abs(v);
    const digits = abs === 0 || abs >= 1 ? 2 : abs < 0.01 ? 5 : 4;
    return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: digits })}`;
  }

  const MEAI_CURRENCY_SYMBOL = { CNY: "¥", USD: "US$", MXN: "MX$" };
  const meaiState = { rate: 0, markup: 2, cnyUsd: 0 };

  function buildMeaiTable(table, columns, rows) {
    table.replaceChildren();
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const col of columns) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = col.text;
      if (col.title) th.title = col.title;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    const tbody = document.createElement("tbody");
    for (const r of rows) {
      const tr = document.createElement("tr");
      if (r.cls) tr.className = r.cls;
      const label = document.createElement("td");
      label.textContent = r.label;
      if (r.title) label.title = r.title;
      tr.appendChild(label);
      for (const v of r.values) {
        const td = document.createElement("td");
        const main = document.createElement("span");
        main.className = "mx-cell-main";
        main.textContent = typeof v === "object" ? v.main : v;
        td.appendChild(main);
        if (typeof v === "object" && v.sub) {
          const sub = document.createElement("span");
          sub.className = "mx-cell-sub";
          sub.textContent = v.sub;
          td.appendChild(sub);
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.append(thead, tbody);
  }

  function renderMeaiTopups(rows) {
    const list = $("adminMeaiTopupList");
    if (!list) return;
    list.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("li");
      empty.className = "mx-history-empty";
      empty.textContent = "Todavía no hay compras registradas.";
      list.appendChild(empty);
      return;
    }
    for (const t of rows) {
      const li = document.createElement("li");
      const date = document.createElement("span");
      date.className = "mx-history-date";
      date.textContent = new Date(t.created_at).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
      const what = document.createElement("span");
      const sym = MEAI_CURRENCY_SYMBOL[t.currency] || `${t.currency} `;
      what.textContent = `${sym}${fmtNum(t.amount_local ?? t.real_usd)} → ${fmtNum(t.panel_usd)} de panel${t.note ? ` · ${t.note}` : ""}`;
      const real = document.createElement("span");
      real.className = "mx-history-real";
      real.textContent = `${fmtUsd(t.real_usd)} USD`;
      real.title = t.currency === "USD" ? "" : `Tipo de cambio: 1 ${sym} = US$${Number(t.fx_usd)}`;
      const del = document.createElement("button");
      del.type = "button";
      del.className = "mx-btn mx-btn-icon";
      del.textContent = "×";
      del.title = "Borrar esta compra";
      del.setAttribute("aria-label", "Borrar esta compra");
      del.addEventListener("click", async () => {
        if (!confirm("¿Borrar esta compra? El costo real se recalcula con las compras que queden.")) return;
        const res = await window.editcoreCredits?.adminMeaiDeleteTopup?.(t.id);
        if (!res?.ok) return showStatus($("adminMeaiTopupResult"), false, res?.error || "No se pudo borrar.");
        await renderMeaiCard();
      });
      li.append(date, what, real, del);
      list.appendChild(li);
    }
  }

  // Saldo global de ME AI: ME AI descuenta en dólares de panel; el costo real de cada uno sale de las compras registradas.
  async function renderMeaiCard() {
    const credits = window.editcoreCredits;
    if (!credits?.adminMeaiBalance) return;
    const res = await credits.adminMeaiBalance();
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    if (!res?.ok) {
      set("adminMeaiUpdated", res?.error || "No se pudo leer el saldo de ME AI.");
      return;
    }
    const s = res.summary || {};
    const rate = Number(s.panel_usd_rate) || 0;
    const markup = Number(s.markup) || 2;
    Object.assign(meaiState, { rate, markup, cnyUsd: Number(s.cny_usd) || meaiState.cnyUsd });
    const markupInput = $("adminMeaiMarkup");
    if (markupInput && document.activeElement !== markupInput) markupInput.value = String(markup);
    renderMeaiTopups(Array.isArray(s.topups) ? s.topups : []);
    updateMeaiTopupPreview();

    const offset = Number(s.offset_panel) || 0;
    const live = res.live && res.live.ok !== false ? res.live : null;
    const latest = live
      ? { limit_panel: live.limit_panel, used_panel: live.used_panel, remaining_panel: Math.max(0, Number(live.remaining_panel) + offset), taken_at: live.taken_at }
      : s.latest;
    const offsetEl = $("adminMeaiOffsetText");
    if (offsetEl) {
      offsetEl.hidden = !offset;
      offsetEl.textContent = offset
        ? `Saldo corregido a mano: ${offset > 0 ? "+" : "−"}${fmtUsd(Math.abs(offset))} de panel sobre lo que lee ME AI.`
        : "";
    }
    if (!latest) {
      set("adminMeaiUpdated", res.liveError ? `Sin lectura de ME AI: ${res.liveError}` : "Todavía no hay lecturas de ME AI.");
      return;
    }
    const limit = Number(latest.limit_panel) || 0;
    const used = Number(latest.used_panel) || 0;
    const remaining = Math.max(0, Number(latest.remaining_panel ?? limit - used) || 0);
    set("adminMeaiRemaining", fmtUsd(remaining));
    set("adminMeaiRemainingReal", fmtUsd(remaining * rate));
    set("adminMeaiRateText", `USD · 1 de panel = ${fmtUsdFine(rate)}`);
    set("adminMeaiUpdated", live
      ? `Actualizado ${new Date(latest.taken_at).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}`
      : `Último dato ${timeAgo(latest.taken_at)}${res.liveError ? " · ME AI no respondió" : ""}`);
    const daysLeft = s.days_left == null ? null : Number(s.days_left);
    set("adminMeaiDaysLeft", daysLeft == null ? "—" : `${fmtNum(daysLeft)} ${daysLeft === 1 ? "día" : "días"}`);
    set("adminMeaiDaily", s.daily_panel
      ? `Gasto diario: ${fmtUsd(s.daily_panel)} de panel (${fmtUsdFine(Number(s.daily_panel) * rate)} USD)`
      : "Se calcula tras unas horas de uso");
    const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
    const fill = $("adminMeaiBarFill");
    if (fill) {
      fill.style.width = `${pct.toFixed(1)}%`;
      fill.classList.toggle("is-critical", pct >= 90);
      fill.classList.toggle("is-warning", pct >= 75 && pct < 90);
    }
    set("adminMeaiBarText", `Usado ${fmtUsd(used)} de ${fmtUsd(limit)} de panel (${Math.round(pct)}%)`);
    const alertEl = $("adminMeaiAlert");
    if (alertEl) {
      const low = (limit > 0 && remaining < limit * 0.1) || (daysLeft != null && daysLeft < 7);
      alertEl.hidden = !low;
      alertEl.textContent = low
        ? `Saldo bajo: quedan ${fmtUsd(remaining)} de panel${daysLeft != null ? `, unos ${fmtNum(daysLeft)} días` : ""}. Compra saldo en ME AI para que los usuarios no se queden sin IA.`
        : "";
    }

    const periods = [s.today || {}, s.week || {}, s.month || {}];
    const money = (real, panel) => (panel == null
      ? { main: "Midiendo…" }
      : { main: fmtUsdFine(real), sub: `${fmtUsd(panel)} de panel` });
    const table = $("adminMeaiTable");
    if (table) {
      buildMeaiTable(table, [
        { text: "Consumo (USD real · panel debajo)" },
        ...["Hoy", "7 días", "30 días"].map((text, i) => ({
          text: periods[i].complete === false ? `${text} *` : text,
          title: periods[i].complete === false && periods[i].since ? `Medido desde ${new Date(periods[i].since).toLocaleString("es-MX")}` : "",
        })),
      ], [
        { label: "Total descontado en ME AI", cls: "is-total", values: periods.map((p) => money(Number(p.meai_panel) * rate, p.meai_panel)) },
        { label: "Usuarios", title: "Consultas de los usuarios (pasan por el servidor de EditCoreAI)", values: periods.map((p) => money(Number(p.users_panel) * rate, p.users_panel)) },
        {
          label: "Administrador",
          title: "Tu uso desde el escritorio: todo lo que bajó ME AI y no fue de usuarios",
          values: periods.map((p) => {
            const panel = p.admin_other_panel == null ? null : Number(p.admin_other_panel) + Number(p.admin_proxy_panel || 0);
            return money(Number(panel) * rate, panel);
          }),
        },
        { label: "Cobrado a usuarios", values: periods.map((p) => fmtUsdFine(p.users_charged)) },
        { label: "Ganancia", cls: "is-profit", title: `Cobrado a usuarios menos su costo real (margen ×${markup})`, values: periods.map((p) => fmtUsdFine(p.users_profit)) },
        { label: "Consultas de usuarios", values: periods.map((p) => fmtNum(p.requests)) },
      ]);
    }

    const prices = $("adminMeaiPrices");
    const list = Array.isArray(live?.prices) ? live.prices : [];
    if (prices && list.length) {
      const pair = (a, b) => `${fmtUsdFine(a)} / ${fmtUsdFine(b)}`;
      buildMeaiTable(prices, [
        { text: "Modelo" },
        { text: "Panel ME AI (entrada / salida)" },
        { text: "Costo real USD" },
        { text: `Paga el usuario (×${markup})` },
      ], list.map((m) => ({
        label: m.model,
        values: [pair(m.input, m.output), pair(m.input * rate, m.output * rate), pair(m.input * rate * markup, m.output * rate * markup)],
      })));
    }
  }

  function readMeaiTopupForm() {
    const currency = $("adminMeaiTopupCurrency")?.value || "CNY";
    const amount = Number($("adminMeaiTopupAmount")?.value);
    const panel = Number($("adminMeaiTopupPanel")?.value);
    const fx = currency === "USD" ? 1 : Number($("adminMeaiTopupFx")?.value);
    return { currency, amount, panel, fx };
  }

  function updateMeaiTopupPreview() {
    const out = $("adminMeaiTopupPreview");
    if (!out) return;
    const { currency, amount, panel, fx } = readMeaiTopupForm();
    const sym = MEAI_CURRENCY_SYMBOL[currency] || currency;
    if (!(amount >= 0) || !(panel > 0) || !(fx > 0)) {
      out.textContent = "Completa el monto, el panel recibido y el tipo de cambio.";
      return;
    }
    const real = amount * fx;
    out.textContent = `${sym}${fmtNum(amount)} = ${fmtUsd(real)} USD · cada dólar de panel te cuesta ${fmtUsdFine(real / panel)} USD`;
  }

  async function loadMeaiFx(currency) {
    const label = $("adminMeaiTopupFxLabel");
    const input = $("adminMeaiTopupFx");
    const sym = MEAI_CURRENCY_SYMBOL[currency] || currency;
    if (label) label.textContent = `1 ${sym} = US$`;
    if (!input) return;
    input.disabled = currency === "USD";
    if (currency === "USD") {
      input.value = "1";
      updateMeaiTopupPreview();
      return;
    }
    const res = await window.editcoreCredits?.fxRate?.(currency);
    if (res?.ok) input.value = String(Number(res.rate.toFixed(6)));
    else if (currency === "CNY" && meaiState.cnyUsd) input.value = String(meaiState.cnyUsd);
    updateMeaiTopupPreview();
  }

  const PAYMENT_STATUS = { approved: "✅ pagado", pending: "⏳ pendiente", rejected: "❌ rechazado", cancelled: "✖ cancelado" };

  async function renderAdminPayments() {
    const credits = window.editcoreCredits;
    if (!credits?.adminPayments) return;
    const [res, offer] = await Promise.all([credits.adminPayments(), loadTopupOffer({ force: true })]);
    const statusEl = $("adminMpStatus");
    if (statusEl) {
      statusEl.textContent = offer?.mode === "auto"
        ? "🟢 Cobro automático: cada usuario paga con su propio link y el saldo se carga solo."
        : offer?.mode === "link"
          ? "🟡 Cobro automático apagado: falta el token de Mercado Pago en el servidor; los pagos no se acreditan solos."
          : "🔴 Sin Mercado Pago: falta el token de Mercado Pago en el servidor.";
    }
    if (!res?.ok) return;
    const p = res.payments || {};
    const o = p.offer || {};
    const bonus = $("adminSignupBonus");
    if (bonus && document.activeElement !== bonus) bonus.value = p.signup_bonus_usd ?? "";
    const price = $("adminTopupPrice");
    const creditUsd = $("adminTopupCredit");
    if (price && document.activeElement !== price) price.value = o.price ?? "";
    if (creditUsd && document.activeElement !== creditUsd) creditUsd.value = o.credit_usd ?? "";
    const cur = o.currency || "MXN";
    const totals = $("adminMpTotals");
    if (totals) totals.textContent = `Cobrado con Mercado Pago hoy: ${fmtLocal(p.approved_today, cur)} · Total: ${fmtLocal(p.approved_total, cur)}`;
    const box = $("adminPaymentsList");
    if (!box) return;
    box.replaceChildren();
    const rows = Array.isArray(p.recent) ? p.recent : [];
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "ec-admin-user-row";
      empty.textContent = "Todavía no hay pagos.";
      box.appendChild(empty);
      return;
    }
    for (const r of rows) {
      const row = document.createElement("div");
      row.className = "ec-admin-user-row";
      const email = document.createElement("span");
      email.className = "ec-admin-user-email";
      email.textContent = r.email;
      email.title = `${new Date(r.created_at).toLocaleString("es-MX")}${r.mp_payment_id ? ` · Pago MP ${r.mp_payment_id}` : ""}`;
      const amount = document.createElement("span");
      amount.textContent = fmtLocal(r.amount_local, r.currency);
      const credit = document.createElement("span");
      credit.textContent = `+${fmtUsd(r.credit_usd)}`;
      const status = document.createElement("span");
      status.textContent = PAYMENT_STATUS[r.status] || r.status;
      row.append(email, amount, credit, status);
      box.appendChild(row);
    }
  }

  const ONLINE_WINDOW_MS = 5 * 60 * 1000;

  function timeAgo(iso) {
    const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (mins < 1) return "hace un momento";
    if (mins < 60) return `hace ${mins} min`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `hace ${hours} h`;
    const days = Math.round(hours / 24);
    return days === 1 ? "hace 1 día" : `hace ${days} días`;
  }

  function isOnline(u) {
    return Boolean(u.last_seen_at) && Date.now() - new Date(u.last_seen_at).getTime() < ONLINE_WINDOW_MS;
  }

  function userActivityText(u) {
    const version = u.app_version ? ` · v${u.app_version}` : "";
    if (isOnline(u)) return `🟢 Usando EditCoreAI ahora${version}`;
    if (u.last_seen_at) return `Abrió la app ${timeAgo(u.last_seen_at)}${version}`;
    if (u.last_sign_in_at) return `Inició sesión ${timeAgo(u.last_sign_in_at)}`;
    return "Todavía no abre la app";
  }

  async function renderAdminUsers() {
    const box = $("adminUsersList");
    if (!box || !window.editcoreCredits?.adminListUsers) return;
    const res = await window.editcoreCredits.adminListUsers($("adminUserSearch")?.value || "");
    box.replaceChildren();
    const users = res?.users || [];
    if (!users.length) {
      const empty = document.createElement("div");
      empty.className = "ec-admin-user-row";
      empty.textContent = res?.ok === false ? (res.error || "No se pudo cargar la lista.") : "Sin usuarios.";
      box.appendChild(empty);
      return;
    }
    const dayAgo = Date.now() - 86400000;
    const summary = document.createElement("div");
    summary.className = "ec-admin-users-summary";
    summary.textContent = `🟢 ${users.filter(isOnline).length} usando ahora · ${users.filter((u) => u.last_seen_at && new Date(u.last_seen_at).getTime() > dayAgo).length} en las últimas 24 h · ${users.length} cuentas`;
    box.appendChild(summary);
    for (const u of users) {
      const row = document.createElement("div");
      row.className = `ec-admin-user-row${u.status === "suspended" ? " is-suspended" : ""}`;
      const email = document.createElement("span");
      email.className = "ec-admin-user-email";
      const emailText = document.createElement("span");
      emailText.textContent = u.email;
      const activity = document.createElement("small");
      activity.className = `ec-admin-user-activity${isOnline(u) ? " is-online" : ""}`;
      activity.textContent = userActivityText(u);
      email.append(emailText, activity);
      email.title = [
        `Cuenta creada: ${new Date(u.created_at).toLocaleString("es-MX")}`,
        u.last_sign_in_at ? `Último inicio de sesión: ${new Date(u.last_sign_in_at).toLocaleString("es-MX")}` : "",
        u.last_used_at ? `Última consulta a la IA: ${new Date(u.last_used_at).toLocaleString("es-MX")}` : "Sin consultas a la IA todavía",
      ].filter(Boolean).join("\n");
      if (Number(u.requests_30d) > 0) {
        const spend = document.createElement("small");
        spend.className = "ec-admin-user-activity";
        spend.textContent = u.role === "admin"
          ? `30 días: ${fmtUsd(u.panel_30d)} de panel por el servidor`
          : `30 días: ${fmtNum(u.requests_30d)} consultas · ME AI ${fmtUsd(u.panel_30d)} (${fmtUsdFine(u.real_30d)} real) · te pagó ${fmtUsdFine(u.charged_30d)}`;
        email.appendChild(spend);
      }
      const role = document.createElement("span");
      role.textContent = u.role === "admin" ? "👑 admin" : (u.status === "suspended" ? "⛔ suspendido" : "usuario");
      const bal = document.createElement("span");
      bal.textContent = u.role === "admin" || u.is_unlimited ? "∞" : fmtUsd(u.credits_balance);
      const action = document.createElement("button");
      action.type = "button";
      action.className = "ec-btn-action";
      if (u.role === "admin") {
        action.disabled = true;
        action.textContent = "—";
      } else {
        action.textContent = u.status === "suspended" ? "Reactivar" : "Suspender";
        action.addEventListener("click", async () => {
          const next = u.status === "suspended" ? "active" : "suspended";
          if (next === "suspended" && !confirm(`¿Suspender a ${u.email}? No podrá usar EditCoreAI hasta que lo reactives.`)) return;
          const r = await window.editcoreCredits.adminSetStatus({ email: u.email, status: next });
          if (!r?.ok) alert(r?.error || "No se pudo cambiar el estado.");
          await refreshAdminPanel();
        });
      }
      row.append(email, role, bal, action);
      if (u.role !== "admin" && !u.last_seen_at && !u.last_sign_in_at) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "ec-btn-action ec-btn-delete";
        del.textContent = "✕";
        del.title = `Eliminar a ${u.email} (nunca abrió la app)`;
        del.addEventListener("click", async () => {
          if (!confirm(`¿Eliminar a ${u.email}? Nunca abrió la app. Se borra su cuenta y su saldo de regalo (${fmtUsd(u.credits_balance)}). No se puede deshacer.`)) return;
          const r = await window.editcoreCredits.adminDeleteUser({ email: u.email });
          if (!r?.ok) {
            const errs = {
              USER_HAS_USED_APP: "Esa cuenta ya abrió la app: no se puede eliminar.",
              USER_HAS_USAGE: "Esa cuenta ya tiene consumo registrado: no se puede eliminar.",
              CANNOT_DELETE_ADMIN: "No se puede eliminar a un administrador.",
              CANNOT_DELETE_SELF: "No te puedes eliminar a ti mismo.",
              USER_NOT_FOUND: "La cuenta ya no existe.",
            };
            alert(errs[r?.error] || r?.error || "No se pudo eliminar la cuenta.");
          }
          await refreshAdminPanel();
        });
        row.appendChild(del);
      }
      box.appendChild(row);
    }
  }

  function bindAdminPanel() {
    $("adminRefreshBtn")?.addEventListener("click", () => void refreshAdminPanel());
    const toggleMeaiPanel = (panelId, buttonId, otherPanelId, otherButtonId) => {
      const panel = $(panelId);
      if (!panel) return false;
      const open = panel.hidden;
      panel.hidden = !open;
      $(buttonId)?.setAttribute("aria-expanded", String(open));
      const other = $(otherPanelId);
      if (other) other.hidden = true;
      $(otherButtonId)?.setAttribute("aria-expanded", "false");
      return open;
    };
    $("adminMeaiTopupToggle")?.addEventListener("click", () => {
      const opened = toggleMeaiPanel("adminMeaiTopupForm", "adminMeaiTopupToggle", "adminMeaiAdjustForm", "adminMeaiAdjustToggle");
      if (opened && !$("adminMeaiTopupFx")?.value) void loadMeaiFx($("adminMeaiTopupCurrency")?.value || "CNY");
    });
    $("adminMeaiAdjustToggle")?.addEventListener("click", () => {
      toggleMeaiPanel("adminMeaiAdjustForm", "adminMeaiAdjustToggle", "adminMeaiTopupForm", "adminMeaiTopupToggle");
    });
    $("adminMeaiTopupPack")?.addEventListener("change", (event) => {
      const [amount, panel] = String(event.target.value || "").split("|");
      if (amount && panel) {
        $("adminMeaiTopupAmount").value = amount;
        $("adminMeaiTopupPanel").value = panel;
        const currency = $("adminMeaiTopupCurrency");
        if (currency && currency.value !== "CNY") {
          currency.value = "CNY";
          void loadMeaiFx("CNY");
        }
      }
      updateMeaiTopupPreview();
    });
    $("adminMeaiTopupCurrency")?.addEventListener("change", (event) => {
      const pack = $("adminMeaiTopupPack");
      if (pack && event.target.value !== "CNY") pack.value = "";
      void loadMeaiFx(event.target.value);
    });
    for (const id of ["adminMeaiTopupAmount", "adminMeaiTopupPanel", "adminMeaiTopupFx"]) {
      $(id)?.addEventListener("input", () => {
        if (id !== "adminMeaiTopupFx") { const pack = $("adminMeaiTopupPack"); if (pack) pack.value = ""; }
        updateMeaiTopupPreview();
      });
    }
    $("adminMeaiTopupSave")?.addEventListener("click", async () => {
      const out = $("adminMeaiTopupResult");
      const { currency, amount, panel, fx } = readMeaiTopupForm();
      if (!(panel > 0) || !(amount >= 0) || !(fx > 0)) {
        return showStatus(out, false, "Completa el monto pagado, el panel recibido y el tipo de cambio.");
      }
      const res = await window.editcoreCredits?.adminMeaiTopup?.({ panel, amount, currency, fx, note: $("adminMeaiTopupNote")?.value || "" });
      if (!res?.ok) return showStatus(out, false, res?.error || "No se pudo guardar la compra.");
      showStatus(out, true, `Compra guardada. Cada dólar de panel cuesta ahora ${fmtUsdFine(res.panel_usd_rate)} USD (promedio de tus compras).`);
      const note = $("adminMeaiTopupNote");
      if (note) note.value = "";
      await refreshAdminPanel();
    });
    $("adminMeaiMarkupSave")?.addEventListener("click", async () => {
      const out = $("adminMeaiAdjustResult");
      const markup = Number($("adminMeaiMarkup")?.value);
      if (!(markup >= 1)) return showStatus(out, false, "El margen debe ser 1 o más (1 = sin ganancia).");
      const res = await window.editcoreCredits?.adminSetMarkup?.(markup);
      if (!res?.ok) return showStatus(out, false, res?.error || "No se pudo guardar el margen.");
      showStatus(out, true, `Margen guardado: el usuario paga el costo real ×${fmtNum(res.markup)}.`);
      await refreshAdminPanel();
    });
    $("adminMeaiAdjustSave")?.addEventListener("click", async () => {
      const out = $("adminMeaiAdjustResult");
      const raw = String($("adminMeaiAdjustValue")?.value || "").trim();
      if (raw && !(Number(raw) >= 0)) return showStatus(out, false, "Escribe un saldo válido (dólares de panel).");
      const res = await window.editcoreCredits?.adminMeaiSetBalance?.({ remaining: raw === "" ? null : Number(raw) });
      if (!res?.ok) return showStatus(out, false, res?.error || "No se pudo guardar el saldo.");
      showStatus(out, true, raw === "" ? "Corrección quitada: se usa el saldo que lee ME AI." : `Saldo guardado: ${fmtUsd(Number(raw))} de panel.`);
      await refreshAdminPanel();
    });
    $("adminSignupBonusSaveBtn")?.addEventListener("click", async () => {
      const out = $("adminSignupBonusResult");
      const usd = Number($("adminSignupBonus")?.value);
      if (!(usd >= 0 && usd <= 100)) return showStatus(out, false, "Escribe cuántos dólares regalas por registro (0 a 100).");
      const res = await window.editcoreCredits?.adminSetSignupBonus?.({ usd });
      if (!res?.ok) return showStatus(out, false, res?.error || "No se pudo guardar.");
      showStatus(out, true, usd > 0 ? `Guardado: cada cuenta nueva recibe ${fmtUsd(usd)} de regalo una sola vez.` : "Guardado: las cuentas nuevas ya no reciben regalo.");
      await renderAdminPayments();
    });
    $("adminTopupSaveBtn")?.addEventListener("click", async () => {
      const out = $("adminTopupResult");
      const price = Number($("adminTopupPrice")?.value || 0);
      const creditUsd = Number($("adminTopupCredit")?.value || 0);
      if (!(price > 0) || !(creditUsd > 0)) return showStatus(out, false, "Escribe el precio en pesos y los dólares de saldo que recibe el usuario.");
      const res = await window.editcoreCredits?.adminSetTopup?.({ price, creditUsd });
      if (!res?.ok) return showStatus(out, false, res?.error || "No se pudo guardar.");
      const o = res.offer || {};
      showStatus(out, true, `Guardado: el usuario paga ${fmtLocal(o.price, o.currency)} y recibe ${fmtUsd(o.credit_usd)} de saldo.`);
      topupOfferCache = { at: 0, value: null };
      await renderAdminPayments();
    });
    let searchTimer = null;
    $("adminUserSearch")?.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => void renderAdminUsers(), 300);
    });
  }

  function openSettings(panel = "general") {
    const sheet = $("chatHomeSettingsSheet");
    if (!sheet) return;
    showSettingsPanel(panel);
    sheet.classList.add("is-open");
    sheet.setAttribute("aria-hidden", "false");
    // PROYECTOS nace cerrado en cada apertura del panel.
    const projListOnOpen = $("settingsProjectsList");
    const projToggleOnOpen = $("settingsProjectsToggle");
    if (projListOnOpen) projListOnOpen.hidden = true;
    if (projToggleOnOpen) {
      projToggleOnOpen.setAttribute("aria-expanded", "false");
      projToggleOnOpen.classList.remove("is-open");
    }
    refreshCreditsAndProfileUI();
  }

  function closeSettings() {
    const sheet = $("chatHomeSettingsSheet");
    if (!sheet) return;
    sheet.classList.remove("is-open");
    sheet.setAttribute("aria-hidden", "true");
    showSettingsPanel("general");
  }

  function showSettingsPanel(tabKey = "general") {
    let normalized = tabKey;
    if (tabKey === "main") normalized = "general";
    if (tabKey === "theme") normalized = "appearance";
    if (tabKey === "permissions") normalized = "general";
    if (normalized === "models" && window.__editcoreSession?.user?.isAdmin !== true) normalized = "general";

    const titleMap = {
      general: { title: "General", sub: "Configuración general y preferencias de EditCoreAI" },
      application: { title: "Aplicación", sub: "Control de acceso, auto-guardado y privacidad" },
      appearance: { title: "Apariencia", sub: "Personalización de temas visuales y contrastes" },
      models: { title: "Modelos", sub: "Proveedores de IA, enrutador inteligente y endpoints" },
      credits: { title: "Saldo y uso", sub: "Saldo disponible, consumo y canje de códigos de recarga" },
      customizations: { title: "Personalizaciones", sub: "Habilidades y directrices personalizadas" },
      browser: { title: "Navegador", sub: "Previsualización en vivo e inspector integrado" },
    };

    const header = titleMap[normalized] || titleMap.general;
    const titleEl = $("chatHomeSettingsTitle");
    const subTitleEl = $("settingsSubTitleText");
    if (titleEl) titleEl.textContent = header.title;
    if (subTitleEl) subTitleEl.textContent = header.sub;

    document.querySelectorAll(".ec-settings-nav-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-settings-tab") === normalized);
    });

    document.querySelectorAll(".ec-settings-pane").forEach((pane) => {
      const isCurrent = pane.getAttribute("data-pane") === normalized;
      pane.classList.toggle("is-hidden", !isCurrent);
      pane.hidden = !isCurrent;
    });

    if (normalized === "appearance" || tabKey === "theme") markActiveThemeButtons();
    if (normalized === "general" || tabKey === "permissions") markActivePermButtons();
  }

  function markActiveThemeButtons() {
    const current = window.EditCoreTheme?.get?.()
      || document.documentElement.getAttribute("data-theme")
      || "blanco";
    document.querySelectorAll("[data-ch-theme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-ch-theme") === current);
    });
  }

  function markActivePermButtons() {
    // [EDITCORE-V492-1] El permiso vigente siempre es acceso completo.
    const current = window.EditCorePermissions?.get?.() || "full";
    document.querySelectorAll("[data-ch-perm]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-ch-perm") === current);
    });
  }

  function runSetting(action) {
    if (action === "theme") {
      showSettingsPanel("appearance");
      return;
    }
    if (action === "permissions") {
      showSettingsPanel("general");
      return;
    }
    closeSettings();
    const later = (fn) => {
      requestAnimationFrame(() => setTimeout(fn, 20));
    };
    if (action === "models") {
      later(() => {
        if (typeof window.EditCoreModels?.openPicker === "function") {
          openModelPicker();
        } else if (typeof window.EditCoreModels?.openProviders === "function") {
          window.EditCoreModels.openProviders();
        } else {
          $("providersBtn")?.click();
        }
      });
      return;
    }
    if (action === "skills") {
      later(() => openSkillsDialog());
      return;
    }
    if (action === "connections") {
      later(() => {
        if (typeof window.openConnections === "function") window.openConnections();
        else $("connectionsBtn")?.click();
      });
      return;
    }
    if (action === "ide") {
      setMode("ide");
    }
  }

  function applyThemeFromSettings(theme) {
    if (typeof window.EditCoreTheme?.apply === "function") {
      window.EditCoreTheme.apply(theme);
    } else {
      document.documentElement.setAttribute("data-theme", theme);
      try { localStorage.setItem("editcore-ui-theme", theme); } catch { /* ignore */ }
    }
    markActiveThemeButtons();
  }

  function applyPermFromSettings(mode) {
    if (typeof window.EditCorePermissions?.apply === "function") {
      window.EditCorePermissions.apply(mode);
    } else {
      $("permissionsBtn")?.click();
    }
    markActivePermButtons();
  }

  let cachedSkills = [];

  async function refreshSkillsList() {
    try {
      const list = (await window.editcoreSkills?.list?.()) || [];
      cachedSkills = (Array.isArray(list) ? list : []).map((s) => ({
        ...s,
        disabled: s.enabled === false,
        content: s.content || s.body || "",
        file: s.file || s.filePath || "",
      }));
    } catch (e) {
      console.warn("Error listing skills:", e);
      cachedSkills = [];
    }
    renderSkillsModalList();
  }

  function renderSkillsModalList() {
    const listEl = $("skillsList");
    const countEl = $("skillsCountLabel");
    if (!listEl) return;
    const filter = String($("skillsSearchInput")?.value || "").toLowerCase().trim();

    listEl.replaceChildren();
    const filtered = cachedSkills.filter((s) => {
      if (!filter) return true;
      return (
        (s.name && s.name.toLowerCase().includes(filter)) ||
        (s.description && s.description.toLowerCase().includes(filter)) ||
        (s.category && s.category.toLowerCase().includes(filter))
      );
    });

    const activeCount = cachedSkills.filter((s) => !s.disabled).length;
    if (countEl) {
      countEl.textContent = `${activeCount} de ${cachedSkills.length} habilidad(es) activa(s)`;
    }

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "skill-empty-state";
      empty.textContent = filter ? "No se encontraron habilidades que coincidan con la búsqueda." : "No hay habilidades instaladas. ¡Agrega una nueva arriba o pídeselo al agente!";
      listEl.appendChild(empty);
      return;
    }

    const SKILLS_RENDER_LIMIT = 150;
    for (const skill of filtered.slice(0, SKILLS_RENDER_LIMIT)) {
      const card = document.createElement("div");
      card.className = `skill-card${skill.disabled ? " is-disabled" : ""}`;

      const top = document.createElement("div");
      top.className = "skill-card-top";

      const titleWrap = document.createElement("div");
      titleWrap.className = "skill-card-title-wrap";

      const nameEl = document.createElement("span");
      nameEl.className = "skill-card-name";
      nameEl.textContent = skill.name;
      titleWrap.appendChild(nameEl);

      const scopeBadge = document.createElement("span");
      scopeBadge.className = `skill-badge skill-badge-${skill.scope || "global"}`;
      scopeBadge.textContent = skill.scope === "builtin" ? "Sistema" : skill.scope === "project" ? "Proyecto" : skill.scope === "brain" ? "Cerebro" : "Global";
      titleWrap.appendChild(scopeBadge);

      if (skill.category) {
        const catBadge = document.createElement("span");
        catBadge.className = "skill-badge skill-badge-category";
        catBadge.textContent = skill.category;
        titleWrap.appendChild(catBadge);
      }
      top.appendChild(titleWrap);

      const toggleWrap = document.createElement("label");
      toggleWrap.style.display = "flex";
      toggleWrap.style.alignItems = "center";
      toggleWrap.style.gap = "6px";
      toggleWrap.style.fontSize = "12px";
      toggleWrap.style.cursor = "pointer";

      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = !skill.disabled;
      chk.addEventListener("change", async () => {
        try {
          await window.editcoreSkills?.toggle?.({ id: skill.id, name: skill.name, enabled: chk.checked });
          skill.disabled = !chk.checked;
          card.classList.toggle("is-disabled", skill.disabled);
          const newActive = cachedSkills.filter((s) => !s.disabled).length;
          if (countEl) countEl.textContent = `${newActive} de ${cachedSkills.length} habilidad(es) activa(s)`;
        } catch (err) {
          console.error("Failed to toggle skill:", err);
        }
      });

      const lbl = document.createElement("span");
      lbl.textContent = "Activa";
      toggleWrap.appendChild(chk);
      toggleWrap.appendChild(lbl);
      top.appendChild(toggleWrap);

      card.appendChild(top);

      if (skill.description) {
        const desc = document.createElement("p");
        desc.className = "skill-card-desc";
        desc.textContent = skill.description;
        card.appendChild(desc);
      }

      const bottom = document.createElement("div");
      bottom.className = "skill-card-bottom";

      const meta = document.createElement("span");
      meta.style.color = "var(--ec-text-muted)";
      meta.style.fontSize = "11px";
      meta.textContent = skill.scope === "brain" && skill.repo ? skill.repo : (skill.file ? skill.file.split(/[/\\]/).pop() : "SKILL.md");
      bottom.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "skill-card-actions";

      if (skill.scope !== "brain") {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "skill-action-btn";
        editBtn.textContent = "Ver / Editar";
        editBtn.addEventListener("click", () => {
          openSkillEditForm(skill);
        });
        actions.appendChild(editBtn);
      }

      if (skill.scope !== "builtin" && skill.scope !== "brain") {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "skill-action-btn is-danger";
        delBtn.textContent = "Eliminar";
        delBtn.addEventListener("click", async () => {
          if (confirm(`¿Eliminar la habilidad "${skill.name}"?`)) {
            try {
              await window.editcoreSkills?.delete?.({ name: skill.name, scope: skill.scope });
              await refreshSkillsList();
            } catch (err) {
              alert("Error al eliminar habilidad: " + err.message);
            }
          }
        });
        actions.appendChild(delBtn);
      }

      bottom.appendChild(actions);
      card.appendChild(bottom);

      listEl.appendChild(card);
    }

    if (filtered.length > SKILLS_RENDER_LIMIT) {
      const more = document.createElement("div");
      more.className = "skill-empty-state";
      more.textContent = `Mostrando ${SKILLS_RENDER_LIMIT} de ${filtered.length}. Usa el buscador para encontrar el resto.`;
      listEl.appendChild(more);
    }
  }

  function openSkillEditForm(skill) {
    const formCard = $("skillsNewFormCard");
    const title = $("skillsFormTitle");
    const nameInp = $("skillInputName");
    const catInp = $("skillInputCategory");
    const descInp = $("skillInputDesc");
    const contentInp = $("skillInputContent");
    if (!formCard) return;

    if (skill) {
      if (title) title.textContent = `Editar Habilidad: ${skill.name}`;
      if (nameInp) {
        nameInp.value = skill.name;
        nameInp.disabled = true;
      }
      if (catInp) catInp.value = skill.category || "";
      if (descInp) descInp.value = skill.description || "";
      if (contentInp) contentInp.value = skill.content || "";
    } else {
      if (title) title.textContent = "Nueva Habilidad";
      if (nameInp) {
        nameInp.value = "";
        nameInp.disabled = false;
      }
      if (catInp) catInp.value = "";
      if (descInp) descInp.value = "";
      if (contentInp) contentInp.value = "";
    }
    formCard.style.display = "flex";
  }

  function closeSkillEditForm() {
    const formCard = $("skillsNewFormCard");
    if (formCard) formCard.style.display = "none";
  }

  function openSkillsDialog() {
    const dlg = $("skillsDialog");
    if (!dlg) return;
    closeSkillEditForm();
    if (typeof dlg.showModal === "function") {
      try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); }
    } else {
      dlg.setAttribute("open", "");
    }
    refreshSkillsList();
  }

  function closeSkillsDialog() {
    const dlg = $("skillsDialog");
    if (!dlg) return;
    if (typeof dlg.close === "function") {
      try { dlg.close(); } catch { dlg.removeAttribute("open"); }
    } else {
      dlg.removeAttribute("open");
    }
  }

  function triggerMic() {
    if (typeof window.EditCoreVoiceMode?.toggle === "function") {
      try {
        window.EditCoreVoiceMode.toggle();
        return;
      } catch (err) {
        console.warn("[chat-home] EditCoreVoiceMode.toggle", err?.message || err);
      }
    }
    const run = () => {
      if (typeof window.EditCoreDictation?.toggle === "function") {
        try {
          window.EditCoreDictation.toggle();
          return true;
        } catch (err) {
          console.warn("[chat-home] EditCoreDictation.toggle", err?.message || err);
        }
      }
      return false;
    };
    if (run()) return;
    // El bridge a veces llega un tick después del boot Chat.
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (run() || tries >= 8) {
        clearInterval(timer);
        if (tries >= 8 && typeof window.EditCoreDictation?.toggle !== "function") {
          const overlay = $("voiceOverlay");
          if (overlay && document.body.dataset.appMode === "chat" && overlay.parentElement !== document.body) {
            overlay._editcoreOrigParent = overlay.parentElement;
            document.body.appendChild(overlay);
          }
          const voice = $("voiceBtn");
          if (voice) {
            voice.style.pointerEvents = "auto";
            voice.click();
            return;
          }
          try { window.EditCoreVoiceMode?.toggle?.(); } catch { /* ignore */ }
          console.warn("[chat-home] Dictado no disponible todavía");
        }
      }
    }, 60);
  }

  const SIDEBAR_W_KEY = "editcore.chatHome.sidebarWidth";
  function applySidebarWidth(px) {
    const width = Math.max(180, Math.min(480, Math.round(Number(px) || 260)));
    const shell = $("chatHomeShell");
    if (shell) shell.style.setProperty("--ch-sidebar-width", `${width}px`);
    return width;
  }
  function loadSidebarWidth() {
    try {
      const raw = localStorage.getItem(SIDEBAR_W_KEY);
      if (raw) applySidebarWidth(raw);
    } catch { /* ignore */ }
  }
  function bindSidebarResize() {
    const split = $("chatHomeSidebarSplit");
    const sidebar = document.querySelector(".chat-home-sidebar");
    if (!split || !sidebar) return;
    let dragging = false;
    let startX = 0;
    let startW = 260;
    const onMove = (ev) => {
      if (!dragging) return;
      const dx = (ev.clientX || 0) - startX;
      applySidebarWidth(startW + dx);
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      split.classList.remove("is-dragging");
      document.body.classList.remove("ch-resizing-sidebar");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      try {
        const w = getComputedStyle($("chatHomeShell") || document.documentElement)
          .getPropertyValue("--ch-sidebar-width")
          .trim()
          .replace("px", "");
        localStorage.setItem(SIDEBAR_W_KEY, String(Math.round(Number(w) || 260)));
      } catch { /* ignore */ }
    };
    split.addEventListener("pointerdown", (ev) => {
      if (ev.button != null && ev.button !== 0) return;
      ev.preventDefault();
      dragging = true;
      startX = ev.clientX || 0;
      startW = sidebar.getBoundingClientRect().width || 260;
      split.classList.add("is-dragging");
      document.body.classList.add("ch-resizing-sidebar");
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
    split.addEventListener("keydown", (ev) => {
      const cur = sidebar.getBoundingClientRect().width || 260;
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        const w = applySidebarWidth(cur - 16);
        try { localStorage.setItem(SIDEBAR_W_KEY, String(w)); } catch { /* ignore */ }
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        const w = applySidebarWidth(cur + 16);
        try { localStorage.setItem(SIDEBAR_W_KEY, String(w)); } catch { /* ignore */ }
      }
    });
  }

  function formatTimeAgo(ts) {
    if (!ts) return "";
    const diffMs = Date.now() - Number(ts);
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "ahora";
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d`;
    const months = Math.floor(days / 30);
    return `${months}mo`;
  }

  function getProjectsWithChats() {
    if (typeof window.getProjectsWithChats === "function") {
      try {
        const list = window.getProjectsWithChats();
        if (Array.isArray(list) && list.length) return list;
      } catch { /* ignore */ }
    }
    const projects = window.state?.projects || [];
    const currentProjId = window.state?.activeProjectId;
    if (projects.length) {
      return projects.map((p) => {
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
    }
    return [{
      id: "default",
      name: "Conversaciones",
      projectRoot: "",
      isActive: true,
      chats: store.threads.map((t) => ({
        ...t,
        projectId: "default",
        projectName: "Conversaciones",
        isActive: t.id === store.activeId,
      })),
    }];
  }

  function renderThreadList() {
    const list = $("chatHomeThreadList");
    if (!list) return;
    const q = String(store.search || "").trim().toLowerCase();
    list.replaceChildren();

    const dict = UI_I18N[store.language || "es"] || UI_I18N.es;
    const allGroups = getProjectsWithChats();
    const activeId = getActiveThreadId();

    const folderProjects = allGroups.filter((p) => p.projectRoot || (p.name && p.name !== "Conversaciones" && p.name !== "Proyecto"));
    const folderChatIds = new Set();
    for (const p of folderProjects) {
      for (const c of (p.chats || [])) folderChatIds.add(c.id);
    }

    const standaloneChats = [];
    const seenStandaloneIds = new Set();
    for (const g of allGroups) {
      if (!g.projectRoot && (!g.name || g.name === "Conversaciones" || g.name === "Proyecto")) {
        for (const c of (g.chats || [])) {
          if (!folderChatIds.has(c.id) && !seenStandaloneIds.has(c.id)) {
            seenStandaloneIds.add(c.id);
            standaloneChats.push(c);
          }
        }
      }
    }
    for (const st of store.threads) {
      if (!folderChatIds.has(st.id) && !seenStandaloneIds.has(st.id)) {
        seenStandaloneIds.add(st.id);
        standaloneChats.push({
          ...st,
          projectId: "default",
          projectName: "Conversaciones",
          isActive: st.id === activeId || st.id === store.activeId,
        });
      }
    }

    // 1. PROJECTS SECTION
    const projSectionLabel = document.createElement("div");
    projSectionLabel.className = "chat-home-section-label";
    projSectionLabel.textContent = dict.sectionProjects;
    list.appendChild(projSectionLabel);

    if (!folderProjects.length) {
      const emptyDiv = document.createElement("div");
      emptyDiv.className = "chat-home-thread-empty";
      emptyDiv.textContent = dict.noProjects;
      list.appendChild(emptyDiv);
    } else {
      for (const proj of folderProjects) {
        const matchingChats = proj.chats.filter((t) => 
          !q || String(t.title || "").toLowerCase().includes(q) || String(proj.name || "").toLowerCase().includes(q)
        );

        if (q && !matchingChats.length && !String(proj.name || "").toLowerCase().includes(q)) {
          continue;
        }

        const group = document.createElement("div");
        group.className = `chat-home-project-group${proj.isActive ? " is-active-project" : ""}`;

        const head = document.createElement("div");
        head.className = "chat-home-project-group-head";
        head.title = proj.projectRoot ? `Proyecto: ${proj.projectRoot}` : `Proyecto: ${proj.name}`;
        
        const icon = document.createElement("span");
        icon.className = "chat-home-proj-icon";
        icon.replaceChildren(createSvgIcon("folder", 13));
        
        const name = document.createElement("span");
        name.className = "chat-home-proj-name";
        name.textContent = proj.name || "Proyecto";

        const projDel = document.createElement("button");
        projDel.type = "button";
        projDel.className = "chat-home-proj-del";
        projDel.title = "Quitar proyecto de la lista";
        projDel.textContent = "×";
        projDel.addEventListener("click", (ev) => {
          ev.stopPropagation();
          deleteProject(proj.id, proj.name);
        });

        head.appendChild(icon);
        head.appendChild(name);
        head.appendChild(projDel);
        head.addEventListener("click", () => {
          if (proj.id && proj.id !== window.state?.activeProjectId) {
            if (typeof window.selectProject === "function") {
              window.selectProject(proj.id);
            }
          }
        });
        group.appendChild(head);

        const ul = document.createElement("ul");
        ul.className = "chat-home-project-chats";

        if (!matchingChats.length) {
          const emptyLi = document.createElement("li");
          emptyLi.className = "chat-home-thread-empty";
          emptyLi.textContent = dict.noConversations;
          ul.appendChild(emptyLi);
        } else {
          for (const t of matchingChats) {
            const li = document.createElement("li");
            const isActive = t.id === activeId || (t.id === store.activeId && !activeId);
            li.className = `chat-home-thread${isActive ? " is-active" : ""}`;
            
            const title = document.createElement("div");
            title.className = "chat-home-thread-title";
            title.textContent = t.title || "Conversación";
            title.title = "Doble clic para renombrar";

            const meta = document.createElement("span");
            meta.className = "chat-home-thread-meta";
            meta.textContent = formatTimeAgo(t.updatedAt || t.createdAt);

            const del = document.createElement("button");
            del.type = "button";
            del.className = "chat-home-thread-del";
            del.title = "Eliminar";
            del.textContent = "×";
            del.addEventListener("click", (ev) => {
              ev.stopPropagation();
              deleteThread(t.id, proj.id);
            });

            li.appendChild(title);
            li.appendChild(meta);
            li.appendChild(del);

            li.addEventListener("click", () => selectThread(t.id, proj.id));
            title.addEventListener("dblclick", (ev) => {
              ev.stopPropagation();
              renameThread(t.id, proj.id);
            });

            ul.appendChild(li);
          }
        }

        group.appendChild(ul);
        list.appendChild(group);
      }
    }

    // 2. CONVERSATIONS SECTION (Global/Standalone)
    const convSectionLabel = document.createElement("div");
    convSectionLabel.className = "chat-home-section-label chat-home-section-with-add";
    
    const convTitle = document.createElement("span");
    convTitle.textContent = dict.sectionConversations;
    
    const convAddBtn = document.createElement("button");
    convAddBtn.type = "button";
    convAddBtn.className = "chat-home-section-add-btn";
    convAddBtn.title = "Nueva conversación";
    convAddBtn.textContent = "+";
    convAddBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      createThread();
    });

    convSectionLabel.appendChild(convTitle);
    convSectionLabel.appendChild(convAddBtn);
    list.appendChild(convSectionLabel);

    const matchingStandalone = standaloneChats.filter((t) =>
      !q || String(t.title || "").toLowerCase().includes(q)
    );

    const convUl = document.createElement("ul");
    convUl.className = "chat-home-project-chats chat-home-standalone-chats";

    if (!matchingStandalone.length) {
      const emptyLi = document.createElement("li");
      emptyLi.className = "chat-home-thread-empty";
      emptyLi.textContent = dict.noConversations;
      convUl.appendChild(emptyLi);
    } else {
      for (const t of matchingStandalone) {
        const li = document.createElement("li");
        const isActive = t.id === activeId || (t.id === store.activeId && !activeId);
        li.className = `chat-home-thread${isActive ? " is-active" : ""}`;
        
        const title = document.createElement("div");
        title.className = "chat-home-thread-title";
        title.textContent = t.title || "Conversación";
        title.title = "Doble clic para renombrar";

        const meta = document.createElement("span");
        meta.className = "chat-home-thread-meta";
        meta.textContent = formatTimeAgo(t.updatedAt || t.createdAt);

        const del = document.createElement("button");
        del.type = "button";
        del.className = "chat-home-thread-del";
        del.title = "Eliminar";
        del.textContent = "×";
        del.addEventListener("click", (ev) => {
          ev.stopPropagation();
          deleteThread(t.id, t.projectId || "default");
        });

        li.appendChild(title);
        li.appendChild(meta);
        li.appendChild(del);

        li.addEventListener("click", () => selectThread(t.id, t.projectId || "default"));
        title.addEventListener("dblclick", (ev) => {
          ev.stopPropagation();
          renameThread(t.id, t.projectId || "default");
        });

        convUl.appendChild(li);
      }
    }
    list.appendChild(convUl);

    syncCrumb();
  }

  async function selectThread(id, projectId) {
    store.activeId = id;
    saveStore(store);
    try {
      if (typeof window.switchChatThread === "function") {
        await window.switchChatThread(id, projectId);
      }
    } catch (err) {
      console.warn("[chat-home] selectThread", err);
    }
    renderThreadList();
    syncFolderChip();
    syncCrumb();
    syncEmptyState();
    try { window.EditCoreChatScroll?.toBottom?.(true); } catch { /* ignore */ }
    const promptEl = $("chatHomePrompt");
    promptEl?.focus();
  }

  function createProjectlessThread() {
    // Conversación libre sin carpeta: el registro nace sin projectRoot en el
    // renderer (createThread normal siempre cae en el proyecto activo).
    let created = null;
    try {
      if (typeof window.createProjectlessChatThread === "function") {
        created = window.createProjectlessChatThread();
      }
    } catch (err) {
      console.warn("[chat-home] createProjectlessThread", err);
    }
    const t = {
      id: created?.id || uid(),
      title: "Nueva conversación",
      updatedAt: Date.now(),
      createdAt: Date.now(),
    };
    if (!created) {
      store.threads.unshift(t);
    }
    store.activeId = t.id;
    saveStore(store);
    const feed = $("feed");
    if (feed) feed.replaceChildren();
    renderThreadList();
    syncFolderChip();
    syncCrumb();
    syncEmptyState();
    $("chatHomePrompt")?.focus();
  }

  function createThread() {
    let created = null;
    try {
      if (typeof window.createNewChatThread === "function") {
        created = window.createNewChatThread();
      }
    } catch (err) {
      console.warn("[chat-home] createThread", err);
    }
    const t = {
      id: created?.id || uid(),
      title: "Nueva conversación",
      updatedAt: Date.now(),
      createdAt: Date.now(),
    };
    if (!created) {
      store.threads.unshift(t);
    }
    store.activeId = t.id;
    saveStore(store);
    const feed = $("feed");
    if (feed) feed.replaceChildren();
    renderThreadList();
    syncFolderChip();
    syncCrumb();
    syncEmptyState();
    $("chatHomePrompt")?.focus();
  }

  function showModalConfirm({
    title = "Confirmar",
    desc = "¿Deseas continuar?",
    confirmText = "Aceptar",
    cancelText = "Cancelar",
    isDanger = false,
    hasInput = false,
    inputValue = "",
    inputPlaceholder = "",
  } = {}) {
    return new Promise((resolve) => {
      const modal = $("chatHomeDialogModal");
      const titleEl = $("chatHomeModalTitle");
      const descEl = $("chatHomeModalDesc");
      const inputWrap = $("chatHomeModalInputWrap");
      const inputEl = $("chatHomeModalInput");
      const cancelBtn = $("chatHomeModalCancelBtn");
      const confirmBtn = $("chatHomeModalConfirmBtn");
      const closeBtn = $("chatHomeModalCloseBtn");

      if (!modal || !confirmBtn) {
        if (hasInput) {
          const res = window.prompt(desc || title, inputValue);
          resolve(res);
        } else {
          const res = window.confirm(desc || title);
          resolve(res);
        }
        return;
      }

      if (titleEl) titleEl.textContent = title;
      if (descEl) descEl.textContent = desc;
      if (cancelBtn) cancelBtn.textContent = cancelText;
      if (confirmBtn) {
        confirmBtn.textContent = confirmText;
        if (isDanger) confirmBtn.className = "chat-home-modal-btn chat-home-modal-btn-primary is-danger";
        else confirmBtn.className = "chat-home-modal-btn chat-home-modal-btn-primary";
      }

      if (hasInput && inputWrap && inputEl) {
        inputWrap.classList.remove("hidden");
        inputWrap.removeAttribute("hidden");
        inputEl.value = inputValue || "";
        inputEl.placeholder = inputPlaceholder || "";
      } else if (inputWrap) {
        inputWrap.classList.add("hidden");
        inputWrap.setAttribute("hidden", "");
      }

      modal.classList.remove("hidden");
      modal.removeAttribute("hidden");
      modal.setAttribute("aria-hidden", "false");

      const cleanup = () => {
        modal.classList.add("hidden");
        modal.setAttribute("hidden", "");
        modal.setAttribute("aria-hidden", "true");
        confirmBtn.removeEventListener("click", onConfirm);
        cancelBtn?.removeEventListener("click", onCancel);
        closeBtn?.removeEventListener("click", onCancel);
        modal.removeEventListener("click", onOverlayClick);
        document.removeEventListener("keydown", onKeyDown);
      };

      const onConfirm = () => {
        const val = hasInput ? (inputEl?.value?.trim() ?? "") : true;
        cleanup();
        resolve(val);
      };

      const onCancel = () => {
        cleanup();
        resolve(hasInput ? null : false);
      };

      const onOverlayClick = (ev) => {
        if (ev.target === modal) onCancel();
      };

      const onKeyDown = (ev) => {
        if (ev.key === "Escape") {
          ev.preventDefault();
          onCancel();
        } else if (ev.key === "Enter" && hasInput) {
          ev.preventDefault();
          onConfirm();
        }
      };

      confirmBtn.addEventListener("click", onConfirm);
      cancelBtn?.addEventListener("click", onCancel);
      closeBtn?.addEventListener("click", onCancel);
      modal.addEventListener("click", onOverlayClick);
      document.addEventListener("keydown", onKeyDown);

      if (hasInput && inputEl) {
        setTimeout(() => {
          inputEl.focus();
          inputEl.select();
        }, 50);
      } else {
        setTimeout(() => confirmBtn.focus(), 50);
      }
    });
  }

  async function renameThread(id, projectId) {
    let currentTitle = "";
    const projects = getProjectsWithChats();
    for (const p of projects) {
      const found = p.chats.find((c) => c.id === id);
      if (found) {
        currentTitle = found.title;
        break;
      }
    }
    if (!currentTitle) {
      const thread = getThreads().find((x) => x.id === id);
      currentTitle = thread?.title || "Conversación";
    }

    const next = await showModalConfirm({
      title: "Renombrar conversación",
      desc: "Ingresa el nuevo nombre para este chat:",
      confirmText: "Guardar",
      cancelText: "Cancelar",
      hasInput: true,
      inputValue: currentTitle,
      inputPlaceholder: "Nombre del chat...",
    });
    if (next == null) return;
    const clean = String(next).trim() || currentTitle;

    try {
      if (typeof window.renameChatThread === "function") {
        window.renameChatThread(id, clean, projectId);
      }
    } catch (err) {
      console.warn("[chat-home] renameThread", err);
    }
    const t = store.threads.find((x) => x.id === id);
    if (t) {
      t.title = clean;
      t.updatedAt = Date.now();
      saveStore(store);
    }
    renderThreadList();
    syncCrumb();
  }

  async function deleteThread(id, projectId) {
    const confirmed = await showModalConfirm({
      title: "Eliminar conversación",
      desc: "¿Estás seguro de que deseas eliminar este chat? Esta acción no se puede deshacer.",
      confirmText: "Eliminar",
      cancelText: "Cancelar",
      isDanger: true,
    });
    if (!confirmed) return;

    try {
      if (typeof window.closeChatThread === "function") {
        window.closeChatThread(id, projectId);
      }
    } catch (err) {
      console.warn("[chat-home] deleteThread", err);
    }

    store.threads = (store.threads || []).filter((t) => t.id !== id);

    if (Array.isArray(window.state?.projects)) {
      for (let i = window.state.projects.length - 1; i >= 0; i--) {
        const p = window.state.projects[i];
        if (Array.isArray(p.chats)) {
          p.chats = p.chats.filter((c) => c.id !== id);
          if (p.activeChatId === id) {
            p.activeChatId = p.chats[0]?.id || "";
            p.messages = p.chats[0]?.messages || [];
          }
          if (!p.chats.length && !p.projectRoot && p.id !== "default") {
            window.state.projects.splice(i, 1);
          }
        }
      }
      try {
        if (typeof window.saveProjects === "function") window.saveProjects({ immediate: true });
      } catch {}
    }

    try {
      localStorage.removeItem("editcore-chat-tabs-" + (projectId || "default"));
    } catch {}

    const remainingChats = (store.threads || []);
    if (store.activeId === id) {
      const activeFromWindow = getActiveThreadId();
      store.activeId = activeFromWindow && activeFromWindow !== id ? activeFromWindow : (remainingChats[0]?.id || "");
    }
    saveStore(store);

    if (!store.activeId || !remainingChats.length) {
      const feed = $("feed");
      if (feed) feed.replaceChildren();
      const promptEl = $("chatHomePrompt");
      if (promptEl) promptEl.value = "";
    }

    renderThreadList();
    syncCrumb();
    syncFolderChip();
    syncEmptyState();
  }

  async function deleteProject(projectId, projectName) {
    const confirmed = await showModalConfirm({
      title: "Quitar proyecto",
      desc: `¿Deseas quitar el proyecto "${projectName || "Proyecto"}" de la lista? Tus archivos en disco no se borrarán.`,
      confirmText: "Quitar",
      cancelText: "Cancelar",
      isDanger: true,
    });
    if (!confirmed) return;

    try {
      if (typeof window.removeProject === "function") {
        window.removeProject(projectId);
      }
    } catch (err) {
      console.warn("[chat-home] deleteProject", err);
    }

    // Limpiar de store.threads cualquier hilo del proyecto
    store.threads = (store.threads || []).filter((t) => t.projectId !== projectId && t.projectName !== projectName);
    if (window.state?.projects) {
      window.state.projects = window.state.projects.filter((p) => p.id !== projectId && p.name !== projectName && p.projectRoot !== projectId);
    }

    try {
      const RECENT_KEY = "editcore-recent-project-roots";
      const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      const filtered = (Array.isArray(raw) ? raw : []).filter((r) => !r.includes(projectName) && !r.includes(projectId));
      localStorage.setItem(RECENT_KEY, JSON.stringify(filtered));
    } catch {}

    saveStore(store);
    renderThreadList();
    syncFolderChip();
    syncCrumb();
    syncEmptyState();
  }

  function touchActiveFromPrompt(text) {
    const t = ensureThread(true);
    if (!t) return;
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean && (!t.title || t.title === "Nueva conversación" || t.title === "Nuevo chat" || /^Chat\s+\d+$/i.test(t.title))) {
      t.title = clean.slice(0, 48);
      try {
        if (typeof window.renameChatThread === "function") {
          window.renameChatThread(t.id, t.title);
        }
      } catch { /* ignore */ }
    }
    t.updatedAt = Date.now();
    saveStore(store);
    renderThreadList();
  }

  async function connectFolder() {
    try {
      if (typeof window.openProjectFromDisk === "function") {
        await window.openProjectFromDisk();
      } else if ($("welcomeOpenBtn")) {
        $("welcomeOpenBtn").click();
      }
    } catch (error) {
      console.warn("[chat-home] connectFolder", error?.message || error);
    }
    syncFolderChip();
    renderThreadList();
    syncCrumb();
    syncEmptyState();
  }

  async function submitHomePrompt() {
    const homePrompt = $("chatHomePrompt");
    const idePrompt = $("prompt");
    const text = String(homePrompt?.value || idePrompt?.value || "").trim();
    const hasAttachments = Boolean(window.EditCoreAttachments?.list?.()?.length);
    if (!text && !hasAttachments) return;

    touchActiveFromPrompt(text || "Adjunto");
    if (homePrompt) homePrompt.value = "";
    if (idePrompt) idePrompt.value = "";

    if (typeof window.sendChatPrompt === "function") {
      window.sendChatPrompt(text);
    } else if (typeof window.triggerChatSend === "function") {
      window.triggerChatSend(text);
    } else {
      if (idePrompt) {
        idePrompt.value = text;
        idePrompt.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const form = $("chatForm");
      if (form && typeof form.requestSubmit === "function") form.requestSubmit();
      else $("sendBtn")?.click();
    }
    setTimeout(syncEmptyState, 80);
    setTimeout(syncEmptyState, 400);
    const bump = () => {
      try { window.EditCoreChatScroll?.toBottom?.(true); } catch { /* ignore */ }
      const host = $("chatHomeFeedHost");
      const feed = $("feed");
      if (host) host.scrollTop = host.scrollHeight;
      if (feed?.lastElementChild) {
        try { feed.lastElementChild.scrollIntoView({ block: "end", behavior: "auto" }); } catch { /* ignore */ }
      }
    };
    setTimeout(bump, 30);
    setTimeout(bump, 120);
    setTimeout(bump, 320);
  }

  const SLASH_COMMANDS = [
    { key: "/test", icon: "test", title: "/test", desc: "Generar y ejecutar pruebas automáticas", prompt: "Por favor, analiza el código del proyecto y genera un conjunto completo de pruebas unitarias y de integración. Luego, ejecútalas para verificar su funcionamiento." },
    { key: "/commit", icon: "commit", title: "/commit", desc: "Generar mensaje de commit convencional", prompt: "Revisa el estado de git (archivos modificados y diffs) y genera un mensaje de commit convencional y descriptivo siguiendo las mejores prácticas." },
    { key: "/explain", icon: "explain", title: "/explain", desc: "Explicar arquitectura y funcionamiento", prompt: "Por favor, explica en detalle cómo funciona este componente o proyecto, su flujo de datos, arquitectura y puntos clave." },
    { key: "/refactor", icon: "refactor", title: "/refactor", desc: "Refactorizar y optimizar código", prompt: "Por favor, refactoriza este código mejorando su estructura, legibilidad y rendimiento sin modificar su comportamiento externo." },
    { key: "/fix", icon: "fix", title: "/fix", desc: "Diagnosticar y reparar un error o bug", prompt: "Tengo un error en el proyecto. Por favor, diagnostica la causa raíz y aplica la solución necesaria para repararlo." },
    { key: "/audit", icon: "audit", title: "/audit", desc: "Auditar seguridad y dependencias", prompt: "Realiza una auditoría completa de seguridad, dependencias obsoletas y validación de variables de entorno en este proyecto." },
    { key: "/db", icon: "db", title: "/db", desc: "Diseñar esquemas SQL y migraciones", prompt: "Diseña o actualiza el esquema de la base de datos para este proyecto y genera las migraciones SQL correspondientes." },
  ];

  const MENTION_TYPES = [
    { key: "@Git", icon: "git", title: "@Git", desc: "Adjuntar estado y diffs actuales de Git", token: "[Contexto: Git Status y Diff actual]" },
    { key: "@Docs", icon: "docs", title: "@Docs", desc: "Consultar documentación técnica y guías", token: "[Contexto: Documentación del proyecto]" },
    { key: "@Web", icon: "web", title: "@Web", desc: "Consultar recursos web o URL", token: "[Contexto: Búsqueda Web]" },
    { key: "@Archivos", icon: "folder", title: "@Archivos", desc: "Explorar y adjuntar archivos del proyecto", token: "[Contexto: Archivos del proyecto]" },
  ];

  let _cachedFileList = null;
  let _cachedFileListTime = 0;
  function getProjectFileList() {
    const now = Date.now();
    if (_cachedFileList && (now - _cachedFileListTime < 4000)) {
      return _cachedFileList;
    }
    const list = [];
    const projects = window.state?.projects || [];
    for (const p of projects) {
      if (Array.isArray(p.files)) {
        for (const f of p.files) {
          const path = typeof f === "string" ? f : (f.path || f.name || "");
          const name = path.split(/[\\/]/).pop() || path;
          if (name) list.push({ name, path });
        }
      }
    }
    const tree = window.state?.treeEntries || [];
    for (const t of tree) {
      if (t.name && !t.isDirectory) {
        list.push({ name: t.name, path: t.path || t.name });
      }
    }
    const rootName = window.state?.projectRoot?.split(/[\\/]/).pop();
    if (rootName) {
      list.unshift({ name: "package.json", path: "package.json" });
      list.unshift({ name: "README.md", path: "README.md" });
    }
    const seen = new Set();
    _cachedFileList = list.filter((item) => {
      if (seen.has(item.path)) return false;
      seen.add(item.path);
      return true;
    });
    _cachedFileListTime = now;
    return _cachedFileList;
  }

  function setupAutocomplete(inputEl, parentEl) {
    if (!inputEl || !parentEl) return;
    let popup = parentEl.querySelector(".ec-mention-popup");
    if (!popup) {
      popup = document.createElement("div");
      popup.className = "ec-mention-popup hidden";
      popup.hidden = true;
      parentEl.appendChild(popup);
    }

    let activeIndex = 0;
    let currentItems = [];
    let currentTrigger = null; // "@" or "/"

    function hide() {
      popup.classList.add("hidden");
      popup.hidden = true;
      popup.replaceChildren();
      currentItems = [];
      currentTrigger = null;
      activeIndex = 0;
    }

    function renderItems() {
      popup.replaceChildren();
      if (!currentItems.length) {
        hide();
        return;
      }

      const head = document.createElement("div");
      head.className = "ec-mention-header";
      head.textContent = currentTrigger === "/" ? "Comandos rápidos (Slash)" : "Menciones de Contexto";
      popup.appendChild(head);

      currentItems.forEach((item, idx) => {
        const row = document.createElement("div");
        row.className = `ec-mention-item${idx === activeIndex ? " is-selected" : ""}`;

        const icon = document.createElement("span");
        icon.className = "ec-mention-icon";
        if (typeof item.icon === "string" && SVG_ICONS[item.icon]) {
          icon.replaceChildren(createSvgIcon(item.icon, 14));
        } else {
          icon.replaceChildren(createSvgIcon("sparkle", 14));
        }

        const info = document.createElement("div");
        info.className = "ec-mention-info";

        const title = document.createElement("span");
        title.className = "ec-mention-title";
        title.textContent = item.title;

        const desc = document.createElement("span");
        desc.className = "ec-mention-desc";
        desc.textContent = item.desc || "";

        info.appendChild(title);
        info.appendChild(desc);

        row.appendChild(icon);
        row.appendChild(info);

        row.addEventListener("mouseenter", () => {
          activeIndex = idx;
          updateSelection();
        });

        row.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          selectItem(item);
        });

        popup.appendChild(row);
      });

      popup.classList.remove("hidden");
      popup.hidden = false;
      updateSelection();
    }

    function updateSelection() {
      const rows = popup.querySelectorAll(".ec-mention-item");
      rows.forEach((r, idx) => {
        if (idx === activeIndex) {
          r.classList.add("is-selected");
          try { r.scrollIntoView({ block: "nearest" }); } catch {}
        } else {
          r.classList.remove("is-selected");
        }
      });
    }

    function selectItem(item) {
      const val = inputEl.value;
      const cursor = inputEl.selectionStart || val.length;
      const before = val.slice(0, cursor);
      const after = val.slice(cursor);

      if (currentTrigger === "/") {
        inputEl.value = item.prompt ? item.prompt + (after ? " " + after : "") : item.title + " " + after;
      } else if (currentTrigger === "@") {
        const lastAt = before.lastIndexOf("@");
        const prefix = before.slice(0, lastAt);
        inputEl.value = prefix + (item.token || item.title) + " " + after;
      }
      hide();
      inputEl.focus();
      const nextPos = inputEl.value.length;
      inputEl.setSelectionRange(nextPos, nextPos);
    }

    let inputDebounceTimer = null;
    inputEl.addEventListener("input", () => {
      const val = inputEl.value;
      if (!val.includes("/") && !val.includes("@")) {
        if (!popup.hidden) hide();
        return;
      }
      if (inputDebounceTimer) clearTimeout(inputDebounceTimer);
      inputDebounceTimer = setTimeout(() => {
        const cursor = inputEl.selectionStart || val.length;
        const before = val.slice(0, cursor);

        // Check slash commands (at start or preceded by newline)
        const slashMatch = before.match(/(?:^|\n)\/([a-zA-Z0-9_-]*)$/);
        if (slashMatch) {
          currentTrigger = "/";
          const q = slashMatch[1].toLowerCase();
          currentItems = SLASH_COMMANDS.filter((c) => c.key.toLowerCase().includes(q) || c.title.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q));
          activeIndex = 0;
          renderItems();
          return;
        }

        // Check @ mentions (including files from project)
        const atMatch = before.match(/@([a-zA-Z0-9_\-\./]*)$/);
        if (atMatch) {
          currentTrigger = "@";
          const q = atMatch[1].toLowerCase();
          const baseItems = MENTION_TYPES.filter((m) => m.key.toLowerCase().includes(q) || m.title.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q));
          const fileList = getProjectFileList();
          const fileMatches = fileList
            .filter((f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
            .slice(0, 15)
            .map((f) => ({
              key: `@${f.name}`,
              icon: "file",
              title: `@${f.name}`,
              desc: f.path || f.name,
              token: `[Archivo: ${f.path || f.name}]`,
            }));
          currentItems = [...baseItems, ...fileMatches];
          activeIndex = 0;
          renderItems();
          return;
        }

        hide();
      }, 40);
    });

    inputEl.addEventListener("keydown", (ev) => {
      if (!popup.hidden && currentItems.length > 0) {
        if (ev.key === "ArrowDown") {
          ev.preventDefault();
          activeIndex = (activeIndex + 1) % currentItems.length;
          updateSelection();
        } else if (ev.key === "ArrowUp") {
          ev.preventDefault();
          activeIndex = (activeIndex - 1 + currentItems.length) % currentItems.length;
          updateSelection();
        } else if (ev.key === "Enter" || ev.key === "Tab") {
          if (!ev.shiftKey && currentItems[activeIndex]) {
            ev.preventDefault();
            selectItem(currentItems[activeIndex]);
          }
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          hide();
        }
      }
    });

    document.addEventListener("click", (ev) => {
      if (!popup.contains(ev.target) && ev.target !== inputEl) {
        hide();
      }
    });

    return { hide };
  }

  function bind() {
    ensureThread();
    loadSidebarWidth();
    bindSidebarResize();
    initContextPanelState();
    const homePromptEl = $("chatHomePrompt");
    const homeComposerEl = $("chatHomeComposer") || homePromptEl?.parentElement;
    if (homePromptEl && homeComposerEl) {
      setupAutocomplete(homePromptEl, homeComposerEl);
    }
    $("chatHomeReloadAppBtn")?.addEventListener("click", async () => {
      const btn = $("chatHomeReloadAppBtn");
      const span = btn?.querySelector("span");
      const prevText = span ? span.textContent : (btn ? btn.textContent : "Actualizar");
      if (span) span.textContent = "🔄 Comprobando...";
      else if (btn) btn.textContent = "🔄 Comprobando...";
      if (btn) btn.disabled = true;

      try {
        let updateResult = null;
        if (window.editcoreUpdates?.checkForUpdates) {
          try {
            updateResult = await window.editcoreUpdates.checkForUpdates();
          } catch {}
        } else if (window.editcoreApp?.checkUpdates) {
          try {
            updateResult = await window.editcoreApp.checkUpdates();
          } catch {}
        }

        if (updateResult?.available) {
          if (span) span.textContent = "⚡ ¡Hay versión nueva!";
          else if (btn) btn.textContent = "⚡ ¡Hay versión nueva!";
          const ok = confirm(`¡Nueva versión disponible de EditCoreAI (${updateResult.latestVersion})!\n\n¿Deseas abrir la descarga de la actualización ahora?`);
          if (ok && (updateResult.downloadUrl || updateResult.htmlUrl)) {
            if (window.editcoreUpdates?.applyUpdate) {
              await window.editcoreUpdates.applyUpdate(updateResult.downloadUrl || updateResult.htmlUrl);
            } else if (window.editcoreApp?.openExternal) {
              await window.editcoreApp.openExternal(updateResult.downloadUrl || updateResult.htmlUrl);
            } else {
              window.open(updateResult.downloadUrl || updateResult.htmlUrl, "_blank");
            }
          }
          if (btn) btn.disabled = false;
          if (span) span.textContent = prevText;
          return;
        }

        if (span) span.textContent = "✅ Al día · Recargando...";
        else if (btn) btn.textContent = "✅ Al día · Recargando...";
        await new Promise((r) => setTimeout(r, 400));

        if (typeof window.reloadEditCoreApp === "function") {
          await window.reloadEditCoreApp();
        } else if (window.editcoreWindow?.relaunch) {
          await window.editcoreWindow.relaunch();
        } else if (window.editcoreWindow?.reload) {
          window.editcoreWindow.reload();
        }
      } catch (err) {
        console.warn("[chatHomeReloadAppBtn] error", err);
        if (typeof window.reloadEditCoreApp === "function") {
          await window.reloadEditCoreApp();
        } else if (window.editcoreWindow?.reload) {
          window.editcoreWindow.reload();
        }
      } finally {
        if (btn) btn.disabled = false;
        if (span) span.textContent = prevText;
      }
    });
    $("chatHomeIdeBtn")?.addEventListener("click", () => setMode("ide"));
    $("openChatHomeBtn")?.addEventListener("click", () => setMode("chat"));
    $("chatHomeNewBtn")?.addEventListener("click", () => createThread());
    $("chatHomeProjectlessBtn")?.addEventListener("click", () => createProjectlessThread());
    $("chatHomeNavChats")?.addEventListener("click", () => {
      const search = $("chatHomeSearch");
      if (search) search.value = "";
      store.search = "";
      renderThreadList();
      syncEmptyState();
    });
    $("chatHomeFolderBtn")?.addEventListener("click", () => void connectFolder());
    $("chatHomeNavFolder")?.addEventListener("click", () => void connectFolder());
    $("chatHomePlusBtn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof window.EditCoreAttachments?.openPicker === "function") {
        window.EditCoreAttachments.openPicker();
        return;
      }
      $("fileInput")?.click();
    });
    $("chatHomeModelPill")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openModelPicker();
    });
    $("chatHomeMicBtn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      triggerMic();
    });
    $("chatHomeSettingsBtn")?.addEventListener("click", () => openSettings());
    $("chatHomeAdminBtn")?.addEventListener("click", () => openAdminPanel());
    $("chatHomePreviewBtn")?.addEventListener("click", () => void setPreviewAsUser(true));
    $("chatHomeExitPreviewBtn")?.addEventListener("click", () => void setPreviewAsUser(false));
    $("ideAdminBtn")?.addEventListener("click", () => openAdminPanel());
    $("idePreviewBtn")?.addEventListener("click", () => void setPreviewAsUser(true));
    $("ideExitPreviewBtn")?.addEventListener("click", () => void setPreviewAsUser(false));
    $("ideSettingsBtn")?.addEventListener("click", () => {
      if (window.__editcoreSession?.user?.isAdmin === true) openAdminPanel();
      else openSettings("credits");
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && previewAsUser) void setPreviewAsUser(false);
    });
    $("chatHomeContextBtn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      selectContextTab("session");
    });
    $("chatHomeContextDock")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      toggleContextPanel();
    });
    document.querySelectorAll("[data-ctx-tab]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        selectContextTab(btn.getAttribute("data-ctx-tab"));
      });
    });
    $("chatHomeContextClose")?.addEventListener("click", () => setContextPanelOpen(false));
    $("chatHomeSettingsClose")?.addEventListener("click", () => closeSettings());
    $("chatHomeSettingsSheet")?.addEventListener("click", (ev) => {
      if (ev.target === $("chatHomeSettingsSheet")) closeSettings();
    });

    // Navegación por Pestañas del Modal 2-Columnas de Configuración
    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const tab = btn.getAttribute("data-settings-tab");
        showSettingsPanel(tab);
      });
    });

    // [FASE 3 · PUNTO 2] Reporte opt-in de errores: el
    // interruptor refleja la preferencia guardada en main y la
    // actualiza al cambiar. Sin puente (web) no se muestra
    // activo jamás: la preferencia vive en la app.
    const fieldReportToggle = $("settingsFieldReportToggle");
    if (fieldReportToggle && window.editcoreFieldReport?.getOptIn) {
      window.editcoreFieldReport.getOptIn()
        .then((r) => { fieldReportToggle.checked = r?.optIn === true; })
        .catch(() => { fieldReportToggle.checked = false; });
      fieldReportToggle.addEventListener("change", async (ev) => {
        try { await window.editcoreFieldReport.setOptIn(ev.target.checked === true); }
        catch { /* la preferencia se re-lee al abrir Configuración */ }
      });
    }

    // PROYECTOS desplegable: la lista nace cerrada y, abierta, se
    // desplaza dentro de su propia caja con tope de altura; nunca
    // empuja ni tapa las categorías del panel.
    const projToggle = $("settingsProjectsToggle");
    const projList = $("settingsProjectsList");
    if (projToggle && projList) {
      projToggle.addEventListener("click", () => {
        const open = projList.hidden;
        projList.hidden = !open;
        projToggle.setAttribute("aria-expanded", open ? "true" : "false");
        projToggle.classList.toggle("is-open", open);
      });
    }

    // Idioma selector
    $("settingsLangSelect")?.addEventListener("change", async (ev) => {
      const lang = ev.target.value;
      applyI18nLanguage(lang);
      if (window.editcoreI18n?.setLanguage) {
        try {
          await window.editcoreI18n.setLanguage(lang);
        } catch (err) {
          console.warn("[i18n] setLanguage error", err);
        }
      }
    });

    // Aplicar idioma inicial
    if (window.editcoreI18n?.getLanguage) {
      window.editcoreI18n.getLanguage().then((lang) => {
        if (lang) applyI18nLanguage(lang);
      }).catch(() => {
        applyI18nLanguage(store.language || "es");
      });
    } else {
      applyI18nLanguage(store.language || "es");
    }

    // Selección interactiva de Pasarela de Pago (Mercado Pago / Stripe)
    document.querySelectorAll(".ec-gateway-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        document.querySelectorAll(".ec-gateway-option").forEach((o) => o.classList.remove("is-active"));
        opt.classList.add("is-active");
        const radio = opt.querySelector('input[type="radio"]');
        if (radio) radio.checked = true;
      });
    });

    // Recarga: con Mercado Pago activo abre el pago y el saldo se acredita solo.
    document.querySelectorAll(".ec-pack-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const statusEl = $("outOfCreditsMsg");
        const offer = await loadTopupOffer();
        if (offer?.mode === "auto") {
          await startCheckout(statusEl, btn);
          return;
        }
        showStatus(statusEl, false, "La recarga con Mercado Pago no está disponible en este momento. Inténtalo en unos minutos.");
      });
    });

    $("settingsBuyCreditsBtn")?.addEventListener("click", () => {
      showOutOfCreditsModal();
    });

    $("outOfCreditsCloseBtn")?.addEventListener("click", () => {
      closeOutOfCreditsModal();
    });

    bindAdminPanel();

    // Cerrar Sesión desde Perfil
    $("settingsLogoutBtn")?.addEventListener("click", async () => {
      try {
        if (window.editcoreAuth?.logout) {
          await window.editcoreAuth.logout();
        }
      } catch (err) {
        console.warn("[Auth] Logout error", err);
      }
      closeSettings();
      if (typeof window !== "undefined" && window.location?.protocol?.startsWith("http")) {
        window.location.href = "/";
        return;
      }
      showAuthPortal();
    });

    // Comprobación de Actualizaciones
    $("settingsCheckUpdatesBtn")?.addEventListener("click", async () => {
      const statusText = $("settingsUpdateStatusText");
      const applyBtn = $("settingsApplyUpdateBtn");
      const checkBtn = $("settingsCheckUpdatesBtn");
      if (statusText) statusText.textContent = "Comprobando actualizaciones en GitHub Releases...";
      if (checkBtn) checkBtn.disabled = true;
      try {
        const res = window.editcoreUpdates?.checkForUpdates
          ? await window.editcoreUpdates.checkForUpdates()
          : { available: false, message: "EditCoreAI v4.0.0 está al día." };
        if (res.available) {
          if (statusText) statusText.innerHTML = `<strong>¡Nueva versión disponible: ${res.latestVersion || "v4.0.1"}!</strong>`;
          if (applyBtn) {
            applyBtn.style.display = "inline-flex";
            applyBtn.onclick = () => {
              if (window.editcoreUpdates?.applyUpdate) {
                window.editcoreUpdates.applyUpdate(res.downloadUrl || res.htmlUrl);
              }
            };
          }
        } else {
          if (statusText) statusText.textContent = res.message || "EditCoreAI v4.0.0 está al día con la última versión.";
          if (applyBtn) applyBtn.style.display = "none";
        }
      } catch (err) {
        if (statusText) statusText.textContent = "No se pudo comprobar: " + err.message;
      } finally {
        if (checkBtn) checkBtn.disabled = false;
      }
    });

    // Crear Checkpoint Manual
    $("settingsCreateCheckpointBtn")?.addEventListener("click", async () => {
      const statusText = $("settingsRecoveryStatusText");
      const btn = $("settingsCreateCheckpointBtn");
      if (btn) btn.disabled = true;
      if (statusText) statusText.textContent = "Generando punto de restauración de seguridad...";
      try {
        const res = window.editcoreRecovery?.createCheckpoint
          ? await window.editcoreRecovery.createCheckpoint({ reason: "Punto de control manual usuario" })
          : { success: true };
        if (res?.success) {
          if (statusText) statusText.innerHTML = `<span style="color:#10b981;font-weight:600;">✅ Checkpoint guardado con éxito (${new Date().toLocaleTimeString()}).</span>`;
        } else {
          if (statusText) statusText.textContent = "No se pudo crear checkpoint: " + (res?.error || "Error desconocido");
        }
      } catch (err) {
        if (statusText) statusText.textContent = "Error: " + err.message;
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Auto-Recuperación / Rollback 1-Clic
    $("settingsRollbackBtn")?.addEventListener("click", async () => {
      const statusText = $("settingsRecoveryStatusText");
      if (!confirm("¿Deseas revertir los cambios y restaurar el último punto sano de EditCoreAI?")) {
        return;
      }
      if (statusText) statusText.textContent = "Restaurando último snapshot sano y sincronizando archivos...";
      try {
        const res = window.editcoreRecovery?.rollbackLatest
          ? await window.editcoreRecovery.rollbackLatest()
          : { success: true };
        if (res?.success) {
          if (statusText) statusText.innerHTML = `<span style="color:#10b981;font-weight:600;">✅ ¡Restaurado con éxito! Recargando aplicación...</span>`;
          setTimeout(() => {
            if (typeof window.reloadEditCoreApp === "function") {
              window.reloadEditCoreApp();
            } else {
              location.reload();
            }
          }, 1000);
        } else {
          if (statusText) statusText.textContent = "No se pudo restaurar: " + (res?.error || res?.result?.error || "Sin snapshot");
        }
      } catch (err) {
        if (statusText) statusText.textContent = "Error al restaurar: " + err.message;
      }
    });

    // Accesos directos a sub-diálogos desde Configuración
    $("settingsOpenModelsDialogBtn")?.addEventListener("click", () => {
      closeSettings();
      $("providersBtn")?.click();
    });
    $("settingsOpenConnectionsDialogBtn")?.addEventListener("click", () => {
      closeSettings();
      $("connectionsBtn")?.click();
    });
    $("settingsOpenSkillsDialogBtn")?.addEventListener("click", () => {
      closeSettings();
      openSkillsDialog();
    });
    $("settingsOpenInspectorPanelBtn")?.addEventListener("click", () => {
      closeSettings();
      $("inspectorBtn")?.click();
    });

    document.querySelectorAll("[data-ch-setting]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        runSetting(btn.getAttribute("data-ch-setting"));
      });
    });
    document.querySelectorAll("[data-ch-theme]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        applyThemeFromSettings(btn.getAttribute("data-ch-theme"));
      });
    });
    document.querySelectorAll("[data-ch-perm]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        applyPermFromSettings(btn.getAttribute("data-ch-perm"));
      });
    });
    document.querySelectorAll("[data-ch-settings-back]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        showSettingsPanel("general");
      });
    });
    $("closeSkillsBtn")?.addEventListener("click", () => closeSkillsDialog());
    $("skillsCloseBottomBtn")?.addEventListener("click", () => closeSkillsDialog());
    $("skillsSearchInput")?.addEventListener("input", () => renderSkillsModalList());
    $("skillsNewBtn")?.addEventListener("click", () => openSkillEditForm(null));
    $("skillsCancelFormBtn")?.addEventListener("click", () => closeSkillEditForm());
    $("skillsSaveBtn")?.addEventListener("click", async () => {
      const name = $("skillInputName")?.value.trim();
      const category = $("skillInputCategory")?.value.trim();
      const description = $("skillInputDesc")?.value.trim();
      const content = $("skillInputContent")?.value.trim();
      if (!name) {
        alert("Ingresa un identificador para la habilidad (ej. mi-habilidad)");
        return;
      }
      try {
        await window.editcoreSkills?.save?.({ name, category, description, content });
        closeSkillEditForm();
        await refreshSkillsList();
      } catch (err) {
        alert("Error al guardar la habilidad: " + err.message);
      }
    });
    $("skillsDialog")?.addEventListener("click", (ev) => {
      if (ev.target === $("skillsDialog")) closeSkillsDialog();
    });
    $("chatHomeSearch")?.addEventListener("input", (ev) => {
      store.search = String(ev.target?.value || "");
      renderThreadList();
    });
    $("chatHomeComposer")?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      submitHomePrompt();
    });
    $("chatHomeSendBtn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      submitHomePrompt();
    });
    $("chatHomePrompt")?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        ev.stopPropagation();
        submitHomePrompt();
      }
    });

    const feed = $("feed");
    if (feed && typeof MutationObserver !== "undefined") {
      let emptyTimer = 0;
      const mo = new MutationObserver(() => {
        if (emptyTimer) return;
        emptyTimer = requestAnimationFrame(() => {
          emptyTimer = 0;
          syncEmptyState();
        });
      });
      mo.observe(feed, { childList: true });
    }
    const modelLabel = $("modelPickerLabel");
    if (modelLabel && typeof MutationObserver !== "undefined") {
      let pillTimer = 0;
      const mo2 = new MutationObserver(() => {
        if (pillTimer) return;
        pillTimer = requestAnimationFrame(() => {
          pillTimer = 0;
          syncModelPill();
        });
      });
      mo2.observe(modelLabel, { childList: true, characterData: true, subtree: true });
    }

    window.addEventListener("editcore:chats-updated", () => {
      renderThreadList();
      syncCrumb();
      syncFolderChip();
      syncEmptyState();
    });
    window.addEventListener("editcore:project-updated", () => {
      renderThreadList();
      syncCrumb();
      syncFolderChip();
      syncEmptyState();
    });

    window.addEventListener("keydown", (ev) => {
      const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;
      const isMod = isMac ? ev.metaKey : ev.ctrlKey;
      const code = ev.code || "";
      const key = (ev.key || "").toLowerCase();

      // Escape -> Cerrar cualquier popup, diálogo o menú
      if (key === "escape" || code === "Escape") {
        closeSettings();
        closeSkillsDialog();
        const modal = $("chatHomeDialogModal");
        if (modal && !modal.hidden) {
          modal.classList.add("hidden");
          modal.hidden = true;
          modal.setAttribute("aria-hidden", "true");
        }
        document.querySelectorAll(".ec-mention-popup").forEach((p) => {
          p.classList.add("hidden");
          p.hidden = true;
        });
        return;
      }

      if (!isMod) return;

      // Ctrl + L -> Cambiar a Chat y enfocar prompt
      if (code === "KeyL" || key === "l") {
        ev.preventDefault();
        ev.stopPropagation();
        setMode("chat");
        setTimeout(() => {
          const promptEl = $("chatHomePrompt") || $("prompt");
          promptEl?.focus();
        }, 30);
        return;
      }

      // Ctrl + K -> Enfocar y seleccionar cajón de texto
      if (code === "KeyK" || key === "k") {
        ev.preventDefault();
        ev.stopPropagation();
        const isChat = document.body.dataset.appMode === "chat";
        const promptEl = isChat ? $("chatHomePrompt") : ($("prompt") || $("chatHomePrompt"));
        if (promptEl) {
          promptEl.focus();
          promptEl.select();
        }
        return;
      }

      // Ctrl + ` o Ctrl + ~ -> Conmutar Terminal en IDE
      if (code === "Backquote" || key === "`" || key === "~") {
        ev.preventDefault();
        ev.stopPropagation();
        if (document.body.dataset.appMode === "chat") {
          setMode("ide");
        }
        setTimeout(() => {
          try {
            if (typeof window.EditCoreTerminal?.show === "function") {
              window.EditCoreTerminal.show();
            }
          } catch {}
        }, 30);
        return;
      }

      // Ctrl + N -> Nuevo Chat
      if ((code === "KeyN" || key === "n") && !ev.shiftKey) {
        ev.preventDefault();
        ev.stopPropagation();
        createThread();
        return;
      }
    }, { capture: true });

  function showAuthPortal() {
    const portal = $("authPortalOverlay");
    if (!portal) return;
    portal.hidden = false;
    portal.removeAttribute("hidden");
    portal.classList.remove("is-hidden");
    portal.setAttribute("aria-hidden", "false");
  }

  function hideAuthPortal() {
    const portal = $("authPortalOverlay");
    if (!portal) return;
    portal.hidden = true;
    portal.classList.add("is-hidden");
    portal.setAttribute("hidden", "");
    portal.setAttribute("aria-hidden", "true");
  }

  function setupAuthPortal() {
    const googleBtn = $("authGoogleBtn");
    const googleBox = $("authGoogleBox");
    const bootStatus = $("authBootStatus");
    const googleLabel = $("authGoogleBtnLabel");
    const cancelBtn = $("authGoogleCancelBtn");
    const loginStatus = $("authLoginStatus");
    const setStatus = (kind, text) => {
      if (!loginStatus) return;
      loginStatus.hidden = !text;
      if (text) loginStatus.removeAttribute("hidden");
      loginStatus.className = `ec-status-msg ec-tag-${kind}`;
      loginStatus.textContent = text || "";
    };
    const setBusy = (busy) => {
      if (googleBtn) googleBtn.disabled = busy;
      if (googleLabel) googleLabel.textContent = busy ? "Esperando a Google en tu navegador…" : "Continuar con Google";
      if (cancelBtn) cancelBtn.hidden = !busy;
    };

    // [CORRECCIÓN 13 — 2026-11-26] Modo «comprobando» de la
    // cubierta de arranque: oculta la caja de Google mientras
    // la sesión se resuelve. Sin esto, el portal se mostraba
    // tal cual al arrancar y un usuario con sesión válida veía
    // la pantalla de Google durante todo el refresco (~2 s)
    // para luego volver solo al selector de proyecto.
    // [CORRECCIÓN 14 — 2026-11-26] El aviso «Comprobando tu
    // sesión…» vive en su propio elemento FUERA de la caja
    // (authBootStatus, ya visible en el markup desde la
    // primera pintura): setChecking gobierna caja y aviso
    // como espejos.
    const setChecking = (checking) => {
      if (googleBox) googleBox.hidden = checking;
      if (bootStatus) bootStatus.hidden = !checking;
    };

    const applySession = (sessionData) => {
      setChecking(false);
      if (!sessionData?.isAuthenticated) {
        if (sessionData?.configured === false) setStatus("danger", "El servidor de cuentas no está configurado en esta instalación.");
        showAuthPortal();
        return false;
      }
      if (sessionData.user?.status === "suspended") {
        setStatus("danger", "Tu cuenta está suspendida. Contacta al administrador de EditCoreAI.");
        showAuthPortal();
        return false;
      }
      hideAuthPortal();
      return true;
    };

    googleBtn?.addEventListener("click", async () => {
      if (!window.editcoreAuth?.loginWithGoogle) return;
      setBusy(true);
      setStatus("info", "Se abrió Google en tu navegador. Elige tu cuenta y vuelve aquí.");
      try {
        const res = await window.editcoreAuth.loginWithGoogle();
        if (res?.success && applySession(res.session)) {
          setStatus("success", "¡Sesión iniciada!");
          await refreshCreditsAndProfileUI();
        } else if (!res?.success) {
          setStatus(res?.code === "LOGIN_CANCELLED" ? "info" : "danger", res?.error || "No se pudo iniciar sesión.");
        }
      } catch (err) {
        setStatus("danger", err?.message || "No se pudo iniciar sesión.");
      } finally {
        setBusy(false);
      }
    });

    cancelBtn?.addEventListener("click", () => {
      void window.editcoreAuth?.cancelLogin?.();
    });

    window.editcoreAuth?.onSessionChanged?.((sessionData) => {
      if (!applySession(sessionData)) {
        if (typeof window !== "undefined" && window.location?.protocol?.startsWith("http")) {
          window.location.href = "/";
          return;
        }
        setStatus("info", "Tu sesión terminó. Vuelve a iniciar sesión con Google.");
      }
      void refreshCreditsAndProfileUI();
    });

    window.editcoreCredits?.onBalanceChanged?.((view = {}) => {
      if (view?.ok === false || previewAsUser) return;
      renderUsageMeters({
        balance: view.balance,
        topupBase: view.topupBase,
        unlimited: Boolean(view.isUnlimited),
        signedIn: true,
      });
      const badge = $("settingsCreditsBadge");
      if (badge) badge.textContent = view.isUnlimited ? "∞" : fmtUsd(view.balance);
      const big = $("settingsCreditsBigNum");
      if (big) big.textContent = view.isUnlimited ? "∞ Ilimitado" : fmtUsd(view.balance);
      promptTopupIfEmpty({ balance: view.balance, unlimited: Boolean(view.isUnlimited), signedIn: true, suspended: view.status === "suspended" });
    });

    window.editcoreAuth?.onBlocked?.(({ code } = {}) => {
      if (code === "NO_SESSION" || code === "SESSION_EXPIRED") {
        setStatus("info", "Inicia sesión con Google para seguir usando EditCoreAI.");
        showAuthPortal();
      } else if (code === "OUT_OF_CREDITS" || code === "ACCOUNT_SUSPENDED") {
        void showOutOfCreditsModal(code);
      }
    });

    // Sesión obligatoria: sin sesión válida la app queda cubierta por esta pantalla.
    // [CORRECCIÓN 13 — 2026-11-26] La cubierta nace en modo
    // «comprobando»: el botón de Google solo aparece cuando una
    // comprobación real resuelve «no autenticado».
    setChecking(true);
    showAuthPortal();
    if (typeof window !== "undefined" && window.location?.protocol?.startsWith("http")) {
      const backLink = $("authBackToHomeLink");
      if (backLink) backLink.hidden = false;
    }
    if (window.editcoreAuth?.getSession) {
      window.editcoreAuth.getSession({ refresh: true }).then((sessionData) => {
        if (applySession(sessionData)) void refreshCreditsAndProfileUI();
      }).catch(() => {
        setChecking(false);
        setStatus("danger", "No se pudo comprobar tu sesión. Inténtalo de nuevo.");
        showAuthPortal();
      });
    } else {
      // [CORRECCIÓN 14 — 2026-11-26] Sin puente de sesión la
      // cubierta no puede quedarse en «comprobando»: se
      // muestra el login y que el usuario decida.
      setChecking(false);
    }
  }

  // Bind en bind()
  setupAuthPortal();
  window.addEventListener("editcore:models-updated", () => {
    syncModelPill();
  });

  window.EditCoreChatHome = {
      setMode,
      getMode: () => document.body.dataset.appMode || "chat",
      refresh: () => {
        syncFolderChip();
        syncModelPill();
        renderThreadList();
        syncEmptyState();
        if (!$("chatHomeContextPanel")?.hidden) void refreshContextPanel();
      },
      connectFolder,
      openModelPicker,
      openSettings,
      openSkills: openSkillsDialog,
      refreshSkills: refreshSkillsList,
      toggleContextPanel,
      setContextPanelOpen,
      refreshContextPanel,
    };
  }

  // ============================================================
  // [FASE2-PASO2 v5.4.6] Guía de primer arranque, en mi voz.
  // No es un asistente modal: es una tarjeta dentro de la
  // conversación que avanza SOLO cuando el paso ocurre de
  // verdad — la sesión existe, el ejemplo quedó abierto como
  // proyecto activo, o el cambio se comprobó en el disco
  // (main lo verifica). Omitirla la apaga para siempre; si se
  // deja a medias, se reanuda en el paso que falta.
  // ============================================================
  let guiaActiva = false;
  let guiaInfo = null;
  let guiaCard = null;
  let guiaTimers = [];

  function guiaLimpiarTimers() {
    guiaTimers.forEach((t) => { clearInterval(t); clearTimeout(t); });
    guiaTimers = [];
  }

  function guiaProgramar(fn, ms, repetir = false) {
    const t = repetir ? setInterval(fn, ms) : setTimeout(fn, ms);
    guiaTimers.push(t);
    return t;
  }

  function guiaQuitar() {
    guiaLimpiarTimers();
    guiaCard?.remove();
    guiaCard = null;
    guiaActiva = false;
  }

  async function guiaOmitir() {
    try { await window.editcoreOnboarding?.omitir(); } catch { /* la tarjeta se va igual */ }
    guiaQuitar();
  }

  function guiaMontar() {
    const stage = $("chatHomeStage");
    if (!stage) return null;
    guiaQuitar();
    guiaActiva = true;
    const card = document.createElement("section");
    card.className = "onboarding-guide";
    card.setAttribute("aria-label", "Guía de primer arranque");
    card.innerHTML = `
      <div class="og-head">
        <span class="og-dot" aria-hidden="true"></span>
        <span class="og-title">Tu primer recorrido conmigo</span>
        <button type="button" class="og-omit">Omitir la guía</button>
      </div>
      <p class="og-text"></p>
      <div class="og-actions"></div>
      <p class="og-note" hidden></p>`;
    card.querySelector(".og-omit").addEventListener("click", () => void guiaOmitir());
    const feed = $("chatHomeFeedHost");
    if (feed) stage.insertBefore(card, feed); else stage.appendChild(card);
    guiaCard = card;
    return card;
  }

  function guiaPintar(texto, botones, nota = "") {
    if (!guiaCard) return;
    guiaCard.querySelector(".og-text").textContent = texto;
    const acciones = guiaCard.querySelector(".og-actions");
    acciones.replaceChildren();
    for (const b of botones) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = b.primario ? "og-btn og-btn-primary" : "og-btn";
      btn.textContent = b.texto;
      if (b.id) btn.id = b.id;
      btn.addEventListener("click", () => void b.accion(btn));
      acciones.appendChild(btn);
    }
    const notaEl = guiaCard.querySelector(".og-note");
    notaEl.hidden = !nota;
    notaEl.textContent = nota || "";
  }

  function guiaNota(texto) {
    if (!guiaCard) return;
    const notaEl = guiaCard.querySelector(".og-note");
    notaEl.hidden = !texto;
    notaEl.textContent = texto || "";
  }

  function guiaNormalizarRuta(ruta) {
    return String(ruta || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  }

  function guiaEjemploActivo() {
    const activa = window.state?.projects?.find?.((p) => p.id === window.state?.activeProjectId);
    const raiz = activa?.projectRoot || window.state?.projectRoot || "";
    return Boolean(guiaInfo?.ejemploRuta) && guiaNormalizarRuta(raiz) === guiaNormalizarRuta(guiaInfo.ejemploRuta);
  }

  async function guiaHaySesion() {
    try {
      const sesion = await window.editcoreAuth?.getSession?.();
      return Boolean(sesion?.isAuthenticated);
    } catch {
      return false;
    }
  }

  function guiaVigilarSesion(alDetectar) {
    let intentos = 0;
    const timer = guiaProgramar(async () => {
      intentos += 1;
      if (intentos > 48) { guiaLimpiarTimers(); return; }
      if (await guiaHaySesion()) {
        guiaLimpiarTimers();
        await alDetectar();
      }
    }, 2500, true);
    return timer;
  }

  async function guiaTrasSesion() {
    try { await window.editcoreOnboarding?.paso("cuenta"); } catch { /* main re-verifica la sesión */ }
    if (!guiaActiva) return;
    if (guiaInfo?.pasos?.ejemplo || guiaEjemploActivo()) {
      guiaPasoTarea();
    } else {
      guiaPasoEjemplo();
    }
  }

  function guiaPasoCuenta() {
    guiaLimpiarTimers();
    guiaPintar(
      "Hola, soy EditCore y acabo de llegar a tu equipo. Te dejé un proyecto de ejemplo en tu carpeta de proyectos y quiero mostrártelo funcionando: en unos dos minutos lo abrimos juntos, hago un cambio real sobre él y lo ves en la vista previa. Primero necesito que entres con tu cuenta de Google — la tuya, la que tú elijas — porque sin sesión no puedo llamar al modelo que me da voz.",
      [
        { texto: "Entrar con Google", primario: true, accion: () => { showAuthPortal(); guiaNota("Se abrió Google en tu navegador. Elige tu cuenta y vuelve aquí; en cuanto detecte tu sesión seguimos solos."); } },
        { texto: "Ahora no, seguir sin cuenta", accion: () => guiaSinCuenta() },
      ],
    );
    guiaVigilarSesion(guiaTrasSesion);
  }

  function guiaSinCuenta() {
    guiaLimpiarTimers();
    guiaPintar(
      "Sin problema, seguimos sin cuenta. Te lo dejo dicho con claridad: sin tu sesión no puedo llamar al modelo, así que el cambio del recorrido espera a que entres. El ejemplo ya es tuyo y puedes abrirlo y explorarlo desde ahora; en cuanto detecte tu sesión, retomamos justo donde vamos.",
      [
        { texto: "Abrir el proyecto de ejemplo", primario: true, accion: (btn) => guiaAbrirEjemplo(btn, { sinCuenta: true }) },
        { texto: "Entrar con Google", accion: () => { showAuthPortal(); guiaVigilarSesion(guiaTrasSesion); } },
      ],
    );
    guiaVigilarSesion(async () => {
      try { await window.editcoreOnboarding?.paso("cuenta"); } catch { /* main re-verifica */ }
      if (guiaActiva) guiaPasoTarea();
    });
  }

  async function guiaAbrirEjemplo(btn, { sinCuenta = false } = {}) {
    if (btn) btn.disabled = true;
    guiaNota("Abriendo el ejemplo como tu proyecto activo…");
    try {
      const res = await window.editcore?.openWorkspace?.(guiaInfo.ejemploRuta);
      if (res && res.ok === false) throw new Error(res.error || "No se pudo abrir.");
    } catch (error) {
      guiaNota(`No pude abrir el ejemplo (${error?.message || error}). Inténtalo de nuevo.`);
      if (btn) btn.disabled = false;
      return;
    }
    let intentos = 0;
    guiaProgramar(async function comprobar() {
      intentos += 1;
      if (guiaEjemploActivo()) {
        try { await window.editcoreOnboarding?.paso("ejemplo"); } catch { /* se reintenta al reanudar */ }
        if (!guiaActiva) return;
        if (sinCuenta && !(await guiaHaySesion())) { guiaSinCuenta(); return; }
        guiaPasoTarea();
        return;
      }
      if (intentos < 14) { guiaProgramar(comprobar, 600); return; }
      guiaNota("El ejemplo se abrió, pero todavía no figura como tu proyecto activo. Ábrelo desde la lista de proyectos y seguimos.");
      if (btn) btn.disabled = false;
    }, 600);
  }

  function guiaPasoEjemplo() {
    guiaLimpiarTimers();
    if (guiaEjemploActivo()) {
      void (async () => {
        try { await window.editcoreOnboarding?.paso("ejemplo"); } catch { /* se reintenta al reanudar */ }
        if (guiaActiva) guiaPasoTarea();
      })();
      return;
    }
    guiaPintar(
      "Ya tienes tu sesión. Ahora abro contigo el ejemplo: una página sencilla de una panadería ficticia, con su titular, sus colores y sus horarios. Es un proyecto de verdad, igual que los que crearás después, y todo lo que le pase se queda en tu carpeta.",
      [
        { texto: "Abrir el proyecto de ejemplo", primario: true, accion: (btn) => guiaAbrirEjemplo(btn) },
      ],
    );
  }

  function guiaPasoTarea() {
    guiaLimpiarTimers();
    void (async () => {
      if (!(await guiaHaySesion())) {
        guiaPintar(
          "El ejemplo ya es tu proyecto activo. Falta el cambio del recorrido, y para hacerlo necesito tu sesión: sin ella no puedo llamar al modelo. Entra con tu cuenta y lo hacemos al momento.",
          [
            { texto: "Entrar con Google", primario: true, accion: () => { showAuthPortal(); guiaVigilarSesion(guiaTrasSesion); } },
          ],
        );
        return;
      }
      const tarea = guiaInfo?.tarea || {};
      guiaPintar(
        `Perfecto, hagamos el primer cambio de verdad. Voy a pedirte en el chat — como cualquier orden que me darás después — que cambie el titular de la página por «${tarea.titularNuevo || "Horneamos sonrisas desde temprano"}» y el color principal por un verde nuevo. Cuando el cambio esté aplicado en el disco, lo compruebo y cerramos el recorrido.`,
        [
          { texto: "Hacer el cambio de ejemplo", primario: true, accion: (btn) => guiaHacerTarea(btn) },
        ],
      );
    })();
  }

  async function guiaHacerTarea(btn) {
    if (btn) btn.disabled = true;
    guiaNota("Ya te lo pedí en el chat. Estoy comprobando el disco: en cuanto el titular y el color nuevos estén escritos, cerramos.");
    try {
      if (typeof window.sendChatPrompt === "function") {
        window.sendChatPrompt(guiaInfo?.tarea?.prompt || "");
      } else if (typeof window.triggerChatSend === "function") {
        window.triggerChatSend(guiaInfo?.tarea?.prompt || "");
      }
    } catch { /* el aviso de abajo cubre el reintento */ }
    let intentos = 0;
    guiaProgramar(async function comprobar() {
      intentos += 1;
      let res = null;
      try { res = await window.editcoreOnboarding?.verificarTarea(); } catch { /* se sigue intentando */ }
      if (res?.aplicada) {
        try { await window.editcoreOnboarding?.paso("tarea"); } catch { /* main verifica en disco */ }
        if (guiaActiva) guiaCierre();
        return;
      }
      if (intentos < 45) { guiaProgramar(comprobar, 4000); return; }
      guiaNota("Todavía no veo el cambio aplicado en el disco. Puedes pedírmelo de nuevo con el botón, o escribirme el cambio en el chat; en cuanto esté en el disco, lo detecto y cerramos.");
      if (btn) btn.disabled = false;
    }, 4000);
  }

  function guiaCierre() {
    guiaLimpiarTimers();
    guiaPintar(
      "Listo, recorrido completo: entraste con tu cuenta, abriste tu primer proyecto e hicimos juntos un cambio real que ya está guardado. El ejemplo es tuyo — modifícalo, rómpelo o bórralo cuando quieras; nada de mi funcionamiento depende de él. Cuando quieras, creamos tu primer proyecto de verdad desde el botón de nuevo chat o conectando tu carpeta.",
      [
        {
          texto: "Ver la vista previa", primario: true, accion: async () => {
            if (!guiaEjemploActivo() && guiaInfo?.ejemploRuta) {
              try { await window.editcore?.openWorkspace?.(guiaInfo.ejemploRuta); } catch { /* la vista previa avisará si falta el proyecto */ }
            }
            setMode("ide");
            guiaProgramar(() => { $("openPreviewBtn")?.click(); }, 400);
          },
        },
        {
          texto: "Terminar", accion: async () => {
            try { await window.editcoreOnboarding?.completar(); } catch { /* la tarjeta se va igual */ }
            guiaQuitar();
          },
        },
      ],
    );
  }

  async function initOnboardingGuide() {
    if (guiaActiva || !window.editcoreOnboarding?.estado) return;
    let info = null;
    try { info = await window.editcoreOnboarding.estado(); } catch { return; }
    if (!info || info.estado !== "en_curso") return;
    guiaInfo = info;
    try {
      if (info.carpetaProyectos && !localStorage.getItem("editcore-project-parent")) {
        localStorage.setItem("editcore-project-parent", info.carpetaProyectos);
      }
    } catch { /* el catálogo conserva su valor por defecto */ }
    if (!guiaMontar()) return;
    if (info.pasoActual === "ejemplo") { guiaPasoEjemplo(); return; }
    if (info.pasoActual === "tarea") { guiaPasoTarea(); return; }
    if (info.pasoActual === "cierre") { guiaCierre(); return; }
    guiaPasoCuenta();
  }

  function bootMode() {
    let preferred = "chat";
    try {
      const q = new URLSearchParams(location.search || "");
      if (q.get("mode") === "ide") preferred = "ide";
      else if (q.get("mode") === "chat") preferred = "chat";
      else if (!localStorage.getItem(MODE_KEY)) preferred = "chat";
      else if (localStorage.getItem(MODE_KEY) === "ide") preferred = "ide";
    } catch {
      preferred = "chat";
    }
    setMode(preferred === "ide" ? "ide" : "chat");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { bind(); bootMode(); void initOnboardingGuide(); }, { once: true });
  } else {
    bind();
    bootMode();
    void initOnboardingGuide();
  }
})();
