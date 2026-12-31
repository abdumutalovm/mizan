# Mizan

3D previz skeletidan boshlanadigan AI kino studiyasi. Ssenariydan tayyor filmgacha bo'lgan yo'l bitta joyda: ssenariy, obrazlar, sahna, storibord, suratga olish, montaj, rang.

Nom: *mizansahna* va *mezon*.

## Ishga tushirish

Node 22.9 yoki yangiroq kerak.

```bash
npm install
```

```bash
npm run dev
```

Brauzerda http://localhost:5173 ni oching (Chrome yoki Edge tavsiya qilinadi: video eksport WebCodecs bilan ishlaydi).

Kalitsiz ham studiya to'liq ochiladi: ssenariy, 3D sahna, kamera, nur, storibord, montaj, rang va eksport ishlaydi. "Mizan Render" kadrlarni bepul, brauzerning o'zida chiqaradi.

## AI kalitlari

Ikki yo'l bor.

1. **Ilova ichida**: o'ng yuqoridagi "AI ulash" tugmasi. Kalit brauzerda qoladi va faqat shu ilovaning serveriga yuboriladi.
2. **Serverda**: `.env.example` faylini `.env` deb nusxalang va to'ldiring.

| O'zgaruvchi | Nima uchun | Qayerdan |
| --- | --- | --- |
| `FAL_KEY` | Video, rasm, upscale, lab sinxroni, shovqin | https://fal.ai/dashboard/keys |
| `ANTHROPIC_API_KEY` | Rejissyor yordamchisi: ssenariy, kadrlashtirish, prompt, dubl tahlili | https://platform.claude.com/settings/keys |
| `ELEVENLABS_API_KEY` | Ixtiyoriy: ovoz va musiqa (bo'lmasa fal orqali) | https://elevenlabs.io/app/settings/api-keys |
| `MIZAN_ACCESS_CODE` | Internetga chiqarilganda shart | o'zingiz o'ylab topasiz |

Rejissyor yordamchisi uchun kompyuteringizda kalit yaratmasdan ham kirsa bo'ladi:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

`MIZAN_ACCESS_CODE` bo'lmasa, production rejimida server kalitlari ataylab bloklanadi: begona odam sizning balansingizni sarflay olmaydi.

## Internetga chiqarish

**Vercel**: papkani GitHub'ga yuklang, Vercel'da "Import" qiling, muhit o'zgaruvchilarini kiriting. Sozlama `vercel.json` da tayyor. 4 MB dan katta fayllar brauzerdan to'g'ridan-to'g'ri fal omboriga ketadi, chunki Vercel funksiyasi 4,5 MB dan katta so'rovni qabul qilmaydi.

**Docker**:

```bash
docker build -t mizan .
```

```bash
docker run -p 8787:8787 --env-file .env mizan
```

**Oddiy server**:

```bash
npm run build
```

```bash
npm start
```

## Tekshirish

```bash
npm run typecheck
```

```bash
npm test
```

Brauzer testi (`scripts/e2e.mjs`) uchun Playwright kerak: `npm i -D playwright && npx playwright install chromium`, keyin:

```bash
npm run build && npm run e2e
```

## Papkalar

| Papka | Ichida nima bor |
| --- | --- |
| `shared/` | Tiplar, model ro'yxati (`models.ts`), Claude sxemalari |
| `server/` | API: fal navbati, Claude, ovoz, fayl yuklash. `payloads.ts` har bir modelning so'rovini tuzadi |
| `src/engine/` | 3D dvigatel: skelet, pozalar, dekor, nur, render qatlamlari |
| `src/film/` | Kino mantiqi: ssenariy o'qish, kadrlarga bo'lish, kadrlash, kontinuitet, prompt |
| `src/edit/`, `src/color/`, `src/audio/` | Montaj va eksport, rang, ovoz |
| `src/pages/` | Sahifalar |
| `tests/` | Birlik testlari |

**Yangi model qo'shish**: `shared/models.ts` ga yozuv, `server/payloads.ts` ga so'rov shakli qo'shiladi. Interfeys va narx hisobi o'zi moslashadi.

## Bilib qo'ying

- Loyihalar brauzer xotirasida (IndexedDB) turadi. Zaxira uchun loyiha menyusidagi "Faylga saqlash (.mizan)" ni ishlating (`.mizan`).
- Model narxlari va imkoniyatlari tez o'zgaradi. `shared/models.ts` dagi narxlar taxminiy; aniq hisob fal kabinetida.
- Real odam yuzi yoki ovozidan foydalansangiz, uning roziligi bo'lishi shart.
