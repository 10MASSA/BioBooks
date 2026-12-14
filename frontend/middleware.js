// Envoie uniquement les robots de partage (Facebook, WhatsApp, etc.)
// vers api/page.js, qui écrit l'aperçu avec le prix réel.
// Les visiteurs normaux reçoivent le site exactement comme avant.

export const config = { matcher: '/' }

const SHARE_BOTS = /facebookexternalhit|facebookcatalog|facebot|meta-externalagent|whatsapp|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|skypeuripreview|pinterest|vkshare|redditbot|applebot|snapchat|viber/i

export default function middleware(request) {
  const ua = request.headers.get('user-agent') || ''
  if (!SHARE_BOTS.test(ua)) return

  const target = new URL('/api/page', request.url)
  return new Response(null, {
    headers: { 'x-middleware-rewrite': target.toString() },
  })
}
