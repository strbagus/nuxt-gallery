const escapeXml = (str: string) =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

export default defineEventHandler(async (event) => {
  const origin = getRequestURL(event).origin
  const apiUrl = (process.env.VITE_API_URL || '').replace(/\/$/, '')

  const urls: Array<{ loc: string; lastmod?: string }> = [{ loc: `${origin}/` }]

  if (apiUrl) {
    try {
      const res: any = await $fetch(`${apiUrl}/events`, {
        params: {
          page: 1,
          limit: 100,
          is_private: 0,
          order_by: 'created_at',
          order_dir: 'desc'
        },
        timeout: 4000
      })

      const events = res?.data || []
      for (const item of events) {
        if (!item?.slug || item?.is_private) continue
        const lastmod = item.updated_at || item.date || item.created_at
        urls.push({
          loc: `${origin}/${encodeURIComponent(item.slug)}`,
          lastmod: lastmod ? new Date(lastmod).toISOString().split('T')[0] : undefined
        })
      }
    } catch {
      // Fallback to root URL if API is unreachable during build/crawl
    }
  }

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => {
      const lastmodTag = u.lastmod ? `<lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''
      return `  <url><loc>${escapeXml(u.loc)}</loc>${lastmodTag}</url>`
    }),
    '</urlset>'
  ].join('\n')

  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  return body
})
