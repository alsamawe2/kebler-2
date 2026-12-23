# الأمان — Kepler Optics

## مطبَّق
- توكن تيليجرام وأكواد الخصم ورقم زين كاش **أسرار في Cloudflare** وليست في الشيفرة.
- الأسعار تُحسب في الـ Worker من `PRICES/VARIANTS` (لا يُستخدم سعر المتصفح أبداً، والمنتج أو الخيار غير المعروف يُرفض).
- كود الخصم يتطلب تسجيل Google موثّق ويُستخدم مرة واحدة لكل حساب (KV).
- حدّ معدل الطلبات لكل IP (8/دقيقة، أو ربط `ORDER_LIMIT`)، حدّ حجم الطلب، حدّ عدد العناصر، وتنقية الحقول.
- ترويسات أمان على ردود الـ API (`nosniff`, `no-store`, `no-referrer`, `Vary: Origin`).

## يُنصح به (من لوحة Cloudflare/GitHub)
1. فعّل **Rate limiting rule** وCloudflare **Turnstile** على `/order` لإيقاف البوتات.
2. المنتج غير الموجود في `PRICES` يُرفض طلبه — أضف كل منتج جديد إلى `PRICES` وانشر الـ Worker قبل عرضه بالموقع.
3. غيّر توكن البوت فورًا من BotFather إذا ظهر في أي مكان عام.
4. فعّل 2FA على GitHub وCloudflare، وSecret scanning وحماية فرع `main`.
5. لاحقًا: انقل الـ JS المضمّن إلى ملف خارجي لإزالة `'unsafe-inline'` من CSP.

للإبلاغ عن ثغرة: kkbb.iraq@gmail.com
