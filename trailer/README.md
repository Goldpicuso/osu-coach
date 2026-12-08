# Trailer de osu!sensei

- `osu-sensei-trailer-vertical.mp4`: 1080x1920, ~47 s, para TikTok (y Reels/Shorts).
- `osu-sensei-trailer-16x9.mp4`: 1920x1080, para Reddit (r/osugame), Discord y el README de GitHub.

Todo lo que se ve es la página de verdad funcionando (servidor local), grabada cuadro por cuadro,
con los títulos y transiciones dibujados con código. Textos en inglés.

## Volver a armarlo

Necesita Node, ffmpeg y Google Chrome instalados, y la web local andando (`npm start` en la carpeta del proyecto,
http://localhost:5173), con tus carpetas de osu! en `D:\osu!` (el replay y su mapa).

```
cd trailer
npm install
node record.mjs v      (graba las tomas en vertical → rec/v/, ~8 min)
node record.mjs h      (lo mismo en horizontal → rec/h/)
node render.mjs v      (arma el video vertical con música → osu-sensei-trailer-vertical.mp4)
node render.mjs h      (→ osu-sensei-trailer-16x9.mp4)
```

Para rehacer una sola toma: `node record.mjs v viewer`. Para revisar cuadros sueltos sin renderizar todo:
`node render.mjs v stills 1.5 12 30` (deja imágenes en `shots/`).

## Archivos

- `timeline.js`: tiempos de cada escena (todo va al compás de la música, 128 BPM) y las palabras del gancho.
- `record.mjs`: abre la página sin ventana, suelta el replay, toca los botones y saca una captura por cuadro.
  El reloj de la página está congelado y avanza 1/30 s entre capturas, así queda fluido y nítido.
  La canción del mapa no se carga (tiene dueño).
- `comp.html`: dibuja cada cuadro del trailer (fondo, títulos, la grabación dentro de la tarjeta, toques, cortes).
  Se puede mirar en el navegador con `comp.html?o=v&play=1` si lo servís desde la carpeta del proyecto.
- `render.mjs`: pasa los cuadros a ffmpeg, genera la música y junta todo.
- `music.mjs`: la música.

## Música y licencia

La música **no es de nadie más**: está sintetizada desde cero por `music.mjs` (osciladores y ruido, sin samples
ni canciones de osu!), así que no hay problema de derechos en TikTok, YouTube ni Reddit. Es parte del proyecto,
© 2026 GoldPicuso, igual que el resto.

## Replay usado

Goldpicuso – Foreground Eclipse – From Under Cover (Caught Up In A Love Song) [Linada's Extra], 6/12/2026, 95,36 %.
Elegido con el usuario.

El logo y el nombre de osu! aparecen solo como referencia al juego; el final dice
"fan-made project · not affiliated with osu! or ppy". Las portadas de los mapas son las que muestra la página.
