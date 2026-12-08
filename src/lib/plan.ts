// Compatibility barrel. Dashboard and workspace modules should import plan-store
// directly to avoid bundling the full 720-day JSON into the initial screen.
export * from "@/lib/plan-store";
export { plan, phaseFor } from "@/lib/plan-data";
