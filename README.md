# vihdinsalmelamuseo.fi

Website of Salmelan Rustholli, a home museum in Oravala, Vihti. Plain HTML + CSS, hosted on GitHub Pages.

## Edit

Edit `index.html` / `style.css`, preview locally, and push to `main`. Pages deploys automatically.

```sh
python3 -m http.server 8000   # http://localhost:8000
```

## Notes

- Fonts are self-hosted (Libre Caslon Display and Text, Bodoni Moda italic for the hero subtitle, Albert Sans for small labels; latin subset), so there are no third-party requests and no cookie banner is needed.
- Custom domain: add a `CNAME` file containing `www.vihdinsalmelamuseo.fi` only at DNS cutover. Before that it would redirect the github.io preview to a domain that doesn't point here yet.
- Images: each photo comes in a few widths (`img/<name>-<width>.webp`) for `srcset`. To add more, resize the original to WebP at quality ~72, e.g. with `sharp`.
- `videot/`: unlisted (noindex) preview of the site with a Videot section, copied from the local `kokeilu-videot` branch. It has its own `index.html` and `style.css` plus `img/video-*` thumbnails; other assets are shared via `../`.
- `uusi/`: unlisted (noindex) preview of the redesign, with its own `index.html` and `style.css`; other assets are shared via `../`. The wall (`img/seina-*`), window (`img/ikkuna`), casements (`img/puite-*`), curtain (`img/verho`) and paint (`img/maali`) are rendered textures modelled on the house's own windows in `img/ulkoa-*.webp`.
- `peli/`: unlisted (noindex) 3D game for computers: drive to the museum, walk in, smash things, press R to put it back. Plain ES modules in `peli/js/` (no build step); three.js, Rapier physics and N8AO are bundled in `peli/vendor/` (licences in `LICENSES.txt`). `js/house.js` builds the house from breakable pieces, `js/props.js` the furniture, `js/world.js`, `chunks.js`, `strips.js` and `proplib.js` handle breaking and collapse, `js/gi-worker.js` the daylight. The landscape is the real one around Oravala: `data/kartta.json` (roads, water, buildings from OpenStreetMap via Overture Maps, ODbL: keep the credit on the start card) and `data/maa.bin` (heights, made by `tools/bake.py`); `js/land.js` and its neighbours build the ground, `js/kyla*.js` the village. `docs/inventaario.md` lists the real rooms and items to model next, `tools/testi/` has the tests. The paintings are made up, not copies of the museum's art.
