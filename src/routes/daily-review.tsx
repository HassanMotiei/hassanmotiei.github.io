import { createFileRoute } from "@tanstack/react-router";
import { DailyReviewPage } from "@/components/daily-review";

export const Route = createFileRoute("/daily-review")({
  head: () => ({
    meta: [
      { title: "مرور روزانه ۱۰ دقیقه‌ای — English Passport" },
      { name: "description", content: "یک جلسه‌ی کوتاه روزانه: مرور لایتنر، دیکته و تمرین جمله، با رشته‌ی روزهای پشت‌سرهم." },
    ],
  }),
  component: DailyReviewPage,
});
