import { createFileRoute } from "@tanstack/react-router";
import { FinalReviewPage } from "@/components/feature-pages";

export const Route = createFileRoute("/final-review")({
  head: () => ({ meta: [{ title: "مرور نهایی — English Passport" }, { name: "description", content: "مرور جامع جمله‌ها و ساختارهای دوره انگلیسی." }, { property: "og:title", content: "مرور نهایی — English Passport" }, { property: "og:description", content: "مرور جامع جمله‌ها و ساختارهای دوره انگلیسی." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: FinalReviewPage,
});
