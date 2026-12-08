import { createFileRoute } from "@tanstack/react-router";
import { LessonPage } from "@/components/feature-pages";
export const Route = createFileRoute("/sessions/$sessionId")({
  head: ({ params }) => ({ meta: [{ title: `جلسه ${params.sessionId} — English Passport` }, { name: "description", content: "مطالعه درس، مکالمه و واژگان جلسه." }, { property: "og:title", content: `جلسه ${params.sessionId} — English Passport` }, { property: "og:description", content: "مطالعه تعاملی جلسه دوره انگلیسی." }, { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" }] }),
  component: SessionRoute,
});
function SessionRoute() { const { sessionId } = Route.useParams(); return <LessonPage key={sessionId} sessionId={sessionId} />; }