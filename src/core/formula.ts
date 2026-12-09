/**
 * Small, safe formula language for calculated columns.
 *
 * Only what the source workbooks actually use: arithmetic, comparisons,
 * IF / AND / OR / NOT, SUM / AVERAGE / MIN / MAX / ROUND / COUNT, and
 * references to other keys of the same row (or block). No eval, no access
 * to anything outside the scope object passed in.
 *
 * Excel semantics kept on purpose: a blank reference counts as 0 in
 * arithmetic, so "=(J3*0.2)*(I3*0.3)*(H3*0.5)*100" on an empty row gives 0,
 * exactly like the source file. Templates can opt out per column with
 * `blankWhenInputsBlank`.
 */

export type Value = number | string | boolean | null;
export type Scope = Record<string, unknown>;

type Node =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "ref"; name: string }
  | { t: "un"; op: "-" | "+"; e: Node }
  | { t: "bin"; op: string; l: Node; r: Node }
  | { t: "call"; fn: string; args: Node[] };

type Tok = { k: "num" | "str" | "id" | "op" | "(" | ")" | ","; v: string };

export class FormulaError extends Error {}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      out.push({ k: "num", v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j++;
      if (j >= src.length) throw new FormulaError("Unterminated string");
      out.push({ k: "str", v: src.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ k: "id", v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") {
      out.push({ k: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/<>=&".includes(c)) {
      out.push({ k: "op", v: c });
      i++;
      continue;
    }
    if (c === "(" || c === ")" || c === ",") {
      out.push({ k: c, v: c });
      i++;
      continue;
    }
    throw new FormulaError(`Unexpected character "${c}"`);
  }
  return out;
}

const PREC: Record<string, number> = {
  "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1,
  "&": 2,
  "+": 3, "-": 3,
  "*": 4, "/": 4,
};

export function parseFormula(src: string): Node {
  const toks = tokenize(src.replace(/^=/, ""));
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];

  function primary(): Node {
    const t = next();
    if (!t) throw new FormulaError("Unexpected end of formula");
    if (t.k === "num") {
      const v = Number(t.v);
      if (Number.isNaN(v)) throw new FormulaError(`Bad number ${t.v}`);
      return { t: "num", v };
    }
    if (t.k === "str") return { t: "str", v: t.v };
    if (t.k === "op" && (t.v === "-" || t.v === "+")) return { t: "un", op: t.v, e: primary() };
    if (t.k === "(") {
      const e = expr(0);
      if (next()?.k !== ")") throw new FormulaError("Missing )");
      return e;
    }
    if (t.k === "id") {
      if (peek()?.k === "(") {
        next();
        const args: Node[] = [];
        if (peek()?.k !== ")") {
          for (;;) {
            args.push(expr(0));
            if (peek()?.k === ",") {
              next();
              continue;
            }
            break;
          }
        }
        if (next()?.k !== ")") throw new FormulaError("Missing ) after arguments");
        const fn = t.v.toUpperCase();
        if (!Object.hasOwn(FUNCS, fn)) throw new FormulaError(`Unknown function ${t.v}`);
        return { t: "call", fn, args };
      }
      return { t: "ref", name: t.v };
    }
    throw new FormulaError(`Unexpected "${t.v}"`);
  }

  function expr(minPrec: number): Node {
    let left = primary();
    for (;;) {
      const t = peek();
      if (!t || t.k !== "op") break;
      const prec = PREC[t.v];
      if (prec === undefined || prec < minPrec) break;
      next();
      const right = expr(prec + 1);
      left = { t: "bin", op: t.v, l: left, r: right };
    }
    return left;
  }

  const tree = expr(0);
  if (p !== toks.length) throw new FormulaError(`Unexpected "${toks[p].v}"`);
  return tree;
}

export function isBlank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

/** Excel-like coercion: blank → 0, numeric strings → number, "12,5" → 12.5. */
export function toNumber(v: unknown): number {
  if (isBlank(v)) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(String(v).trim().replace(",", "."));
  if (Number.isNaN(n)) throw new FormulaError(`"${v}" is not a number`);
  return n;
}

const truthy = (v: Value) => (typeof v === "number" ? v !== 0 : Boolean(v));

const FUNCS: Record<string, (args: Value[]) => Value> = {
  IF: (a) => (truthy(a[0]) ? (a[1] ?? true) : (a[2] ?? false)),
  AND: (a) => a.every(truthy),
  OR: (a) => a.some(truthy),
  NOT: (a) => !truthy(a[0]),
  SUM: (a) => a.reduce<number>((s, v) => s + toNumber(v), 0),
  AVERAGE: (a) => {
    const nums = a.filter((v) => !isBlank(v)).map(toNumber);
    if (!nums.length) throw new FormulaError("AVERAGE of nothing");
    return nums.reduce((s, v) => s + v, 0) / nums.length;
  },
  MIN: (a) => Math.min(...a.map(toNumber)),
  MAX: (a) => Math.max(...a.map(toNumber)),
  ROUND: (a) => {
    const f = 10 ** toNumber(a[1] ?? 0);
    return Math.round(toNumber(a[0]) * f) / f;
  },
  COUNT: (a) => a.filter((v) => !isBlank(v)).length,
  ISBLANK: (a) => isBlank(a[0]),
};

function evalNode(n: Node, scope: Scope): Value {
  switch (n.t) {
    case "num":
    case "str":
      return n.v;
    case "ref": {
      if (!Object.hasOwn(scope, n.name)) throw new FormulaError(`Unknown reference ${n.name}`);
      const v = scope[n.name];
      if (isBlank(v)) return null;
      if (typeof v === "number" || typeof v === "boolean") return v;
      const s = String(v);
      const num = Number(s.trim().replace(",", "."));
      return Number.isNaN(num) ? s : num;
    }
    case "un": {
      const v = toNumber(evalNode(n.e, scope));
      return n.op === "-" ? -v : v;
    }
    case "call":
      if (n.fn === "IF") {
        // Lazy branches, like Excel.
        const c = evalNode(n.args[0], scope);
        if (truthy(c)) return n.args[1] ? evalNode(n.args[1], scope) : true;
        return n.args[2] ? evalNode(n.args[2], scope) : false;
      }
      return FUNCS[n.fn](n.args.map((a) => evalNode(a, scope)));
    case "bin": {
      const l = evalNode(n.l, scope);
      const r = evalNode(n.r, scope);
      switch (n.op) {
        case "+": return toNumber(l) + toNumber(r);
        case "-": return toNumber(l) - toNumber(r);
        case "*": return toNumber(l) * toNumber(r);
        case "/": {
          const d = toNumber(r);
          if (d === 0) throw new FormulaError("#DIV/0!");
          return toNumber(l) / d;
        }
        case "&": return `${l ?? ""}${r ?? ""}`;
        default: return compare(n.op, l, r);
      }
    }
  }
}

function compare(op: string, l: Value, r: Value): boolean {
  const bothNum =
    (typeof l === "number" || l === null) && (typeof r === "number" || r === null);
  const a = bothNum ? toNumber(l) : String(l ?? "");
  const b = bothNum ? toNumber(r) : String(r ?? "");
  switch (op) {
    case "=": return a === b;
    case "<>": return a !== b;
    case "<": return a < b;
    case ">": return a > b;
    case "<=": return a <= b;
    case ">=": return a >= b;
  }
  throw new FormulaError(`Unknown operator ${op}`);
}

const cache = new Map<string, Node>();

export function evaluate(formula: string, scope: Scope): Value {
  let tree = cache.get(formula);
  if (!tree) {
    tree = parseFormula(formula);
    cache.set(formula, tree);
  }
  return evalNode(tree, scope);
}

/** Names a formula refers to (used for blankWhenInputsBlank and validation). */
export function references(formula: string): string[] {
  const out = new Set<string>();
  const walk = (n: Node) => {
    if (n.t === "ref") out.add(n.name);
    else if (n.t === "un") walk(n.e);
    else if (n.t === "bin") {
      walk(n.l);
      walk(n.r);
    } else if (n.t === "call") n.args.forEach(walk);
  };
  walk(parseFormula(formula));
  return [...out];
}
