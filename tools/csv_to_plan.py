#!/usr/bin/env python3
"""Convert a study-plan CSV into Помалу's plan.json (format: PLAN_FORMAT.md).

Usage:
  python3 tools/csv_to_plan.py plan.csv -o public/plan.json \
      --title "Подготовка к зимней сессии" \
      --exam "2026-12-14|Дискретная математика|экзамен" \
      --exam "2026-12-07|ОРГ|зачёт"

CSV columns (header names are case-insensitive, Russian or English, any order):
  дата / date                  YYYY-MM-DD            required
  предмет / subject                                  required
  блок / задача / тема / task  what to do
  длительность_мин / minutes   minutes (default 30)
  время_начала / time          HH:MM, optional
  id                           optional stable id (otherwise made from date+subject+task)
  тип / kind                   if "зачёт"/"экзамен", the row is an exam, not a block

Exams: use --exam (repeatable), or --exams-csv file (columns date,subject,kind),
or rows with kind in the main CSV. If none are given and the output file already
exists, its exams are kept.
Separator , ; or tab is detected automatically.
"""
import argparse
import csv
import hashlib
import io
import json
import re
import sys
from datetime import date as Date
from pathlib import Path

ALIASES = {
    "id": ["id", "ид"],
    "date": ["date", "дата", "день"],
    "time": ["time", "время", "время_начала", "начало"],
    "minutes": ["minutes", "мин", "минут", "минуты", "длительность", "длительность_мин", "duration"],
    "subject": ["subject", "предмет"],
    "task": ["task", "блок", "задача", "тема", "описание", "что_делать"],
    "kind": ["kind", "тип"],
}

TRANSLIT = dict(zip(
    "абвгдезийклмнопрстуфхыэ",
    ["a", "b", "v", "g", "d", "e", "z", "i", "i", "k", "l", "m", "n", "o", "p", "r", "s", "t", "u", "f", "h", "y", "e"],
))
TRANSLIT.update({"ё": "e", "ж": "zh", "ц": "c", "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ь": "", "ю": "yu", "я": "ya"})


def norm_header(value):
    return re.sub(r"\s+", "_", value.strip().lower().replace("ё", "е"))


def slug(value):
    out = "".join(TRANSLIT.get(ch, ch) for ch in value.lower())
    return re.sub(r"[^a-z0-9]+", "-", out).strip("-")[:20] or "x"


def clean(value):
    return re.sub(r"\s+", " ", (value or "")).strip()


def is_exam_kind(value):
    v = clean(value).lower().replace("ё", "е")
    return v.startswith(("зач", "экз")) or v in ("exam", "credit", "test")


def norm_kind(value):
    v = clean(value).lower().replace("ё", "е")
    if v.startswith("зач") or v in ("credit", "test"):
        return "зачёт"
    return "экзамен"


def valid_date(value):
    try:
        Date.fromisoformat(value)
        return len(value) == 10
    except ValueError:
        return False


def read_rows(path):
    text = Path(path).read_text(encoding="utf-8-sig")
    first = text.splitlines()[0] if text.strip() else ""
    delim = max([",", ";", "\t"], key=first.count)
    return list(csv.reader(io.StringIO(text), delimiter=delim))


def column_map(header):
    names = [norm_header(h) for h in header]
    cols = {}
    for key, aliases in ALIASES.items():
        for alias in aliases:
            if alias in names:
                cols[key] = names.index(alias)
                break
    return cols


def convert(csv_path, exams_cli, exams_csv):
    rows = [r for r in read_rows(csv_path) if any(c.strip() for c in r)]
    if len(rows) < 2:
        sys.exit("CSV пустой")
    cols = column_map(rows[0])
    if "date" not in cols or "subject" not in cols:
        sys.exit(f"Нет колонок даты и предмета. Заголовок: {rows[0]}")

    def get(row, key):
        i = cols.get(key)
        return clean(row[i]) if i is not None and i < len(row) else ""

    blocks, exams, seen, skipped = [], [], {}, []
    for n, row in enumerate(rows[1:], start=2):
        d, subject = get(row, "date"), get(row, "subject")
        if not valid_date(d) or not subject:
            skipped.append(n)
            continue
        kind = get(row, "kind")
        if kind and is_exam_kind(kind):
            exams.append({"date": d, "subject": subject, "kind": norm_kind(kind)})
            continue
        task = get(row, "task")
        minutes_raw = get(row, "minutes")
        try:
            minutes = int(float(minutes_raw)) if minutes_raw else 30
        except ValueError:
            minutes = 30
        block = {"id": get(row, "id")}
        if not block["id"]:
            digest = hashlib.sha1(f"{d}|{subject}|{task}".encode()).hexdigest()[:6]
            block["id"] = f"{d}-{slug(subject)}-{digest}"
        seen[block["id"]] = seen.get(block["id"], 0) + 1
        if seen[block["id"]] > 1:
            block["id"] += f"-{seen[block['id']]}"
        block["date"] = d
        t = get(row, "time")
        if t:
            block["time"] = t if re.match(r"^\d{1,2}:\d{2}$", t) else ""
        block["minutes"] = max(5, minutes)
        block["subject"] = subject
        block["task"] = task
        block = {k: v for k, v in block.items() if v != ""}
        blocks.append(block)

    for spec in exams_cli:
        parts = [clean(p) for p in spec.split("|")]
        if len(parts) < 2 or not valid_date(parts[0]):
            sys.exit(f"Плохой --exam: {spec} (нужно ДАТА|Предмет|зачёт/экзамен)")
        exams.append({"date": parts[0], "subject": parts[1], "kind": norm_kind(parts[2] if len(parts) > 2 else "экзамен")})
    if exams_csv:
        rows2 = [r for r in read_rows(exams_csv) if any(c.strip() for c in r)]
        c2 = column_map(rows2[0])
        for row in rows2[1:]:
            g = lambda k: clean(row[c2[k]]) if k in c2 and c2[k] < len(row) else ""
            if valid_date(g("date")) and g("subject"):
                exams.append({"date": g("date"), "subject": g("subject"), "kind": norm_kind(g("kind") or "экзамен")})
    return blocks, exams, skipped


def dump(doc):
    """JSON with one exam / block per line, easy to read and to diff in git."""
    j = lambda v: json.dumps(v, ensure_ascii=False)
    lines = ["{", f' "version": 1,', f' "title": {j(doc["title"])},']
    for key, last in (("exams", False), ("blocks", True)):
        items = doc[key]
        lines.append(f' "{key}": [')
        lines += [f"  {j(item)}" + ("," if i < len(items) - 1 else "") for i, item in enumerate(items)]
        lines.append(" ]" + ("" if last else ","))
    lines.append("}")
    return "\n".join(lines) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv")
    ap.add_argument("-o", "--output", default="public/plan.json")
    ap.add_argument("--title", default=None)
    ap.add_argument("--exam", action="append", default=[], help="ДАТА|Предмет|зачёт/экзамен (можно несколько раз)")
    ap.add_argument("--exams-csv", default=None)
    args = ap.parse_args()

    blocks, exams, skipped = convert(args.csv, args.exam, args.exams_csv)
    out = Path(args.output)
    previous = {}
    if out.exists():
        try:
            previous = json.loads(out.read_text(encoding="utf-8"))
        except ValueError:
            previous = {}
    if not exams and isinstance(previous.get("exams"), list):
        exams = previous["exams"]
        print(f"Даты зачётов/экзаменов не заданы, оставил прежние: {len(exams)}")
    exams.sort(key=lambda e: e["date"])
    doc = {
        "version": 1,
        "title": args.title if args.title is not None else previous.get("title", ""),
        "exams": exams,
        "blocks": blocks,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(dump(doc), encoding="utf-8")
    print(f"{out}: блоков {len(blocks)}, дат {len(exams)}" + (f", пропущено строк {skipped}" if skipped else ""))


if __name__ == "__main__":
    main()
