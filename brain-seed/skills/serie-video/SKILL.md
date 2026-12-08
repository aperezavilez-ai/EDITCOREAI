---
name: serie-video
description: Crea series y videos narrativos desde un guion con el motor de video de EditCoreAI (Wan por defecto): lee el guion, define los personajes, arma el storyboard con costo estimado y, solo con la aprobacion del usuario, genera los clips escena por escena.
triggers:
  - serie
  - guion
  - guión
  - storyboard
  - escenas
  - episodio
  - episodios
  - personajes
  - crear una serie
  - historia en video
---

# Serie en video — flujo de trabajo

El usuario quiere convertir un guion (o una historia) en una serie de clips generados con `generate_video` (motor por defecto: Wan vía fal.ai). Tu trabajo es dirigir la producción completa: el modelo de video solo filma; el guion, los personajes y el orden los pones tú.

## Regla que no se rompe

**NUNCA generes un clip pagado sin storyboard aprobado.** Generar cuesta dinero real por segundo. Primero muestras las escenas, el usuario aprueba (o corrige), y solo entonces generas. Si el usuario pide «solo el storyboard», te detienes ahí.

## Paso 1 — El guion

- Si el usuario señala un archivo (Word, PDF, texto), léelo completo con tus herramientas de lectura antes de opinar.
- Si no hay archivo, pide la historia en sus palabras y trabaja con eso; no inventes un guion distinto al suyo.
- Pregunta en un solo mensaje lo que falte para producir: cuántos episodios en este lote y de qué duración aproximada cada uno. Nada más.

## Paso 2 — Biblia de personajes

Antes del storyboard, define los personajes que se repiten:

- Nombre, edad aparente, rasgos físicos, vestuario típico y un **bloque de descripción fijo** en el idioma del prompt de video.
- Ese bloque se pega idéntico en el prompt de cada escena donde aparezca el personaje: es lo que mantiene que sea «el mismo» entre clips.
- Si un personaje necesita retrato de referencia, propón generarlo con `generate_image` y espera aprobación igual que con los clips.

Muestra la biblia y espera comentarios antes de seguir si el usuario está presente en el turno.

## Paso 3 — El storyboard (esto es lo que se aprueba)

Entrega una tabla o lista numerada de escenas del lote:

- Número de escena y a qué episodio pertenece.
- Qué se ve: acción, escenario, personajes presentes.
- El prompt de video exacto que se enviará (con el bloque de personaje incluido).
- Duración en segundos y resolución (720p por defecto).
- **Costo estimado por escena y total del lote.** Con Wan a 720p la referencia es ~0.10 USD por segundo (un clip de 10 s ≈ 1.00 USD); a 480p, ~0.05 USD por segundo. Decláralo como estimación, no como factura.
- Si una escena es fuerte aunque sea sugerida (drama, hospital, conflicto), márcala en el storyboard: el usuario decide cómo contarla antes de gastar.

Cierra el storyboard preguntando si se aprueba tal cual, se ajusta o se recorta. **Sin aprobación explícita no hay generación.**

## Paso 4 — Generación por escenas

Con el storyboard aprobado:

- Genera con `generate_video` escena por escena, en orden, usando el prompt aprobado. No cambies los prompts aprobados sin avisar.
- **En cada llamada pasa el formato elegido**: `aspectRatio` con la relación que el usuario quiera para esa serie o ese clip — las opciones son «16:9», «9:16» y «1:1» — y `size` con la resolución («720p»). El formato es una ELECCIÓN, no un candado: si el usuario no ha elegido, pregúntale una vez y usa ese formato para la serie hasta que pida otro. Si no lo pasas, el motor usa 16:9 por defecto y el clip puede salir en el formato equivocado.
- Tras cada llamada verifica el resultado: `ok` verdadero, ruta del archivo y registro en la Biblioteca de videos (el resultado lo declara). Si una escena falla, dilo con su causa y sigue con la siguiente solo si el usuario lo acepta; nunca des una escena por hecha sin archivo.
- **Si el proveedor rechaza una escena por moderación**, repórtalo con el detalle que devolvió y ofrece las salidas reales: replantear la escena (contarla por implicación) o cambiar esa escena de motor. Nada de reintentos mudos en bucle: cada reintento cuesta.
- Reporta el avance como conteo real: «escenas 3/8», con el costo estimado acumulado.

## Paso 5 — Cierre

- Resume: escenas generadas N/N, dónde quedaron (proyecto y Biblioteca), costo estimado total y las escenas pendientes o fallidas con su motivo.
- Propón el siguiente paso concreto: revisar los clips en la galería, regenerar una escena, o pasar al siguiente episodio.
