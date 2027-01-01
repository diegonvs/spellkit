"""Convert a Claude Docs prose read (persisted tool result JSON) into Markdown.

Usage: python3 -I doc-xml-to-md.py <tool-result.json> > PLAN.md
"""
import json
import sys
import xml.etree.ElementTree as ET

MARK_TAGS = ("bold", "italic", "strike", "code", "link")


def load_xml(path):
    with open(path, encoding="utf8") as f:
        parts = json.load(f)
    body = next(p["text"] for p in parts if p["text"].lstrip().startswith("{"))
    payload, _ = json.JSONDecoder().raw_decode(body)
    return ET.fromstring(payload["data"]["xml"])


def runs(node, marks=(), href=None):
    if node.tag in MARK_TAGS:
        marks = marks + (node.tag,)
        href = node.get("href", href)
    if node.tag == "date":
        yield node.get("value"), marks, href
    if node.tag == "mention":
        yield "@" + node.get("name", ""), marks, href
    if node.text:
        yield node.text, marks, href
    for child in node:
        yield from runs(child, marks, href)
        if child.tail:
            yield child.tail, marks, href


def inline(block):
    merged = []
    for text, marks, href in runs(block):
        key = (frozenset(marks), href)
        if merged and merged[-1][1] == key:
            merged[-1][0] += text
        else:
            merged.append([text, key])
    out = []
    for text, (marks, href) in merged:
        if "code" in marks:
            text = f"`{text}`"
        if "strike" in marks:
            text = f"~~{text}~~"
        if "italic" in marks:
            text = f"*{text}*"
        if "bold" in marks:
            text = f"**{text}**"
        if "link" in marks:
            text = f"[{text}]({href})"
        out.append(text)
    return "".join(out).replace("****", "").strip("\n")


def render_list(node, depth):
    lines = []
    kind = node.get("kind")
    for item in node.findall("listItem"):
        prefix = {"ordered": "1. ", "check": "- [x] " if item.get("checked") == "true" else "- [ ] "}.get(kind, "- ")
        first = True
        for child in item:
            if child.tag == "list":
                lines.extend(render_list(child, depth + 1))
            elif child.tag == "paragraph":
                text = inline(child)
                lines.append("    " * depth + (prefix if first else "  ") + text)
                first = False
    return lines


def render_table(node):
    rows = []
    for row in node.findall("row"):
        cells = [" ".join(inline(p) for p in cell.findall("paragraph")).replace("|", "\\|") for cell in row.findall("cell")]
        rows.append("| " + " | ".join(cells) + " |")
    if rows:
        width = rows[0].count(" | ") + 1
        rows.insert(1, "| " + " | ".join(["---"] * width) + " |")
    return "\n".join(rows)


def render(doc):
    blocks = []
    for node in doc:
        if node.tag == "paragraph":
            if node.find(".//mention") is not None:
                continue
            level = node.get("heading")
            text = inline(node)
            if text:
                blocks.append(("#" * int(level) + " " + text) if level else text)
        elif node.tag == "list":
            blocks.append("\n".join(render_list(node, 0)))
        elif node.tag == "codeBlock":
            code = "".join(node.itertext())
            blocks.append(f"```{node.get('language') or ''}\n{code}\n```")
        elif node.tag == "table":
            blocks.append(render_table(node))
        elif node.tag == "embed":
            caption = node.get("caption")
            if caption:
                blocks.append(f"*Diagram: {caption}*")
    return "\n\n".join(blocks) + "\n"


if __name__ == "__main__":
    sys.stdout.write(render(load_xml(sys.argv[1])))
