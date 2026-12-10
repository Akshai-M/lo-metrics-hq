"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search, Upload } from "lucide-react";
import type { FilterOptions, StudentRow } from "@/lib/api";
import type { FilterQuery } from "@/lib/shared";
import { Button } from "@/components/ui/button";
import { StudentsDownload, groupOf, inPool } from "@/components/students-download";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const PAGE = 25;
const MAX_IDS = 10;
const parseIds = (text: string) =>
  text
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
const unquote = (v: string | undefined) => (v ?? "").trim().replace(/^"|"$/g, "").trim();
const TR_ORDER = ["Below L1", "L1", "Below L2", "L2", "L3", "L4"];
const MODES = ["Online", "Offline", "TR"];
const listOr = (xs: string[]) => (xs.length ? xs.join(", ") : "—");

type PlacementFilter = "all" | "Placed" | "Not placed";
const PLACEMENT_OPTIONS: { value: PlacementFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "Placed", label: "Placed" },
  { value: "Not placed", label: "Not placed" },
];

type Key = "candidateId" | "yog" | "competencies" | "attempts" | "cleared" | "trLevel" | "lastAttempt" | "active" | "placement";
type Sort = { key: Key; desc: boolean };
const COLUMNS: { key: Key; label: string; numeric?: boolean }[] = [
  { key: "candidateId", label: "Candidate ID" },
  { key: "yog", label: "YOG" },
  { key: "competencies", label: "Competencies attempted" },
  { key: "attempts", label: "Total attempts" },
  { key: "cleared", label: "Cleared competencies" },
  { key: "trLevel", label: "TR level" },
  { key: "lastAttempt", label: "Last attempt" },
  { key: "active", label: "Active" },
  { key: "placement", label: "Placement" },
];

function sortValue(r: StudentRow, k: Key): string | number {
  switch (k) {
    case "competencies":
      return r.attempted.length;
    case "cleared":
      return r.cleared.length;
    case "trLevel":
      return r.trLevel ? TR_ORDER.indexOf(r.trLevel) : -2;
    case "active":
      return r.active ? 1 : 0;
    case "placement":
      return groupOf(r);
    default:
      return r[k];
  }
}

/** Returns a new sorted array (the input is not changed). */
function sortStudents(list: StudentRow[], sort: Sort) {
  const dir = sort.desc ? -1 : 1;
  return [...list].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    return (x < y ? -1 : x > y ? 1 : a.candidateId.localeCompare(b.candidateId)) * dir;
  });
}

/** One row per student, for the global filters. Search, placement, sort and pages are local. */
export function StudentsTable({
  students: all,
  clearedLabel,
  activeDays,
  applied,
  options,
  loadStudents,
}: {
  students: StudentRow[];
  clearedLabel: string;
  activeDays: number;
  applied: FilterQuery;
  options: FilterOptions;
  loadStudents: (f: FilterQuery) => Promise<StudentRow[]>;
}) {
  const students = useMemo(() => all.filter(inPool), [all]);
  const [q, setQ] = useState("");
  // IDs loaded from a CSV (user_id column). Replaces the typed search until cleared or typed over.
  const [imported, setImported] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState<Sort>({
    key: "lastAttempt",
    desc: true,
  });
  const [page, setPage] = useState(0);
  const [placement, setPlacement] = useState<PlacementFilter>("all");
  const [csvOpen, setCsvOpen] = useState(false);

  const ids = imported ?? parseIds(q);
  const wanted = new Set(ids.map((v) => v.toLowerCase()));
  // Students in the search / import selection, before the placement filter.
  const scope = useMemo(
    () => (ids.length ? students.filter((r) => wanted.has(r.candidateId.toLowerCase())) : students),
    // ids and wanted are derived from imported / q, which are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, imported, q],
  );

  const rows = useMemo(
    () => sortStudents(scope.filter((r) => placement === "all" || r.placement === placement), sort),
    [scope, placement, sort],
  );

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE, current * PAGE + PAGE);

  const sortRows = useCallback((list: StudentRow[]) => sortStudents(list, sort), [sort]);
  const idsLabel = imported
    ? `${imported.length.toLocaleString()} imported IDs`
    : ids.length
      ? `${ids.length} searched ID${ids.length === 1 ? "" : "s"}`
      : null;

  function onSearch(value: string) {
    if (parseIds(value).length > MAX_IDS) {
      setNotice(`Search takes up to ${MAX_IDS} candidate IDs, comma-separated. For more, import a CSV with a user_id column.`);
      return;
    }
    setNotice(null);
    setImported(null);
    setQ(value);
    setPage(0);
  }

  async function onImport(file: File) {
    const lines = (await file.text()).split(/\r?\n/).filter((l) => l.trim());
    const header = (lines[0] ?? "").split(",").map((h) => unquote(h).toLowerCase());
    const col = header.indexOf("user_id");
    if (col < 0) {
      setNotice("The CSV needs a header named user_id.");
      return;
    }
    const found = [
      ...new Set(
        lines
          .slice(1)
          .map((l) => unquote(l.split(",")[col]))
          .filter(Boolean),
      ),
    ];
    if (!found.length) {
      setNotice("No user_id values found in the CSV.");
      return;
    }
    setNotice(null);
    setQ("");
    setImported(found);
    setPage(0);
  }

  function clearImport() {
    setImported(null);
    setNotice(null);
    setPage(0);
  }

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-2 border-b px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search candidate ID"
              placeholder={`Candidate ID, up to ${MAX_IDS} comma-separated`}
              className="h-8 w-full bg-card pl-8 sm:w-80"
              value={imported ? "" : q}
              disabled={!!imported}
              onChange={(e) => onSearch(e.target.value)}
            />
          </div>
          <span className="text-sm text-muted-foreground tabular-nums">
            {rows.length.toLocaleString()} {rows.length === 1 ? "student" : "students"}
          </span>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Placement</span>
            <div role="group" aria-label="Placement filter" className="flex items-center gap-1 rounded-md border bg-card p-0.5">
              {PLACEMENT_OPTIONS.map((o) => (
                <Button
                  key={o.value}
                  variant={placement === o.value ? "default" : "ghost"}
                  size="xs"
                  aria-pressed={placement === o.value}
                  onClick={() => {
                    setPlacement(o.value);
                    setPage(0);
                  }}
                >
                  {o.label}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 sm:ml-auto">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onImport(file);
                e.target.value = "";
              }}
            />
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">
                Header must be <code className="font-mono">user_id</code>
              </span>
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload /> Import CSV
              </Button>
            </div>
            <Button variant="outline" size="sm" onClick={() => setCsvOpen(true)} disabled={!students.length}>
              <Download /> Download CSV
            </Button>
          </div>
        </div>
        {(imported || notice) && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {imported && (
              <>
                <span>
                  Imported {imported.length.toLocaleString()} IDs
                  {imported.length - scope.length > 0 && ` · ${(imported.length - scope.length).toLocaleString()} not in this selection`}
                </span>
                <Button variant="link" size="xs" onClick={clearImport}>
                  Clear import
                </Button>
              </>
            )}
            {notice && <span className="text-destructive">{notice}</span>}
          </div>
        )}
      </div>

      <Table className="tabular">
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            {COLUMNS.map((c) => {
              const on = sort.key === c.key;
              return (
                <TableHead key={c.key} className={cn(c.numeric && "text-right")} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
                  <Button
                    variant="ghost"
                    size="xs"
                    className={cn("-ml-2 font-medium text-muted-foreground hover:text-foreground", on && "text-foreground")}
                    onClick={() => {
                      setSort(
                        on
                          ? { key: c.key, desc: !sort.desc }
                          : {
                              key: c.key,
                              desc: c.key !== "candidateId" && c.key !== "yog",
                            },
                      );
                      setPage(0);
                    }}
                  >
                    {c.key === "active" ? `${c.label} (${activeDays}d, assumed)` : c.label}
                    {on && (sort.desc ? <ArrowDown /> : <ArrowUp />)}
                  </Button>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.length === 0 ? (
            <TableRow>
              <TableCell colSpan={COLUMNS.length} className="py-6 text-sm text-muted-foreground">
                No students for this selection.
              </TableCell>
            </TableRow>
          ) : (
            shown.map((r) => (
              <TableRow key={r.candidateId}>
                <TableCell className="font-mono text-xs">{r.candidateId}</TableCell>
                <TableCell>{r.yog}</TableCell>
                <TableCell className="text-xs">
                  {MODES.map((m) => (
                    <div key={m}>
                      {m}: {listOr(r.attempted.filter((a) => a.modes.includes(m)).map((a) => a.competency))}
                    </div>
                  ))}
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {MODES.map((m) => (
                    <div key={m}>
                      {m}: {listOr(r.attemptCounts.filter((a) => a.mode === m).map((a) => `${a.competency}-${a.count}`))}
                    </div>
                  ))}
                </TableCell>
                <TableCell className="text-xs">{listOr(r.cleared)}</TableCell>
                <TableCell className="text-xs">{listOr(r.trLevels.map((t) => `${t.competency}-${t.level}`))}</TableCell>
                <TableCell className="font-mono text-xs">{r.lastAttempt}</TableCell>
                <TableCell>{r.active ? "Yes" : <span className="text-muted-foreground">No</span>}</TableCell>
                <TableCell className="text-xs">
                  {groupOf(r)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <div className="flex items-center justify-end gap-2 border-t px-5 py-3 text-sm text-muted-foreground">
        <span className="tabular-nums">
          Page {current + 1} of {pages}
        </span>
        <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
          <ChevronRight />
        </Button>
      </div>

      {csvOpen && (
        <StudentsDownload
          onClose={() => setCsvOpen(false)}
          applied={applied}
          options={options}
          current={all}
          placement={placement}
          ids={ids}
          idsLabel={idsLabel}
          sortRows={sortRows}
          loadStudents={loadStudents}
          clearedLabel={clearedLabel}
        />
      )}
    </div>
  );
}
