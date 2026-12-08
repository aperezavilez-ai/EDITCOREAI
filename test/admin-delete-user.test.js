// X para eliminar cuentas que nunca abrieron la app (pedido de Luis,
// 2026-12-03): la fila del panel muestra la X SOLO en cuentas que no son
// admin y que jamas abrieron la app (sin last_seen_at ni last_sign_in_at,
// la misma poblacion que el texto «Todavia no abre la app»); el borrado lo
// hace la RPC editcoreai_admin_delete_user con guardas del lado del
// servidor (nunca uno mismo, nunca un admin, nunca una cuenta que ya abrio
// la app o que tenga consumo), y la cadena completa de puentes
// (chat-home -> preload -> main -> credit-ledger -> RPC, y el espejo web)
// debe existir entera o el boton queda muerto.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const sql = read("supabase/migrations/20261004160000_editcoreai_admin_delete_user.sql");
const ledger = read("runtime/credit-ledger.js");
const home = read("chat-home.js");
const main = read("main.js");
const preload = read("preload.js");
const webBridge = read("web-portal/js/web-ide-bridge.js");
const css = read("chat-home.css");

test("DU-1 la RPC existe con todas las guardas y el borrado completo", () => {
  assert.match(sql, /create or replace function public\.editcoreai_admin_delete_user\(p_email text\)/);
  assert.match(sql, /editcoreai\.require_admin\(\)/);
  assert.match(sql, /CANNOT_DELETE_SELF/);
  assert.match(sql, /acc\.role = 'admin'[\s\S]{0,120}CANNOT_DELETE_ADMIN/);
  assert.match(sql, /acc\.last_seen_at is not null[\s\S]{0,120}USER_HAS_USED_APP/);
  assert.match(sql, /kind = 'usage'[\s\S]{0,160}USER_HAS_USAGE/);
  assert.match(sql, /delete from editcoreai\.credit_transactions where user_id = v_uid;/);
  assert.match(sql, /delete from editcoreai\.accounts where user_id = v_uid;/);
  assert.match(sql, /delete from auth\.users where id = v_uid;/);
  assert.match(sql, /grant execute on function public\.editcoreai_admin_delete_user\(text\) to authenticated;/);
});

test("DU-2 el ledger expone adminDeleteUser contra la RPC con p_email", () => {
  assert.match(ledger, /async adminDeleteUser\(\{ email \} = \{\}\)/);
  assert.match(ledger, /this\.auth\.rpc\("editcoreai_admin_delete_user", \{\s*p_email: String\(email \|\| ""\)\.trim\(\),\s*\}\)/);
});

test("DU-3 la cadena de puentes esta completa (preload, main y espejo web)", () => {
  assert.match(preload, /adminDeleteUser: \(payload\) => ipcRenderer\.invoke\("credits:admin-delete-user", payload\)/);
  assert.match(main, /creditsIpc\("credits:admin-delete-user", \(ledger, payload\) => ledger\.adminDeleteUser\(payload \|\| \{\}\)\)/);
  assert.match(webBridge, /adminDeleteUser: safe\(\(payload\) => ledger\(\)\.adminDeleteUser\(payload \|\| \{\}\)\)/);
});

test("DU-4 la X sale solo en cuentas nunca abiertas y confirma antes de borrar", () => {
  assert.match(home, /u\.role !== "admin" && !u\.last_seen_at && !u\.last_sign_in_at/);
  assert.match(home, /del\.className = "ec-btn-action ec-btn-delete";/);
  assert.match(home, /del\.textContent = "✕";/);
  assert.match(home, /confirm\(`¿Eliminar a \$\{u\.email\}\? Nunca abrió la app\./);
  assert.match(home, /window\.editcoreCredits\.adminDeleteUser\(\{ email: u\.email \}\)/);
  assert.match(home, /USER_HAS_USED_APP: "Esa cuenta ya abrió la app: no se puede eliminar\."/);
  assert.match(css, /\.ec-btn-action\.ec-btn-delete \{/);
});
