import { createFileRoute } from "@tanstack/react-router";
import { SearchPage } from "@/components/search-health";

export const Route = createFileRoute("/search")({
  head: () => ({ meta: [{ title: "جست‌وجوی سراسری — English Passport" }] }),
  component: SearchPage,
});
