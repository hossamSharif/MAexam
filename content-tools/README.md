# Content tools

The question bank is written in the compact text format in `source/*.txt` and compiled to the JSON the
website imports (`src/data/exams/`). To regenerate the JSON after editing a source file, run from the
repository root:

```bash
python3 content-tools/build_exams.py
```

The script validates all 25 exams (section sizes, four unique options, exactly one correct answer, error items
with four segments) and rewrites `src/data/exams/*.json`. Then run `npm run validate-data` and commit both the
source and the JSON. The format is documented at the top of `build_exams.py` and in `src/data/README.md`.
