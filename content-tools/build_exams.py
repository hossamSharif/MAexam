#!/usr/bin/env python3
"""Compile the compact exam source files (source/*.txt) into JSON for the website.

Source format (one exam = one "@exam" block):

    @exam 01
    @section use            # use | structure | reading | writing
    Prompt text | *correct option | wrong | wrong | wrong || optional explanation
    @section reading
    @passage Passage title
    Passage text, any number of lines...
    @end
    Question | *correct | wrong | wrong | wrong
    @section writing
    @part completion | linking | error
    error items: Text with [four] [bracketed] [*segments] [here]. || explanation

Rules checked: 65 questions per exam = use 10, structure 30, reading 13 (2 passages),
writing 12 (completion 5, linking 3, error 4); 4 unique options; exactly one '*'.
Correct-answer letters are re-balanced deterministically (error items keep their order).
"""
import json
import random
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent          # content-tools/
ROOT = HERE.parent                               # repository root
SRC = HERE / "source"
OUT = ROOT / "src" / "data" / "exams"            # the app's data folder

SECTIONS = {
    "use": {
        "title": "English in Use",
        "titleAr": "استخدام اللغة",
        "instructions": "Choose the correct answer (A), (B), (C), or (D) for each question, statement, or phrase.",
        "count": 10,
    },
    "structure": {
        "title": "Structure",
        "titleAr": "التراكيب والقواعد",
        "instructions": "Choose the correct answer (A), (B), (C), or (D) to complete each sentence.",
        "count": 30,
    },
    "reading": {
        "title": "Reading Comprehension and Vocabulary",
        "titleAr": "الفهم القرائي والمفردات",
        "instructions": "Read the following passages and choose (A), (B), (C), or (D) for the questions following each.",
        "count": 13,
    },
    "writing": {
        "title": "Controlled Writing",
        "titleAr": "الكتابة الموجّهة",
        "instructions": "Answer the questions in the three parts below.",
        "count": 12,
    },
}
PARTS = {
    "completion": ("Choose (A), (B), (C), or (D) to complete each of the following sentences.", 5),
    "linking": ("Choose (A), (B), (C), or (D) that has the correct linking word.", 3),
    "error": ("Identify the one underlined word or phrase that is NOT CORRECT. Choose (A), (B), (C), or (D).", 4),
}
ORDER = ["use", "structure", "reading", "writing"]
DURATION = 75
PASS_MARK = 50


class SourceError(Exception):
    pass


def parse_mcq(line, where):
    body, _, expl = line.partition(" || ")
    parts = [p.strip() for p in body.split(" | ")]
    if len(parts) != 5:
        raise SourceError(f"{where}: expected prompt + 4 options, got {len(parts) - 1} options: {line!r}")
    prompt, opts = parts[0], parts[1:]
    stars = [i for i, o in enumerate(opts) if o.startswith("*")]
    if len(stars) != 1:
        raise SourceError(f"{where}: need exactly one '*' option: {line!r}")
    opts = [o.lstrip("*").strip() for o in opts]
    if len(set(o.lower() for o in opts)) != 4:
        raise SourceError(f"{where}: duplicate options: {line!r}")
    q = {"type": "mcq", "prompt": prompt, "options": opts, "answer": stars[0]}
    if expl.strip():
        q["explanation"] = expl.strip()
    return q


SEG = re.compile(r"\[([^\]]+)\]")


def parse_error(line, where):
    body, _, expl = line.partition(" || ")
    segs = SEG.findall(body)
    if len(segs) != 4:
        raise SourceError(f"{where}: error item needs 4 [segments]: {line!r}")
    stars = [i for i, s in enumerate(segs) if s.startswith("*")]
    if len(stars) != 1:
        raise SourceError(f"{where}: error item needs exactly one [*segment]: {line!r}")
    parts, pos, k = [], 0, 0
    for m in SEG.finditer(body):
        if m.start() > pos:
            parts.append({"text": body[pos:m.start()]})
        parts.append({"text": m.group(1).lstrip("*"), "seg": k})
        k += 1
        pos = m.end()
    if pos < len(body):
        parts.append({"text": body[pos:]})
    plain = "".join(p["text"] for p in parts).strip()
    q = {
        "type": "error",
        "prompt": plain,
        "parts": parts,
        "options": [s.lstrip("*") for s in segs],
        "answer": stars[0],
    }
    if expl.strip():
        q["explanation"] = expl.strip()
    return q


def parse_file(path):
    exams, cur = [], None
    section = part = None
    passage = None  # dict while collecting passage text
    group = None
    for ln, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        where = f"{path.name}:{ln}"
        if passage is not None and passage.get("_open"):
            if line == "@end":
                passage["text"] = "\n\n".join(p for p in passage.pop("_lines")).strip()
                passage.pop("_open")
                continue
            if line:
                passage["_lines"].append(line)
            continue
        if not line or line.startswith("#"):
            continue
        if line.startswith("@exam"):
            cur = {"id": int(line.split()[1]), "sections": {}}
            exams.append(cur)
            section = part = None
            continue
        if cur is None:
            raise SourceError(f"{where}: content before @exam")
        if line.startswith("@section"):
            section = line.split()[1]
            if section not in SECTIONS:
                raise SourceError(f"{where}: unknown section {section}")
            cur["sections"][section] = []
            group = None
            if section != "writing":
                group = {"questions": []}
                cur["sections"][section].append(group)
            continue
        if line.startswith("@part"):
            part = line.split()[1]
            if section != "writing" or part not in PARTS:
                raise SourceError(f"{where}: bad part {part}")
            group = {"part": part, "instructions": PARTS[part][0], "questions": []}
            cur["sections"]["writing"].append(group)
            continue
        if line.startswith("@passage"):
            if section != "reading":
                raise SourceError(f"{where}: passage outside reading")
            passage = {"title": line[len("@passage"):].strip(), "_lines": [], "_open": True}
            if cur["sections"]["reading"] and not cur["sections"]["reading"][-1]["questions"]:
                cur["sections"]["reading"].pop()
            group = {"passage": passage, "questions": []}
            cur["sections"]["reading"].append(group)
            continue
        if group is None:
            raise SourceError(f"{where}: question outside a group")
        if section == "writing" and part == "error":
            group["questions"].append(parse_error(line, where))
        else:
            group["questions"].append(parse_mcq(line, where))
    return exams


def balance(exam):
    """Re-order MCQ options so the correct letter is evenly spread (deterministic)."""
    rng = random.Random(1000 + exam["id"])
    mcqs = [q for s in exam["sections"].values() for g in s for q in g["questions"] if q["type"] == "mcq"]
    targets = [i % 4 for i in range(len(mcqs))]
    rng.shuffle(targets)
    for q, t in zip(mcqs, targets):
        correct = q["options"][q["answer"]]
        others = [o for i, o in enumerate(q["options"]) if i != q["answer"]]
        if any(re.search(r"\b(both|all|none) (of )?(the above|a|b|c)\b", o, re.I) for o in q["options"]):
            continue  # keep authored order for option-dependent answers
        rng.shuffle(others)
        others.insert(t, correct)
        q["options"], q["answer"] = others, t


def validate(exam):
    errs = []
    secs = exam["sections"]
    for key in ORDER:
        if key not in secs:
            errs.append(f"exam {exam['id']}: missing section {key}")
            continue
        n = sum(len(g["questions"]) for g in secs[key])
        if n != SECTIONS[key]["count"]:
            errs.append(f"exam {exam['id']}: section {key} has {n} questions, expected {SECTIONS[key]['count']}")
    if "reading" in secs:
        if len(secs["reading"]) != 2:
            errs.append(f"exam {exam['id']}: reading needs 2 passages, has {len(secs['reading'])}")
        for g in secs["reading"]:
            words = len(g["passage"]["text"].split())
            if not 90 <= words <= 260:
                errs.append(f"exam {exam['id']}: passage '{g['passage']['title']}' has {words} words")
    if "writing" in secs:
        got = {g["part"]: len(g["questions"]) for g in secs["writing"]}
        for p, (_, cnt) in PARTS.items():
            if got.get(p) != cnt:
                errs.append(f"exam {exam['id']}: writing part {p} has {got.get(p)} questions, expected {cnt}")
    return errs


def to_json(exam):
    n = 0
    sections = []
    for key in ORDER:
        meta = SECTIONS[key]
        groups = []
        start = n + 1
        for g in exam["sections"][key]:
            qs = []
            for q in g["questions"]:
                n += 1
                qs.append({"n": n, **q})
            out = {"questions": qs}
            if "passage" in g:
                out["passage"] = {"title": g["passage"]["title"], "text": g["passage"]["text"]}
            if "part" in g:
                out["part"] = g["part"]
                out["instructions"] = g["instructions"]
            groups.append(out)
        sections.append({
            "id": key,
            "title": meta["title"],
            "titleAr": meta["titleAr"],
            "instructions": meta["instructions"],
            "range": [start, n],
            "groups": groups,
        })
    return {
        "id": exam["id"],
        "slug": f"exam-{exam['id']:02d}",
        "title": f"Model {exam['id']:02d}",
        "titleAr": f"النموذج {exam['id']:02d}",
        "durationMinutes": DURATION,
        "totalQuestions": n,
        "passMarkPercent": PASS_MARK,
        "sections": sections,
    }


def main():
    exams = []
    try:
        for f in sorted(SRC.glob("*.txt")):
            exams.extend(parse_file(f))
    except SourceError as e:
        print("SOURCE ERROR:", e)
        sys.exit(1)
    errs = []
    for e in exams:
        errs += validate(e)
    ids = sorted(e["id"] for e in exams)
    # duplicate prompts across exams (gap-fill / dialogue items only)
    seen = {}
    for e in exams:
        for k in ("use", "structure"):
            for g in e["sections"].get(k, []):
                for q in g["questions"]:
                    key = re.sub(r"\W+", " ", q["prompt"].lower()).strip()
                    if key in seen and seen[key] != e["id"]:
                        errs.append(f"duplicate prompt in exams {seen[key]} and {e['id']}: {q['prompt']!r}")
                    seen[key] = e["id"]
    if errs:
        print("\n".join(errs))
        sys.exit(1)
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    for e in exams:
        balance(e)
        data = to_json(e)
        (OUT / f"{data['slug']}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        # Passage titles are NOT exported here: they often equal the answer to "best title" questions.
        index.append({"id": data["id"], "slug": data["slug"], "title": data["title"], "titleAr": data["titleAr"],
                      "durationMinutes": DURATION, "totalQuestions": data["totalQuestions"],
                      "passMarkPercent": PASS_MARK})
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    letters = [0, 0, 0, 0]
    for e in exams:
        for s in e["sections"].values():
            for g in s:
                for q in g["questions"]:
                    letters[q["answer"]] += 1
    print(f"OK: {len(exams)} exams {ids}; answer letters A-D = {letters}")


if __name__ == "__main__":
    main()
