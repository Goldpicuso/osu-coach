# osu!coach

Creado por **GoldPicuso** ([perfil de osu!](https://osu.ppy.sh/users/GoldPicuso)). © 2026 GoldPicuso. Todos los derechos reservados.

Analiza replays de osu!standard (`.osr`), detecta en qué tipo de patrones fallás y (próximamente) recomienda mapas para practicar eso.

## Uso (por ahora, desde la terminal)

```
npm install
node cli.js "D:\osu!\Replays\mi replay.osr" "D:\osu!\Songs"
```

La primera vez indexa la carpeta Songs para encontrar el mapa de cada replay (tarda unos minutos; después usa `cache/`).

### Qué practicar

```
node practice.js "D:\osu!\Replays\mi replay.osr"     (análisis de un mapa)
node practice.js --last 30                            (análisis completo: tus últimos 30 replays)
```

Opciones: `--mine` (solo mapas que tenés), `--n 5` (mapas por sección), `--dir` (carpeta de replays), `--player`.

### Base de mapas ranked

Necesita `.env` con `OSU_CLIENT_ID` y `OSU_CLIENT_SECRET` (app OAuth de osu!, gratis).
`node tools/fetch-ranked.js` baja los mapas ranked de 4.5★ a 8★ (los más jugados primero) a ~1 por segundo;
se puede cortar y retomar.

### La app (web)

```
npm run build     (empaqueta src/ para el navegador → web/lib.js)
npm start         (http://localhost:5173)
```

Tres pestañas: **Analizar replay** (soltás un .osr o elegís uno de tus últimos replays), **Análisis completo**
(tus últimos N replays) y **Mapas parecidos** (buscador con filtros). El análisis corre en el navegador;
el servidor local (`tools/serve.js`) solo entrega lo que el navegador no puede leer: tus mapas, la música,
tus replays, tus skins y la base ranked. `web/mockup.html` es la maqueta vieja (usa `tools/export-demo.js`).

### Mapas parecidos

```
node tools/build-map-db.js "D:\osu!\Songs"      (una vez: calcula la huella de cada mapa → cache/maps.json)
node similar.js "Fata Morgana" --stars 5.5-7.5 --bpm 180-220 --n 10
node similar.js "Ano Band" "From Under Cover"    (varios mapas de referencia: busca algo entre los dos)
```

Filtros: `--stars --ar --cs --od --bpm --len` con rangos `min-max` (`9-`, `-240`, etc.).

## Cómo funciona

- `src/analyze.js` simula cada golpe del replay (posición del cursor + teclas) contra el mapa, con las reglas de osu! stable:
  ventanas de timing por OD, notelock, sliders juzgados por partes, mods HR/DT/HT/EZ.
- Clasifica cada nota (salto, salto grande, burst, stream largo, otro), mide timing (UR, temprano/tarde),
  aim (overaim/underaim, ángulos) y resistencia (primera vs. segunda mitad de los streams), y genera conclusiones.
- `tools/validate.js` compara la simulación con lo que osu! guardó en tus replays, para calibrar.

`src/analyze.js` no usa nada de Node, así que puede correr igual en el navegador (la idea es publicarlo como página web gratis).

## Próximos pasos

1. "Huella" de cada mapa y sección de **mapas parecidos**.
2. Recomendaciones según los errores del replay.
3. Interfaz web.
