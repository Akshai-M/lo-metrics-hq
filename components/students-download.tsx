"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCheck, Download, RotateCcw, X } from "lucide-react";
import type { FilterOptions, StudentRow } from "@/lib/api";
import { COMPETENCIES, type FilterQuery } from "@/lib/shared";
import { FilterFields, NONE, clean, hasNone, same } from "@/components/global-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

export type Group = "Placed" | "Not placed";
export const GROUPS: Group[] = ["Placed", "Not placed"];
export const GROUP_HINT: Record<Group, string> = {
  Placed: "Cleared TR (assessed pool), with a placement on or after their first TR clear",
  "Not placed": "Cleared TR (assessed pool), with no placement on or after their first TR clear",
};
/** The table only lists students who have been in the assessed pool (placement is set). */
export const inPool = (r: StudentRow) => r.placement !== null;
export const groupOf = (r: StudentRow): Group => (r.placement === "Placed" ? "Placed" : "Not placed");

type Col = { key: string; label: string; value: (r: StudentRow) => string | number };
/** Download columns, in file order. `key` is the CSV header. */
function columns(clearedLabel: string): Col[] {
  return [
    { key: "candidate_id", label: "UID (candidate ID)", value: (r) => r.candidateId },
    { key: "yog", label: "YOG", value: (r) => r.yog },
    { key: "competencies_attempted", label: "Competencies attempted", value: (r) => r.attempted.map((a) => `${a.competency} (${a.modes.join("|")})`).join(";") },
    { key: "total_attempts", label: "Completed attempts", value: (r) => r.attempts },
    { key: "attempts_by_mode_competency", label: "Attempts by mode & competency", value: (r) => r.attemptCounts.map((a) => `${a.mode}:${a.competency}:${a.count}`).join(";") },
    { key: `cleared_competencies_${clearedLabel}`, label: `Cleared competencies (${clearedLabel})`, value: (r) => r.cleared.join(";") },
    { key: "tr_levels_by_competency", label: "Cleared TR level, per competency", value: (r) => r.trLevels.map((t) => `${t.competency}:${t.level}`).join(";") },
    { key: "latest_tr_level", label: "Latest TR level", value: (r) => r.trLevel ?? "" },
    { key: "latest_tr_competency", label: "Latest TR competency", value: (r) => r.trLevelCompetency ?? "" },
    { key: "last_attempt", label: "Last attempt", value: (r) => r.lastAttempt },
    { key: "active", label: "Active", value: (r) => (r.active ? "yes" : "no") },
    { key: "placement_status", label: "Placement status", value: (r) => groupOf(r) },
  ];
}

const NO_ROWS: StudentRow[] = [];

const csvCell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

function downloadCsv(rows: StudentRow[], cols: Col[]) {
  const lines = rows.map((r) => cols.map((c) => csvCell(c.value(r))).join(","));
  const blob = new Blob([[cols.map((c) => c.key).join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `students-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Download dialog for the Students tab. Opens on exactly what the table shows (global filters,
 * search / imported IDs, placement), and every filter can be changed here without leaving it:
 * changed global filters load that student list (cached per filter set). Counts and the preview
 * follow every change.
 */
export function StudentsDownload({
  onClose,
  applied,
  options,
  current,
  placement,
  ids,
  idsLabel,
  sortRows,
  loadStudents,
  clearedLabel,
}: {
  onClose: () => void;
  applied: FilterQuery;
  options: FilterOptions;
  /** Students for the applied filters (all of them, before search / placement). */
  current: StudentRow[];
  placement: "all" | Group;
  ids: string[];
  idsLabel: string | null;
  sortRows: (rows: StudentRow[]) => StudentRow[];
  loadStudents: (f: FilterQuery) => Promise<StudentRow[]>;
  clearedLabel: string;
}) {
  const initialPick = { Placed: placement === "all" || placement === "Placed", "Not placed": placement === "all" || placement === "Not placed" };
  const [draft, setDraft] = useState<FilterQuery>(clean(applied));
  const [pick, setPick] = useState<Record<Group, boolean>>(initialPick);
  const [useIds, setUseIds] = useState(ids.length > 0);
  const allCols = useMemo(() => columns(clearedLabel), [clearedLabel]);
  const [cols, setCols] = useState<Set<string>>(() => new Set(allCols.map((c) => c.key)));
  const [fetched, setFetched] = useState<{ key: string; rows: StudentRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const changedFilters = !same(draft, applied);
  // A competency / YOG / mode list with nothing selected: no students, nothing to load.
  const nothing = hasNone(draft);
  const draftKey = JSON.stringify(clean(draft));
  useEffect(() => {
    if (!changedFilters || nothing) return;
    let live = true;
    loadStudents(draft)
      .then((rows) => live && (setFetched({ key: draftKey, rows }), setError(null)))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not load students"));
    return () => {
      live = false;
    };
    // draftKey stands for draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, changedFilters, nothing, loadStudents]);

  const source = nothing ? NO_ROWS : changedFilters ? (fetched?.key === draftKey ? fetched.rows : null) : current;
  const loading = changedFilters && !nothing && !source && !error;

  const wanted = useMemo(() => new Set(ids.map((v) => v.toLowerCase())), [ids]);
  const scope = useMemo(() => {
    const pool = (source ?? []).filter(inPool);
    return useIds && ids.length ? pool.filter((r) => wanted.has(r.candidateId.toLowerCase())) : pool;
  }, [source, useIds, ids, wanted]);
  const rows = useMemo(() => sortRows(scope.filter((r) => pick[groupOf(r)])), [scope, pick, sortRows]);
  const chosen = allCols.filter((c) => cols.has(c.key));
  const groupCount = (g: Group) => scope.filter((r) => groupOf(r) === g).length;

  const changed = changedFilters || useIds !== ids.length > 0 || GROUPS.some((g) => pick[g] !== initialPick[g]);
  const reset = () => {
    setDraft(clean(applied));
    setPick(initialPick);
    setUseIds(ids.length > 0);
  };
  const toggleCol = (k: string, on: boolean) => {
    const next = new Set(cols);
    if (on) next.add(k);
    else next.delete(k);
    setCols(next);
  };

  // Both act on every download filter and the columns together.
  const selectAll = () => {
    setDraft({});
    setPick({ Placed: true, "Not placed": true });
    setUseIds(false);
    setCols(new Set(allCols.map((c) => c.key)));
  };
  const removeAll = () => {
    setDraft({ comps: NONE, yogs: NONE, modes: NONE });
    setPick({ Placed: false, "Not placed": false });
    setUseIds(false);
    setCols(new Set());
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <div className="border-b px-5 pt-5 pb-4">
          <DialogTitle className="font-serif text-xl font-normal">Download students CSV</DialogTitle>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="eyebrow">Filters for the download</span>
              {changed && <Badge variant="outline">Changed from the page</Badge>}
              <div className="ml-auto flex items-center gap-1">
                {changed && (
                  <Button variant="link" size="xs" onClick={reset}>
                    <RotateCcw /> Back to page selection
                  </Button>
                )}
                <Button variant="outline" size="xs" onClick={selectAll}>
                  <CheckCheck /> Select all filters
                </Button>
                <Button variant="outline" size="xs" onClick={removeAll}>
                  <X /> Remove all filters
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
              <FilterFields idPrefix="dl" value={draft} onChange={setDraft} options={options} compNames={COMPETENCIES} hideToggles />
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {GROUPS.map((g) => (
                <label key={g} className="flex items-start gap-2 text-sm" title={GROUP_HINT[g]}>
                  <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={pick[g]} onChange={(e) => setPick({ ...pick, [g]: e.target.checked })} />
                  <span>
                    {g} <span className="font-mono text-muted-foreground tabular-nums">{loading ? "…" : groupCount(g).toLocaleString()}</span>
                  </span>
                </label>
              ))}
              {ids.length > 0 && (
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={useIds} onChange={(e) => setUseIds(e.target.checked)} />
                  <span>Only the {idsLabel}</span>
                </label>
              )}
            </div>
          </section>

          <section className="mt-5 flex flex-col gap-2 border-t pt-4">
            <div className="flex items-center gap-3">
              <span className="eyebrow">Columns · {chosen.length} of {allCols.length}</span>
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {allCols.map((c) => (
                <label key={c.key} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-primary" checked={cols.has(c.key)} onChange={(e) => toggleCol(c.key, e.target.checked)} />
                  {c.label}
                </label>
              ))}
            </div>
          </section>

          {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={loading || !rows.length || !chosen.length}
            onClick={() => {
              downloadCsv(rows, chosen);
              onClose();
            }}
          >
            {loading ? <Spinner /> : <Download />} Download {loading ? "" : `${rows.length.toLocaleString()} students`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
