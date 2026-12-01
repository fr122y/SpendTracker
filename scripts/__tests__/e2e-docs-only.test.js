// Runs the docs-only matcher embedded in .github/workflows/e2e.yml (step
// "Detect docs-only changes") on recorded inputs. The matcher lives in the
// protected workflow, not in a script a Pull Request could change unnoticed.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(__dirname, '../..')
const text = fs.readFileSync(
  path.join(root, '.github/workflows/e2e.yml'),
  'utf8'
)
const lines = text.split('\n')

/** Returns the dedented `run: |` block of the named step. */
function stepRun(name) {
  const at = lines.findIndex((l) => l.trim() === `- name: ${name}`)
  expect(at).toBeGreaterThan(-1)
  const runAt = lines.findIndex((l, i) => i > at && l.trim() === 'run: |')
  const indent = lines[runAt].indexOf('run') + 2
  const body = []
  for (const l of lines.slice(runAt + 1)) {
    if (l.trim() !== '' && l.search(/\S/) < indent) break
    body.push(l.slice(indent))
  }
  return body.join('\n')
}

const detect = stepRun('Detect docs-only changes')
function matcherSource() {
  const body = detect.split('\n')
  const start = body.findIndex((l) => l.includes("<<'JS'"))
  const end = body.findIndex((l, i) => i > start && l === 'JS')
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  return body.slice(start + 1, end).join('\n')
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-docs-only-'))
const script = path.join(dir, 'matcher.cjs')
fs.writeFileSync(script, matcherSource())
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const parseOutputs = (out) =>
  Object.fromEntries(
    out
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split(/=(.*)/s).slice(0, 2))
  )

/** Returns the matcher outputs for compare API file entries. */
function decide(entries) {
  const file = path.join(dir, 'compare.json')
  const files = entries.map((e) =>
    typeof e === 'string' ? { filename: e } : e
  )
  fs.writeFileSync(file, JSON.stringify({ files }))
  return parseOutputs(
    execFileSync('node', [script, file], { encoding: 'utf8' })
  )
}

describe('docs-only matcher', () => {
  it('skips a docs-only change', () => {
    const out = decide([
      'docs/engineering/a.md',
      'openspec/changes/x/tasks.md',
      'README.md',
      'docs/img.png',
    ])
    expect(out.run).toBe('false')
    expect(out.reason).toMatch(/docs-only/)
  })

  it.each([
    [['docs/a.md', 'src/x.ts']],
    [['.github/workflows/e2e.yml']],
    [['.github/pull_request_template.md']],
    [['scripts/ci/README.md']],
    [['e2e/README.md']],
    [['src/content/help.md']],
    [['package.json']],
    [['playwright.config.ts']],
    [['docs/../src/x.ts']],
    [['./docs/a.md']],
    [['docs//a.md']],
    [['/docs/a.md']],
    [['docs/a\nb.md']],
    [['a.md\ndocs/x']],
    [['docs/a "q".md']],
    [["docs/it's.md"]],
    [['docs/$(touch pwned).md']],
    [['docs/a\\b.md']],
  ])('runs for %j', (files) => {
    expect(decide(files).run).toBe('true')
  })

  it('accepts spaces in a docs file name', () => {
    expect(decide(['docs/my notes.md']).run).toBe('false')
  })

  it('runs for a rename out of code into docs', () => {
    const out = decide([
      { filename: 'docs/x.md', previous_filename: 'src/x.ts' },
    ])
    expect(out.run).toBe('true')
  })

  it('runs for an empty diff', () => {
    expect(decide([]).run).toBe('true')
  })

  it('runs at the 300-file cap of the compare API', () => {
    const many = Array.from({ length: 300 }, (_, i) => `docs/n${i}.md`)
    expect(decide(many).run).toBe('true')
    expect(decide(many.slice(1)).run).toBe('false')
  })

  it.each([['not json'], [''], ['{"files":null}'], ['{}']])(
    'runs for unreadable compare output %j',
    (content) => {
      const file = path.join(dir, 'bad.json')
      fs.writeFileSync(file, content)
      const out = execFileSync('node', [script, file], { encoding: 'utf8' })
      expect(out).toContain('run=true')
    }
  )

  it('runs when the compare file is missing', () => {
    const out = execFileSync('node', [script, path.join(dir, 'none')], {
      encoding: 'utf8',
    })
    expect(out).toContain('run=true')
  })
})

describe('Detect docs-only changes step', () => {
  const SHA_A = 'a'.repeat(40)
  const SHA_B = 'b'.repeat(40)
  /** Runs the whole step with a stub `gh` that prints `ghOut` or fails. */
  function step({ base = SHA_A, head = SHA_B, ghOut, ghFails = false }) {
    const bin = fs.mkdtempSync(path.join(dir, 'bin-'))
    const calls = path.join(bin, 'calls')
    fs.writeFileSync(
      path.join(bin, 'gh'),
      `#!/bin/bash\necho "$*" >> "${calls}"\n${
        ghFails ? 'echo partial; exit 1' : `cat "${path.join(bin, 'out')}"`
      }\n`,
      { mode: 0o755 }
    )
    fs.writeFileSync(path.join(bin, 'out'), ghOut ?? '')
    const output = path.join(bin, 'github-output')
    fs.writeFileSync(output, '')
    execFileSync('bash', ['-e', '-o', 'pipefail', '-c', detect], {
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        PR_NUMBER: '7',
        BASE_SHA: base,
        HEAD_SHA: head,
        GITHUB_REPOSITORY: 'o/r',
        RUNNER_TEMP: bin,
        GITHUB_OUTPUT: output,
      },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const called = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : ''
    return { ...parseOutputs(fs.readFileSync(output, 'utf8')), called }
  }
  const docs = JSON.stringify({ files: [{ filename: 'docs/a.md' }] })

  it('compares the exact base and head commits of the event', () => {
    const out = step({ ghOut: docs })
    expect(out.run).toBe('false')
    expect(out.called).toContain(`repos/o/r/compare/${SHA_A}...${SHA_B}`)
  })

  it('runs when the API call fails', () => {
    expect(step({ ghFails: true }).run).toBe('true')
  })

  it.each([
    ['missing base', { base: '' }],
    ['missing head', { head: '' }],
    ['non-hex head', { head: `${'c'.repeat(39)};` }],
  ])('runs without calling the API on %s', (_n, shas) => {
    const out = step({ ...shas, ghOut: docs })
    expect(out.run).toBe('true')
    expect(out.called).toBe('')
  })
})

describe('e2e workflow shape', () => {
  it('keeps the required check name on the aggregate job', () => {
    expect(text).toMatch(/\n {2}slot:\n {4}name: slot\n/)
    expect(text).toMatch(
      /\n {2}e2e-shard:\n {4}name: e2e-shard \$\{\{ matrix\.shard \}\}\n/
    )
    expect(text).toMatch(
      /\n {2}e2e:\n {4}name: e2e\n {4}needs: \[slot, e2e-shard\]\n {4}if: always\(\)\n/
    )
    expect(text).toContain('      fail-fast: false\n')
  })

  it('has no paths filter on pull_request', () => {
    expect(text).not.toMatch(/^\s*paths(-ignore)?:/m)
  })
})

describe('aggregate e2e job', () => {
  const run = stepRun('Check the shard results')
  const outcome = (env) => {
    try {
      execFileSync('bash', ['-c', run], {
        env: { PATH: process.env.PATH, ...env },
        encoding: 'utf8',
      })
      return 'pass'
    } catch {
      return 'fail'
    }
  }
  const ok = {
    SLOT_RESULT: 'success',
    RUN: 'true',
    REASON: 'code or CI files changed',
  }

  it.each([
    [
      'all shards pass (or superseded)',
      { ...ok, SHARDS_RESULT: 'success' },
      'pass',
    ],
    ['a shard fails or times out', { ...ok, SHARDS_RESULT: 'failure' }, 'fail'],
    ['a shard is cancelled', { ...ok, SHARDS_RESULT: 'cancelled' }, 'fail'],
    [
      'shards skipped without docs-only',
      { ...ok, SHARDS_RESULT: 'skipped' },
      'fail',
    ],
    [
      'docs-only skip',
      {
        ...ok,
        RUN: 'false',
        REASON: 'docs-only change',
        SHARDS_RESULT: 'skipped',
      },
      'pass',
    ],
    [
      'docs-only but shards ran',
      { ...ok, RUN: 'false', SHARDS_RESULT: 'success' },
      'fail',
    ],
    [
      'slot job failed',
      { SLOT_RESULT: 'failure', RUN: '', SHARDS_RESULT: 'skipped' },
      'fail',
    ],
    [
      'slot job cancelled',
      { SLOT_RESULT: 'cancelled', RUN: '', SHARDS_RESULT: 'skipped' },
      'fail',
    ],
  ])('%s', (_name, env, expected) => {
    expect(outcome(env)).toBe(expected)
  })
})
