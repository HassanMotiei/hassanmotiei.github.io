import { createFileRoute } from "@tanstack/react-router";
import { LeitnerPage } from "@/components/leitner-page";
export const Route = createFileRoute("/leitner")({ head: () => ({ meta: [{ title: "جعبه لایتنر — English Passport" }, { name: "description", content: "فلش‌کارت‌های شخصی با تکرار فاصله‌دار و پوشه‌بندی." }, { property: "og:title", content: "جعبه لایتنر — English Passport" }, { property: "og:description", content: "مرور واژه و جمله با روش لایتنر." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: LeitnerPage });
