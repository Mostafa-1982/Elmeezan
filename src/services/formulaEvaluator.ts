/**
 * Safe deterministic arithmetic evaluator for BOQ dimension formulas.
 * Parses written formulas such as:
 *   "4 قواعد × 1.80 × 1.80 × 0.50 = 6.48 م3"
 *   "صافي (120.50 - 14.20) × 3.20 م = 340.16 م³"
 *   "F1: 4 × 1.80 × 1.80 × 0.50 + F2: 2 × 2.00 × 2.00 × 0.60 = 11.28"
 * Ensures QTY is programmatically locked to the arithmetic expression whenever
 * valid mathematical operators are present, without eval or Function.
 */

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'paren'; value: '(' | ')' };

function tokenizeArithmetic(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let start = i;
      let dotCount = 0;
      while (
        i < expr.length &&
        ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')
      ) {
        if (expr[i] === '.') dotCount++;
        i++;
      }
      if (dotCount > 1) return null;
      const numStr = expr.slice(start, i);
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: 'num', value: val });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }

    // Any unexpected character invalidates strict arithmetic parsing
    return null;
  }

  return tokens;
}

function parseTokens(tokens: Token[]): number | null {
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;

    while (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = consume()!.value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;

    while (peek()?.type === 'op' && (peek()!.value === '*' || peek()!.value === '/')) {
      const op = consume()!.value;
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (Math.abs(right) < 1e-9) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    const tok = peek();
    if (!tok) return null;

    if (tok.type === 'op' && tok.value === '+') {
      consume();
      return parseFactor();
    }
    if (tok.type === 'op' && tok.value === '-') {
      consume();
      const inner = parseFactor();
      return inner === null ? null : -inner;
    }
    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const inner = parseExpr();
      if (inner === null) return null;
      const close = peek();
      if (!close || close.type !== 'paren' || close.value !== ')') return null;
      consume();
      return inner;
    }
    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    return null;
  };

  const result = parseExpr();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

function preprocessFormulaSegment(raw: string): string {
  let s = raw
    .replace(/٫/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/،/g, '+')
    .replace(/[;]/g, '+')
    // Strip structural/architectural schedule prefixes before colons, e.g. "F1:", "C2:", "MH4A:", "D02:"
    .replace(/\b[A-Za-z]{1,4}\d+[A-Za-z]?\s*:/g, ' ')
    // Strip pipe separators between zones after labeling, e.g. "مبنى رئيسي: ... | ملاحق: ..." -> "+"
    .replace(/\|/g, '+')
    // Strip unit suffixes attached to numbers (e.g. 6.48م3, 3.20m, 200mm -> keep careful not to strip standalone multipliers)
    .replace(/(\d(?:\.\d+)?)\s*(?:م3|م³|م2|م²|م\.ط|م|m3|m³|m2|m²|LM|L\.M\.|R\.M\.|No\.|LS|سم|مم|cm|mm|m)\b/gi, '$1')
    // Strip unit prefixes/words & Arabic descriptive labels
    .replace(/[\u0600-\u06FF]+/g, ' ')
    // Strip non-math English labels (e.g., "Main Building:", "Annex:", "Total", "ftg")
    .replace(/\b[A-Za-z_]+\b/g, ' ')
    .replace(/:/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove leading/trailing stray '+' from stripped zone labels
  s = s.replace(/^\+\s*/, '').replace(/\s*\+$/, '').trim();
  return s;
}

/**
 * Evaluates arithmetic from a dimension formula string.
 * Returns null if the formula does not represent a deterministic arithmetic
 * expression with at least one operator (prevents accidentally treating a block
 * thickness or count description without arithmetic as an evaluated quantity).
 */
export function evaluateDimensionFormula(formula: string | undefined): number | null {
  if (!formula || typeof formula !== 'string') return null;
  const trimmed = formula.trim();
  if (!trimmed || trimmed === '—') return null;

  // Skip formulas explicitly marking incomplete/missing dimensions or zero applicability
  if (
    trimmed.includes('ينقص') ||
    trimmed.includes('غير مكتمل') ||
    trimmed.includes('بند مقطوع قياسي')
  ) {
    return null;
  }

  // If multi-zone clauses separated by "|" exist, evaluate each clause independently and sum
  if (trimmed.includes('|')) {
    const parts = trimmed.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      let sum = 0;
      let evaluatedAny = false;
      for (const part of parts) {
        const sub = evaluateDimensionFormula(part);
        if (sub !== null) {
          sum += sub;
          evaluatedAny = true;
        }
      }
      if (evaluatedAny) {
        return Math.round(Math.max(0, sum) * 1000) / 1000;
      }
    }
  }

  // Take left-hand side before '=' if equation format is used
  const eqIndex = trimmed.lastIndexOf('=');
  const candidateLhs =
    eqIndex > 0 ? trimmed.slice(0, eqIndex).trim() : trimmed;

  const cleaned = preprocessFormulaSegment(candidateLhs);
  if (!cleaned) return null;

  // Require at least one mathematical operator (* / + -) so plain labels like "200mm" don't false-trigger
  const hasOperator = /[*\/+\-]/.test(cleaned.replace(/^[\-+]/, ''));
  if (!hasOperator) {
    return null;
  }

  const tokens = tokenizeArithmetic(cleaned);
  if (!tokens || tokens.length === 0) return null;

  const value = parseTokens(tokens);
  if (value === null || value < 0) return null;
  return Math.round(value * 1000) / 1000;
}

/**
 * Extracts a preserved excavation footprint area (m²) when depth (m) is missing
 * on Section 02 Excavation items, so UI can prompt for depth rather than losing area.
 */
export function extractPreservedAreaSqm(
  formula?: string,
  missingNote?: string
): number | null {
  const combined = `${formula || ''} ${missingNote || ''}`;
  const lower = combined.toLowerCase();
  if (
    !lower.includes('م2') &&
    !lower.includes('م²') &&
    !lower.includes('m2') &&
    !lower.includes('m²') &&
    !lower.includes('مساحة')
  ) {
    return null;
  }
  const match = combined.match(/(\d+(?:\.\d+)?)\s*(?:م2|م²|m2|m²)/i);
  if (match && match[1]) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) {
      return Math.round(val * 1000) / 1000;
    }
  }
  const areaPrefixMatch = combined.match(/مساحة[^0-9]*(\d+(?:\.\d+)?)/i);
  if (areaPrefixMatch && areaPrefixMatch[1]) {
    const val = Number(areaPrefixMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return Math.round(val * 1000) / 1000;
    }
  }
  return null;
}
