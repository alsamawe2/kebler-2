# Kepler Optics — كيبلر للبصريات

موقع [kepler-iq.com](https://kepler-iq.com): واجهة ثابتة على GitHub Pages، والطلبات تمر على Cloudflare Worker (`kebler-order`) ومنه إلى تيليجرام. بدون مكتبات وبدون خطوة build.

## وين ألگه كل شي؟

| الملف | وظيفته |
|---|---|
| `assets/js/catalog.js` | **المنتجات والأسعار والعروض وأنواع العدسات.** المصدر الوحيد، يقراه الموقع والـ Worker |
| `assets/js/config.js` | رابط الـ Worker، معرّف Google، المحافظات |
| `assets/js/store.js` | السلة، الحساب، الفحص، الطلبات السابقة (بجهاز الزبون) |
| `assets/js/shop.js` / `product.js` | المتجر والبحث / عارض المنتج والألوان |
| `assets/js/flow.js` / `account.js` | خطوات الطلب / الدخول والحساب |
| `assets/css/style.css` | التصميم. الألوان بالأعلى داخل `:root` |
| `worker.js` | استلام الطلبات وأكواد الخصم |
| `images/` | صور الموقع (webp). الأصلية بـ `originals/` وما تنزل على الموقع |

## شغلات متكررة

- **تغيير سعر:** عدّل `price` بـ `catalog.js`. يتغير بالموقع والـ Worker سوا.
- **عرض مؤقت:** أضف للمنتج `offer: { price: 12000, end: Date.parse("2027-02-01T00:00:00+03:00"), badge: "عرض 🔥" }`. ينتهي وحده.
- **منتج جديد:** انسخ سطر منتج، أعطه `id` جديد، وارفع صوره إلى `images/` باسم `<المفتاح>.webp` (الأولى هي الجانبية).
- **رابط مباشر لمنتج (للإعلانات):** `https://kepler-iq.com/?p=30`

## تشغيل واختبار

```bash
python3 -m http.server 8000          # ثم افتح http://localhost:8000
node --test "tests/*.test.mjs"       # يفحص الأسعار، الصور الناقصة، وحماية الـ Worker
```

الطلبات من `localhost` يرفضها الـ Worker عمداً (يقبل نطاق الموقع فقط).

الأمان والأسرار: [SECURITY.md](SECURITY.md)
