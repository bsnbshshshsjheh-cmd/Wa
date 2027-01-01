import sharp from 'sharp'
import webp from 'node-webpmux'
import ffmpegPath from 'ffmpeg-static'
import { Resvg } from '@resvg/resvg-js'
import { createRequire } from 'module'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { mkdtemp, readFile, writeFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import path from 'path'

const run = promisify(execFile)
const require = createRequire(import.meta.url)
const FONT = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')
export const PACK = 'Bot Saya', AUTHOR = 'Owner'

async function ffmpeg(input, outName, args) {
  const dir = await mkdtemp(path.join(tmpdir(), 'bot-'))
  try {
    const i = path.join(dir, 'in'), o = path.join(dir, outName)
    await writeFile(i, input)
    await run(ffmpegPath, ['-y', '-i', i, ...args, o], { timeout: 40000, maxBuffer: 1e7 })
    return await readFile(o)
  } finally { await rm(dir, { recursive: true, force: true }) }
}

async function addMeta(buf) {
  const img = new webp.Image()
  await img.load(buf)
  const json = Buffer.from(JSON.stringify({ 'sticker-pack-id': 'botwa', 'sticker-pack-name': PACK, 'sticker-pack-publisher': AUTHOR, emojis: ['🤖'] }))
  const head = Buffer.from([0x49,0x49,0x2a,0,8,0,0,0,1,0,0x41,0x57,7,0,0,0,0,0,22,0,0,0])
  head.writeUInt32LE(json.length, 14)
  img.exif = Buffer.concat([head, json])
  return img.save(null)
}

export async function stiker(buf, video = false) {
  if (!video) {
    let out
    for (const q of [80, 50, 25, 8]) {
      out = await addMeta(await sharp(buf).rotate().resize(512, 512, { fit: 'contain', background: '#0000' }).webp({ quality: q }).toBuffer())
      if (out.length <= 100000) return out
    }
    throw new Error('Stiker terlalu besar')
  }
  for (const [fps, detik, q] of [[10, 6, 35], [8, 5, 20], [6, 4, 8]]) {
    const out = await addMeta(await ffmpeg(buf, 'out.webp', ['-t', String(detik), '-an', '-loop', '0', '-c:v', 'libwebp', '-q:v', String(q),
      '-vf', `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:-1:-1:color=0x00000000`]))
    if (out.length <= 500000) return out
  }
  throw new Error('Video terlalu berat, pakai yang lebih pendek')
}

export const keGambar = buf => sharp(buf).png().toBuffer()
export const keMp3 = buf => ffmpeg(buf, 'out.mp3', ['-vn', '-b:a', '128k'])

const esc = s => s.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`)
function bungkus(teks, max) {
  const out = []
  for (const par of teks.split('\n')) {
    let line = ''
    for (let w of par.split(' ')) {
      while (w.length > max) { if (line) { out.push(line); line = '' } out.push(w.slice(0, max)); w = w.slice(max) }
      if (line && (line + ' ' + w).length > max) { out.push(line); line = w }
      else line = line ? line + ' ' + w : w
    }
    out.push(line)
  }
  return out
}
const svg = async (w, h, isi) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="DejaVu Sans">${isi}</svg>`,
  { font: { fontFiles: [FONT], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng()
const teksSvg = (lines, x, y, size, color) => lines.map((l, i) => `<text x="${x}" y="${y + i * size * 1.3}" font-size="${size}" fill="${color}">${esc(l)}</text>`).join('')

export function iqc(teks, jam) {
  const lines = bungkus(teks.slice(0, 300), 26)
  const bh = lines.length * 47 + 70
  const menu = ['Balas', 'Teruskan', 'Salin', 'Beri Bintang', 'Laporkan', 'Hapus']
  const my = 150 + bh + 20, h = my + menu.length * 74 + 70
  return svg(720, h, `<rect width="720" height="${h}" fill="#0b141a"/>
  <rect x="40" y="35" width="560" height="90" rx="45" fill="#233138"/>
  <text x="70" y="93" font-size="38" fill="#e9edef">♥  ☺  ★  ✔  ☹  +</text>
  <rect x="40" y="150" width="600" height="${bh}" rx="28" fill="#202c33"/>
  ${teksSvg(lines, 68, 200, 36, '#e9edef')}
  <text x="612" y="${150 + bh - 18}" font-size="22" fill="#8696a0" text-anchor="end">${esc(jam)}</text>
  <rect x="40" y="${my}" width="400" height="${menu.length * 74}" rx="28" fill="#233138"/>
  ${menu.map((m, i) => `<text x="70" y="${my + 48 + i * 74}" font-size="32" fill="${i > 3 ? '#f15c6d' : '#e9edef'}">${m}</text>`).join('')}
  <text x="700" y="${h - 20}" font-size="20" fill="#667781" text-anchor="end">dibuat dengan bot</text>`)
}

export function brat(teks) {
  const t = teks.slice(0, 120)
  let size = 130, lines
  do { lines = bungkus(t, Math.floor(470 / (size * 0.65))); size -= 5 }
  while (lines.length * size * 1.3 > 470 && size > 25)
  return svg(512, 512, `<rect width="512" height="512" fill="#fff"/>${teksSvg(lines, 25, size + 20, size, '#000')}`)
}
