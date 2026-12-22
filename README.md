# vihdinsalmelamuseo.fi

Website of Salmelan Rustholli, a home museum in Oravala, Vihti. Plain HTML + CSS, hosted on GitHub Pages.

## Edit

Edit `index.html` / `style.css`, preview locally, and push to `main`. Pages deploys automatically.

```sh
python3 -m http.server 8000   # http://localhost:8000
```

## Notes

- Design: the page is a visit to the house. The façade's window opens into the tupa on scroll, history runs along a rag rug, the virtual tour is behind the blue doors. All of it is CSS scroll-driven animation; browsers without it, and visitors who prefer reduced motion, get the same page standing still.
- Opening days: update the `<time datetime>` values and the texts and `data-over` / `data-next` attributes of the `.season` lines in `index.html` (hero and `#vierailu`). A small script marks past days and announces the next one.
- Fonts are self-hosted (Young Serif, Albert Sans; latin subset), so there are no third-party requests and no cookie banner is needed. The Caslon and Bodoni files are used only by `videot/`.
- `img/rasymatto.webp` (rag rug, tiles vertically) and `img/puun-varjo.webp` (tree shadow, transparent) are generated textures.
- Custom domain: add a `CNAME` file containing `www.vihdinsalmelamuseo.fi` only at DNS cutover. Before that it would redirect the github.io preview to a domain that doesn't point here yet.
- Images: each photo comes in a few widths (`img/<name>-<width>.webp`) for `srcset`. To add more, resize the original to WebP at quality ~72, e.g. with `sharp`.
- `videot/`: unlisted (noindex) preview of the site with a Videot section, copied from the local `kokeilu-videot` branch. It has its own `index.html` and `style.css` plus `img/video-*` thumbnails; other assets are shared via `../`.
