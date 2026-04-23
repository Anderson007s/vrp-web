const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const DATA_DIR = path.join(__dirname, 'data')

const BASE_URI = "https://go.srcdl1.xyz/"
const PASSWORD = Buffer.from("Z0w1OVZmZ1B4b0hS", 'base64').toString()

function downloadMeta() {
  console.log("📥 Baixando meta.7z...")

  spawnSync("rclone", [
    "copy",
    ":http:/meta.7z",
    DATA_DIR,
    "--http-url", BASE_URI,
    "--no-check-certificate",
    "--progress"
  ], { stdio: "inherit" })
}

function extractMeta() {
  console.log("📂 Extraindo meta...")

  spawnSync("7z", [
    "x",
    path.join(DATA_DIR, "meta.7z"),
    `-p${PASSWORD}`,
    "-y"
  ], { stdio: "inherit" })
}

function loadGames() {
  try {
    const files = fs.readdirSync(DATA_DIR)

    const file = files.find(f =>
      f.toLowerCase().endsWith('.txt') &&
      f.toLowerCase().includes('gamelist')
    )

    if (!file) {
      console.log("❌ GameList não encontrada")
      return []
    }

    let data = fs.readFileSync(path.join(DATA_DIR, file), 'utf-8')

    if (data.charCodeAt(0) === 0xFEFF) {
      data = data.slice(1)
    }

    const lines = data.split('\n').filter(l => l.trim())

    const games = []

    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(';')

      if (parts.length < 3) continue

      const name = parts[0]?.trim()
      const release = parts[1]?.trim()
      const packageName = parts[2]?.trim()

      if (!name || !packageName) continue

      games.push({
        name,
        release,
        packageName
      })
    }

    console.log("🎮 Jogos carregados:", games.length)

    return games

  } catch (e) {
    console.error("Erro:", e)
    return []
  }
}

function updateMeta() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR)
  }

  downloadMeta()
  extractMeta()
}

module.exports = {
  loadGames,
  updateMeta
}
