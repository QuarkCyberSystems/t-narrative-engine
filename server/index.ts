/**
 * T Narrative Engine file server.
 *
 * A project is a plain folder of small JSON files plus an assets/ directory.
 * The server manages multiple projects:
 *
 *   - ./story (or STORY_DIR)      — the default/legacy project location
 *   - ./projects/<name>/          — additional projects (or PROJECTS_DIR)
 *
 * Endpoints:
 *   GET  /api/project             — read the ACTIVE project → { rev, files }
 *   POST /api/save                — atomically write/delete JSON files
 *   POST /api/assets              — store an uploaded image
 *   GET  /assets/*                — serve the active project's images
 *   GET  /api/projects            — list all known projects
 *   POST /api/projects/select     — switch the active project
 *   POST /api/projects/create     — create a new empty project and switch
 *
 * A per-project monotonically increasing `rev` guards against two machines
 * (or two windows) silently overwriting each other: every save must present
 * the rev it loaded; a mismatch returns 409. Before the first write of each
 * server run, a project's JSON files are snapshotted into <project>/.backups/.
 */
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const PORT = Number(process.env.PORT ?? 4747)
const ROOT = process.cwd()
const DEFAULT_STORY_DIR = process.env.STORY_DIR ?? path.resolve(ROOT, 'story')
const PROJECTS_DIR = process.env.PROJECTS_DIR ?? path.resolve(ROOT, 'projects')
const MAX_BACKUPS = 10

// Only these paths may be written through /api/save.
const SAFE_JSON_PATH = /^(project|variables|assets)\.json$|^(scenes|characters|voices|evidence|cards|profiles)\/[A-Za-z0-9_-]+\.json$/

let currentDir = DEFAULT_STORY_DIR
const revs = new Map<string, number>()
const snapshotTaken = new Set<string>()

const rev = () => revs.get(currentDir) ?? 1
const bumpRev = () => revs.set(currentDir, rev() + 1)
const assetsDir = () => path.join(currentDir, 'assets')

fs.mkdirSync(assetsDir(), { recursive: true })

/** Every directory that currently contains a project.json. */
function knownProjects(): string[] {
  const dirs: string[] = []
  if (fs.existsSync(path.join(DEFAULT_STORY_DIR, 'project.json'))) dirs.push(DEFAULT_STORY_DIR)
  if (fs.existsSync(PROJECTS_DIR)) {
    for (const name of fs.readdirSync(PROJECTS_DIR)) {
      const dir = path.join(PROJECTS_DIR, name)
      if (fs.existsSync(path.join(dir, 'project.json'))) dirs.push(dir)
    }
  }
  if (!dirs.includes(currentDir) && fs.existsSync(path.join(currentDir, 'project.json')))
    dirs.push(currentDir)
  return dirs
}

function projectTitle(dir: string): string {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'))
    return typeof meta.title === 'string' ? meta.title : path.basename(dir)
  } catch {
    return path.basename(dir)
  }
}

function listProjectFiles(dir: string): string[] {
  const files: string[] = []
  for (const name of ['project.json', 'variables.json', 'assets.json']) {
    if (fs.existsSync(path.join(dir, name))) files.push(name)
  }
  for (const sub of ['scenes', 'characters', 'voices', 'evidence', 'cards', 'profiles']) {
    const abs = path.join(dir, sub)
    if (!fs.existsSync(abs)) continue
    for (const f of fs.readdirSync(abs)) {
      if (f.endsWith('.json')) files.push(`${sub}/${f}`)
    }
  }
  return files
}

function takeSnapshot() {
  if (snapshotTaken.has(currentDir)) return
  snapshotTaken.add(currentDir)
  const backups = path.join(currentDir, '.backups')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dest = path.join(backups, stamp)
  for (const rel of listProjectFiles(currentDir)) {
    const target = path.join(dest, rel)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(currentDir, rel), target)
  }
  if (fs.existsSync(backups)) {
    const snaps = fs.readdirSync(backups).sort()
    while (snaps.length > MAX_BACKUPS) {
      const oldest = snaps.shift()!
      fs.rmSync(path.join(backups, oldest), { recursive: true, force: true })
    }
  }
}

function atomicWrite(abs: string, content: string) {
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  const tmp = `${abs}.tmp-${process.pid}`
  fs.writeFileSync(tmp, content)
  fs.renameSync(tmp, abs)
}

const app = express()
app.use(express.json({ limit: '50mb' }))

app.get('/api/project', (_req, res) => {
  const files: Record<string, unknown> = {}
  for (const rel of listProjectFiles(currentDir)) {
    try {
      files[rel] = JSON.parse(fs.readFileSync(path.join(currentDir, rel), 'utf8'))
    } catch (err) {
      console.error(`Skipping unreadable file ${rel}:`, err)
    }
  }
  res.json({ rev: rev(), files })
})

app.post('/api/save', (req, res) => {
  const body = req.body as {
    rev?: number
    writes?: { path: string; data: unknown }[]
    deletes?: string[]
  }
  if (typeof body.rev !== 'number' || body.rev !== rev()) {
    res.status(409).json({ error: 'stale', serverRev: rev() })
    return
  }
  const writes = body.writes ?? []
  const deletes = body.deletes ?? []
  for (const w of writes) {
    if (!SAFE_JSON_PATH.test(w.path)) {
      res.status(400).json({ error: `Illegal path: ${w.path}` })
      return
    }
  }
  for (const d of deletes) {
    if (!SAFE_JSON_PATH.test(d)) {
      res.status(400).json({ error: `Illegal path: ${d}` })
      return
    }
  }

  takeSnapshot()
  for (const w of writes) {
    atomicWrite(path.join(currentDir, w.path), JSON.stringify(w.data, null, 2) + '\n')
  }
  for (const d of deletes) {
    fs.rmSync(path.join(currentDir, d), { force: true })
  }
  bumpRev()
  res.json({ rev: rev() })
})

// ---------------------------------------------------------------------------
// Project management
// ---------------------------------------------------------------------------

app.get('/api/projects', (_req, res) => {
  const projects = knownProjects().map((dir) => ({
    id: dir,
    name: path.basename(dir),
    title: projectTitle(dir),
    current: dir === currentDir,
  }))
  res.json({ projects })
})

app.post('/api/projects/select', (req, res) => {
  const id = String((req.body as { id?: string }).id ?? '')
  // Only directories the server itself discovered may be selected — the
  // client can never point us at an arbitrary path.
  if (!knownProjects().includes(id)) {
    res.status(400).json({ error: 'Unknown project' })
    return
  }
  currentDir = id
  fs.mkdirSync(assetsDir(), { recursive: true })
  res.json({ ok: true, title: projectTitle(id), rev: rev() })
})

app.post('/api/projects/create', (req, res) => {
  const title = String((req.body as { title?: string }).title ?? '').trim() || 'Untitled Project'
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'project'
  let dir = path.join(PROJECTS_DIR, slug)
  let n = 2
  while (fs.existsSync(dir)) dir = path.join(PROJECTS_DIR, `${slug}-${n++}`)
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true })

  const now = new Date().toISOString()
  atomicWrite(
    path.join(dir, 'project.json'),
    JSON.stringify(
      {
        id: crypto.randomUUID(),
        title,
        description: '',
        version: '0.3',
        schemaVersion: 2,
        createdAt: now,
        updatedAt: now,
      },
      null,
      2,
    ) + '\n',
  )
  atomicWrite(path.join(dir, 'variables.json'), '[]\n')
  atomicWrite(path.join(dir, 'assets.json'), '[]\n')

  currentDir = dir
  res.json({ ok: true, id: dir, title })
})

app.post(
  '/api/assets',
  express.raw({ type: () => true, limit: '50mb' }),
  (req, res) => {
    const original = String(req.query.name ?? 'image')
    const safeName = original.replace(/[^A-Za-z0-9._-]/g, '_').slice(-80) || 'image'
    const id = crypto.randomUUID()
    const filename = `${id.slice(0, 8)}-${safeName}`
    fs.writeFileSync(path.join(assetsDir(), filename), req.body as Buffer)
    res.json({ id, filename, title: original, category: 'mood', caption: '', source: '', url: '', notes: '' })
  },
)

// Serve the ACTIVE project's assets (dynamic — express.static would bind to
// the startup directory only).
app.get('/assets/:file', (req, res) => {
  const file = path.basename(String(req.params.file))
  const abs = path.join(assetsDir(), file)
  if (!fs.existsSync(abs)) {
    res.status(404).end()
    return
  }
  res.sendFile(abs)
})

// In production, serve the built frontend.
const dist = path.resolve(ROOT, 'dist')
if (process.env.NODE_ENV === 'production' && fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.listen(PORT, () => {
  console.log(`T Narrative Engine server on http://localhost:${PORT}  (project: ${currentDir})`)
})
