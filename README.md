# Cari Preset AM
Pencari preset Alight Motion dari link TikTok / YouTube / Instagram.
Developer: KizzuRyuichi

## Deploy ke Vercel
1. Upload folder ini ke GitHub, lalu Import di vercel.com (tanpa Build Command).
   Atau lewat CLI: `npm i -g vercel` lalu `vercel --prod` di folder ini.
2. Selesai. Halaman ada di `public/`, API di `/api/amfind`.

## Struktur
- public/index.html  : tampilan website
- api/amfind.js      : serverless function (endpoint API)
- lib/core.js        : logika Rin API + fallback BintangAPI
