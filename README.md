# Sudoku (app web instalable)

Sudoku tranquilo para tablet, pensado para una persona mayor: letra grande,
alto contraste, pistas explicadas y la partida se guarda sola. Es la versión
web de la app de Android 0.2.1, con todas sus funciones y "Mis logros".

- Funciona sin internet una vez abierta la primera vez (service worker).
- Se instala en la pantalla de inicio desde Chrome ("Instalar app" o el botón
  "Poner el sudoku en la pantalla de inicio").
- Se actualiza sola: al publicar una versión nueva, la tablet la baja en
  segundo plano y la usa la próxima vez que se abre o se vuelve al inicio.
- Guarda partida, ajustes y logros en el dispositivo (localStorage).

## Archivos

- `index.html`, `styles.css`: pantallas y estilo.
- `js/sudoku.js`: generador, resolutor lógico (dificultad por técnicas) y pistas.
- `js/game.js`: estado de la partida y acciones (sin pantalla).
- `js/app.js`: dibuja las pantallas y conecta los botones.
- `js/feedback.js`: sonido suave y vibración.
- `sw.js`, `manifest.webmanifest`, `icons/`: lo que la hace instalable y offline.

No necesita compilar nada: se publica la carpeta tal cual en cualquier hosting
estático (GitHub Pages, Cloudflare Pages, etc.). Tiene que servirse por HTTPS.

## Publicar una versión nueva

1. Cambiar el número en `js/version.js` y en `sw.js` (los tests controlan que coincidan).
2. Si se agrega un archivo, sumarlo a la lista `FILES` de `sw.js`.
3. Subir la carpeta.

## Tests

    npm test                      # lógica del juego y archivos de publicación
    python3 -m http.server 8123 &
    node test/e2e/pantalla.mjs http://localhost:8123/ capturas   # Chrome real (playwright-core)
