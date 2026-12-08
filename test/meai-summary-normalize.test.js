"use strict";

// Contrato REAL del resumen de ME AI en producción (sondas del 2026-12-03): los periodos
// vienen anidados en `periods` (today / this_month / all_time), la última foto como
// `latest_snapshot` y sin llave `week`. El panel lee today/week/month/latest en el nivel
// superior: normalizeMeaiSummary aplana el objeto sin tocar el resto.

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeMeaiSummary } = require("../runtime/credit-ledger");

const periodo = (panel) => ({ meai_panel: panel, meai_real: panel * 0.1408, users_panel: 0, users_charged: 0, requests: 0 });

test("NS-1: aplana periods.today y periods.this_month a today/month", () => {
  const s = normalizeMeaiSummary({
    panel_usd_rate: 0.1408,
    periods: { today: periodo(7.7958), this_month: periodo(34.181), all_time: periodo(100) },
  });
  assert.equal(s.today.meai_panel, 7.7958);
  assert.equal(s.month.meai_panel, 34.181);
  assert.equal(s.all_time.meai_panel, 100);
});

test("NS-2: latest_snapshot se traduce a latest con los nombres del panel", () => {
  const s = normalizeMeaiSummary({
    latest_snapshot: { at: "2026-12-03T20:42:53Z", panel_limit: 31000, panel_used: 4989.76, panel_remaining: 26010.24 },
  });
  assert.deepEqual(s.latest, {
    taken_at: "2026-12-03T20:42:53Z",
    limit_panel: 31000,
    used_panel: 4989.76,
    remaining_panel: 26010.24,
  });
});

test("NS-3: si el resumen ya trae las llaves del repo, no se pisa nada", () => {
  const hoy = periodo(1);
  const s = normalizeMeaiSummary({ today: hoy, month: periodo(2), latest: { taken_at: "x" }, periods: { today: periodo(9), this_month: periodo(9) } });
  assert.equal(s.today, hoy);
  assert.equal(s.month.meai_panel, 2);
  assert.equal(s.latest.taken_at, "x");
});

test("NS-5: deriva gasto diario y días de saldo desde la semana y la última foto", () => {
  const s = normalizeMeaiSummary({
    week: periodo(70),
    latest_snapshot: { at: "2026-12-03T20:42:53Z", panel_limit: 31000, panel_used: 5000, panel_remaining: 26000 },
  });
  assert.equal(s.daily_panel, 10);
  assert.equal(s.days_left, 2600);
});

test("NS-6: no pisa daily_panel/days_left si la base ya los entrega", () => {
  const s = normalizeMeaiSummary({ week: periodo(70), daily_panel: 3, days_left: 9, latest: { remaining_panel: 100 } });
  assert.equal(s.daily_panel, 3);
  assert.equal(s.days_left, 9);
});

test("NS-4: objetos raros no rompen (null, sin periods, periods parcial)", () => {
  assert.equal(normalizeMeaiSummary(null), null);
  assert.deepEqual(normalizeMeaiSummary({ panel_usd_rate: 0.1 }), { panel_usd_rate: 0.1 });
  const s = normalizeMeaiSummary({ periods: { this_month: periodo(3) } });
  assert.equal(s.month.meai_panel, 3);
  assert.equal(s.today, undefined);
});
