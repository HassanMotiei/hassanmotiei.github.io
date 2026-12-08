import fs from 'node:fs';
import path from 'node:path';

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const plan = read('../src/data/plan.json');
const sessions = read('../src/data/sessions.json');
const dictionary = read('../src/data/dictionary.json');
const finalReview = read('../src/data/final-review.json');
const legacyPlanBackup = read('../migration-reference/legacy-plan-backup-schema.json');
const quiz = read('../src/data/quiz.json');
// A schema-only fixture is shipped for validation. Personal backups must never live in public/.
const legacyBackup = process.env.EP_LEGACY_BACKUP_FIXTURE
  ? JSON.parse(fs.readFileSync(process.env.EP_LEGACY_BACKUP_FIXTURE, 'utf8'))
  : read('../migration-reference/legacy-backup-schema.json', '../migration-reference/legacy-plan-backup-schema.json');
const errors = [];

if (plan.days?.length !== 720) errors.push(`Expected 720 roadmap days; found ${plan.days?.length}`);
if ((plan.days || []).some((day) => !/^\d{4}-\d{2}-\d{2}$/.test(String(day.date || '')))) errors.push('One or more roadmap days are missing a valid scheduled date');
for (let index = 1; index < (plan.days || []).length; index++) {
  const previous = Date.parse(`${plan.days[index - 1].date}T12:00:00`);
  const current = Date.parse(`${plan.days[index].date}T12:00:00`);
  if (current - previous !== 86400000) errors.push(`Roadmap schedule date sequence breaks at day ${index + 1}`);
}
if (plan.phases?.length !== 24) errors.push(`Expected 24 phases; found ${plan.phases?.length}`);
if (sessions?.length !== 46) errors.push(`Expected 46 course sessions; found ${sessions?.length}`);
if (!dictionary.length) errors.push('Dictionary is empty');
if (!finalReview.sections?.length) errors.push('Final review sections are missing');
if (!quiz.length) errors.push('Quiz questions are missing');
if (legacyBackup.format !== 'English Passport Complete Workspace Backup' || !legacyBackup.appState || !legacyBackup.grammar?.nodes || !legacyBackup.noteLibraries || !legacyBackup.leitner) errors.push('Repository backup does not match the supported legacy full-workspace schema');
if (legacyPlanBackup.app !== 'English Passport PWA' || legacyPlanBackup.exportVersion !== 1 || !Array.isArray(legacyPlanBackup.state?.completed) || !legacyPlanBackup.state?.tasks) errors.push('Legacy roadmap-only backup fixture is malformed');

const expectedCheckpointDays = [1, ...Array.from({ length: 24 }, (_, index) => (index + 1) * 30)];
if (JSON.stringify((plan.checkpoints || []).map((item) => item.day)) !== JSON.stringify(expectedCheckpointDays)) errors.push('Expected one baseline checkpoint and a checkpoint at the end of every 30-day phase');
for (const level of ['beginner', 'intermediate', 'advanced']) {
  const prompts = plan.speakingPrompts?.[level] || [];
  if (prompts.length !== 30) errors.push(`Expected 30 ${level} Speaking prompts; found ${prompts.length}`);
  if (prompts.some((prompt) => !prompt.en || !prompt.fa || !prompt.starter)) errors.push(`One or more ${level} Speaking prompts are incomplete`);
  if (new Set(prompts.map((prompt) => prompt.en.trim().toLowerCase())).size !== prompts.length) errors.push(`Duplicate ${level} Speaking prompts found`);
}
const dayTitles = (plan.days || []).map((day) => day.title?.trim());
if (new Set(dayTitles).size !== dayTitles.length) errors.push('Roadmap contains duplicate day titles');
if (dayTitles.some((title) => !title || title.includes('توصیف و توضیح'))) errors.push('Roadmap contains empty titles or leftover generic title suffixes');
for (const level of ['beginner', 'intermediate', 'advanced']) {
  const prompts = plan.speakingPrompts?.[level] || [];
  if (new Set(prompts.map((prompt) => prompt.fa.trim())).size !== prompts.length) errors.push(`Duplicate Persian ${level} Speaking prompts found`);
}
const levelBands = [
  { start: 1, end: 60, level: 'A1' },
  { start: 61, end: 180, level: 'A2' },
  { start: 181, end: 240, level: 'B1' },
  { start: 241, end: 360, level: 'B2' },
  { start: 361, end: 540, level: 'C1 در حال توسعه' },
  { start: 541, end: 720, level: 'C1 کاربردی' },
];
for (const band of levelBands) {
  for (let dayNumber = band.start; dayNumber <= band.end; dayNumber++) {
    if (plan.days[dayNumber - 1]?.level !== band.level) errors.push(`Day ${dayNumber} has an unexpected target level`);
  }
}
const timeBands = [
  { start: 1, end: 30, min: 90, max: 100 },
  { start: 31, end: 60, min: 100, max: 110 },
  { start: 61, end: 90, min: 105, max: 115 },
  { start: 91, end: 120, min: 110, max: 120 },
  { start: 121, end: 180, min: 115, max: 125 },
  { start: 181, end: 240, min: 120, max: 130 },
  { start: 241, end: 360, min: 125, max: 140 },
  { start: 361, end: 540, min: 140, max: 150 },
  { start: 541, end: 720, min: 145, max: 155 },
];
for (const band of timeBands) {
  for (let dayNumber = band.start; dayNumber <= band.end; dayNumber++) {
    const minutes = plan.days[dayNumber - 1]?.estimatedMinutes;
    if (minutes < band.min || minutes > band.max) errors.push(`Day ${dayNumber} time estimate is outside its stage range`);
  }
}
const scheduleShares = (plan.guidance?.dailySchedule || []).map((item) => Number(item.share));
if (scheduleShares.length !== 6 || scheduleShares.some((value) => !Number.isInteger(value) || value <= 0) || scheduleShares.reduce((sum, value) => sum + value, 0) !== 100) errors.push('Daily schedule shares must contain six positive integer values adding up to 100 percent');
const planStoreSource = fs.readFileSync(new URL('../src/lib/plan-store.ts', import.meta.url), 'utf8');
if (!planStoreSource.includes(`DEFAULT_PLAN_START_DATE = "${plan.days?.[0]?.date}"`)) errors.push('Lightweight plan start-date constant does not match the first roadmap day');
if (!plan.guidance?.dailySchedule?.length || !plan.guidance?.fluencyRoutine?.length || !plan.guidance?.levelRoadmap?.length || !plan.guidance?.resources?.length || !plan.guidance?.useRules?.length) errors.push('Roadmap execution guidance is incomplete');
for (const resource of plan.guidance?.resources || []) if (resource.url && !/^https:\/\//i.test(resource.url)) errors.push(`Resource URL is not HTTPS: ${resource.name}`);
for (let index = 0; index < (plan.days || []).length; index++) {
  const day = plan.days[index];
  if (day.day !== index + 1) errors.push(`Roadmap day sequence breaks at index ${index}: ${day.day}`);
  if (!day.title || !day.phaseGoal || !Array.isArray(day.tasks) || day.tasks.length !== 5 || !day.output) errors.push(`Roadmap day ${day.day} is missing required learning content or does not have five tasks`);
  if (!day.level || !Number.isFinite(day.estimatedMinutes) || day.estimatedMinutes < 45 || day.estimatedMinutes > 180) errors.push(`Roadmap day ${day.day} is missing plausible target-level/time metadata`);
  const phase = (plan.phases || []).find((entry) => day.day >= entry.start && day.day <= entry.end);
  if (!phase || day.phaseTitle !== phase.name) errors.push(`Roadmap day ${day.day} has a missing or mismatched phase title`);
  if ([...day.tasks, day.output].some((value) => /عبارت عبارت|جمله جمله/.test(value))) errors.push(`Roadmap day ${day.day} contains duplicated-word editing artifacts`);
}
let expected = 1;
for (const phase of plan.phases || []) {
  if (phase.start !== expected || phase.end - phase.start !== 29) errors.push(`Invalid 30-day phase boundary at ${phase.name}`);
  expected = phase.end + 1;
}
if (expected !== 721) errors.push(`Phases do not cover exactly 720 days; next expected day is ${expected}`);
for (const dayNumber of [424, 426, 427, 431, 433, 434, 438, 440, 441, 445, 447, 448, 450]) {
  const day = plan.days?.[dayNumber - 1];
  if (!day || !/بنویس|گزارش|متن|خلاصه/.test(`${day.tasks.join(' ')} ${day.output}`)) errors.push(`Advanced reading/writing day ${dayNumber} lacks a written product`);
}
for (const dayNumber of [661, 662, 663, 664, 671, 672, 673, 682, 683, 684]) {
  const day = plan.days?.[dayNumber - 1];
  if (!day || !day.tasks[0]?.includes('اختیاری') || !day.output?.includes('اختیاری')) errors.push(`IELTS day ${dayNumber} is not explicitly optional`);
}
for (let dayNumber = 30; dayNumber <= 720; dayNumber += 30) {
  const day = plan.days?.[dayNumber - 1];
  const checkpoint = (plan.checkpoints || []).find((item) => item.day === dayNumber);
  if (!day || !checkpoint) { errors.push(`End-of-stage assessment is missing for day ${dayNumber}`); continue; }
  if (day.tasks.some((task) => task.includes('درباره «ارزیابی پایان مرحله»'))) errors.push(`Day ${dayNumber} still uses a generic assessment-topic task`);
  if (!/پرونده|ارزیابی|نمونه.?کار|گزارش|آزمون/.test(day.output)) errors.push(`Day ${dayNumber} does not describe a concrete assessment outcome`);
  if (!checkpoint.focus || !checkpoint.focus.includes('هدف')) errors.push(`Checkpoint ${dayNumber} is missing its target level or assessment instructions`);
}
for (const session of sessions || []) {
  if (!session.sections?.length) errors.push(`Session ${session.id} has no sections`);
  for (const section of session.sections || []) {
    for (const item of section.items || []) if (typeof item.en !== 'string' || typeof item.fa !== 'string') errors.push(`Session ${session.id}, ${section.name}: malformed bilingual item`);
  }
}
function legacyHash(value) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const legacyCardKeys = new Set();
const addLegacyKeys = (sid, sections) => {
  const occurrences = {};
  for (const section of sections || []) for (const item of section.items || []) {
    const digest = legacyHash(String(item.en || '').trim().toLowerCase().replace(/\s+/g, ' '));
    const count = occurrences[digest] = (occurrences[digest] || 0) + 1;
    legacyCardKeys.add(`${sid}::c${digest}${count > 1 ? `~${count}` : ''}`);
  }
};
for (const session of sessions) addLegacyKeys(String(session.legacyId), session.sections);
addLegacyKeys('final', finalReview.sections);
for (const entry of dictionary) { legacyCardKeys.add(`dict::${entry.word}`); legacyCardKeys.add(`dict::${entry.word.toLowerCase()}`); }
const oldReviewKeys = Object.keys(legacyBackup.appState?.reviews || {});
const unmatchedReviewKeys = oldReviewKeys.filter((key) => !legacyCardKeys.has(key));
if (unmatchedReviewKeys.length) errors.push(`${unmatchedReviewKeys.length} legacy FSRS card keys could not be mapped (first: ${unmatchedReviewKeys.slice(0, 5).join(', ')})`);
const legacyIds = new Set(sessions.map((session) => String(session.legacyId)));
const unmatchedCardEdits = Object.keys(legacyBackup.epCardEdits || {}).filter((key) => !legacyIds.has(key.split('|')[0]));
if (unmatchedCardEdits.length) errors.push(`${unmatchedCardEdits.length} legacy per-card edits reference unknown sessions`);
for (const file of ['../src/routes/final-review.tsx', '../src/routes/reverse-translation.tsx', '../src/lib/legacy-fsrs.ts', '../public/manifest.webmanifest', '../migration-reference/legacy-backup-schema.json', '../migration-reference/legacy-plan-backup-schema.json']) {
  if (!fs.existsSync(new URL(file, import.meta.url))) errors.push(`Missing required app file: ${file}`);
}
const routeTree = fs.readFileSync(new URL('../src/routeTree.gen.ts', import.meta.url), 'utf8');
for (const route of ["'/final-review'", "'/reverse-translation'"]) if (!routeTree.includes(route)) errors.push(`Route tree is missing ${route}`);
if (errors.length) {
  console.error('English Passport content validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Content validation passed: ${plan.days.length} roadmap days, ${plan.phases.length} phases, ${sessions.length} sessions, ${dictionary.length} dictionary entries, ${quiz.length} quiz questions, ${oldReviewKeys.length} mapped legacy FSRS cards, and legacy full-backup schema.`);
