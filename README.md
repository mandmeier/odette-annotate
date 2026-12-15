# Odette – Foto-Annotation

Tiny shared site for family to fill **Qui**, **Quand**, **Où** on each crop (UI in French).

## Local preview

```bash
cd annotate
python3 -m http.server 8080
```

Open http://127.0.0.1:8080 — or with a name: http://127.0.0.1:8080/?name=Käthi

## Share online (free)

1. Open [app.netlify.com/drop](https://app.netlify.com/drop) (free Netlify account).
2. Drag the whole **`annotate`** folder onto the page.
3. Copy the URL (e.g. `https://something.netlify.app`).
4. Send personalized links:

   ```
   https://something.netlify.app/?name=Käthi
   https://something.netlify.app/?name=Françoise
   https://something.netlify.app/?name=…
   ```

### Collecting answers

- **Netlify → Forms → odette-annotate** — export CSV (needs the free account that owns the site).
- Backup on each device: **Télécharger mes saisies (CSV)** (browser localStorage).

Merge into `../raw_photos/metadata.csv` (`WER` / `WANN` / `WO`) when everyone is done. If people disagree, keep separate columns until you reconcile.

## Refresh photos after new crops

From the repo root:

```bash
uv run python scripts/export_annotate_photos.py
```

Then re-drop `annotate/` on Netlify (or replace the deploy).
