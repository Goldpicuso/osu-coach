# Cómo dejar linda la página de GitHub

Lo que va a mano en GitHub (no se puede hacer desde la carpeta). Tarda 5 minutos.

## 1. Descripción, web y temas

Copiá esto:

- **Descripción:**
  `Drop an osu!standard replay: it finds out why you miss and picks maps to practice. Free web + Windows app.`
- **Website:**
  `https://osu-coach.osucoach.workers.dev`
- **Topics** (temas, uno por uno):
  `osu` `osu-standard` `osugame` `replay-analyzer` `beatmaps` `rhythm-game` `tauri` `windows-app` `javascript` `cloudflare-workers`

Pasos:

1. Entrá a https://github.com/Goldpicuso/osu-coach (con tu cuenta).
2. A la derecha, al lado de **About**, tocá el engranaje ⚙️.
3. En **Description** pegá la descripción.
4. En **Website** pegá la dirección de la página.
5. En **Topics** escribí cada tema y apretá Enter después de cada uno.
6. Abajo, destildá **Packages** y **Deployments** si están tildados (así queda más limpio). Dejá **Releases** tildado.
7. Tocá **Save changes**.

## 2. Imagen para cuando compartís el link (opcional)

Cuando pegás el link del repo en Discord o Twitter aparece una imagen. Para que sea la de osu!sensei:

1. En el repo, tocá **Settings** (arriba a la derecha).
2. En **General**, bajá hasta **Social preview** → **Edit** → **Upload an image…**
3. Elegí `docs/readme/why.jpg` (o cualquiera de esa carpeta) y listo.

## 3. Que el trailer se vea con reproductor (opcional)

GitHub no reproduce videos que están dentro del repo: por eso el README muestra un GIF corto que, al tocarlo,
abre el video entero. Si querés el reproductor de verdad dentro del README:

1. Abrí el README en GitHub y tocá el lápiz ✏️ (**Edit this file**).
2. Arrastrá `trailer/osu-sensei-trailer-16x9.mp4` desde tu carpeta adentro del texto, justo debajo de la línea
   `<sub>▶ ... Watch the full 47 s trailer ...</sub>` (pesa 22 MB; el límite gratis es 100 MB).
3. Esperá a que aparezca un link que empieza con `https://github.com/user-attachments/assets/...`.
   Dejalo solo en su renglón, con un renglón vacío arriba y abajo.
4. Tocá **Commit changes…** → **Commit changes**.
5. Después, en tu PC, antes de tocar algo más: `git pull` (así tu carpeta tiene ese cambio).
