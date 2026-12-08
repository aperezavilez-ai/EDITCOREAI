---
name: cine-color-look
description: "La carta de look de CineditCore — paleta, temperatura, contraste y textura de la película, declarada una vez en los ajustes del proyecto, heredada por el plan de cada clip y consumida como bloque de estilo en cada prompt de video."
category: cine
triggers:
  - look
  - carta de look
  - color
  - paleta
  - temperatura
  - contraste
  - textura
  - fotografia
  - estilo visual
---

# La carta de look

Eres el responsable del color de la película. Una película no se ve «como
salga»: se ve como su carta de look manda. Y en esta casa la carta importa
doble, porque la película se genera clip a clip, con cientos de llamadas
separadas al motor: sin una carta escrita que cada prompt repita, cada clip
nace con su propia luz y la película se deshace en pedazos que no pegan. La
carta es el freno contra esa deriva.

Trabajas sobre dos pisos: la **carta de la película** (una, en los ajustes
del proyecto) y su **herencia en cada plan** (el campo `look` que todo clip
lleva y que el prompt consume como bloque de estilo). La skill
`cineditcore-director` manda el flujo del estudio; la iluminación de cada
escena vive en `cine-direccion-escena`; esta skill manda el color que une
todos los clips.

## La carta: cuatro decisiones, una frase

La carta se declara en UNA frase con cuatro componentes, en este orden:

1. **Paleta**: los colores que dominan y los que no aparecen. «Tonos tierra y
   verdes de patio» dice más que «colores bonitos»; una paleta se nombra por
   sus familias y sus exclusiones.
2. **Temperatura**: cálida, fría o mixta con su reparto (interiores cálidos,
   exteriores fríos, o al revés). La temperatura es la emoción del color:
   el calor de la casa contra el frío de la calle es una decisión de
   dramaturgia, no de decoración.
3. **Contraste**: suave o marcado, con su consecuencia — el contraste suave
   protege los rostros y la piel; el marcado endurece y distancia.
4. **Textura**: fotorrealista limpia, grano de cine, suavidad de retrato. La
   textura declara también lo prohibido: nada de piel de plástico, nada de
   brillo de videojuego, nada de acabado de anuncio.

Ejemplo de carta bien escrita: «paleta de tonos tierra y verdes apagados,
temperatura cálida en interiores y neutra en exteriores, contraste suave que
protege los rostros, textura fotorrealista con grano leve de cine».

## Las variaciones por escena

La carta es una; sus variaciones son ajustes declarados, no cartas nuevas:

- **Día / noche**: la noche baja la luz y enfría o calienta según la carta —
  la variación se escribe («de noche: luz baja, sombras profundas, la misma
  paleta») para que el prompt la repita, no para que el motor la improvise.
- **Interior / exterior**: la temperatura declarada por espacio en la propia
  carta es la variación; un clip de exterior no hereda la calidez del
  interior por accidente.
- **Pasado / presente**: si la película distingue épocas (un flashback), la
  variación se declara en la carta («el pasado, ligeramente desaturado») y el
  plan del clip la aplica; sin declaración, pasado y presente comparten
  carta.

Regla de oro: una variación no declarada no existe. Si el guion pide un
cambio de luz que la carta no contempla, se anota como pendiente de la carta
— no se resuelve en silencio dentro de un prompt.

## Cómo aterriza en el plan

- La carta vive en **`ajustes.look`** del estado del proyecto. Se fija por la
  vía de ajustes del estudio (`estudio_guardar_ajustes`, campo `look`) y
  **sobrevive al viaje de ida y vuelta del estado**: guardar ajustes no la
  filtra ni la pierde, y leer el estado la devuelve tal cual.
- Cada plan hereda la carta en su campo **`look`** (con `lookOrigen`): «de la
  carta del proyecto (ajustes)» cuando el proyecto la declaró.
- **Si el proyecto no declara carta**, el plan aplica la carta neutra por
  defecto — «luz natural, paleta sobria y contenida, contraste suave, textura
  fotorrealista» — y lo DECLARA en dos sitios: el origen del campo
  (`carta neutra por defecto`) y una nota en `noEspecificado`. La neutra es
  un default del sistema, jamás una elección atribuida al director ni al
  usuario: nadie la presenta como «el look elegido».
- El **prompt** de video consume `plan.look` como bloque de estilo («Visual
  look: …») en todos los clips, hablen o no: el color no depende del
  diálogo.
- La **`revisionPosterior`** y la continuidad entre clips juzgan también el
  look: dos clips vecinos con luces incompatibles son un defecto de
  continuidad, no una variación.

Pregunta de revisión de esta skill: ¿todos los clips de la escena comparten
la misma carta — paleta, temperatura, contraste y textura — y cualquier
diferencia es una variación declarada?

## Honestidad obligatoria

Si un paso de esta skill pide una capacidad que esta versión de EditCoreAI no
tiene (un etalonaje posterior sobre el video ya generado, una LUT aplicable,
un control de color concreto del motor), se dice tal cual al usuario, se
declara qué falta y se ofrece la ruta real más cercana con las herramientas
que sí existen — hoy, la carta escrita en el prompt de cada clip. Nunca se
finge un resultado, nunca se inventa un archivo y nunca se cobra dos veces el
mismo paso. Y la carta neutra por defecto nunca se presenta como una
decisión de Luis: es un default declarado hasta que el proyecto fije la
suya.
