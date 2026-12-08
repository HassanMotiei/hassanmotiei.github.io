# اصلاح جهت و فاصله‌گذاری فهرست‌ها در محتوای کامل روز

تاریخ: 2026-11-07

## علت مشکل

دو مسیر مستقل برای فهرست‌ها وجود داشت:

1. `MarkdownPreview` فهرست‌های Markdown را با `pr-5` (padding-right فیزیکی) نمایش می‌داد و جهت فهرست را از والد فارسی می‌گرفت. این روش برای آیتم‌های انگلیسی LTR باعث می‌شد تورفتگی و فاصله شماره در سمت نامناسب قرار بگیرد.
2. `StructuredDayLesson` برای `exercises.prompts` از `<ol>` جداگانه با `pr-5` استفاده می‌کرد؛ بنابراین سؤال‌های `My Personal Introduction` و جمله‌های تمرین Shadowing از منطق فهرست مرکزی پیروی نمی‌کردند.

همچنین اگر محتوای Markdown خودش شماره را بعد از شماره‌گذار Markdown تکرار می‌کرد (مانند `1. 1.How old is Daniel?`)، Renderer شماره دوم را به‌عنوان متن سؤال نگه می‌داشت.

## اصلاحات

- تعیین `dir` فهرست مرکزی بر اساس زبان اولین آیتم.
- جایگزینی فاصله فیزیکی `pr-5` با فاصله منطقی `ps-5`.
- جایگزینی `ml-2` با `me-2` برای فاصله شماره از متن مطابق RTL/LTR.
- حفظ جهت مستقل هر آیتم و پشتیبانی از فهرست‌های تو‌در‌تو.
- حذف شماره تکراری فقط وقتی با شماره نشانگر Markdown یکسان است.
- تنظیم جهت فهرست تمرین‌های ساختاریافته بر اساس زبان prompt و استفاده از `ps-5`.
- هم‌ترازی شماره سؤال‌ها و متن سؤال‌ها با Flex و جهت مستقل.
- حفظ متن‌های عادی Shadowing؛ جمله‌هایی که به‌صورت فهرست تعریف نشده‌اند به‌صورت خودکار شماره‌دار نمی‌شوند.

## فایل‌های تغییرکرده

- `src/components/markdown-preview.tsx`
- `src/lib/markdown.ts`
- `src/components/structured-day-lesson.tsx`
- `src/styles.css`
- `scripts/test-markdown-preview.mjs`

هیچ تغییری در ساختار ذخیره‌سازی، LocalStorage، IndexedDB، داده‌های روزها، یادداشت‌ها، پیشرفت یا Backup/Restore ایجاد نشده است.

## تست‌ها

- Markdown preview integration: 14/14 passed.
- Day notes: 9/9 passed.
- Plan-store normalization: 4/4 passed.
- Plan-store persistence: 3/3 passed.
- Backup/restore: 4/4 passed.
- Speaking Studio: 9 assertions passed.
- Dictation: 11 assertions passed.
- Review performance: passed (6,215 records).
- Session numbering: 12 assertions passed.
- Mobile shell: 7 assertions passed.
- Content validation: 720 roadmap days, 24 phases, 46 sessions and supporting content passed.

## محدودیت تست

وابستگی‌های npm در محیط موجود نبودند؛ بنابراین Build کامل و تست بصری واقعی در مرورگر/دستگاه موبایل اجرا نشد. تست‌های parser، یکپارچگی و رگرسیون موجود اجرا و موفق شدند.
