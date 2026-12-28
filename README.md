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
Como último respaldo se usa [`RadiosTV.m3u`](https://github.com/leoarroyovera/CMF).
TeVeo no aloja ninguna señal: cada canal se reproduce desde su emisor.

`scripts/build_data.py` agrega categoría y logo desde la base de iptv-org y revisa qué streams responden.
Lo ejecuta GitHub Actions en cada push y una vez al día.

- La revisión corre fuera de Chile, así que un canal marcado "sin señal" puede funcionar igual. Por eso no se ocultan.
- GitHub pausa las tareas programadas tras 60 días sin actividad en el repositorio; se reactivan en la pestaña Actions.

## Desarrollo

```sh
npm test          # pruebas
npm run data      # genera data/*.json
npm start         # http://localhost:8080
```

Incluye [hls.js](https://github.com/video-dev/hls.js) (Apache 2.0) en `vendor/`.
