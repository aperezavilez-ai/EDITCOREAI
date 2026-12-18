"use strict";

/**
 * Catalogo curado de conectores MCP para el panel de Conexiones.
 *
 * Cada entrada describe un servidor MCP real y publicado: el panel
 * la pinta como tarjeta y, al conectar, registra el servidor en la
 * config global del usuario (userData/mcp.json) con los datos que
 * la entrada declara en `needs`:
 *   - kind "arg":    el valor se anade como argumento final del comando.
 *   - kind "env":    el valor se guarda como variable de entorno del servidor.
 *   - kind "header": el valor se guarda como cabecera HTTP (con prefix opcional).
 *
 * Solo entran servidores cuyo comando/URL es el oficial publicado
 * por su proyecto; nada de endpoints inventados. Cualquier otro
 * servidor MCP se anade desde el formulario "Servidor personalizado"
 * del mismo panel.
 */

const MCP_CATALOG = [
  {
    id: "filesystem",
    icon: { tipo: "glifo", color: "#e8a33d", cuerpo: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" fill="none" stroke="COLOR" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
    name: "Archivos locales",
    description: "Lee y escribe archivos dentro de la carpeta que tu permitas. Servidor oficial del proyecto MCP.",
    category: "Productividad",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem"],
    needs: [
      { key: "carpeta", kind: "arg", label: "Carpeta permitida", placeholder: "C:\\Users\\tu-usuario\\Documentos", secret: false },
    ],
  },
  {
    id: "memory",
    icon: { tipo: "glifo", color: "#7c6cf0", cuerpo: '<circle cx="18" cy="5" r="3" fill="none" stroke="COLOR" stroke-width="2"/><circle cx="6" cy="12" r="3" fill="none" stroke="COLOR" stroke-width="2"/><circle cx="18" cy="19" r="3" fill="none" stroke="COLOR" stroke-width="2"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" fill="none" stroke="COLOR" stroke-width="2"/>' },
    name: "Memoria",
    description: "Memoria persistente en grafo para el agente: recuerda entidades y relaciones entre sesiones. Servidor oficial del proyecto MCP.",
    category: "Productividad",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
    needs: [],
  },
  {
    id: "sequential-thinking",
    icon: { tipo: "glifo", color: "#2f9e6e", cuerpo: '<circle cx="3.5" cy="6" r="1.3" fill="COLOR"/><circle cx="3.5" cy="12" r="1.3" fill="COLOR"/><circle cx="3.5" cy="18" r="1.3" fill="COLOR"/><path d="M8.5 6h12M8.5 12h12M8.5 18h12" stroke="COLOR" stroke-width="2" stroke-linecap="round"/>' },
    name: "Razonamiento paso a paso",
    description: "Herramienta de pensamiento secuencial estructurado para problemas complejos. Servidor oficial del proyecto MCP.",
    category: "Productividad",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-sequential-thinking"],
    needs: [],
  },
  {
    id: "brave-search",
    icon: { tipo: "marca", color: "#FB542B", path: "M15.68 0l2.096 2.38s1.84-.512 2.709.358c.868.87 1.584 1.638 1.584 1.638l-.562 1.381.715 2.047s-2.104 7.98-2.35 8.955c-.486 1.919-.818 2.66-2.198 3.633-1.38.972-3.884 2.66-4.293 2.916-.409.256-.92.692-1.38.692-.46 0-.97-.436-1.38-.692a185.796 185.796 0 01-4.293-2.916c-1.38-.973-1.712-1.714-2.197-3.633-.247-.975-2.351-8.955-2.351-8.955l.715-2.047-.562-1.381s.716-.768 1.585-1.638c.868-.87 2.708-.358 2.708-.358L8.321 0h7.36zm-3.679 14.936c-.14 0-1.038.317-1.758.69-.72.373-1.242.637-1.409.742-.167.104-.065.301.087.409.152.107 2.194 1.69 2.393 1.866.198.175.489.464.687.464.198 0 .49-.29.688-.464.198-.175 2.24-1.759 2.392-1.866.152-.108.254-.305.087-.41-.167-.104-.689-.368-1.41-.741-.72-.373-1.617-.69-1.757-.69zm0-11.278s-.409.001-1.022.206-1.278.46-1.584.46c-.307 0-2.581-.434-2.581-.434S4.119 7.152 4.119 7.849c0 .697.339.881.68 1.243l2.02 2.149c.192.203.59.511.356 1.066-.235.555-.58 1.26-.196 1.977.384.716 1.042 1.194 1.464 1.115.421-.08 1.412-.598 1.776-.834.364-.237 1.518-1.19 1.518-1.554 0-.365-1.193-1.02-1.413-1.168-.22-.15-1.226-.725-1.247-.95-.02-.227-.012-.293.284-.851.297-.559.831-1.304.742-1.8-.089-.495-.95-.753-1.565-.986-.615-.232-1.799-.671-1.947-.74-.148-.068-.11-.133.339-.175.448-.043 1.719-.212 2.292-.052.573.16 1.552.403 1.632.532.079.13.149.134.067.579-.081.445-.5 2.581-.541 2.96-.04.38-.12.63.288.724.409.094 1.097.256 1.333.256s.924-.162 1.333-.256c.408-.093.329-.344.288-.723-.04-.38-.46-2.516-.541-2.961-.082-.445-.012-.45.067-.579.08-.129 1.059-.372 1.632-.532.573-.16 1.845.009 2.292.052.449.042.487.107.339.175-.148.069-1.332.508-1.947.74-.615.233-1.476.49-1.565.986-.09.496.445 1.241.742 1.8.297.558.304.624.284.85-.02.226-1.026.802-1.247.95-.22.15-1.413.804-1.413 1.169 0 .364 1.154 1.317 1.518 1.554.364.236 1.355.755 1.776.834.422.079 1.08-.4 1.464-1.115.384-.716.039-1.422-.195-1.977-.235-.555.163-.863.355-1.066l2.02-2.149c.341-.362.68-.546.68-1.243 0-.697-2.695-3.96-2.695-3.96s-2.274.436-2.58.436c-.307 0-.972-.256-1.585-.461-.613-.205-1.022-.206-1.022-.206z" },
    name: "Brave Search",
    description: "Busqueda web con la API de Brave. Requiere tu propia llave de API de Brave.",
    category: "Web",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-brave-search"],
    needs: [
      { key: "BRAVE_API_KEY", kind: "env", label: "Llave de API de Brave", placeholder: "BSA...", secret: true },
    ],
  },
  {
    id: "github-remoto",
    icon: { tipo: "marca", color: "#181717", path: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" },
    name: "GitHub (remoto)",
    description: "Repositorios, issues y pull requests desde el servidor MCP oficial de GitHub. Requiere tu token personal de GitHub.",
    category: "Desarrollo",
    transport: "http",
    url: "https://api.githubcopilot.com/mcp/",
    needs: [
      { key: "Authorization", kind: "header", label: "Token de GitHub (PAT)", placeholder: "ghp_... o github_pat_...", secret: true, prefix: "Bearer " },
    ],
  },
];

module.exports = { MCP_CATALOG };
