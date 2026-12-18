// Cari Preset AM - logika pencarian preset | Developer: KizzuRyuichi
const axios = require('axios')

const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36'
const RIN_API = 'https://apiii-xrina.my.id/search/amfinder'
const BINTANG_API = 'https://bintangapi.my.id/api/amfind/'
const FULL_URL = /(https?:\/\/[^/]*tiktok\.com\/@[^/]+\/(?:video|photo)\/\d+)/i

function isValidVideoUrl(url) {
    try {
        const p = new URL(url)
        if (!['http:', 'https:'].includes(p.protocol)) return false
        return /(^|\.)tiktok\.com$|(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)instagram\.com$/i.test(p.hostname)
    } catch {
        return false
    }
}

function normalizeRin(res) {
    if (res?.status !== true || !res?.data) {
        throw new Error(res?.message || res?.error || 'Rin API tidak menemukan preset.')
    }
    const d = res.data
    const v = d.video || {}
    const s = v.stats || {}
    const links = Array.isArray(d.presetLinks) ? d.presetLinks : []
    if (!links.length) throw new Error('Rin API tidak menemukan link preset.')
    return {
        source: 'Rin API',
        platform: d.platform || 'video',
        author: d.author || '-',
        username: '',
        title: v.title || '-',
        url: v.url || '',
        cover: v.cover || d.avatar || null,
        views: s.views ?? 0,
        likes: s.likes ?? 0,
        comments: s.comments ?? 0,
        duration: v.duration ?? null,
        links: links.map(i => ({
            label: i.title || i.type || 'Preset',
            url: i.url,
            type: i.type || '',
            size: i.size || '',
            thumb: i.thumb || null
        })).filter(i => i.url)
    }
}

function normalizeBintang(res) {
    if (!res?.success || !res?.data) throw new Error(res?.error || 'BintangAPI tidak menemukan preset.')
    const d = res.data
    const v = d.video || {}
    const u = d.user || {}
    const items = Array.isArray(d.preset?.items) ? d.preset.items : []
    if (!items.some(i => i?.url)) throw new Error('BintangAPI tidak menemukan link preset.')
    return {
        source: 'BintangAPI',
        platform: 'tiktok',
        author: u.display_name || '-',
        username: u.username || '',
        title: v.title || v.caption || '-',
        url: v.url || '',
        cover: v.cover || v.origin_cover || v.dynamic_cover || d.thumbnail || null,
        views: v.views ?? v.play_count ?? v.playCount ?? d.views ?? 0,
        likes: v.likes ?? v.digg_count ?? v.diggCount ?? d.likes ?? 0,
        comments: v.comments ?? v.comment_count ?? v.commentCount ?? d.comments ?? 0,
        duration: v.duration ?? null,
        links: items.map(i => ({ label: i.label || 'Preset', url: i.url, type: '', size: '', thumb: null })).filter(i => i.url)
    }
}

async function resolveTikTok(url) {
    const direct = url.match(FULL_URL)
    if (direct) return direct[1]
    let current = url
    for (let i = 0; i < 5; i++) {
        const r = await axios.get(current, {
            maxRedirects: 0,
            validateStatus: () => true,
            timeout: 6000,
            headers: { 'User-Agent': UA }
        })
        const loc = r.headers?.location
        if (r.status >= 300 && r.status < 400 && loc) {
            current = new URL(loc, current).href
            continue
        }
        break
    }
    const m = current.match(FULL_URL)
    return m ? m[1] : current
}


// ===== FALLBACK: BACA KOMENTAR TIKTOK (via TikWM) =====
const TIKWM = 'https://www.tikwm.com/api'
const PRESET_HOST = /alight\.link|alightmotion\.com|drive\.google\.com|docs\.google\.com|mediafire\.com|mega\.nz|dropbox\.com|t\.me/i
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function tikwm(path, params) {
    const { data } = await axios.get(TIKWM + path, {
        params,
        timeout: 10000,
        headers: { 'User-Agent': UA, Accept: 'application/json' }
    })
    if (data?.code !== 0 || !data?.data) throw new Error(data?.msg || 'TikWM gagal')
    return data.data
}

function extractLinks(text) {
    const found = String(text || '').match(/https?:\/\/[^\s<>"']+/gi) || []
    return found.map(u => u.replace(/[.,;:!?)\]]+$/, '')).filter(u => PRESET_HOST.test(u))
}

function labelFor(url) {
    if (/alight\.link|alightmotion\.com/i.test(url)) return 'Link preset Alight Motion'
    if (/drive\.google\.com|docs\.google\.com/i.test(url)) return 'File XML / Google Drive'
    try { return 'Link ' + new URL(url).hostname.replace(/^www\./, '') } catch { return 'Link preset' }
}

async function searchFromComments(url) {
    const start = Date.now()
    const pageUrl = await resolveTikTok(url).catch(() => url)
    if (!FULL_URL.test(pageUrl)) throw new Error('Bukan link video TikTok.')

    const info = await tikwm('/', { url: pageUrl })
    const owner = info.author?.unique_id || ''
    const found = new Map()

    const add = (link, rank, type) => {
        if (!found.has(link)) found.set(link, { label: labelFor(link), url: link, type, size: '', thumb: null, rank })
    }
    const scan = c => {
        const mine = owner && c.user?.unique_id === owner
        for (const link of extractLinks(c.text)) {
            add(link, mine ? 0 : 2, mine ? 'Dari komentar kreator' : 'Dari komentar @' + (c.user?.unique_id || '?'))
        }
    }
    extractLinks(info.title).forEach(l => add(l, 1, 'Dari deskripsi video'))

    // Komentar utama (maks. 3 halaman). TikWM membatasi ~1 permintaan/detik.
    const parents = []
    let cursor = 0
    for (let page = 0; page < 3; page++) {
        await sleep(1100)
        let res
        try { res = await tikwm('/comment/list', { url: pageUrl, count: 50, cursor }) } catch { break }
        for (const c of res.comments || []) {
            scan(c)
            if ((c.reply_total ?? c.reply_count ?? 0) > 0) parents.push(c)
        }
        if (!res.hasMore) break
        cursor = res.cursor
    }

    // Balasan: kreator biasanya menaruh link preset di balasan komentar orang
    const hint = /preset|link|minta|mana|xml|alight|paket|pake|kasih|share/i
    parents.sort((a, b) => (hint.test(b.text) - hint.test(a.text)) || ((b.digg_count || 0) - (a.digg_count || 0)))
    for (const p of parents.slice(0, 10)) {
        if (Date.now() - start > 32000) break
        await sleep(1100)
        try {
            const r = await tikwm('/comment/reply', { video_id: info.id, comment_id: p.id, count: 50, cursor: 0 })
            ;(r.comments || []).forEach(scan)
        } catch {}
    }

    const links = [...found.values()].sort((a, b) => a.rank - b.rank)
    if (!links.length) throw new Error('Tidak ada link preset di komentar.')
    return {
        source: 'Komentar TikTok',
        platform: 'tiktok',
        author: info.author?.nickname || owner || '-',
        username: owner,
        title: info.title || '-',
        url: pageUrl,
        cover: info.cover || info.origin_cover || null,
        views: info.play_count ?? 0,
        likes: info.digg_count ?? 0,
        comments: info.comment_count ?? 0,
        duration: info.duration ?? null,
        links
    }
}

async function searchPreset(url) {
    try {
        const { data } = await axios.get(RIN_API, {
            params: { url },
            timeout: 11000,
            headers: { Accept: 'application/json', 'User-Agent': UA }
        })
        return normalizeRin(data)
    } catch (err) {
        console.error('[AMFIND] Rin API gagal:', err.response?.data || err.message)
    }
    try {
        const finalUrl = await resolveTikTok(url).catch(() => url)
        const { data } = await axios.get(BINTANG_API, {
            params: { url: finalUrl },
            timeout: 11000,
            headers: {
                Accept: '*/*',
                Origin: 'https://starlabs.biz.id',
                Referer: 'https://starlabs.biz.id/',
                'User-Agent': UA
            }
        })
        return normalizeBintang(data)
    } catch (err) {
        console.error('[AMFIND] BintangAPI gagal:', err.response?.data || err.message)
        if (/(^|\.)tiktok\.com$/i.test(new URL(url).hostname)) {
            try {
                console.log('[AMFIND] Mencoba baca komentar TikTok...')
                return await searchFromComments(url)
            } catch (e) {
                console.error('[AMFIND] Komentar gagal:', e.message)
            }
        }
        throw new Error('Semua sumber gagal mendapatkan preset.')
    }
}

module.exports = { searchPreset, isValidVideoUrl, extractLinks }
