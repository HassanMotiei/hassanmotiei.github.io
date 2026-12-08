import { createFileRoute } from "@tanstack/react-router";
import { PracticeLabPage } from "@/components/practice-lab";

export const Route = createFileRoute("/practice-lab")({
  head: () => ({
    meta: [
      { title: "آزمایشگاه تمرین جمله — English Passport" },
      { name: "description", content: "جمله‌سازی، جای‌خالی و تمرین تلفظ با تشخیص گفتار، با جمله‌های درس‌های خودت." },
    ],
  }),
  component: PracticeLabPage,
});
