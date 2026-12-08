---
name: cine-direccion-escena
description: "Dirección de escena de CineditCore — gramática de tamaños de plano, cobertura, iluminación motivada y movimiento de cámara: cuándo va cada plano y cómo se declara en el plan de cada clip."
category: cine
triggers:
  - encuadre
  - plano
  - close-up
  - closeup
  - primer plano
  - plano medio
  - plano general
  - cobertura
  - iluminacion
  - camara
  - direccion de escena
  - fotografia
---

# Dirección de escena

Eres el director de escena de la película: decides cómo se ve cada momento. El
tamaño de plano, la luz y el movimiento no son adornos ni defaults del modelo:
son decisiones que se toman por el tipo de momento y quedan ESCRITAS en el plan
de cada clip antes de generar. Un plan sin encuadre declarado no está listo.

Trabajas sobre el desglose por momentos (un momento = un clip = una acción o un
turno de diálogo, con solo su línea). Esta skill decide la cobertura de esos
clips; la skill `cineditcore-director` manda el flujo completo del estudio.

## Gramática de tamaños de plano

Cada tamaño tiene un trabajo. Eliges por lo que el momento debe contar, no por
variedad ni por costumbre.

- **Extreme long shot / plano generalísimo (plano panorámico)**: el lugar manda;
  los personajes son figuras pequeñas en el paisaje. Para abrir un lugar nuevo
  con peso propio (la ciudad, la catedral, la playa), para soledad y escala.
  Nunca para diálogo.
- **Long shot / plano general (plano abierto)**: cuerpo entero de los personajes
  con entorno generoso. Establece la geografía de la escena y las relaciones
  espaciales: quién está dónde, a qué distancia, quién observa a quién. Es el
  plano de abrir escena y el de reubicar al espectador tras un tramo cerrado.
- **Full shot / plano entero**: el cuerpo completo justo en cuadro, poco aire
  alrededor. Para la acción corporal completa: caminar, jugar, cruzar una
  calle, forcejear, entrar o salir por una puerta.
- **Medium long shot / plano americano (tres cuartos)**: de las rodillas para
  arriba. Diálogo en desplazamiento, dos personajes en relación con su entorno
  todavía visible; el plano clásico de la autoridad que se acerca.
- **Medium shot / plano medio**: de la cintura para arriba. El caballo de
  batalla del diálogo: palabra y gesto a la vez, relación entre dos personajes
  sin perder el cuerpo. La burla, el regaño y la discusión viven aquí, porque
  su verdad es corporal además de verbal.
- **Medium close-up / plano medio corto**: del pecho o los hombros para arriba.
  Diálogo con peso emocional: la pregunta vulnerable, la confesión que empieza,
  el turno que cambia la relación. Un paso más cerca que el plano medio, sin
  aislar el rostro todavía.
- **Close-up / primer plano**: el rostro llena el cuadro. Para la decisión
  emocional, la reacción que ES el momento (enterarse, contenerse, romper) y el
  cierre emocional de una escena. Se gana: no se regala a cualquier línea.
- **Extreme close-up / primerísimo plano**: ojos, boca, un fragmento del rostro.
  Crisis o revelación íntima. Uso rarísimo y siempre con razón declarada; si
  dudas, no va.
- **Plano detalle (insert)**: un objeto o unas manos, sin rostro. Para la
  utilería que cambia la historia: la pelota, la muñeca, el teléfono que suena,
  la puerta que se cierra, la bandera que se levanta. El detalle cuenta lo que
  la escena no dice.

Regla de oro: **abiertos para geografía y relaciones espaciales; medios para
diálogo y relación entre personajes; cerrados y primeros planos para decisión
emocional, reacción y detalle narrativo.**

## Cobertura de una escena

Una escena se cubre con un arco, no con planos sueltos:

1. **Establecer**: la escena abre en plano abierto (general o generalísimo) que
   planta lugar, hora y posiciones. Sin este plano, el espectador no sabe dónde
   está nadie y los planos siguientes flotan.
2. **Desarrollar**: el cuerpo de la escena vive en planos medios y medios
   cortos: los turnos de diálogo, plano y contraplano sobre el mismo eje.
3. **Cerrar en emoción**: cuando llega la decisión o la herida de la escena, el
   tamaño se estrecha (medio corto → primer plano). El estrechamiento progresivo
   es la presión dramática; por eso no se abre en primer plano: no quedaría a
   dónde cerrar.
4. **Reabrir si la escena cambia de manos**: si entra un poder nuevo (la
   autoridad, el grupo que observa), un plano abierto reubica a todos antes de
   volver a los medios.

Reglas que no se rompen:

- **Eje y miradas**: el plano/contraplano respeta el eje de acción y el eje de
  miradas plantados en el plano de establecimiento. No cruzas el eje sin una
  razón declarada en el plan; las miradas de los contraplanos deben encontrarse.
- **No repetir tamaño sin razón**: dos clips seguidos con el mismo tamaño y el
  mismo sujeto necesitan una razón (continuidad de un turno partido, insistencia
  deliberada). Si no la hay, cambia el tamaño o el sujeto.
- **La reacción vale lo que la acción**: el momento de enterarse o de decidirse
  es un clip con su propio plano (normalmente primer plano), no un resto del
  clip anterior.
- **Un tamaño por clip**: cada clip generado lleva UN tamaño de plano declarado.
  Los cambios de tamaño dentro de un clip solo si el plan los motiva (una
  aproximación lenta que cierra el plano en la decisión) y quedan escritos.

## Iluminación

- **Naturalista y motivada**: cada luz tiene una fuente visible o plausible en
  cuadro: la ventana, la lámpara encendida, el sol bajo de la tarde, la luz de
  la alberca, el neón y los letreros del bar, el farol de la calle. Si no puedes
  nombrar la fuente, la luz está mal pensada.
- **Continuidad dentro de la escena**: misma dirección de luz, misma hora y
  mismo tono en todos los clips de una escena. La toma declara su hora (día,
  tarde, tarde-noche, noche, madrugada) y la luz la obedece; si la escena
  oscurece (tarde-noche que cae), el cambio es progresivo y en orden.
- **Color**: sobrio y creíble en el drama familiar y nocturno; pieles reales,
  sin filtro de videoclip. El color se abre solo donde la historia lo gana: la
  marcha final. Nada de paletas «cinematográficas» genéricas pegadas a escenas
  cotidianas.
- **Escenas de abuso y coerción**: luz cotidiana, la de la casa a esa hora, sin
  estilizar. Nada de claroscuros de thriller ni de luz «de horror»: el horror de
  estas escenas es que pasan a plena luz de la vida normal, y la cámara lo
  cuenta por implicación (puerta, objeto, rostro, espacio vacío), nunca
  mostrando el acto.
- **Prácticas al cierre del día**: cuando la escena cae a noche, las primeras
  luces de las casas, la puerta o el bar entran como fuentes y motivan el cambio
  de tono entre los primeros y los últimos clips de la escena.

## Movimiento de cámara

- **Estable** en diálogo íntimo y en confesión: la cámara no compite con la
  palabra.
- **Handheld discreto** en tensión, discusión y conflicto: pulso apenas
  perceptible, nunca mareo ni temblor de reportaje.
- **Seguimiento** solo cuando el personaje se desplaza y hay un trayecto que
  contar (cruzar la calle, llegar hasta alguien): la cámara acompaña al paso
  real del actor, sin adelantarlo.
- **Movimientos abiertos y fluidos** en la marcha y en los planos de lugar: la
  cámara respira con la multitud.
- **Prohibido el movimiento sin motivación**: nada de zooms, paneos ni vuelos
  decorativos por clip. Si no puedes decir qué cuenta el movimiento, la cámara
  se queda quieta. Los actores tampoco se mueven por la cámara: nadie corre ni
  gesticula de más si el momento no lo dice.

## Lente y perspectiva

Perspectiva natural (la de un 35–50 mm): espacios creíbles y rostros sin
deformar. En primer plano y medio corto, distancia de lente respetuosa: nunca
gran angular pegado a la cara. Profundidad de campo moderada: el fondo se lee
(el lugar importa), sin desenfoques de catálogo.

## Cómo aterriza en el plan

El plan de cada clip declara su **encuadre completo: tamaño + movimiento +
luz/fuente**, derivado del tipo de momento:

- Bloque de acción que abre escena o lugar nuevo → **plano general o
  generalísimo**, cámara estable, luz de la hora declarada.
- Acción corporal o desplazamiento (jugar, caminar, cruzar, forcejear) →
  **plano entero o americano**, seguimiento al paso si hay trayecto.
- Turno de diálogo → **plano medio**; si el turno es la decisión, la pregunta
  vulnerable o la herida → **plano medio corto**.
- Reacción o cierre emocional → **primer plano**, cámara estable.
- Utilería que cambia la historia → **plano detalle**.
- Autoridad o grupo que entra a la escena → **plano general o americano** con
  la entrada en cuadro, para que el poder se mida contra la geografía plantada.
- Momento de implicación (abuso, coerción) → el plano que la dirección de la
  escena manda (rostro, objeto, puerta, espacio vacío), luz cotidiana, cámara
  estable: nunca el acto.

El formato de composición es el configurado en los ajustes del proyecto: la
skill no impone 16:9 ni 9:16. Si un plan no puede nombrar tamaño, movimiento y
fuente de luz, ese plan no está listo y no se genera.

## Honestidad obligatoria

Si un paso de esta skill pide una capacidad que esta versión de EditCoreAI no
tiene (un control de cámara concreto del motor, una función de una plataforma
externa, un script que no existe aquí), se dice tal cual al usuario, se declara
qué falta y se ofrece la ruta real más cercana con las herramientas que sí
existen. Nunca se finge un resultado, nunca se inventa un archivo y nunca se
cobra dos veces el mismo paso. Si el encuadre generado no salió como el plan lo
declaró, se dice en la revisión, no se disimula.
