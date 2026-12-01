"use strict";
// ============================================================
// HERRAMIENTA LAST30DAYS — investigar_ultimos_30_dias
// [HERRAMIENTA LAST30DAYS — 2026-12-01] La investigación de los
// últimos 30 días vivía como procedimiento voluntario de la skill:
// el agente debía cargar la skill, componer un comando de shell y
// correr el motor Python. En vivo eso falló 3 de 4 veces (el modelo
// respondía de memoria sin ejecutar nada). Ahora la ejecución es
// CÓDIGO: esta herramienta corre el motor vendorizado de la skill
// (brain-seed/skills/last30days/scripts/last30days.py) y devuelve
// el expediente de evidencia; el modelo solo sintetiza desde él.
// ============================================================
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const APP_ROOT = path.join(__dirname, "..");
const MOTOR = path.join(APP_ROOT, "brain-seed", "skills", "last30days", "scripts", "last30days.py");
const TIMEOUT_CORRIDA_MS = 300_000;
const TIMEOUT_PREFLIGHT_MS = 30_000;
const TOPE_EXPEDIENTE = 120_000;

function correr(comando, args, opciones = {}) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let hijo;
    try {
      hijo = spawn(comando, args, {
        cwd: opciones.cwd || APP_ROOT,
        windowsHide: true,
        env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      });
    } catch (error) {
      resolve({ status: -1, stdout, stderr: String(error && error.message || error) });
      return;
    }
    const temporizador = setTimeout(() => {
      try { hijo.kill(); } catch { /* ya termino */ }
    }, opciones.timeoutMs || TIMEOUT_CORRIDA_MS);
    hijo.stdout.on("data", (d) => { if (stdout.length < TOPE_EXPEDIENTE * 2) stdout += d.toString("utf8"); });
    hijo.stderr.on("data", (d) => { if (stderr.length < 8000) stderr += d.toString("utf8"); });
    hijo.on("error", (error) => {
      clearTimeout(temporizador);
      resolve({ status: -1, stdout, stderr: stderr || String(error && error.message || error) });
    });
    hijo.on("close", (status) => {
      clearTimeout(temporizador);
      resolve({ status: typeof status === "number" ? status : -1, stdout, stderr });
    });
  });
}

async function resolverPython() {
  for (const candidato of ["python", "python3", "py"]) {
    const r = await correr(candidato, [MOTOR, "--preflight"], { timeoutMs: TIMEOUT_PREFLIGHT_MS });
    if (r.status === 0 && /Ready to research/i.test(r.stdout || "")) return candidato;
  }
  return "";
}

async function investigarUltimos30Dias(input = {}) {
  const tema = String(input.tema || input.topic || input.query || "").trim();
  if (!tema) {
    return { ok: false, error: "Falta el tema a investigar (input.tema)." };
  }
  if (!fs.existsSync(MOTOR)) {
    return { ok: false, error: "El motor de la skill last30days no esta instalado en brain-seed." };
  }
  const python = await resolverPython();
  if (!python) {
    return {
      ok: false,
      error: "Python 3.12+ no disponible en esta maquina: la investigacion no puede correr. Declaralo al usuario; no simules la investigacion.",
    };
  }
  const r = await correr(python, [MOTOR, tema, "--quick", "--emit", "md", "--no-browser-cookies"], {
    timeoutMs: TIMEOUT_CORRIDA_MS,
  });
  const expediente = String(r.stdout || "").trim();
  if (r.status !== 0 || !expediente) {
    return {
      ok: false,
      error: `El motor last30days no entrego expediente (salida ${r.status}). ${(r.stderr || "").slice(0, 400)}`.trim(),
    };
  }
  return {
    ok: true,
    tema,
    instruccion: "Sintetiza el informe SOLO desde este expediente: cita sus numeros de engagement y declara las fuentes activas y los limites que el propio expediente trae. Nada de conocimiento de memoria.",
    expediente: expediente.slice(0, TOPE_EXPEDIENTE),
  };
}

module.exports = { investigarUltimos30Dias, resolverPython, MOTOR };
