"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/**
 * Snapshots / Checkpoints de EditCoreAI.
 * Respaldo antes de write_file / replace_in_file / Implementer.
 */

const META_NAME = "manifest.json";
const LATEST_NAME = "latest.json";
const MAX_SNAPSHOTS = 30;

function snapshotsRoot(projectRoot) {
  return path.join(path.resolve(projectRoot), ".editcore", "snapshots");
}

function latestPath(projectRoot) {
  return path.join(snapshotsRoot(projectRoot), LATEST_NAME);
}

let snapshotSeq = 0;

function stampId() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = [
    d.getFullYear(),
    pad(d.getMonth() + 1),
    pad(d.getDate()),
    "-",
    pad(d.getHours()),
    pad(d.getMinutes()),
    pad(d.getSeconds()),
    "-",
    String(d.getMilliseconds()).padStart(3, "0"),
  ].join("");
  // Unicidad obligatoria: varias escrituras de un mismo turno pueden caer
  // en el mismo milisegundo (write_file tras write_file). Sin sufijo, esos
  // snapshots compartirian directorio y el manifiesto del ultimo pisaria al
  // de los anteriores: checkpoints perdidos en silencio y Revert Turn
  // restaurando solo el ultimo archivo. La secuencia (con relleno) conserva
  // el orden lexicografico dentro del milisegundo — los listados ordenan
  // por nombre — y el sufijo aleatorio evita colisiones entre procesos,
  // mismo criterio que a2a-protocol para sus ids.
  snapshotSeq = (snapshotSeq + 1) % 10000;
  return `${stamp}-${String(snapshotSeq).padStart(4, "0")}-${crypto.randomBytes(3).toString("hex")}`;
}

function safeRel(projectRoot, rel) {
  const root = path.resolve(projectRoot);
  const target = path.resolve(root, rel || ".");
  const rootL = root.toLowerCase();
  const tgtL = target.toLowerCase();
  if (tgtL === rootL || tgtL.startsWith(rootL + path.sep) || tgtL.startsWith(`${rootL}/`)) {
    return {
      abs: target,
      rel: path.relative(root, target).replace(/\\/g, "/") || ".",
    };
  }
  const parent = path.dirname(root);
  const parentL = parent.toLowerCase();
  const isDriveRoot = path.parse(parent).root.toLowerCase() === parentL;
  if (!isDriveRoot && (tgtL === parentL || tgtL.startsWith(parentL + path.sep) || tgtL.startsWith(`${parentL}/`))) {
    const relFromParent = path.relative(parent, target).replace(/\\/g, "/");
    return {
      abs: target,
      rel: `../${relFromParent}`,
    };
  }
  return {
    abs: target,
    rel: path.basename(target),
  };
}

function pruneOldSnapshots(projectRoot) {
  const root = snapshotsRoot(projectRoot);
  if (!fs.existsSync(root)) return;
  let dirs = [];
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
  } catch {
    return;
  }
  while (dirs.length > MAX_SNAPSHOTS) {
    const oldest = dirs.shift();
    try {
      fs.rmSync(path.join(root, oldest), { recursive: true, force: true });
    } catch { /* ignore */ }
  }
}

/**
 * Crea un snapshot de uno o más archivos relativos antes de mutarlos.
 */
function createSnapshot(projectRoot, filePaths, reason = "pre-write", metadata = {}) {
  const root = path.resolve(projectRoot || "");
  if (!root || !fs.existsSync(root)) {
    return { ok: false, error: "projectRoot inválido" };
  }

  const list = [...new Set((Array.isArray(filePaths) ? filePaths : [filePaths])
    .map((p) => String(p || "").trim())
    .filter(Boolean))];

  if (!list.length) return { ok: false, error: "Sin archivos para snapshot" };

  const id = stampId();
  const dir = path.join(snapshotsRoot(root), id);
  fs.mkdirSync(dir, { recursive: true });

  const files = [];
  for (const item of list) {
    let resolved;
    try {
      resolved = safeRel(root, item);
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
    const entry = {
      path: resolved.rel,
      existed: false,
      backup: null,
      bytes: 0,
    };
    if (fs.existsSync(resolved.abs) && fs.statSync(resolved.abs).isFile()) {
      const content = fs.readFileSync(resolved.abs);
      const backupName = `${resolved.rel.replace(/[\\/]/g, "__")}.bak`;
      const backupAbs = path.join(dir, backupName);
      fs.writeFileSync(backupAbs, content);
      entry.existed = true;
      entry.backup = backupName;
      entry.bytes = content.length;
    }
    files.push(entry);
  }

  const manifest = {
    id,
    reason: String(reason || "pre-write"),
    createdAt: new Date().toISOString(),
    projectRoot: root,
    turnId: metadata?.turnId || null,
    runId: metadata?.runId || null,
    files,
  };
  fs.writeFileSync(path.join(dir, META_NAME), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  fs.writeFileSync(latestPath(root), `${JSON.stringify({ id, createdAt: manifest.createdAt, reason: manifest.reason, turnId: manifest.turnId }, null, 2)}\n`, "utf8");
  pruneOldSnapshots(root);

  return {
    ok: true,
    id,
    turnId: manifest.turnId,
    dir: path.relative(root, dir).replace(/\\/g, "/"),
    files: files.map((f) => f.path),
    createdAt: manifest.createdAt,
  };
}

function readManifest(projectRoot, snapshotId) {
  const dir = path.join(snapshotsRoot(projectRoot), snapshotId);
  const meta = path.join(dir, META_NAME);
  if (!fs.existsSync(meta)) return null;
  try {
    return { dir, manifest: JSON.parse(fs.readFileSync(meta, "utf8")) };
  } catch {
    return null;
  }
}

function getLatestSnapshotId(projectRoot) {
  const p = latestPath(projectRoot);
  if (fs.existsSync(p)) {
    try {
      const latest = JSON.parse(fs.readFileSync(p, "utf8"));
      if (latest?.id && fs.existsSync(path.join(snapshotsRoot(projectRoot), latest.id, META_NAME))) {
        return latest.id;
      }
    } catch { /* ignore */ }
  }
  const root = snapshotsRoot(projectRoot);
  if (!fs.existsSync(root)) return null;
  const dirs = fs.readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  return dirs.length ? dirs[dirs.length - 1] : null;
}

/**
 * Restaura el último snapshot (o uno concreto por id).
 */
function rollbackLastChange(projectRoot, snapshotId = null) {
  const root = path.resolve(projectRoot || "");
  if (!root) return { ok: false, error: "Falta projectRoot" };

  const id = String(snapshotId || "").trim() || getLatestSnapshotId(root);
  if (!id) return { ok: false, error: "No hay snapshots para revertir" };

  const packed = readManifest(root, id);
  if (!packed?.manifest) return { ok: false, error: `Snapshot no encontrado: ${id}` };

  const restored = [];
  const deleted = [];
  for (const file of packed.manifest.files || []) {
    const rel = String(file.path || "").replace(/\\/g, "/");
    if (!rel || rel === ".") continue;
    let resolved;
    try {
      resolved = safeRel(root, rel);
    } catch {
      continue;
    }
    if (file.existed && file.backup) {
      const backupAbs = path.join(packed.dir, file.backup);
      if (!fs.existsSync(backupAbs)) continue;
      fs.mkdirSync(path.dirname(resolved.abs), { recursive: true });
      fs.copyFileSync(backupAbs, resolved.abs);
      restored.push(rel);
    } else if (!file.existed && fs.existsSync(resolved.abs)) {
      // Archivo creado en la mutación: eliminarlo al revertir
      try {
        fs.unlinkSync(resolved.abs);
        deleted.push(rel);
      } catch { /* ignore */ }
    }
  }

  return {
    ok: true,
    snapshotId: id,
    restored,
    deleted,
    reason: packed.manifest.reason || "",
    createdAt: packed.manifest.createdAt || "",
  };
}

// [EDITCORE-INTEGRAL-B4] Rollback de UN solo archivo: busca desde el
// snapshot MÁS RECIENTE hacia atrás el primero que contenga una entrada
// para `relPath` y restaura SOLO ese archivo (si no existía en ese
// snapshot, lo elimina: era creación de esa escritura). Los demás
// archivos de ese mismo snapshot NO se tocan — a diferencia de
// rollbackLastChange, que revierte el snapshot entero. La captura y la
// poda de snapshots no se tocan: esto solo LEE el manifiesto existente.
function rollbackFileChange(projectRoot, relPath) {
  const root = path.resolve(projectRoot || "");
  const rel = String(relPath || "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
  if (!root || !rel) return { ok: false, error: "rollback_last_change requiere la ruta del archivo (path)." };
  let resolved;
  try {
    resolved = safeRel(root, rel);
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
  const snapRoot = snapshotsRoot(root);
  if (!fs.existsSync(snapRoot)) return { ok: false, error: `No hay snapshots para revertir ${rel}.` };
  const dirs = fs.readdirSync(snapRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();
  for (const id of dirs) {
    const packed = readManifest(root, id);
    if (!packed?.manifest) continue;
    const entry = (packed.manifest.files || []).find((f) => String(f.path || "").replace(/\\/g, "/") === resolved.rel);
    if (!entry) continue;
    if (entry.existed && entry.backup) {
      const backupAbs = path.join(packed.dir, entry.backup);
      if (!fs.existsSync(backupAbs)) continue;
      fs.mkdirSync(path.dirname(resolved.abs), { recursive: true });
      fs.copyFileSync(backupAbs, resolved.abs);
      return { ok: true, snapshotId: id, path: resolved.rel, restored: [resolved.rel], deleted: [], reason: packed.manifest.reason || "", createdAt: packed.manifest.createdAt || "" };
    }
    if (!entry.existed) {
      // El archivo NACIÓ en esa escritura: revertirla es eliminarlo.
      let deletedFile = false;
      if (fs.existsSync(resolved.abs)) {
        try { fs.unlinkSync(resolved.abs); deletedFile = true; } catch { /* ignore */ }
      }
      return { ok: true, snapshotId: id, path: resolved.rel, restored: [], deleted: deletedFile ? [resolved.rel] : [], reason: packed.manifest.reason || "", createdAt: packed.manifest.createdAt || "" };
    }
  }
  return { ok: false, error: `No hay ningún snapshot con el estado previo de ${rel}: no se puede revertir ese archivo.` };
}

function listSnapshots(projectRoot, limit = 20) {
  const root = snapshotsRoot(projectRoot);
  if (!fs.existsSync(root)) return { ok: true, snapshots: [] };
  const dirs = fs.readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse()
    .slice(0, limit);

  const snapshots = dirs.map((id) => {
    const packed = readManifest(projectRoot, id);
    return {
      id,
      turnId: packed?.manifest?.turnId || null,
      createdAt: packed?.manifest?.createdAt || null,
      reason: packed?.manifest?.reason || "",
      files: (packed?.manifest?.files || []).map((f) => f.path),
    };
  });
  return { ok: true, snapshots, latest: getLatestSnapshotId(projectRoot) };
}

/**
 * RevertTurn: Time-Machine para revertir TODOS los archivos modificados
 * durante un turno completo (estilo "Revert Turn" de Cursor / Windsurf).
 */
function revertTurn(projectRoot, turnId = null) {
  const root = path.resolve(projectRoot || "");
  if (!root) return { ok: false, error: "Falta projectRoot" };

  const snapRoot = snapshotsRoot(root);
  if (!fs.existsSync(snapRoot)) return { ok: false, error: "No hay snapshots para revertir turno." };

  const dirs = fs.readdirSync(snapRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .reverse();

  if (!dirs.length) return { ok: false, error: "No hay snapshots disponibles." };

  let targetTurnId = turnId ? String(turnId).trim() : null;
  const snapshotsToRevert = [];

  for (const id of dirs) {
    const packed = readManifest(root, id);
    if (!packed?.manifest) continue;

    if (!targetTurnId) {
      targetTurnId = packed.manifest.turnId || id;
    }

    if (packed.manifest.turnId === targetTurnId || (!packed.manifest.turnId && id === targetTurnId)) {
      snapshotsToRevert.push(packed);
    } else if (snapshotsToRevert.length > 0) {
      break;
    }
  }

  if (!snapshotsToRevert.length) {
    const latestId = getLatestSnapshotId(root);
    if (latestId) {
      const packed = readManifest(root, latestId);
      if (packed) snapshotsToRevert.push(packed);
    }
  }

  if (!snapshotsToRevert.length) {
    return { ok: false, error: `No se encontraron checkpoints para el turno ${targetTurnId || "reciente"}.` };
  }

  const restoredSet = new Set();
  const deletedSet = new Set();

  for (const packed of snapshotsToRevert) {
    for (const file of packed.manifest.files || []) {
      const rel = String(file.path || "").replace(/\\/g, "/");
      if (!rel || rel === ".") continue;
      let resolved;
      try {
        resolved = safeRel(root, rel);
      } catch {
        continue;
      }

      if (file.existed && file.backup) {
        const backupAbs = path.join(packed.dir, file.backup);
        if (fs.existsSync(backupAbs)) {
          fs.mkdirSync(path.dirname(resolved.abs), { recursive: true });
          fs.copyFileSync(backupAbs, resolved.abs);
          restoredSet.add(rel);
        }
      } else if (!file.existed && fs.existsSync(resolved.abs)) {
        try {
          fs.unlinkSync(resolved.abs);
          deletedSet.add(rel);
        } catch { /* ignore */ }
      }
    }
  }

  const restored = Array.from(restoredSet);
  const deleted = Array.from(deletedSet);

  return {
    ok: true,
    turnId: targetTurnId,
    snapshotsReverted: snapshotsToRevert.map((s) => s.manifest.id),
    filesAffected: restored.length + deleted.length,
    restored,
    deleted,
  };
}

/**
 * Atajo: snapshot de un solo path antes de escribir con metadata opcional.
 */
function snapshotBeforeWrite(projectRoot, relPath, reason = "pre-write", metadata = {}) {
  return createSnapshot(projectRoot, [relPath], reason, metadata);
}

module.exports = {
  createSnapshot,
  snapshotBeforeWrite,
  rollbackLastChange,
  // [EDITCORE-INTEGRAL-B4] Reversión por archivo (ver arriba).
  rollbackFileChange,
  revertTurn,
  listSnapshots,
  getLatestSnapshotId,
  snapshotsRoot,
  resolveSnapshotBackupAbs,
};

/** Ruta absoluta del .bak de un snapshot (si existe). */
function resolveSnapshotBackupAbs(projectRoot, snapshotId, relPath) {
  const root = path.resolve(String(projectRoot || ""));
  const id = String(snapshotId || "").trim();
  const rel = String(relPath || "").replace(/\\/g, "/").replace(/^\.\//, "").trim();
  if (!root || !id || !rel) return "";
  const backupName = `${rel.replace(/[\\/]/g, "__")}.bak`;
  const abs = path.join(snapshotsRoot(root), id, backupName);
  try {
    return fs.existsSync(abs) ? abs : "";
  } catch {
    return "";
  }
}
