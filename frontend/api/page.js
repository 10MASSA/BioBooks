// Page d'accueil servie aux robots de partage (Facebook, WhatsApp...).
// Elle reprend le index.html du site et y écrit les balises Open Graph
// avec le prix réel du pack et l'image hero, lus sur le backend.
// Les visiteurs normaux ne passent pas par ici (voir frontend/middleware.js).

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const SITE_URL = 'https://bio-books-hzff.vercel.app/'
// Même règle que API_URL dans frontend/src/utils/constants.js :
// une ancienne adresse Railway est ignorée au profit de Render.
const API_URL = (() => {
  const envUrl = process.env.API_URL || process.env.VITE_API_URL
  if (!envUrl || envUrl.includes('railway')) return 'https://biobooks-backend.onrender.com'
  return envUrl.replace(/\/+$/, '')
})()
const OG_TITLE = 'BiologyBooks | Librairie de Biologie'
const OG_WIDTH = 1200
const OG_HEIGHT = 630
const FALLBACK_HERO = '/images/books-cover-real.jpg'

const escapeAttr = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

// Même affichage que formatPrice() dans frontend/src/utils/constants.js
const formatPrice = (price) => (Number(price) % 1 === 0 ? String(Math.round(Number(price))) : String(price))

async function fetchJson(url, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status} pour ${url}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function loadIndexHtml(origin) {
  const candidates = [
    path.join(process.cwd(), 'dist', 'index.html'),
    path.join(__dirname, '..', 'dist', 'index.html'),
    path.join(process.cwd(), 'frontend', 'dist', 'index.html'),
  ]
  for (const file of candidates) {
    try {
      return fs.readFileSync(file, 'utf8')
    } catch (_) { /* essayer le suivant */ }
  }
  const res = await fetch(`${origin}/index.html`)
  if (!res.ok) throw new Error(`index.html introuvable (HTTP ${res.status})`)
  return res.text()
}

// Image 1200x630 à partir de l'image hero : image entière, fond complété
// avec sa propre couleur de bord (Cloudinary c_pad + b_auto), rien de recadré.
function toOgImage(url, origin) {
  const absolute = url.startsWith('http') ? url : `${origin}${url.startsWith('/') ? '' : '/'}${url}`
  if (absolute.includes('res.cloudinary.com') && absolute.includes('/image/upload/')) {
    return {
      url: absolute.replace('/image/upload/', `/image/upload/c_pad,b_auto,w_${OG_WIDTH},h_${OG_HEIGHT},q_auto,f_jpg/`),
      sized: true,
    }
  }
  return { url: absolute, sized: false }
}

// Retire les anciennes balises de partage pour qu'aucune ancienne valeur ne reste.
function stripShareTags(html) {
  return html
    .replace(/[ \t]*<meta\s+property="og:[^"]*"[^>]*>[ \t]*\r?\n?/gi, '')
    .replace(/[ \t]*<meta\s+name="twitter:[^"]*"[^>]*>[ \t]*\r?\n?/gi, '')
    .replace(/[ \t]*<meta\s+name="description"[^>]*>[ \t]*\r?\n?/gi, '')
}

export default async function handler(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host
  const origin = host ? `https://${host}` : SITE_URL.replace(/\/$/, '')

  let html
  try {
    html = await loadIndexHtml(origin)
  } catch (err) {
    console.error('[og] index.html:', err)
    res.statusCode = 302
    res.setHeader('Location', '/index.html')
    return res.end()
  }

  let price = null
  let heroUrl = null
  let backendError = null
  try {
    // Le backend Render peut mettre du temps à se réveiller.
    const [products, content] = await Promise.all([
      fetchJson(`${API_URL}/api/products`, 9000),
      fetchJson(`${API_URL}/api/content`, 9000).catch(() => null),
    ])
    const pack = Array.isArray(products) ? products.find((p) => p.id === 'pack') : null
    if (pack && pack.price != null) price = formatPrice(pack.price)

    // Même choix d'image que Hero.jsx : galerie "hero", sinon image du pack.
    const heroGallery = Array.isArray(content?.gallery)
      ? content.gallery.filter((img) => img.album_id === 'hero')
      : []
    heroUrl = heroGallery.length > 0 ? heroGallery[0].image_url : (pack?.image_url || null)
  } catch (err) {
    backendError = err.name === 'AbortError' ? 'timeout' : err.message
    console.error('[og] backend:', backendError)
  }

  const image = toOgImage(heroUrl || FALLBACK_HERO, origin)
  const description = price ? `Deux livres pour le prix de ${price} DA` : null
  // Titre affiché par Facebook : contient le prix réel quand il est connu.
  const title = price ? `BiologyBooks | ${description}` : OG_TITLE

  const tags = [
    description && `<meta name="description" content="${escapeAttr(description)}" />`,
    `<meta property="og:title" content="${escapeAttr(title)}" />`,
    description && `<meta property="og:description" content="${escapeAttr(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeAttr(SITE_URL)}" />`,
    `<meta property="og:image" content="${escapeAttr(image.url)}" />`,
    `<meta property="og:image:secure_url" content="${escapeAttr(image.url)}" />`,
    image.sized && `<meta property="og:image:type" content="image/jpeg" />`,
    image.sized && `<meta property="og:image:width" content="${OG_WIDTH}" />`,
    image.sized && `<meta property="og:image:height" content="${OG_HEIGHT}" />`,
    `<meta property="og:image:alt" content="${escapeAttr(title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(title)}" />`,
    description && `<meta name="twitter:description" content="${escapeAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(image.url)}" />`,
  ].filter(Boolean).map((t) => `    ${t}`).join('\n')

  // Petit diagnostic invisible pour les visiteurs (aide à vérifier l'aperçu).
  const status = backendError
    ? `<!-- og: backend indisponible (${escapeAttr(backendError).replace(/--/g, '-')}) -->`
    : `<!-- og: prix ${escapeAttr(price)} DA -->`
  const out = stripShareTags(html).replace(/\s*<\/head>/, `\n${tags}\n    ${status}\n  </head>`)

  res.statusCode = 200
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  // Prix trouvé : gardé 5 min en cache, puis rafraîchi en arrière-plan.
  // Backend indisponible : pas de cache, la prochaine visite réessaie.
  res.setHeader(
    'Cache-Control',
    price ? 'public, max-age=0, s-maxage=300, stale-while-revalidate=604800' : 'public, max-age=0, s-maxage=0, must-revalidate'
  )
  res.end(out)
}
