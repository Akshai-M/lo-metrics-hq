/**
 * Student-wise table for the filtered rows (see filters.ts): one row per student.
 *  - competencies attempted: each competency with the modes it was attempted in (Online, Offline, TR)
 *  - total attempts: all sittings and TR interviews, split by mode and by competency
 *  - cleared competencies: cleared at CLEARANCE_STAGE (same rule as the headline)
 *  - TR levels: level of the student's most recent TR interview with a level, per competency;
 *    trLevel / trLevelCompetency are the most recent of those overall
 *  - active: see ACTIVE_DAYS (assumed definition)
 * ft_comp_students holds a whole-run summary (all modes, no YOG, no dates), so it can't follow
 * the filters; the rows are built from the same filtered attempts as every other view.
 */
import { CLEARANCE_STAGE, COMPETENCIES } from "./config";
import { UNKNOWN_YOG, type Row } from "./filters";
import { stageRows } from "./overview";
import type { Placement } from "./placements";

const MODES = ["Online", "Offline", "TR"];

export type StudentRow = {
  candidateId: string;
  yog: string;
  attempted: { competency: string; modes: string[] }[];
  attempts: number;
  attemptCounts: { mode: string; competency: string; count: number }[];
  cleared: string[];
  trLevels: { competency: string; level: string }[];
  trLevel: string | null;
  trLevelCompetency: string | null;
  lastAttempt: string;
  active: boolean;
  /** In the assessed pool (cleared TR, same as the Overview pipeline): "Placed" / "Not placed"; null = not in the pool. */
  placement: "Placed" | "Not placed" | null;
};

export function studentRows(rows: Row[], isActive: (id: string) => boolean, placements: Placement[] = []): StudentRow[] {
  const cleared = new Set(stageRows(rows, CLEARANCE_STAGE).clears.map((r) => `${r.candidateId}|${r.competency}`));
  // Same rule as the Overview pipeline (flow.ts): pool entry = first TR clear;
  // placed = any placement record (all types) on or after it.
  const entry = new Map<string, string>();
  for (const r of stageRows(rows, "tr").clears) {
    const id = r.candidateId.toLowerCase();
    if (!entry.has(id) || r.day < entry.get(id)!) entry.set(id, r.day);
  }
  const placedDays = new Map<string, string[]>();
  for (const p of placements) {
    if (!p.day) continue;
    const id = p.candidateId.toLowerCase();
    if (!placedDays.has(id)) placedDays.set(id, []);
    placedDays.get(id)!.push(p.day);
  }
  const order = Object.keys(COMPETENCIES);
  const by = new Map<string, Row[]>();
  for (const r of rows) {
    if (!by.has(r.candidateId)) by.set(r.candidateId, []);
    by.get(r.candidateId)!.push(r);
  }
  const placementOf = (id: string): StudentRow["placement"] => {
    const lower = id.toLowerCase();
    const at = entry.get(lower);
    if (!at) return null;
    return (placedDays.get(lower) ?? []).some((d) => d >= at) ? "Placed" : "Not placed";
  };
  return [...by].map(([id, items]) => {
    const comps = [...new Set(items.map((r) => r.competency))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const latestFirst = (a: Row, b: Row) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0);
    const tr = items.filter((r) => r.mode === "TR" && r.level).sort(latestFirst)[0];
    const trLevels = comps.flatMap((c) => {
      const t = items.filter((r) => r.mode === "TR" && r.level && r.competency === c).sort(latestFirst)[0];
      return t ? [{ competency: c, level: t.level! }] : [];
    });
    return {
      candidateId: id,
      yog: items.find((r) => r.yog)?.yog ?? UNKNOWN_YOG,
      attempted: comps.map((c) => ({
        competency: c,
        modes: MODES.filter((m) => items.some((r) => r.competency === c && r.mode === m)),
      })),
      attempts: items.length,
      attemptCounts: MODES.flatMap((m) =>
        comps.map((c) => ({ mode: m, competency: c, count: items.filter((r) => r.mode === m && r.competency === c).length })),
      ).filter((a) => a.count > 0),
      cleared: comps.filter((c) => cleared.has(`${id}|${c}`)),
      trLevels,
      trLevel: tr?.level ?? null,
      trLevelCompetency: tr?.competency ?? null,
      lastAttempt: items.reduce((m, r) => (r.day > m ? r.day : m), ""),
      active: isActive(id),
      placement: placementOf(id),
    };
  });
}
