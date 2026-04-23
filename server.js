const express = require('express')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { spawn, exec } = require('child_process')
const os = require('os')

const app = express()
const PORT = 3000

const BASE_URI = "https://go.srcdl1.xyz/"
const DATA_DIR = path.join(__dirname, 'data')
const DOWNLOAD_DIR = "/storage/emulated/0/Download/VRP"

const PASSWORD = Buffer.from("Z0w1OVZmZ1B4b0hS", 'base64').toString('utf-8')

// ===== CACHE TAMANHO =====
const SIZE_CACHE_FILE = path.join(__dirname, 'size-cache.json')
let SIZE_CACHE = {}

if (fs.existsSync(SIZE_CACHE_FILE)) {
  try { SIZE_CACHE = JSON.parse(fs.readFileSync(SIZE_CACHE_FILE)) }
  catch { SIZE_CACHE = {} }
}

function saveCache() {
  fs.writeFileSync(SIZE_CACHE_FILE, JSON.stringify(SIZE_CACHE, null, 2))
}

// ===== QUEUE =====
let QUEUE = []
let CURRENT = null
let STATUS = {}

// ===== HELPERS =====
function getHash(name) {
  return crypto.createHash('md5').update(name + '\n').digest('hex')
}

function run(cmd, args, cwd = null) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd })
    p.on('close', code => code === 0 ? resolve() : reject(code))
  })
}

// ===== FIND =====
function findApk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f)
    if (fs.statSync(full).isDirectory()) {
      const found = findApk(full)
      if (found) return found
    } else if (f.toLowerCase().endsWith('.apk')) return full
  }
  return null
}

function findObbDir(dir) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f)
    if (fs.statSync(full).isDirectory()) {
      if (f.toLowerCase() === 'obb') return full
      const found = findObbDir(full)
      if (found) return found
    }
  }
  return null
}

// ===== SIZE =====
app.get('/size', async (req, res) => {
  const name = req.query.name

  if (SIZE_CACHE[name]) return res.json({ size: SIZE_CACHE[name] })

  try {
    const hash = getHash(name)

    const rclone = spawn('rclone', [
      'size',
      `:http:/${hash}`,
      '--http-url', BASE_URI
    ])

    let out = ''
    rclone.stdout.on('data', d => out += d.toString())

    rclone.on('close', () => {
      const m = out.match(/Total size:\s*([^\n]+)/)
      const size = m ? m[1] : "?"

      SIZE_CACHE[name] = size
      saveCache()

      res.json({ size })
    })
  } catch {
    res.json({ size: "?" })
  }
})

// ===== META =====
async function ensureMeta() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR)

    console.log("📥 Baixando meta...")

    await run('rclone', [
      'copy',
      ':http:/meta.7z',
      DATA_DIR,
      '--http-url', BASE_URI
    ])

    console.log("📦 Extraindo meta...")

    await run('7z', ['x', 'meta.7z', `-p${PASSWORD}`, '-y'], DATA_DIR)

    console.log("✅ META PRONTO\n")

  } catch (e) {
    console.error("❌ ERRO META:", e)
  }
}

// ===== GAMES =====
function loadGames() {
  const file = fs.readdirSync(DATA_DIR)
    .find(f => f.toLowerCase().includes('gamelist'))

  if (!file) return []

  const raw = fs.readFileSync(path.join(DATA_DIR, file), 'utf-8')
    .replace(/\r/g, '')
    .replace(/^\uFEFF/, '')

  const lines = raw.split('\n').filter(Boolean)
  const header = lines[0].split(';')

  const idx = {
    name: header.indexOf('Game Name'),
    release: header.indexOf('Release Name'),
    pkg: header.indexOf('Package Name')
  }

  return lines.slice(1).map(l => {
    const p = l.split(';')
    return {
      name: p[idx.name],
      release: p[idx.release],
      packageName: p[idx.pkg]
    }
  }).filter(g => g.name)
}

// ===== QUEUE =====
app.get('/queue', (req, res) => {
  const name = req.query.name

  if (QUEUE.includes(name) || CURRENT === name)
    return res.json({ ok: false })

  QUEUE.push(name)
  STATUS[name] = { stage: "queue", progress: 0 }

  processQueue()

  res.json({ ok: true })
})

// ===== PROCESS =====
async function processQueue() {
  if (CURRENT || QUEUE.length === 0) return

  const name = QUEUE.shift()
  CURRENT = name

  const dir = path.join(DOWNLOAD_DIR, name)

  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

    const hash = getHash(name)

    STATUS[name] = { stage: "download", progress: 0 }

    const rclone = spawn('rclone', [
      'copy',
      `:http:/${hash}`,
      dir,
      '--http-url', BASE_URI,
      '--progress'
    ])

    rclone.stdout.on('data', d => {
      const m = d.toString().match(/(\d+)%/)
      if (m) STATUS[name].progress = +m[1]
    })

    await new Promise(r => rclone.on('close', r))

    STATUS[name] = { stage: "extract", progress: 100 }

    const archive = fs.readdirSync(dir).find(f => f.endsWith('.7z.001'))
    if (archive) await run('7z', ['x', archive, `-p${PASSWORD}`, '-y'], dir)

    const apk = findApk(dir)
    if (!apk) throw "APK não encontrado"

    STATUS[name] = { stage: "install" }

    await new Promise(r => {
      const adb = spawn('adb', ['install', '-r', apk])
      adb.on('close', r)
    })

    const obb = findObbDir(dir)
    if (obb) {
      STATUS[name] = { stage: "obb" }
      await new Promise(r => {
        const adbPush = spawn('adb', ['push', obb, '/sdcard/Android/obb/'])
        adbPush.on('close', r)
      })
    }

    STATUS[name] = { stage: "done" }

  } catch (e) {
    STATUS[name] = { stage: "error", error: String(e) }
  }

  CURRENT = null
  processQueue()
}

// ===== STATUS =====
app.get('/status', (req, res) => {
  const name = req.query.name

  res.setHeader('Content-Type', 'text/event-stream')

  const i = setInterval(() => {
    res.write(`data: ${JSON.stringify(STATUS[name] || {})}\n\n`)
  }, 1000)

  req.on('close', () => clearInterval(i))
})

// ===== STATIC =====
app.use(express.static('public'))
app.use('/thumbs', express.static(path.join(DATA_DIR, '.meta/thumbnails')))
app.get('/games', (req, res) => res.json(loadGames()))

// ===== ADB =====
app.get('/adb-status', (req, res) => {
  exec('adb devices', (e, out) => {
    res.json({ connected: out.includes('\tdevice') })
  })
})

app.get('/adb-connect', (req, res) => {
  exec(`adb connect ${req.query.ip}:${req.query.port}`, (e, out, err) => {
    res.json({ output: out || err })
  })
})

app.get('/adb-pair', (req, res) => {
  exec(`adb pair ${req.query.ip}:${req.query.port} ${req.query.code}`, (e, out, err) => {
    res.json({ output: out || err })
  })
})

// ===== START =====
app.listen(PORT, '0.0.0.0', async () => {

  console.log(`🔥 Servidor iniciado`)
  console.log(`➡ Local: http://localhost:${PORT}`)

  const nets = os.networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`➡ Rede:  http://${net.address}:${PORT}`)
      }
    }
  }

  console.log("")

  await ensureMeta()
})
