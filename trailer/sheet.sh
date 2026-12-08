# Hoja de contacto de una toma: sh sheet.sh v viewer [ancho]  → shots/sheet-v-viewer.jpg
O=$1; s=$2; d=rec/$O/$s
n=$(node -e "console.log(require('./$d/meta.json').frames)")
args=""; for i in 0 1 2 3 4 5 6 7; do k=$(( (n-1)*i/7 )); args="$args -i $d/f_$(printf %05d $k).jpg"; done
ffmpeg -loglevel error -y $args -filter_complex "$(for i in 0 1 2 3 4 5 6 7; do printf "[$i]scale=${3:-180}:-1[s$i];"; done)[s0][s1][s2][s3][s4][s5][s6][s7]hstack=8" shots/sheet-$O-$s.jpg
