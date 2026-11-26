# MA Exam Practice: build kit

Kit for building a bilingual (Arabic/English) practice website for the English language admission exam
for Master's programmes in Syria (اختبار القيد للماجستير).

## Contents
| Path | Purpose |
|---|---|
| `PROMPT.md` | The development prompt for Claude Code |
| `data/exams/exam-01.json` … `exam-25.json` | 25 complete practice exams (65 questions each) |
| `data/exams/index.json` | List of the 25 exams |
| `data/README.md` | Exam format and JSON schema (read this first) |
| `source/*.txt` | Editable question source |
| `tools/build_exams.py` | Validates the source and regenerates `data/exams/*.json` |

## Build the website
Start a Claude Code session on this repository and paste everything in `PROMPT.md` below the line.

## Edit questions
Edit `source/*.txt`, then run:

```bash
python3 tools/build_exams.py
```

The script validates all 25 exams and rewrites the JSON.

The questions are original practice items written to match the published exam format. They are not
official past papers, and this project is not affiliated with any university.
