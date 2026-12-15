# Odette – Annotation photo

Tiny shared site for family to fill **Qui**, **Quand**, **Où** on each crop (UI in French).

## Live site

**https://mandmeier.github.io/odette-annotate/**

```
https://mandmeier.github.io/odette-annotate/?name=Käthi
https://mandmeier.github.io/odette-annotate/?name=Françoise
https://mandmeier.github.io/odette-annotate/?name=…
```

Repo: [github.com/mandmeier/odette-annotate](https://github.com/mandmeier/odette-annotate)

Answers land in your linked **Google Sheet** (Form Responses) on each Enregistrer. CSV download remains a backup. Merge into `../raw_photos/metadata.csv` when done.

## Local preview

```bash
cd annotate
python3 -m http.server 8080
```

## Refresh & redeploy

```bash
uv run python scripts/export_annotate_photos.py
# sync annotate/ → odette-annotate repo, push main, then:
# gh api repos/mandmeier/odette-annotate/pages/builds -X POST
```
