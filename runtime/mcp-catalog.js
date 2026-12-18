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
