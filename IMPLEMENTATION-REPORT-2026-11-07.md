# گزارش اجرای تغییرات English Passport — 2026-11-07

## انجام‌شده

- افزودن `dayContent: Record<string, string>` به وضعیت نقشه راه؛ محتوا با کلید شماره روز ذخیره می‌شود و برای هر روز مستقل است.
- حفظ کلید فعلی `englishPassportProgress.v1` و استفاده از همان LocalStorage و مسیر Backup/Restore؛ Migration جداگانه یا حذف داده لازم نشد.
- اتصال ویرایش و پیش‌نمایش محتوای کامل روز به `ContentViewerDialog` و `MarkdownPreview` مشترک.
- استخراج متن خلاصه از محتوای کامل همان روز؛ یادداشت‌های شخصی در خلاصه وارد نمی‌شوند. خلاصهٔ کپی‌شده برای جلوگیری از طول بسیار زیاد به ۱۲۰۰ نویسه محدود می‌شود.
- حذف میانبرهای اختصاصی افزودن به Leitner از صفحه روز؛ منطق و دکمه مرکزی Leitner دست‌نخورده باقی مانده است.
- تغییر عنوان دکمه یادداشت به «ویرایش» و چیدمان سه دکمه پیش‌نمایش/ویرایش/حذف در یک ردیف.
- چیدمان «ثبت پایان روز» و «روز بعد» در یک ردیف واکنش‌گرا؛ عملکرد ثبت پایان روز و ناوبری حفظ شده است.
- افزایش نسخه کش Service Worker به `english-passport-v3-shell-7`.
- حذف فایل محیطی `.env` از بسته خروجی؛ فایل نمونه `.env.example` باقی مانده است.

## فایل‌های تغییرکرده

- `src/lib/plan-store.ts`
- `src/components/plan-pages.tsx`
- `public/sw.js`
- `scripts/test-markdown-preview.mjs`
- `scripts/test-plan-store-normalization.mjs`
- `scripts/test-plan-store-persistence.mjs`
- `scripts/test-day-notes-backup.mjs`
- `scripts/audit-legacy-parity.mjs`

## نتایج آزمون

- یادداشت‌های مستقل: ۹/۹
- نرمال‌سازی نقشه راه: ۴/۴
- ذخیره‌سازی LocalStorage: ۳/۳
- Backup/Restore: ۴/۴
- Markdown integration checks: ۱۰/۱۰
- Review performance: موفق، ۶٬۲۱۵ رکورد
- Speaking Studio: ۹ بررسی
- Dictation: ۱۱ assertion
- Session numbering: ۱۲ assertion
- Mobile shell: ۷ بررسی
- Content validation: ۷۲۰ روز، ۲۴ مرحله و ۴۶ جلسه
- Legacy parity audit: ۷۲/۷۲
- بررسی نحوی TypeScript/TSX برای فایل‌های تغییرکرده: موفق

## موارد تکمیل‌نشده و محدودیت آزمون

- این تغییر، Renderer را از نظر قابلیت‌های GFM/Math/LaTeX/Syntax Highlighting به تمام مشخصات پرامپت اول ارتقا نداده است. Renderer مرکزی موجود همچنان Parser اختصاصی فعلی است؛ قابلیت‌هایی مانند KaTeX، Syntax Highlighting کامل زبان‌ها، Footnotes و پشتیبانی کامل GFM هنوز نیازمند پیاده‌سازی جداگانه و آزمون هستند. بنابراین نباید ارتقای کامل Markdown را تکمیل‌شده تلقی کرد.
- Build تولیدی، Typecheck کامل پروژه و تست واقعی رابط کاربری در مرورگر/دستگاه موبایل اجرا نشدند؛ وابستگی‌های پروژه در بسته نصب نشده‌اند. بررسی نحوی فایل‌های تغییرکرده جایگزین این تست‌ها نیست.
- تصاویر و منابع خارجی در محیط آفلاین یا بدون دسترسی میزبان مربوطه آزموده نشدند.

## حفظ داده‌ها

فرمت کلید ذخیره‌سازی و داده‌های قبلی تغییر نکرده‌اند. فیلد جدید `dayContent` به ساختار فعلی افزوده می‌شود؛ نرمال‌سازی داده‌های قدیمی آن را به `{}` تبدیل می‌کند و محتوای قدیمی یادداشت‌ها، پیشرفت، تکالیف، ویرایش‌های روز و منابع حفظ می‌شوند. بکاپ کامل به دلیل Snapshot کردن LocalStorage، فیلد جدید را نیز پوشش می‌دهد.
