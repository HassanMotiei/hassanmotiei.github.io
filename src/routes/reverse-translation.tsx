import { createFileRoute } from "@tanstack/react-router";
import { ReverseTranslationPage } from "@/components/feature-pages";

export const Route = createFileRoute("/reverse-translation")({
  head: () => ({ meta: [{ title: "ترجمه معکوس — English Passport" }, { name: "description", content: "تمرین فعال ترجمه جمله‌های فارسی و انگلیسی." }, { property: "og:title", content: "ترجمه معکوس — English Passport" }, { property: "og:description", content: "تمرین فعال ترجمه جمله‌های فارسی و انگلیسی." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: ReverseTranslationPage,
});
