# مرحله ۳ — سخت‌سازی PostgreSQL

## انجام‌شده

- Indexهای tenant-aware برای جداول اصلی اضافه شد.
- Foreign Keyهای مهم برای invoice/payment/property request/property share اضافه شد.
- Foreign Keyها ابتدا به‌صورت `NOT VALID` ایجاد می‌شوند تا داده‌های قدیمی مانع استقرار نشوند؛ رکوردهای جدید همچنان کنترل می‌شوند.
- اسکریپت `npm run db:integrity` برای شناسایی رکوردهای orphan اضافه شد.
- پس از صفر شدن orphanها، constraintها باید با `VALIDATE CONSTRAINT` نهایی شوند.

## چرا Unique Constraint را فعلاً اضافه نکردیم؟

برای `contractNumber` و `invoiceNumber` ابتدا باید داده‌های تکراری موجود بررسی شوند. اعمال Unique مستقیم روی دیتابیس می‌تواند Migration را در Production متوقف کند یا داده‌های قانونی قبلی را حذف/تغییر دهد.

پس از گزارش duplicateها، باید سیاست شماره‌گذاری نهایی شود:

- قرارداد: `agency_id + contract_number`
- فاکتور: `agency_id + invoice_number`

## مرحله بعد

1. اجرای `npm run db:integrity`
2. گزارش و اصلاح orphanها
3. گزارش duplicateهای قرارداد و فاکتور
4. VALIDATE کردن Foreign Keyها
5. انتقال Authentication از فایل JSON به PostgreSQL
6. اضافه کردن `agency_id` به حساب کاربر و اعمال tenant isolation در تمام queryها
7. سپس تغییر نوع مبالغ مالی از JavaScript `number` به representation امن پولی
