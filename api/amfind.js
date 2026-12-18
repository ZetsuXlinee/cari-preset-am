// Vercel Serverless Function: GET /api/amfind?url=... | Developer: KizzuRyuichi
const { searchPreset, isValidVideoUrl } = require('../lib/core')

// Pembatas ringan per instance (tidak dibagi antar instance serverless)
const hits = new Map()
function limited(ip) {
    const now = Date.now()
    const list = (hits.get(ip) || []).filter(t => now - t < 60000)
    list.push(now)
    hits.set(ip, list)
    if (hits.size > 500) hits.clear()
    return list.length > 8
}

module.exports = async (req, res) => {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
    if (limited(ip)) {
        return res.status(429).json({ ok: false, error: 'Terlalu banyak permintaan. Tunggu satu menit lalu coba lagi.' })
    }

    const url = String(req.query.url || '').trim()
    if (!url) return res.status(400).json({ ok: false, error: 'Tempel link video terlebih dahulu.' })
    if (!isValidVideoUrl(url)) {
        return res.status(400).json({ ok: false, error: 'Link harus dari TikTok, YouTube, atau Instagram.' })
    }

    try {
        const data = await searchPreset(url)
        data.thumb = data.cover || (data.links.find(l => l.thumb) || {}).thumb || null
        res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600')
        return res.status(200).json({ ok: true, data })
    } catch (err) {
        console.error('[WEB AMFIND]', err.message)
        return res.status(502).json({ ok: false, error: 'Preset tidak ditemukan. Coba link video lain atau ulangi nanti.' })
    }
}
