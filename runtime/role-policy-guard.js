"use strict";

const path = require("node:path");

/**
 * Guardián de seguridad y control de acceso basado en roles (RBAC).
 * Protege la carpeta raíz de EditCoreAI para que solo el Administrador Total tenga acceso de modificación.
 */
// Comparacion canonica de rutas: el mundo de EditCoreAI es Windows
// (D:\PROGRAMAS IA\...). Resolver con el path del anfitrion hacia que en
// POSIX una ruta con barras invertidas se tratara como un solo nombre
// relativo y el startsWith jamas casara: el guardia fallaba ABIERTO (un
// usuario estandar resultaba "fuera del core" y podia escribirlo). Se
// resuelve con semantica win32 cuando la ruta trae unidad o barras
// invertidas y se compara en minusculas con separador unico, el mismo
// criterio de comparacion que project-path-policy.js ya usa.
function normalizeForCompare(p) {
  const raw = String(p || "").trim();
  if (!raw) return "";
  const esWindows = /^[a-zA-Z]:[\\/]/.test(raw) || raw.includes("\\");
  const resolved = esWindows ? path.win32.resolve(raw) : path.resolve(raw);
  return resolved.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

class RolePolicyGuard {
  constructor(options = {}) {
    this.coreRoot = normalizeForCompare(options.editcoreRoot || options.coreRoot || process.cwd());
  }

  /**
   * Verifica si un usuario tiene permiso para acceder o modificar una ruta específica.
   * El rol debe venir del servidor de cuentas (nunca del correo ni del renderer).
   */
  canAccessPath(user = {}, targetPath = "", operation = "read") {
    const role = user.role === "admin" ? "admin" : "user";

    // Administrador Total tiene acceso absoluto e irrestricto
    if (role === "admin") {
      return { allowed: true, role: "admin", reason: "ADMIN_FULL_ACCESS" };
    }

    // Usuario Estándar: Verificar si la ruta solicitada está dentro del core de EditCoreAI
    if (!targetPath) {
      return { allowed: true, role: "user" };
    }

    const resolvedTarget = normalizeForCompare(targetPath);
    const isInsideCore = resolvedTarget === this.coreRoot || resolvedTarget.startsWith(`${this.coreRoot}/`);

    if (isInsideCore) {
      return {
        allowed: false,
        role: "user",
        code: "ACCESS_DENIED_ROOT_PROTECTION",
        error: "ACCESS_DENIED_CORE_ROOT",
        message: "Acceso denegado: Solo el Administrador Total tiene permisos para inspeccionar o modificar la carpeta raíz de EditCoreAI. Los usuarios estándar solo pueden trabajar en sus propios proyectos.",
      };
    }

    return { allowed: true, role: "user" };
  }

  checkAccess(user = {}, targetPath = "", operation = "read") {
    return this.canAccessPath(user, targetPath, operation);
  }

  /**
   * Sanitiza las opciones de apertura de proyecto según el rol del usuario.
   */
  validateProjectAccess(user = {}, projectPath = "") {
    return this.canAccessPath(user, projectPath);
  }
}

const rolePolicyGuardInstance = new RolePolicyGuard();

module.exports = {
  RolePolicyGuard,
  rolePolicyGuard: rolePolicyGuardInstance,
};
