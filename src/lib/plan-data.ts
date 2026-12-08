import planJson from "@/data/plan.json";
import { TOTAL_DAYS, type Checkpoint, type DailyRoutineItem, type LevelRoadmapItem, type Metric, type Phase, type PlanDay, type PlanResource, type Prompt } from "@/lib/plan-store";

export const plan = planJson as unknown as {
  phases: Phase[]; checkpoints: Checkpoint[]; metrics: Metric[];
  speakingPrompts: Record<"beginner" | "intermediate" | "advanced", Prompt[]>; coachPrompt: string; days: PlanDay[];
  guidance: { title: string; startingLevel: string; primaryPriorities: string[]; accentGoal: string; dailyTime: string; dailyBalance: string; dailySchedule: DailyRoutineItem[]; fluencyRoutine: string[]; levelRoadmap: LevelRoadmapItem[]; assessment: string; resources: PlanResource[]; professionalTrack: string; ielts: string; useRules: string[] };
};
export const phaseFor = (day: number) => {
  const safeDay = Math.max(1, Math.min(TOTAL_DAYS, Number.isFinite(day) ? Math.trunc(day) : 1));
  const index = plan.phases.findIndex((phase) => safeDay >= phase.start && safeDay <= phase.end);
  return index < 0 ? plan.phases.length : index + 1;
};
