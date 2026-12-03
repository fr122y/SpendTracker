/**
 * Safe math expression evaluator using recursive descent parsing.
 * Supports: +, -, *, /, parentheses, decimals (both . and , as separators)
 * Does NOT use eval() for security.
 */

type Token =
  | { type: 'number'; value: number }
  | { type: 'operator'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' }

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = []
  // Normalize: remove spaces, replace comma with dot for decimals
  const normalized = expr.replace(/\s/g, '').replace(/,/g, '.')
  let i = 0

  while (i < normalized.length) {
    const char = normalized[i]

    // Number (including decimals). A minus in a unary position joins the
    // number only when a digit or `.` follows it; before `(` it stays an
    // operator that `factor` reads as a unary minus.
    if (
      /[\d.]/.test(char) ||
      (char === '-' &&
        /[\d.]/.test(normalized[i + 1] ?? '') &&
        (tokens.length === 0 ||
          tokens[tokens.length - 1].type === 'lparen' ||
          tokens[tokens.length - 1].type === 'operator'))
    ) {
      let numStr = ''

      // Handle leading minus for negative numbers
      if (char === '-') {
        numStr = '-'
        i++
      }

      while (i < normalized.length && /[\d.]/.test(normalized[i])) {
        numStr += normalized[i]
        i++
      }

      // A whole token must be one number: `1.2.3` or a lone `.` is invalid,
      // not a partial parse.
      if (!/^-?(\d+\.?\d*|\.\d+)$/.test(numStr)) {
        return null
      }
      const value = Number(numStr)
      if (isNaN(value)) {
        return null
      }
      tokens.push({ type: 'number', value })
      continue
    }

    // Operators
    if (char === '+' || char === '-' || char === '*' || char === '/') {
      tokens.push({ type: 'operator', value: char })
      i++
      continue
    }

    // Parentheses
    if (char === '(') {
      tokens.push({ type: 'lparen' })
      i++
      continue
    }

    if (char === ')') {
      tokens.push({ type: 'rparen' })
      i++
      continue
    }

    // Unknown character
    return null
  }

  return tokens
}

class Parser {
  private tokens: Token[]
  private pos: number = 0
  /** Set when a `/` meets a zero divisor anywhere in the expression. */
  dividedByZero = false
  /** Set when the tokens do not form a complete expression. */
  malformed = false

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private current(): Token | undefined {
    return this.tokens[this.pos]
  }

  private consume(): Token {
    return this.tokens[this.pos++]
  }

  // Grammar:
  // expression = term (('+' | '-') term)*
  // term = factor (('*' | '/') factor)*
  // factor = number | '-' '(' expression ')' | '(' expression ')'

  parse(): number {
    const result = this.expression()
    if (this.current() !== undefined) {
      // Unexpected tokens remaining
      this.malformed = true
      return NaN
    }
    return result
  }

  private expression(): number {
    let result = this.term()

    while (this.current()?.type === 'operator') {
      const op = this.current() as {
        type: 'operator'
        value: '+' | '-' | '*' | '/'
      }
      if (op.value !== '+' && op.value !== '-') {
        break
      }
      this.consume()
      const right = this.term()
      if (op.value === '+') {
        result += right
      } else {
        result -= right
      }
    }

    return result
  }

  private term(): number {
    let result = this.factor()

    while (this.current()?.type === 'operator') {
      const op = this.current() as {
        type: 'operator'
        value: '+' | '-' | '*' | '/'
      }
      if (op.value !== '*' && op.value !== '/') {
        break
      }
      this.consume()
      const right = this.factor()
      if (op.value === '*') {
        result *= right
      } else {
        if (right === 0) this.dividedByZero = true
        result /= right
      }
    }

    return result
  }

  private factor(): number {
    const token = this.current()

    if (!token) {
      this.malformed = true
      return NaN
    }

    // Unary minus, only before a parenthesis: `-(2+3)`. A minus before a
    // digit is already part of the number token.
    if (
      token.type === 'operator' &&
      token.value === '-' &&
      this.tokens[this.pos + 1]?.type === 'lparen'
    ) {
      this.consume()
      return -this.factor()
    }

    if (token.type === 'number') {
      this.consume()
      return token.value
    }

    if (token.type === 'lparen') {
      this.consume() // consume '('
      const result = this.expression()
      if (this.current()?.type !== 'rparen') {
        this.malformed = true
        return NaN // unmatched parenthesis
      }
      this.consume() // consume ')'
      return result
    }

    this.malformed = true
    return NaN
  }
}

function parseExpression(expr: string): Parser | null {
  if (!expr || expr.trim() === '') {
    return null
  }

  const tokens = tokenize(expr)
  if (!tokens || tokens.length === 0) {
    return null
  }

  return new Parser(tokens)
}

/**
 * Evaluates a mathematical expression string safely.
 *
 * @param expr - Mathematical expression (e.g., "500+50", "(100+50)*2")
 * @returns The evaluated result, or NaN for invalid expressions
 *
 * @example
 * evaluateMathExpression('5+3')      // 8
 * evaluateMathExpression('2+3*4')    // 14
 * evaluateMathExpression('(2+3)*4')  // 20
 * evaluateMathExpression('10.5+0.5') // 11
 * evaluateMathExpression('abc')      // NaN
 */
export function evaluateMathExpression(expr: string): number {
  return parseExpression(expr)?.parse() ?? NaN
}

/**
 * True when the expression is complete and divides by zero somewhere:
 * `1/0`, `0/0`, `1/(2-2)`. An incomplete expression such as `1/0+` is false.
 */
export function isDivisionByZeroExpression(expr: string): boolean {
  const parser = parseExpression(expr)
  if (!parser) return false
  parser.parse()
  return parser.dividedByZero && !parser.malformed
}
