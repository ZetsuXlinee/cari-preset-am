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
        throw new Error('Kedua API gagal mendapatkan preset.')
    }
}

module.exports = { searchPreset, isValidVideoUrl }
