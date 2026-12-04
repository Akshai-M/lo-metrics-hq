"use client";

import { useState } from "react";
import { Activity, AlertTriangle, BadgeCheck, Briefcase, Database, ExternalLink, Timer, Users } from "lucide-react";
import type { Dashboard } from "@/lib/api";
import { COMPETENCIES } from "@/lib/shared";
import type { Tab } from "@/lib/tabs";
import { ModeBenchmark, OverallModeCard, YogCohortSplits } from "@/components/mode-split";
import { PeriodModeCharts } from "@/components/period-charts";
import { BucketChart } from "@/components/detail-charts";
import { RefreshButton } from "@/components/dashboard/refresh-button";
import { StudentsTable } from "@/components/students-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Hero, Kpi, fmtDay, fmtWhen } from "./ui";
import { CompetencyPipeline, PipelineChart, PipelineHeadline, TiersCard } from "./pipeline";

const STAGE_NAME = { offline: "Offline", tr: "TR", both: "Offline and TR" } as const;
const SPLIT_SHORT: Record<string, string> = { C1: "DSA", C2: "FE", C4: "BE", C3: "SE", C7: "Gen AI" };

const fmtPct = (v: number | null, d = 1) => (v === null ? "n/a" : `${v.toFixed(d)}%`);

export function OverviewView({ d, onTab }: { d: Dashboard; onTab: (t: Tab) => void }) {
  const ov = d.overview;
  const f = ov.filters;

  return (
    <>
      <Hero
        tab="overview"
        runAt={d.latest.run.runAt}
        controls={<RefreshButton />}
      />
      <PipelineHeadline ov={ov} online={f.online} />
      <PipelineChart ov={ov} />
      <CompetencyPipeline ov={ov} />
      <TiersCard t={ov.tiers} />
    </>
  );
}

export function SplitsView({ d }: { d: Dashboard }) {
  const s = d.splits;
  return (
    <>
      <Hero tab="splits" />
      {s && (
        <PeriodModeCharts
          periods={s.periods}
          overall={s.overall}
          modes={s.modes}
          yogs={d.overview.options.yogs}
          names={Object.fromEntries(Object.entries(SPLIT_SHORT).map(([id, short]) => [short, `${short} · ${COMPETENCIES[id]}`]))}
          index="01"
        />
      )}
    </>
  );
}

export function YogView({ d }: { d: Dashboard }) {
  const s = d.splits;
  return (
    <>
      <Hero tab="yog" runAt={d.latest.run.runAt} />
      {s && (
        <>
          <ModeBenchmark split={s.overall} modes={s.modes} index="01" />
          <OverallModeCard split={s.overall} modes={s.modes} index="02" trCount={s.trCount} />
          <YogCohortSplits groups={s.yog} modes={s.modes} index="03" />
        </>
      )}
    </>
  );
}

export function ReattemptsView({ d }: { d: Dashboard }) {
  const f = d.overview.filters;
  const [comp, setComp] = useState("all");
  // Every competency's views come in the same response, so switching needs no request.
  const ra = d.reattempts ? (comp !== "all" && d.reattempts.byComp[comp]) || d.reattempts.all : null;
  const current = ra?.competency ?? "all";
  const options = [{ value: "all", label: "All selected" }, ...f.comps.map((c) => ({ value: c, label: `${c} ${COMPETENCIES[c]}` }))];
  const scope = ra?.competency ? `${ra.competency} ${COMPETENCIES[ra.competency]}` : `All selected competencies (${f.comps.join(", ")})`;
  const picker = (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      <span className="eyebrow shrink-0">Competency</span>
      <Select value={current} items={options} onValueChange={(v) => setComp(String(v))}>
        <SelectTrigger className="w-full min-w-44 bg-card sm:w-auto">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start" className="w-auto min-w-(--anchor-width) max-w-[calc(100vw-2rem)]">
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  return (
    <>
      <Hero tab="reattempts" runAt={d.latest.run.runAt} controls={picker} />
      {ra && (
        <>
          <p className="rounded-md border border-dashed bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Data currently covers {fmtDay(ra.range.from)} to {fmtDay(ra.range.to)} for this selection, so long durations are truncated: students who
            started late have had less time to reattempt or clear. Unit: student × competency, with TR interviews as their own sequence (same pairs and
            attempt numbers as the Reattempt % card). {scope} · {f.modes.join(" + ")}.
          </p>
          <Card className="gap-0 overflow-hidden rounded-lg py-0">
            <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-3">
              <Kpi label="Student × competency pairs" value={ra.pairs.toLocaleString()} sub={`${ra.clearedPairs.toLocaleString()} cleared`} icon={Users} chip="green" />
              <Kpi
                label="Median days between attempts"
                value={ra.daysBetween.median === null ? "n/a" : String(ra.daysBetween.median)}
                sub={`Median gap between consecutive attempts per pair, then the median across ${ra.daysBetween.pairs.toLocaleString()} pairs with 2+ attempts`}
                icon={Timer}
                chip="blue"
              />
              <Kpi
                label="Cleared on first attempt"
                value={fmtPct(ra.clearedPairs ? (100 * ra.attemptsToClear[0].count) / ra.clearedPairs : null)}
                sub={`${ra.attemptsToClear[0].count.toLocaleString()} of ${ra.clearedPairs.toLocaleString()} cleared pairs`}
                icon={BadgeCheck}
                chip="green"
              />
            </div>
          </Card>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card className="gap-4 rounded-lg">
              <CardHeader>
                <div className="eyebrow">01 — Attempts to clear</div>
                <CardTitle className="font-serif text-2xl font-normal">Which attempt cleared it</CardTitle>
                <CardDescription>Pairs by the attempt number of their first qualifying attempt, plus pairs not cleared yet.</CardDescription>
              </CardHeader>
              <CardContent className="px-2 sm:px-4">
                <BucketChart
                  data={ra.attemptsToClear.map((b) => ({ ...b, bucket: b.bucket === "Not cleared yet" ? b.bucket : `Attempt ${b.bucket}` }))}
                  unit="pairs"
                  muted={["Not cleared yet"]}
                />
              </CardContent>
            </Card>
            <Card className="gap-4 rounded-lg">
              <CardHeader>
                <div className="eyebrow">02 — Time to clear</div>
                <CardTitle className="font-serif text-2xl font-normal">Days from first attempt to clearance</CardTitle>
                <CardDescription>Cleared pairs only: date of the first qualifying attempt minus the date of the first attempt in the selection.</CardDescription>
              </CardHeader>
              <CardContent className="px-2 sm:px-4">
                <BucketChart data={ra.daysToClear} unit="pairs" />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

export function StudentsView({ d }: { d: Dashboard }) {
  const ov = d.overview;
  const stage = STAGE_NAME[ov.settings.clearanceStage];
  return (
    <>
      <Hero tab="students" runAt={d.latest.run.runAt} />
      <Card className="gap-0 rounded-lg py-0">
        <CardHeader className="border-b py-5">
          <div className="eyebrow">01 — Student-wise</div>
          <CardTitle className="font-serif text-2xl font-normal">Students</CardTitle>
          <CardDescription>
            Candidate IDs only; the data has no names or emails. Attempts count assessment sittings and TR interviews in the selected modes (
            {ov.filters.modes.join(" + ")}). Cleared = cleared at the {stage} stage, the same rule as the headline. The download has the rows matching the
            search, in the current sort order.
          </CardDescription>
        </CardHeader>
        <StudentsTable students={d.students?.students ?? []} clearedLabel={stage.toLowerCase()} activeDays={ov.options.activeDays} />
      </Card>
    </>
  );
}

export function HealthView({ d }: { d: Dashboard }) {
  const { run, eventStatus: statuses, issues, placements } = d.latest;
  const ov = d.overview;
  const f = ov.filters;
  return (
    <>
      <Hero tab="health" runAt={run.runAt} />
      <Card className="gap-0 overflow-hidden rounded-lg py-0">
        <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2 xl:grid-cols-5">
          <Kpi
            label="Latest run"
            value={run.runId.slice(0, 8)}
            sub={`${fmtWhen(run.runAt)} · ${run.runId}`}
            icon={Database}
            chip="green"
          />
          <Kpi label="Events read" value={`${run.eventsRead} / ${run.eventsInScope}`} sub="Exam events in scope whose results sheet was read" icon={Activity} chip="green" />
          <Kpi
            label="Unevaluable (current filters)"
            value={ov.unevaluable.rows.toLocaleString()}
            sub={`attempts from ${ov.unevaluable.students.toLocaleString()} students · ${f.unevaluable ? "included as not cleared" : "left out of every denominator"}`}
            icon={AlertTriangle}
            chip="amber"
          />
          <Kpi
            label="Unevaluable (whole run)"
            value={run.unevaluableAttemptRows.toLocaleString()}
            sub="All modes, no filters: blank gated score or no cutoff for the attempt date"
            icon={AlertTriangle}
            chip="amber"
          />
          <Kpi
            label="Placement data"
            value={placements ? placements.records.toLocaleString() : "None"}
            sub={
              placements
                ? `records · imported ${fmtWhen(placements.importedAt)}${placements.source ? ` from ${placements.source}` : ""} · bun run placements`
                : "Not imported yet: run bun run placements"
            }
            icon={Briefcase}
            chip="green"
          />
        </div>
      </Card>
      <Card className="rounded-lg">
        <CardHeader>
          <div className="eyebrow">01 — Data coverage</div>
          <CardTitle className="font-serif text-2xl font-normal">Sources</CardTitle>
          <CardDescription>Exam events from the competency tracker. Not affected by the filters.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {statuses.map((st) => (
              <Badge key={st.status} variant={st.status === "Read" ? "default" : "outline"} className="h-6 gap-1.5 px-2.5">
                {st.status} <span className="font-mono">{st.count}</span>
              </Badge>
            ))}
          </div>
          {issues.length > 0 && (
            <ul className="flex flex-col divide-y rounded-md border text-xs">
              {issues.map((e) => (
                <li key={e.event_idx} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2">
                  <span className="font-mono text-muted-foreground">#{e.event_idx}</span>
                  <span className="font-medium">{e.domain}</span>
                  <span className="text-muted-foreground">
                    {e.mode} · {e.assessment_no ?? "no A#"}
                  </span>
                  <Badge variant={e.status === "Error" ? "destructive" : "outline"} className="ml-auto">
                    {e.status}
                  </Badge>
                  {e.results_link ? (
                    <a href={e.results_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
                      <ExternalLink className="size-3" /> Open sheet
                    </a>
                  ) : (
                    <span className="text-muted-foreground">No sheet link in tracker</span>
                  )}
                  {e.error && <span className="w-full text-muted-foreground">{e.error}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">Cleared = every gated section meets its QC cutoff on one attempt. Periods use the attempt date.</p>
        </CardContent>
      </Card>
    </>
  );
}
