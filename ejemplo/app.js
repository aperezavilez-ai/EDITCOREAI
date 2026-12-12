"use strict";

// Pequeños comportamientos de la landing de ejemplo.
// Sin dependencias: solo JavaScript del navegador.

document.getElementById("anio").textContent = String(new Date().getFullYear());

document.getElementById("botonPedido").addEventListener("click", () => {
  document.getElementById("mensajePedido").textContent =
    "Pedido de ejemplo anotado. En la panadería real aquí iría tu confirmación.";
});
