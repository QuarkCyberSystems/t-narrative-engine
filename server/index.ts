/**
 * T Narrative Engine file server.
 *
 * The "database" is a plain folder (STORY_DIR, default ./story) of small JSON
 * files plus an assets/ directory of images. This server does four things:
 *
 *   GET  /api/project   — read every project file, return { rev, files }
 *   POST /api/save      — atomically write/delete a batch of JSON files
 *   POST /api/assets    — store an uploaded image, return its asset metadata
 *   GET  /assets/*      — serve stored images
 *
 * A monotonically increasing `rev` guards against two machines (or two
 * windows) silently overwriting each other via cloud-sync: every save must
 * present the rev it loaded, and a mismatch returns 409 so the client can
 * warn instead of clobbering. Before the first write of each server run, the
 * current JSON files are snapshotted into story/.backups/.
 */
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const PORT = Number(process.env.PORT ?? 4747)
const STORY_DIR = process.env.STORY_DIR ?? path.resolve(process.cwd(), 'story')
const ASSETS_DIR = path.join(STORY_DIR, 'assets')
const BACKUPS_DIR = path.join(STORY_DIR, '.backups')
const MAX_BACKUPS = 10

// Only these paths may be written through /api/save.
const SAFE_JSON_PATH = /^(project|variables|assets)\.json$|^(scenes|characters|voices|evidence|cards|profiles)\/[A-Za-z0-9_-]+\.json$/

fs.mkdirSync(ASSETS_DIR, { recursive: true })

let rev = 1
let snapshotTakenThisRun = false

function listProjectFiles(): string[] {
  const files: string[] = []
  for (const name of ['project.json', 'variables.json', 'assets.json']) {
    if (fs.existsSync(path.join(STORY_DIR, name))) files.push(name)
  }
  for (const dir of ['scenes', 'characters', 'voices', 'evidence', 'cards', 'profiles']) {
    const abs = path.join(STORY_DIR, dir)
    if (!fs.existsSync(abs)) continue
    for (const f of fs.readdirSync(abs)) {
      if (f.endsWith('.json')) files.push(`${dir}/${f}`)
    }
  }
  return files
}

function takeSnapshot() {
  if (snapshotTakenThisRun) return
  snapshotTakenThisRun = true
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dest = path.join(BACKUPS_DIR, stamp)
  for (const rel of listProjectFiles()) {
    const target = path.join(dest, rel)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(path.join(STORY_DIR, rel), target)
  }
  // Prune old snapshots.
  if (fs.existsSync(BACKUPS_DIR)) {
    const snaps = fs.readdirSync(BACKUPS_DIR).sort()
    while (snaps.length > MAX_BACKUPS) {
      const oldest = snaps.shift()!
      fs.rmSync(path.join(BACKUPS_DIR, oldest), { recursive: true, force: true })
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
  for (const rel of listProjectFiles()) {
    try {
      files[rel] = JSON.parse(fs.readFileSync(path.join(STORY_DIR, rel), 'utf8'))
    } catch (err) {
      console.error(`Skipping unreadable file ${rel}:`, err)
    }
  }
  res.json({ rev, files })
})

app.post('/api/save', (req, res) => {
  const body = req.body as {
    rev?: number
    writes?: { path: string; data: unknown }[]
    deletes?: string[]
  }
  if (typeof body.rev !== 'number' || body.rev !== rev) {
    res.status(409).json({ error: 'stale', serverRev: rev })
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
    atomicWrite(path.join(STORY_DIR, w.path), JSON.stringify(w.data, null, 2) + '\n')
  }
  for (const d of deletes) {
    fs.rmSync(path.join(STORY_DIR, d), { force: true })
  }
  rev += 1
  res.json({ rev })
})

app.post(
  '/api/assets',
  express.raw({ type: () => true, limit: '50mb' }),
  (req, res) => {
    const original = String(req.query.name ?? 'image')
    const safeName = original.replace(/[^A-Za-z0-9._-]/g, '_').slice(-80) || 'image'
    const id = crypto.randomUUID()
    const filename = `${id.slice(0, 8)}-${safeName}`
    fs.writeFileSync(path.join(ASSETS_DIR, filename), req.body as Buffer)
    res.json({ id, filename, title: original })
  },
)

app.use('/assets', express.static(ASSETS_DIR))

// In production, serve the built frontend.
const dist = path.resolve(process.cwd(), 'dist')
if (process.env.NODE_ENV === 'production' && fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.listen(PORT, () => {
  console.log(`T Narrative Engine server on http://localhost:${PORT}  (story: ${STORY_DIR})`)
})
