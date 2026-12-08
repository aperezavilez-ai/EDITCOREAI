---
name: buzzy-video-cover-designer
description: "Video Cover Designer — Convierte una foto de producto en una portada de video cinematica tipo poster, con animacion opcional. Sube tu imagen, elige estilo y proporcion: la skill analiza el producto, construye un plan de diseno guiado por el color y genera la portada completa con el producto como heroe en una escena tematica y un titular en negrita. Tras la entrega, opcionalmente anima la portada a un video corto en movimiento. Soporta cuatro estilos de portada (Cinematico, Comercial, Editorial, Tipografia audaz), cuatro proporciones, titulares en varios idiomas y la animacion de portada a video."
category: buzzy
triggers:
  - portada de video
  - video cover
  - poster de video
  - miniatura
  - thumbnail
  - cover designer
---

# Video Cover Designer

Convierte una foto de producto en una portada de video cinematica tipo poster, con animacion opcional. Sube tu imagen, elige estilo y proporcion: la skill analiza el producto, construye un plan de diseno guiado por el color y genera la portada completa con el producto como heroe en una escena tematica y un titular en negrita. Tras la entrega, opcionalmente anima la portada a un video corto en movimiento. Soporta cuatro estilos de portada (Cinematico, Comercial, Editorial, Tipografia audaz), cuatro proporciones, titulares en varios idiomas y la animacion de portada a video.

Skill del catalogo de Buzzy instalada en EditCoreAI a pedido de Luis (2026-12-04). Su metodo es el de Buzzy; su ejecucion usa SOLO las herramientas reales de EditCoreAI.

## Metodo

1. Sube la imagen y elige estilo (Cinematico, Comercial, Editorial o Tipografia audaz) y proporcion.
2. Analiza el producto y construye el plan de diseno guiado por su color.
3. Genera la portada con el producto como heroe y el titular; tras entregar, ofrece animarla a video corto.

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
