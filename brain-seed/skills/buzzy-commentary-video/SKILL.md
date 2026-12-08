---
name: buzzy-commentary-video
description: "Commentary Video — Pipeline de video de comentario que empieza fijando el tipo (cine, deportes o juego) y la fuente del metraje (archivo local o busqueda por nombre). El trabajo determinista (deteccion de escenas, keyframes, ASR, TTS, mezcla y subtitulos) lo hacen los scripts; el agente observa los keyframes y escribe la narracion. Al narrar recomienda voces por modelo e idioma. Termina en un video publicable con el audio original retirado, musica nueva, narracion y subtitulos quemados."
category: buzzy
triggers:
  - comentario
  - commentary
  - reaccion
  - narracion
  - video ensayo
  - critica de cine
  - resumen deportivo
---

# Commentary Video

Pipeline de video de comentario que empieza fijando el tipo (cine, deportes o juego) y la fuente del metraje (archivo local o busqueda por nombre). El trabajo determinista (deteccion de escenas, keyframes, ASR, TTS, mezcla y subtitulos) lo hacen los scripts; el agente observa los keyframes y escribe la narracion. Al narrar recomienda voces por modelo e idioma. Termina en un video publicable con el audio original retirado, musica nueva, narracion y subtitulos quemados.

Skill del catalogo de Buzzy instalada en EditCoreAI a pedido de Luis (2026-12-04). Su metodo es el de Buzzy; su ejecucion usa SOLO las herramientas reales de EditCoreAI.

## Metodo

1. Fija el tipo de comentario y la fuente del metraje, y lo declara.
2. Deteccion de escenas y keyframes del metraje; el agente escribe la narracion desde los keyframes.
3. Recomienda voz por modelo e idioma, genera la narracion y mezcla: audio original fuera, musica nueva, subtitulos quemados.

## Disciplina de ejecucion (la de Buzzy, la de esta casa)

- El plan va ANTES de generar y queda a la vista del usuario (en el area de trabajo o en el tablero del proyecto): que se hara, con que referencias y cuanto cuesta.
- Las referencias del usuario (fotos de personajes, de producto, de locaciones) son PRIORITARIAS: no se reinventan, se usan.
- Nada se gasta sin autorizacion en modo Ask; en modo Auto se genera sin preguntar, pero el plan igual queda escrito.
- Cada resultado se revisa con dientes: se declara lo que salio mal (continuidad, parecido, sonido, dialogo) y el pendiente viaja escrito al paso siguiente. Nada se da por aprobado sin decirlo.
- El entregable final es descargable y se nombra el siguiente paso.

## Herramientas reales con las que se ejecuta

- Imagenes: la generacion de imagenes de la app (con las referencias del usuario como entrada cuando la skill las pide).
- Video: los motores conectados en el proyecto (Buzzy por su herramienta determinista, Seedance, fal u otro motor disponible), siempre desde el fotograma o la referencia aprobada.
- Cine y series: el flujo del estudio de CineditCore (guion, biblia, locaciones, storyboard, planes, fotogramas, videos, montaje) con la skill cineditcore-director.
- Montaje y acabados: las herramientas de montaje y ffmpeg disponibles en la app.

## Honestidad obligatoria

Si un paso de esta skill pide una capacidad que esta version de EditCoreAI no tiene (un modelo concreto, una funcion de una plataforma externa, un script que no existe aqui), se dice tal cual al usuario, se declara que falta y se ofrece la ruta real mas cercana con las herramientas que si existen. Nunca se finge un resultado, nunca se inventa un archivo y nunca se cobra dos veces el mismo paso.
