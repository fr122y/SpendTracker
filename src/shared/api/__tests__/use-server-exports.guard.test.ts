import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative } from 'path'

import ts from 'typescript'

// Every export of a 'use server' module is a client-callable Server Action.
// An exported function that accepts a caller-supplied identity (userId,
// ownerId, ...) lets any client act as any user, so permission helpers belong
// in server-only modules instead.

const SRC_ROOT = join(__dirname, '..', '..', '..')

const IDENTITY_PARAM = /(^|[a-z])(user|owner|member|actor)Id$|^uid$/i

// Hits judged legitimate, as `relative/path.ts:exportName`. Keep each entry
// narrow and explain why the parameter is not a caller identity.
const ALLOWLIST = new Set<string>([])

type FunctionLike =
  | ts.FunctionDeclaration
  | ts.ArrowFunction
  | ts.FunctionExpression

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry)
    if (statSync(fullPath).isDirectory()) {
      return entry === 'node_modules' ? [] : listSourceFiles(fullPath)
    }
    return /\.(ts|tsx)$/.test(entry) ? [fullPath] : []
  })
}

function parse(source: string): ts.SourceFile {
  return ts.createSourceFile(
    'module.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
}

export function isUseServerModule(source: string): boolean {
  const [first] = parse(source).statements
  return (
    !!first &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === 'use server'
  )
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return (
    (ts.canHaveModifiers(node) &&
      ts.getModifiers(node)?.some((m) => m.kind === kind)) ||
    false
  )
}

function asFunction(node: ts.Node | undefined): FunctionLike | undefined {
  if (!node) return undefined
  if (ts.isParenthesizedExpression(node)) return asFunction(node.expression)
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node)
  ) {
    return node
  }
  return undefined
}

function paramNames(name: ts.BindingName): string[] {
  if (ts.isIdentifier(name)) return [name.text]
  return name.elements.flatMap((element) =>
    ts.isOmittedExpression(element) ? [] : paramNames(element.name)
  )
}

/** Returns `exportName(line)` for each exported function taking an identity param. */
export function findIdentityParamExports(source: string): string[] {
  const file = parse(source)
  const locals = new Map<string, FunctionLike>()
  const exported: Array<[string, FunctionLike | undefined, ts.Node]> = []

  for (const statement of file.statements) {
    const isExported = hasModifier(statement, ts.SyntaxKind.ExportKeyword)
    const isDefault = hasModifier(statement, ts.SyntaxKind.DefaultKeyword)

    if (ts.isFunctionDeclaration(statement)) {
      const name = statement.name?.text ?? 'default'
      locals.set(name, statement)
      if (isExported) {
        exported.push([isDefault ? 'default' : name, statement, statement])
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        const fn = asFunction(declaration.initializer)
        if (fn) locals.set(declaration.name.text, fn)
        if (isExported) exported.push([declaration.name.text, fn, declaration])
      }
    }
  }

  for (const statement of file.statements) {
    if (ts.isExportAssignment(statement)) {
      const expr = statement.expression
      const fn =
        asFunction(expr) ??
        (ts.isIdentifier(expr) ? locals.get(expr.text) : undefined)
      exported.push(['default', fn, statement])
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        const local = (element.propertyName ?? element.name).text
        exported.push([element.name.text, locals.get(local), element])
      }
    }
  }

  return exported.flatMap(([name, fn, node]) => {
    const hit = fn?.parameters.some((param) =>
      paramNames(param.name).some((p) => IDENTITY_PARAM.test(p))
    )
    if (!hit) return []
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1
    return [`${name}(${line})`]
  })
}

describe('findIdentityParamExports', () => {
  it.each([
    ['plain function', `export async function a(userId: string) {}`],
    ['arrow const', `export const a = async (x: string, userId: string) => {}`],
    ['export list', `async function h(userId: string) {}\nexport { h as a }`],
    ['default function', `export default async function (userId: string) {}`],
    ['default identifier', `const h = (userId: string) => 1\nexport default h`],
    [
      'types with parentheses',
      `export async function a(cb: (x: number) => void, ownerId: string) {}`,
    ],
    ['ownerId', `export function a(ownerId: string) {}`],
    ['memberUserId', `export function a(memberUserId: string) {}`],
    ['targetUserId', `export function a(targetUserId: string) {}`],
    ['actorId', `export function a(actorId: string) {}`],
    ['uid', `export function a(uid: string) {}`],
    ['destructured', `export function a({ userId }: { userId: string }) {}`],
  ])('flags %s', (_label, source) => {
    expect(findIdentityParamExports(source)).toHaveLength(1)
  })

  it('does not flag resource ids or non-exported helpers', () => {
    const source = `
      async function helper(userId: string) {}
      export async function a(sharedBudgetId: string, categoryId: string) {}
      export const b = (projectId: string) => helper(projectId)
    `
    expect(findIdentityParamExports(source)).toEqual([])
  })

  it('detects the directive only as the first statement', () => {
    expect(isUseServerModule(`// c\n'use server'\nexport {}`)).toBe(true)
    expect(isUseServerModule(`import x from 'y'\n'use server'`)).toBe(false)
  })
})

describe("'use server' modules", () => {
  const useServerFiles = listSourceFiles(SRC_ROOT).filter((file) =>
    isUseServerModule(readFileSync(file, 'utf8'))
  )

  it('are found by the scan', () => {
    expect(useServerFiles.length).toBeGreaterThan(0)
  })

  it('export no function that takes a caller-supplied identity', () => {
    const violations = useServerFiles.flatMap((file) => {
      const path = relative(SRC_ROOT, file)
      return findIdentityParamExports(readFileSync(file, 'utf8'))
        .filter((hit) => !ALLOWLIST.has(`${path}:${hit.split('(')[0]}`))
        .map((hit) => `${path}: ${hit}`)
    })

    expect(violations).toEqual([])
  })
})
