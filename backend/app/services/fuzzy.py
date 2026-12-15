import difflib
import re

KEYWORDS = {
    "show", "display", "list", "create", "delete", "remove", "update", "insert", "change", "rename", "increase",
    "decrease", "drop", "database", "databases", "table", "tables", "column", "columns", "rows", "row", "count",
    "total", "average", "highest", "lowest", "sort", "order", "group", "between", "where", "sample", "data",
    "switch", "open", "describe", "explain", "chart", "graph", "revenue", "amount", "price", "name", "names",
}


def _forms(word: str) -> set[str]:
    word = word.lower()
    out = {word}
    if word.endswith("ies"):
        out.add(word[:-3] + "y")
    elif word.endswith("s"):
        out.add(word[:-1])
    else:
        out.add(word + "s")
    return out


def vocabulary(schema: dict, databases: list[str]) -> set[str]:
    vocab = set(KEYWORDS)
    for t in schema.get("tables", []):
        vocab |= _forms(t["name"])
        for part in t["name"].split("_"):
            vocab |= _forms(part)
        for c in t["columns"]:
            vocab.add(c["name"].lower())
            for part in c["name"].split("_"):
                vocab |= _forms(part)
            for v in c.get("sample_values") or []:
                if isinstance(v, str) and re.fullmatch(r"[A-Za-z][A-Za-z ]{2,30}", v):
                    vocab.add(v.lower())
    for d in databases:
        vocab.add(d.lower())
    return {w for w in vocab if len(w) >= 3}


def corrections(text: str, vocab: set[str]) -> dict[str, str]:
    found = {}
    pool = sorted(vocab)
    for word in re.findall(r"[A-Za-z_]{4,}", text):
        low = word.lower()
        if low in vocab or low in found:
            continue
        match = difflib.get_close_matches(low, pool, n=1, cutoff=0.75)
        if match and match[0] != low:
            found[low] = match[0]
    return found


def apply(text: str, fixes: dict[str, str]) -> str:
    if not fixes:
        return text
    return re.sub(r"[A-Za-z_]{4,}", lambda m: fixes.get(m.group(0).lower(), m.group(0)), text)


def hint(fixes: dict[str, str]) -> str:
    if not fixes:
        return ""
    pairs = "; ".join(f'"{a}" probably means "{b}"' for a, b in fixes.items())
    return f"\n(Possible typos: {pairs}.)"


def closest(word: str, options: list[str], cutoff: float = 0.6) -> str | None:
    if not word or not options:
        return None
    exact = next((o for o in options if o.lower() == word.lower()), None)
    if exact:
        return exact
    lowered = {o.lower(): o for o in options}
    match = difflib.get_close_matches(word.lower(), list(lowered), n=1, cutoff=cutoff)
    return lowered[match[0]] if match else None


def best_value(wanted: str, values: list[str]) -> tuple[str | None, list[str]]:
    w = wanted.strip().lower()
    if not w or not values:
        return None, []
    exact = [v for v in values if v.strip().lower() == w]
    if len(exact) == 1:
        return exact[0], exact
    inside = [v for v in values if v.strip() and re.search(rf"(?<![a-z0-9]){re.escape(v.strip().lower())}(?![a-z0-9])", w)]
    around = [v for v in values if re.search(rf"(?<![a-z0-9]){re.escape(w)}(?![a-z0-9])", v.lower())]
    for group in (inside, around):
        if len(group) == 1:
            return group[0], group
    lowered = {v.lower(): v for v in values}
    close = difflib.get_close_matches(w, list(lowered), n=3, cutoff=0.6)
    if len(close) == 1 or (close and difflib.SequenceMatcher(None, w, close[0]).ratio() >= 0.85):
        return lowered[close[0]], [lowered[c] for c in close]
    return None, (inside or around or [lowered[c] for c in close])
