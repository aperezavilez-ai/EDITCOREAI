---
name: buzzy-explainer
description: "Explainer — Pipeline de video corto/Reels que empieza fijando dos decisiones: que tipo de video y si lleva presentador en pantalla. Sin presentador: guion mas referencia de estilo se vuelven clips y se unen. Con presentador: se escribe el guion, se fija la identidad del presentador y se generan los clips segmento a segmento, cortando a media frase entre el presentador y lo que nombra."
category: buzzy
triggers:
  - explainer
  - video explicativo
  - explicar
  - presentador
  - reels explicativo
  - tutorial corto
---

# Explainer

Pipeline de video corto/Reels que empieza fijando dos decisiones: que tipo de video y si lleva presentador en pantalla. Sin presentador: guion mas referencia de estilo se vuelven clips y se unen. Con presentador: se escribe el guion, se fija la identidad del presentador y se generan los clips segmento a segmento, cortando a media frase entre el presentador y lo que nombra.

Skill del catalogo de Buzzy instalada en EditCoreAI a pedido de Luis (2026-12-04). Su metodo es el de Buzzy; su ejecucion usa SOLO las herramientas reales de EditCoreAI.

## Metodo

1. Fija las dos decisiones: tipo de video y presentador si o no, y las declara antes de producir.
2. Sin presentador: guion y referencia de estilo se convierten en clips y se unen.
3. Con presentador: fija su identidad con referencia, genera segmento a segmento cortando a media frase entre el presentador y lo nombrado, y une.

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
