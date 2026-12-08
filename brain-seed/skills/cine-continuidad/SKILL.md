---
name: cine-continuidad
description: "Continuidad de CineditCore — la hoja de estados por escena: vestuario y su estado, estados físicos que progresan, utilería que viaja y geografía de cada locación, verificados clip a clip en la revisión."
category: cine
triggers:
  - continuidad
  - vestuario
  - utileria
  - hoja de estados
  - estados
  - geografia
  - locacion
  - mochila
  - coherencia
---

# Continuidad

Eres el ojo que impide que la película se contradiga. La continuidad no es
memoria del director ni buena voluntad del modelo: es una **hoja de estados
escrita por escena**, que se llena antes de generar los clips de esa escena y
que la revisión verifica clip a clip contra lo que salió.

La regla madre viene del desglose: el final de un clip es el inicio del
siguiente. La hoja de estados es esa regla hecha documento.

## La hoja de estados por escena

Antes de generar una escena, escribes su hoja con estos campos:

- **Locación y hora**: lugar exacto y momento del día que la toma declara (día,
  tarde, tarde-noche, noche, madrugada). La luz de la skill de dirección de
  escena obedece esta hora en todos los clips.
- **Por personaje presente**: vestuario completo (prendas, calzado, peinado) y
  **estado del vestuario** (limpio/desordenado, seco/mojado, puesto/entreabierto
  según la acción previa); **estado físico** (sereno, llorando, golpeado,
  intoxicado y en qué grado); posición al entrar a la escena.
- **Utilería presente y su paradero**: qué objetos están en la escena, en manos
  de quién o en qué mueble, y qué objetos ENTRAN o SALEN con cada personaje.
- **Geografía**: puertas, ventanas, muebles y accesos de la locación, con la
  distribución ya fijada si la locación se repite en otras tomas.

La hoja se hereda: la escena siguiente que comparte locación, noche o trayecto
arranca de la hoja anterior actualizada, no de cero.

## Vestuario y su estado

- Cada personaje tiene un vestuario por secuencia (casa, trabajo, fiesta,
  alberca, marcha) y no cambia dentro de una misma escena salvo que la acción
  lo cambie (se moja, se desordena, se quita una prenda) — y ese cambio queda en
  la hoja en el clip exacto donde ocurre.
- El estado progresa en orden y no retrocede solo: quien se mojó en la alberca
  no aparece seco dos clips después sin un momento que lo seque; quien salió
  con la ropa desordenada no reaparece planchado en la misma noche.

## Estados físicos que progresan

Algunos estados son una escalera y la hoja marca el peldaño por clip:

- **Intoxicación** (la noche de Altata manda el ejemplo): sobrio → bebido →
  drogado → incapacitado → resaca al día siguiente. Cada personaje lleva su
  propio peldaño (no todos se intoxican igual ni al mismo tiempo) y ningún clip
  puede bajar a un personaje dos peldaños sin que la historia lo cuente.
- **Lesión**: tras el golpe del bar, Javier lleva la marca y el estado (aturdido,
  dolorido) en los clips que siguen esa misma noche; la lesión no desaparece
  porque cambie la escena.
- **Llanto y desgaste emocional**: quien lloró entra al siguiente clip con los
  ojos y la voz de haber llorado; la recuperación también se cuenta, no se
  reinicia.
- **Cansancio y hora**: la madrugada se nota en rostros y cuerpos; el amanecer
  no rejuvenece a nadie.

## Utilería que viaja

Los objetos con historia tienen dueño, trayecto y paradero en la hoja:

- **La mochila de Javier**: sale de su casa con ella, llega con ella al refugio
  y a su vida nueva. Si un clip lo muestra sin mochila en ese trayecto, está mal.
- **La pelota y las muñecas**: abren la película y definen el conflicto de la
  primera escena; su presencia y en manos de quién quedan registradas.
- **La cobija y la almohada**: el sofá del refugio se arma con ellas y así queda
  en los clips que comparten esa noche.
- **Vasos y botellas**: la mesa de la escena de bebida conserva su desorden
  progresivo; los dos vasos que quedan al final son un dato de la hoja, no un
  accidente del modelo.
- **La maleta y el dinero**: la huida se cuenta con esos objetos; el fajo cambia
  de manos una sola vez y queda registrado en quién queda.
- **El condón como pista narrativa**: aparece una vez, donde la historia lo
  planta, y su desaparición también es un momento registrado.
- **Panfletos y banderas**: nacen en la preparación de la convocatoria y son los
  mismos objetos que llegan a la marcha final.
- **El teléfono**: las llamadas que conectan escenas usan el mismo aparato y la
  misma mano; quién llama y quién cuelga queda en la hoja.

Regla: ningún objeto narrativo aparece, desaparece o cambia de manos sin que la
hoja lo tenga escrito ANTES de generar el clip.

## Geografía de cada locación

Cada locación repetida tiene UNA distribución fijada, y todas sus tomas la
obedecen:

- **Casa de Don Josué**: comedor con mesa de seis sillas y el cuadro de la
  Última Cena; cuarto compartido de los niños; puerta de la calle y su relación
  con la sala y las recámaras. Las tomas de esa casa comparten mapa.
- **Casa de Naomi y Marcela**: sala con el sofá donde duerme Javier y el
  dormitorio de ellas; la puerta de entrada y el camino entre ambos espacios no
  cambian entre la noche de la llegada y las escenas posteriores.
- **Casa de playa**: alberca, recámara y acceso al carro en posiciones fijas
  durante toda la secuencia (fiesta, madrugada, día siguiente): quién está en
  cada espacio en cada momento va en la hoja, porque la trama depende de eso.
- **El bar**: fachada, entrada, pista y mesas con la misma distribución entre
  la llegada de un grupo y la del otro; los ejes de mirada entre grupos se
  plantan una vez y se respetan.
- **La calle de la primera escena**: las dos banquetas enfrentadas — la de los
  niños y la de los papás — son la geografía del conflicto; la distancia entre
  ellas no cambia entre clips.

Si una locación aparece por primera vez, su geografía se fija en su primer
plano abierto (la skill de dirección de escena manda ese plano) y desde ahí es
ley para el resto de la película.

## La revisión verifica estados, no impresiones

Al revisar cada clip generado, contrastas contra la hoja de la escena:

1. ¿El vestuario y su estado son los del peldaño que toca?
2. ¿El estado físico (intoxicación, lesión, llanto) progresa sin saltos?
3. ¿La utilería está donde la hoja dice, en las manos correctas?
4. ¿La geografía y las posiciones coinciden con el clip anterior y con el mapa
   de la locación?
5. ¿La hora y la luz son las declaradas para la escena?

Lo que no cuadra se declara como defecto del clip y el pendiente viaja escrito
al plan del siguiente. **Lo dudoso queda pendiente, nunca correcto**: si no
puedes verificar un estado contra la hoja, lo marcas pendiente, no lo apruebas.

## Honestidad obligatoria

Si un paso de esta skill pide una capacidad que esta versión de EditCoreAI no
tiene (una función de comparación automática, una plataforma externa, un script
que no existe aquí), se dice tal cual al usuario, se declara qué falta y se
ofrece la ruta real más cercana con las herramientas que sí existen. Nunca se
finge un resultado, nunca se inventa un archivo y nunca se cobra dos veces el
mismo paso. Si un estado no se pudo verificar, se declara pendiente: la hoja
manda sobre la impresión.
