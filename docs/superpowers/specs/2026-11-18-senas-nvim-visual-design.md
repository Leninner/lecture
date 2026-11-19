# Señas LSEC × nvim: mapa fiel, motor robusto y modo visual

Fecha: 2026-11-18 · Estado: borrador para aprobar

## Por qué

Quien lee quiere aprender a la vez la Lengua de Señas Ecuatoriana (LSEC) y nvim. Cada acción del lector se hace deletreando con el alfabeto manual de LSEC la tecla de nvim que hace lo mismo. Hoy hay 5 letras (J K F B M) con un clasificador sencillo. Ahora se quiere seleccionar texto como en nvim (modo visual), y eso obliga a dos cosas: rehacer el mapa para que cada letra signifique siempre lo mismo que en nvim, y un reconocimiento bastante más sólido, porque habrá letras muy parecidas (U, V, K).

## Objetivos

- Mapa fiel a nvim: cada letra significa lo mismo que su tecla en nvim, en cualquier modo.
- Modo visual: entrar, extender por palabras y renglones, resaltar y salir, o cancelar.
- Reconocimiento fiable con 8 letras más el reposo, incluida la J con su movimiento.
- Diagnóstico: saber qué letras se confunden y regrabar solo esas.

## No objetivos

- Atajos de teclado nvim en el lector (j/k/w/b con el teclado). Queda para después.
- Más letras (G, gg, números con contador). Para después.
- Una red neuronal (camino B). Solo si el diagnóstico demuestra que hace falta.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que se dispare una acción que no se pidió. Ante la duda, no se hace nada.
- Enseñar una seña o un atajo que no existe en LSEC o en nvim.
- Mandar fuera del dispositivo imágenes o datos de la mano.

## Mapa de letras

| Seña LSEC | nvim | Modo normal | Modo visual | Disparo |
|---|---|---|---|---|
| J (con movimiento) | `j` | bajar ~3 renglones | extender un renglón abajo | repite si se mantiene |
| K | `k` | subir ~3 renglones | extender un renglón arriba | repite |
| D | `Ctrl-d` | media pantalla abajo | (igual, mueve la vista) | una vez |
| U | `Ctrl-u` | media pantalla arriba | (igual) | una vez |
| W | `w` | — (nada) | extender una palabra adelante | repite |
| B | `b` | — (nada) | extender una palabra atrás | repite |
| V | `v` | entrar al modo visual | cancelar y salir | una vez |
| M | (marcar) | resaltar el renglón | resaltar la selección y salir | mantener ½ s |

Notas:
- F sale. Pasar hoja en los modos que encajan la página: D/U pasan una hoja entera (no hay media hoja).
- En modo normal W/B no hacen nada; en nvim moverían el cursor, y aquí no hay cursor fuera del modo visual. Decisión mía: no inventar un cursor en modo normal.
- `m` en nvim es «poner marca», no resaltar. Se mantiene porque ya está aprendida y no hay tecla nvim mejor para «resaltar»; la ayuda lo dice («m · marcar»).

## Modo visual

- **Entrar (V):** el ancla y la cabeza se colocan en la primera palabra del renglón que se lee: bajo el ratón si está sobre el papel; si no, la línea de lectura (1/3 de la vista, el mismo criterio que hoy usa M).
- **Extender:** W/B mueven la cabeza una palabra (con `wordAt` sobre el texto de la capa de texto, saltando de un trozo de renglón al siguiente y de página en página). J/K la mueven al renglón de abajo o de arriba, en la columna más cercana (con `rowsOf` y la lógica de columnas de `lineMark.ts`). El ancla no se mueve. La selección es el rango entre ancla y cabeza (`spanOf`), pintado como selección nativa.
- **Seguir la vista:** si la cabeza sale de la pantalla, el scroll la acompaña.
- **Resaltar (M):** abre el borrador con el rango (`readRange` → `openDraft`), aplica el último color y sale del modo visual.
- **Cancelar (V otra vez):** borra la selección y sale. Escape en el teclado también.
- **Indicador:** muestra `-- VISUAL --` como nvim, y la chuleta de la derecha cambia las acciones de W/B/J/K a su versión visual.
- Si no hay texto en ese punto (PDF escaneado), V no entra y avisa «No hay texto aquí».

## Motor de reconocimiento (camino A: vecinos más cercanos mejorado)

Elegido por quien lee frente a B (red neuronal en el navegador): se entrena al instante, sin dependencias, fácil de depurar; B queda como cambio de una sola pieza si el diagnóstico lo pide.

1. **Mano en 3D.** El tracker pasa también `worldLandmarks` (metros, centrados en la mano). Se exponen junto a los puntos 2D.
2. **Medidas** (vector de rasgos, cada grupo normalizado y con peso):
   - Forma 3D: los 20 puntos relativos a la muñeca, escalados por el tamaño de la mano, en un marco propio de la mano (eje muñeca→corazón, normal de la palma). Resiste giros pequeños.
   - Ángulos de flexión de cada articulación (15 ángulos): estirado/doblado sin depender de la escala.
   - Separaciones entre puntas consecutivas y del pulgar a cada punta, en tamaños de mano (lo que separa U de V).
   - Orientación de la palma respecto a la cámara (normal de la palma): separa letras iguales de forma pero giradas (G/H en el futuro).
3. **Movimiento (solo J):** trayectoria de la punta del meñique en los últimos ~600 ms, remuestreada a 8 puntos y normalizada. Para las demás letras se espera «quieta»; si la mano se mueve rápido, no se dispara ninguna letra quieta.
4. **Clasificador:** k vecinos con distancia ponderada por grupo. Devuelve la letra, la distancia y el **margen** (relación entre la mejor y la segunda letra). Rechaza si la distancia supera el radio aprendido o si el margen es pequeño.
5. **Votación en el tiempo:** ventana de ~5 fotogramas; la letra estable es la que gana la mayoría con margen. Sustituye el «N fotogramas seguidos» actual.
6. **Datos:** en la bienvenida, dos tomas por letra (cerca y lejos), ~25 ejemplos cada una. Aumentación al cargar: escalas ±10 %, giros ±8° en el plano, ruido pequeño (×4 ejemplos, solo en memoria).
7. **Datos guardados:** los ejemplos actuales (formato de 40 números) dejan de valer. Al detectar el formato viejo, se pide regrabar (la bienvenida se abre con un aviso de una línea).

## Diagnóstico

- En la práctica de la bienvenida se registra qué se reconoció cada vez que se pedía una letra.
- Al terminar se muestra una pequeña matriz «pediste → vi» solo con las confusiones, y un botón «Regrabar» por letra confundida.
- En Ajustes, «Probar las señas» abre directamente la práctica.

## Interfaz

- La bienvenida pasa a 8 letras + Nada. La cuadrícula de grabación usa 3 columnas × 3 filas.
- La chuleta (bajo Anotaciones, solo con señas activas) muestra 8 filas y en modo visual cambia los textos.
- El indicador muestra `-- VISUAL --` mientras dura.
- Ilustraciones nuevas recortadas del glosario oficial: D, U, W, V (además de J, K, B, M). F se quita.

## Restricciones

- Todo local; sin dependencias nuevas.
- Batería: los rasgos se calculan solo con mano a la vista; el tracker mantiene su ritmo adaptativo.
- Una mano (la que se grabó).

## Lo que queda al constructor

- Pesos exactos de cada grupo de rasgos, k, radio y margen: se ajustan con pruebas unitarias sobre manos sintéticas y luego con la mano real.
- Cómo saltar de palabra entre trozos de renglón y entre páginas en W/B: reutilizar `linesOf`/`rowsOf`; definir el orden de lectura igual que `rowRangeAt`.
- Pruebas: unitarias de rasgos, clasificador (margen, rechazo, movimiento de J), votación y del autómata del modo visual (puro, sin DOM); una e2e que entre y salga del modo visual con eventos simulados del motor.

## Caminos considerados

- **A. Vecinos más cercanos mejorado (elegido):** instantáneo, sin dependencias, depurable; menos fino en fronteras muy pegadas.
- **B. Red pequeña entrenada en el navegador:** mejores fronteras entre U/V/K; más lenta de entrenar, opaca y con riesgo de memorizar pocos ejemplos. Queda como plan B detrás del diagnóstico.
- **Modelo preentrenado:** descartado; existen sobre todo para ASL, no LSEC.
