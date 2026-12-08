import { createFileRoute } from "@tanstack/react-router";
import { SessionsPage } from "@/components/feature-pages";
export const Route = createFileRoute("/sessions/")({
  head: () => ({ meta: [{ title: "جلسات — English Passport" }, { name: "description", content: "فهرست ۴۶ جلسه دوره English Passport." }, { property: "og:title", content: "جلسات — English Passport" }, { property: "og:description", content: "فهرست و پیشرفت جلسات آموزش انگلیسی." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: SessionsPage,
});