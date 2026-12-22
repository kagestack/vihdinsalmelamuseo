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
- `uusi/`: unlisted (noindex) preview of the redesign from the `claude/rusthollin-julkisivu` branch. It has its own `index.html` and `style.css`; other assets are shared via `../`.
- `uusi/b/`: a more restrained take on `uusi/` (deeper red, Caslon type, muted `img/rasymatto-hillitty.webp` rug), same structure and animations.
- `uusi/c/`: a separate direction for the redesign, "Daybreak". The hero goes from lamplight to morning (`img/tupa-yo-*.webp` is a digitally relit copy of `hero-*.webp`, not a real night photo) and the history is a true-to-scale year ruler driven by `data-year` in its `index.html`. Set in EB Garamond.
