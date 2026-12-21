# مخزن توترز

واجهة ويب (ملف واحد) مربوطة بـ Google Sheets عبر Apps Script. أصناف: زي، خوذة، بجامة.

## الربط
1. أنشئ Google Sheet جديد.
2. Extensions → Apps Script، الصق `Code.gs`، غيّر `KEY`، شغّل `setup()` مرة وحدة.
3. Deploy → New deployment → Web app → Execute as: Me، Access: Anyone → انسخ الرابط.
4. افتح `index.html` → الإعدادات → الصق الرابط والمفتاح.

بدون إعدادات يشتغل بوضع تجريبي محلي. الشيت يتنزل Excel من File → Download → .xlsx.
ورقة `Items` = المخزون، ورقة `Moves` = سجل الحركات.
