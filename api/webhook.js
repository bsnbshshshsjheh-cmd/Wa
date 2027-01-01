import { createHmac, timingSafeEqual, randomInt } from 'crypto'
import { waitUntil } from '@vercel/functions'
import QRCode from 'qrcode'
import * as f from '../lib/fitur.js'

const { VERIFY_TOKEN, APP_SECRET, WA_TOKEN, PHONE_ID, GRAPH_VERSION = 'v25.0' } = process.env
const API = `https://graph.facebook.com/${GRAPH_VERSION}`
const auth = { Authorization: `Bearer ${WA_TOKEN}` }
const TZ = 'Asia/Jakarta'
const PREFIX = '.'
const pilih = a => a[randomInt(a.length)]
const quotes = ['Pelan-pelan asal sampai.', 'Gagal hari ini, coba lagi besok.', 'Konsisten mengalahkan bakat yang malas.', 'Istirahat boleh, menyerah jangan.']

const MENU = `*🤖 MENU BOT*

*Stiker & Media*
.s - caption di foto/video
.brat teks - stiker teks
(kirim stiker = jadi foto)
.tomp3 - caption di video

*Tools*
.iqc teks - chat gaya iPhone
.qr teks - buat QR code
.calc 5*(2+3)
.password 12
.cuaca kota
.ping

*Fun*
.quotes | .dadu | .koin
.pilih a, b, c
.rate sesuatu`

export function GET(req) {
  const q = new URL(req.url).searchParams
  if (q.get('hub.mode') === 'subscribe' && VERIFY_TOKEN && q.get('hub.verify_token') === VERIFY_TOKEN)
    return new Response(q.get('hub.challenge'))
  return new Response('Forbidden', { status: 403 })
}

export async function POST(req) {
  const raw = Buffer.from(await req.arrayBuffer())
  const sig = Buffer.from(req.headers.get('x-hub-signature-256') || '')
  const ok = Buffer.from('sha256=' + createHmac('sha256', APP_SECRET || '').update(raw).digest('hex'))
  if (!APP_SECRET || sig.length !== ok.length || !timingSafeEqual(sig, ok)) return new Response('Forbidden', { status: 403 })
  const data = JSON.parse(raw)
  const pesan = data.entry?.flatMap(e => e.changes || []).flatMap(c => c.value?.messages || []) || []
  waitUntil(Promise.all(pesan.map(m => handle(m).catch(async e => {
    console.error(e)
    await kirim(m, 'text', { body: '❌ Gagal memproses. Coba file yang lebih kecil.' }).catch(console.error)
  }))))
  return new Response('OK')
}

async function api(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { ...auth, ...opt.headers } })
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`)
  return r
}
const kirim = (m, type, isi) => api(`${API}/${PHONE_ID}/messages`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ messaging_product: 'whatsapp', to: m.from, type, [type]: isi })
})
async function kirimFile(m, type, buf, mime, name) {
  const form = new FormData()
  form.append('messaging_product', 'whatsapp')
  form.append('file', new Blob([buf], { type: mime }), name)
  const { id } = await (await api(`${API}/${PHONE_ID}/media`, { method: 'POST', body: form })).json()
  return kirim(m, type, { id })
}
async function unduh(media) {
  const info = await (await api(`${API}/${media.id}`)).json()
  if (info.file_size > 15e6) throw new Error('File terlalu besar')
  return Buffer.from(await (await api(info.url)).arrayBuffer())
}

async function handle(m) {
  const reply = text => kirim(m, 'text', { body: text })
  if (m.type === 'sticker') return kirimFile(m, 'image', await f.keGambar(await unduh(m.sticker)), 'image/png', 'a.png')
  const body = m.text?.body || m.image?.caption || m.video?.caption || ''
  if (!body.startsWith(PREFIX)) return
  const [, cmd = '', arg = ''] = body.slice(PREFIX.length).match(/^(\S*)\s*([\s\S]*)$/)
  const gambar = (buf) => kirimFile(m, 'image', buf, 'image/png', 'a.png')
  const stiker = buf => kirimFile(m, 'sticker', buf, 'image/webp', 'a.webp')

  switch (cmd.toLowerCase()) {
    case 'menu': case 'help': return reply(MENU)
    case 's': case 'stiker': case 'sticker': {
      const x = m.image || m.video
      if (!x) return reply('Kirim foto/video dengan caption .s')
      return stiker(await f.stiker(await unduh(x), !!m.video))
    }
    case 'tomp3':
      if (!m.video) return reply('Kirim video dengan caption .tomp3')
      return kirimFile(m, 'audio', await f.keMp3(await unduh(m.video)), 'audio/mpeg', 'a.mp3')
    case 'iqc': {
      if (!arg) return reply('Contoh: .iqc aku lapar')
      const jam = new Date().toLocaleTimeString('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
      return gambar(await f.iqc(arg, jam))
    }
    case 'brat':
      if (!arg) return reply('Contoh: .brat halo dunia')
      return stiker(await f.stiker(await f.brat(arg)))
    case 'qr':
      if (!arg) return reply('Contoh: .qr https://google.com')
      return gambar(await QRCode.toBuffer(arg, { width: 600 }))
    case 'calc': {
      if (!/^[\d+\-*/().%\s]{1,100}$/.test(arg)) return reply('Contoh: .calc 10*(2+3)')
      return reply(`Hasil: ${Function(`"use strict";return (${arg})`)()}`)
    }
    case 'password': {
      const n = Math.min(Math.max(parseInt(arg) || 12, 8), 64)
      const c = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*'
      return reply(Array.from({ length: n }, () => c[randomInt(c.length)]).join(''))
    }
    case 'cuaca': {
      if (!arg) return reply('Contoh: .cuaca Bandung')
      const r = await fetch(`https://wttr.in/${encodeURIComponent(arg)}?format=3&lang=id`, { signal: AbortSignal.timeout(10000) })
      return reply(r.ok ? await r.text() : 'Layanan cuaca sedang bermasalah.')
    }
    case 'ping': return reply(`Pong! ${Math.max(0, Date.now() - Number(m.timestamp) * 1000)} ms`)
    case 'quotes': return reply(pilih(quotes))
    case 'dadu': return reply(`🎲 ${randomInt(1, 7)}`)
    case 'koin': return reply(pilih(['Angka', 'Gambar']))
    case 'pilih': return reply(arg ? `Aku pilih: ${pilih(arg.split(',')).trim()}` : 'Contoh: .pilih bakso, mie')
    case 'rate': return reply(`${arg || 'Itu'}: ${randomInt(101)}%`)
  }
}
