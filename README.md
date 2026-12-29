# TeVeo

Varios canales de televisión de Chile a la vez, en el navegador: https://leoarroyovera.github.io/teveo/

## Qué hace

- Reparte los canales elegidos en recuadros del mismo tamaño.
- Clic en un canal para escucharlo; los demás quedan en silencio. Otro clic lo silencia.
- Reordena arrastrando desde el ícono de la esquina.
- Guarda vistas (nombre y canales). Las 4 primeras quedan en el menú inferior.
- Selector por categorías, buscador y favoritos.
- Pantalla completa: el menú aparece al acercar el mouse al borde inferior.
- Modo destacado y link para compartir una vista.

| Tecla | Acción |
| --- | --- |
| 1 a 9 | Escuchar ese canal |
| M | Silenciar |
| F | Pantalla completa |
| V | Siguiente vista |
| D | Modo destacado |

Las vistas y favoritos se guardan en el navegador de cada equipo.

## Canales

La lista es [`cl.m3u` de iptv-org](https://github.com/iptv-org/iptv), por jsDelivr y, si falla, por GitHub.
Se le suma la [lista por país](https://iptv-org.github.io/iptv/countries/cl.m3u), que aporta más canales, logos y categorías.
También se suma la [lista de Eghost1](https://gist.github.com/Eghost1/cdae6249795e033e7d14c49d41590b26), pero solo sus
señales alojadas por los propios canales (ver `OFFICIAL_HOSTS` en `js/playlist.js`). TVN se ve con su reproductor
oficial incrustado, que se recarga al activar o quitar el audio.
Además se suma siempre [`RadiosTV.m3u`](https://github.com/leoarroyovera/CMF), con radios y canales regionales;
sus señales se unen por nombre a los canales ya listados (radios y TV por separado).
TeVeo no aloja ninguna señal: cada canal se reproduce desde su emisor.

Cada canal reúne todas las fuentes que lo transmiten (las distintas listas aportan respaldos). Basta que
una responda para que el canal se muestre activo; al fallar una fuente en vivo, el reproductor pasa a la
siguiente.

`scripts/build_data.py` agrega categoría y logo desde la base de iptv-org y revisa qué streams responden.
Lo ejecuta GitHub Actions en cada push y una vez al día.

### Curar la lista de canales

`data/channels.json` guarda los canales descartados (por nombre normalizado). `build_data.py` no revisa
sus señales —así la generación diaria es más rápida— y el sitio no los muestra. Para editarlo:

1. Abre el sitio con `#admin` (p. ej. `.../teveo/#admin`) para ver todos los canales, incluidos los sin señal.
2. Desmarca los que no quieras y pulsa **Descargar channels.json**.
3. Reemplaza `data/channels.json` con el archivo descargado y haz commit.

- La revisión corre fuera de Chile, así que un canal marcado "sin señal" puede funcionar igual. Por eso no se ocultan.
- GitHub pausa las tareas programadas tras 60 días sin actividad en el repositorio; se reactivan en la pestaña Actions.

## Desarrollo

```sh
npm test          # pruebas
npm run data      # genera data/*.json
npm start         # http://localhost:8080
```

Incluye [hls.js](https://github.com/video-dev/hls.js) (Apache 2.0) en `vendor/`.
