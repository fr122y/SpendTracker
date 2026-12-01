// Runs the docs-only matcher embedded in .github/workflows/e2e.yml (step
// "Detect docs-only changes") on recorded inputs. The matcher lives in the
// protected workflow, not in a script a Pull Request could change unnoticed.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import YAML from 'js-yaml'

const root = path.resolve(__dirname, '../..')
const workflow = YAML.load(
  fs.readFileSync(path.join(root, '.github/workflows/e2e.yml'), 'utf8')
)

function matcherSource() {
  const step = workflow.jobs.slot.steps.find(
    (s) => s.name === 'Detect docs-only changes'
  )
  const lines = step.run.split('\n')
  const start = lines.findIndex((l) => l.includes("<<'JS'"))
  const end = lines.findIndex((l, i) => i > start && l === 'JS')
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  return lines.slice(start + 1, end).join('\n')
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-docs-only-'))
const script = path.join(dir, 'matcher.cjs')
fs.writeFileSync(script, matcherSource())
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

/** Returns the step outputs for a list of API entries. */
function decide(entries, expected = entries.length) {
  const list = path.join(dir, 'files.jsonl')
  fs.writeFileSync(
    list,
    entries
      .map((e) =>
        typeof e === 'string'
          ? JSON.stringify({ filename: e })
          : JSON.stringify(e)
      )
      .join('\n') + (entries.length ? '\n' : '')
  )
  const out = execFileSync('node', [script, list, String(expected)], {
    encoding: 'utf8',
  })
  return Object.fromEntries(
    out
      .trim()
      .split('\n')
      .map((l) => l.split(/=(.*)/s).slice(0, 2))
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
    expect(decide([], 0).run).toBe('true')
  })

  it('runs when the list is shorter than changed_files', () => {
    expect(decide(['docs/a.md'], 2).run).toBe('true')
  })

  it('runs when the file count is unknown', () => {
    expect(decide(['docs/a.md'], 'unknown').run).toBe('true')
  })

  it('runs on an unreadable entry', () => {
    const list = path.join(dir, 'bad.jsonl')
    fs.writeFileSync(list, 'not json\n')
    const out = execFileSync('node', [script, list, '1'], { encoding: 'utf8' })
    expect(out).toContain('run=true')
  })

  it('runs when the list file is missing', () => {
    const out = execFileSync('node', [script, path.join(dir, 'none'), '1'], {
      encoding: 'utf8',
    })
    expect(out).toContain('run=true')
  })
})

describe('e2e workflow shape', () => {
  it('keeps the required check name on the aggregate job', () => {
    expect(workflow.jobs.e2e.name).toBe('e2e')
    expect(workflow.jobs.e2e.if).toBe('always()')
    expect(workflow.jobs.e2e.needs).toEqual(['slot', 'e2e-shard'])
    expect(workflow.jobs.slot.name).toBe('slot')
    expect(workflow.jobs['e2e-shard'].name).not.toMatch(/^e2e(\s|$)/)
    expect(workflow.jobs['e2e-shard'].strategy['fail-fast']).toBe(false)
  })

  it('has no paths filter on pull_request', () => {
    expect(workflow.on.pull_request.paths).toBeUndefined()
    expect(workflow.on.pull_request['paths-ignore']).toBeUndefined()
  })
})

describe('aggregate e2e job', () => {
  const run = workflow.jobs.e2e.steps[0].run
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
