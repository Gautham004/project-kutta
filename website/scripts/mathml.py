"""Turn a small LaTeX-like notation into MathML, which browsers draw without a script.

Supports letters, numbers, Greek names, ^ and _, \\frac, \\sqrt, \\bar, \\vec, \\dot, \\text,
\\left( \\right), and the operators listed below. Unknown commands raise an error.
"""

from __future__ import annotations

import re
from html import escape

GREEK = dict(
    zip(
        "alpha beta gamma delta epsilon xi theta lambda mu nu pi rho sigma tau phi psi omega "
        "eta Gamma Delta Theta Lambda Phi Psi Omega".split(),
        "αβγδεξθλμνπρστφψωηΓΔΘΛΦΨΩ",
        strict=True,
    )
)
OPERATORS = {
    "cdot": "·", "times": "×", "pm": "±", "approx": "≈", "le": "≤", "ge": "≥",
    "ne": "≠", "to": "→", "infty": "∞", "partial": "∂", "nabla": "∇", "int": "∫",
    "oint": "∮", "sum": "∑", "propto": "∝", "ll": "≪", "gg": "≫", "deg": "°",
}  # fmt: skip
FUNCTIONS = {"sin", "cos", "tan", "arcsin", "arctan", "cot", "ln", "log", "exp"}
TOKEN = re.compile(r"\\[a-zA-Z]+|\\.|\d+(?:\.\d+)?|\S")


class Parser:
    def __init__(self, source: str):
        self.source, self.tokens, self.at = source, [], 0
        for part in re.split(r"(\\text\{[^}]*\})", source):
            if part.startswith("\\text{"):
                self.tokens.append(("text", part[6:-1]))
            else:
                self.tokens += [("token", t) for t in TOKEN.findall(part)]

    def peek(self):
        return self.tokens[self.at] if self.at < len(self.tokens) else (None, None)

    def take(self):
        item = self.peek()
        self.at += 1
        return item

    def group(self) -> str:
        """A braced group or a single symbol."""
        if self.peek()[1] == "{":
            self.take()
            body = self.row("}")
            self.take()
            return f"<mrow>{body}</mrow>"
        return self.atom()

    def row(self, *stops: str) -> str:
        parts = []
        while self.peek()[0] and self.peek()[1] not in stops:
            parts.append(self.scripts(self.atom()))
        if stops and not self.peek()[0]:
            raise ValueError(f"missing {stops[0]} in {self.source!r}")
        return "".join(parts)

    def scripts(self, base: str) -> str:
        low = high = None
        while self.peek() in (("token", "_"), ("token", "^")):
            if self.take()[1] == "_":
                low = self.group()
            else:
                high = self.group()
        if low and high:
            return f"<msubsup>{base}{low}{high}</msubsup>"
        if low:
            return f"<msub>{base}{low}</msub>"
        return f"<msup>{base}{high}</msup>" if high else base

    def atom(self) -> str:
        kind, token = self.take()
        if token is None:
            raise ValueError(f"unfinished formula {self.source!r}")
        if kind == "text":
            return f"<mtext>{escape(token)}</mtext>"
        if token[0] != "\\":
            if token[0].isdigit():
                return f"<mn>{token}</mn>"
            if token.isalpha():
                return f"<mi>{token}</mi>"
            return f"<mo>{escape(token.replace('-', '−').replace(chr(39), '′'))}</mo>"
        name = token[1:]
        if name == "frac":
            return f"<mfrac>{self.group()}{self.group()}</mfrac>"
        if name == "sqrt":
            return f"<msqrt>{self.group()}</msqrt>"
        if name in {"bar", "vec", "dot"}:
            mark = {"bar": "‾", "vec": "→", "dot": "˙"}[name]
            return f'<mover accent="true">{self.group()}<mo stretchy="true">{mark}</mo></mover>'
        if name == "left":
            opening = self.take()[1]
            body = self.row("\\right")
            self.take()
            closing = self.take()[1]
            shown = "" if closing == "." else f"<mo>{closing}</mo>"
            return f"<mrow><mo>{opening}</mo>{body}{shown}</mrow>"
        if name in FUNCTIONS:
            gap = '<mspace width="0.15em"/>'
            return gap + self.scripts(f"<mi>{name}</mi>") + gap
        if name in GREEK:
            return f"<mi>{GREEK[name]}</mi>"
        if name in OPERATORS:
            return f"<mo>{OPERATORS[name]}</mo>"
        if name in {",", ";"}:
            return f'<mspace width="{"0.3em" if name == "," else "1.4em"}"/>'
        raise ValueError(f"unknown command {token} in {self.source!r}")


def convert(source: str, display: bool = False) -> str:
    parser = Parser(source)
    body = parser.row()
    style = ' display="block"' if display else ""
    return f"<math{style}><mrow>{body}</mrow></math>"
