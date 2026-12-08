import { createFileRoute } from "@tanstack/react-router";
import { PlanDayPage } from "@/components/plan-pages";
export const Route = createFileRoute("/plan/$day")({
  head: ({ params }) => ({ meta: [{ title: `روز ${params.day} نقشه راه — English Passport` }, { name: "description", content: "تمرین‌ها، یادداشت و نمره‌های روز." }, { property: "og:title", content: `روز ${params.day} — English Passport` }, { property: "og:description", content: "برنامه روزانه یادگیری انگلیسی." }, { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" }] }),
  component: DayRoute,
});
function DayRoute() { const { day } = Route.useParams(); return <PlanDayPage key={day} dayParam={day} />; }
