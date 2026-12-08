import { createFileRoute } from "@tanstack/react-router";
import { SpeakingStudioPage } from "@/components/speaking-studio";

export const Route = createFileRoute("/speaking-studio")({
  head: () => ({
    meta: [
      { title: "آزمایشگاه روانی گفتار — English Passport" },
      { name: "description", content: "تمرین مرحله‌ای گفتار پیوسته، ریتم، تلفظ و ضبط Speaking." },
    ],
  }),
  component: SpeakingStudioPage,
});
