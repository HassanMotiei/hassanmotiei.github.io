import { createFileRoute } from "@tanstack/react-router";
import { DictationLabPage } from "@/components/dictation-lab";

export const Route = createFileRoute("/dictation-lab")({
  head: () => ({
    meta: [
      { title: "آزمایشگاه Listening و Dictation — English Passport" },
      { name: "description", content: "تمرین شنیدن دقیق، دیکته انگلیسی و بازخورد واژه‌به‌واژه." },
    ],
  }),
  component: DictationLabPage,
});
