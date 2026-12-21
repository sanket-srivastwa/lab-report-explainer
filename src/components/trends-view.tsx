import { PersonNote } from "@/components/person-picker";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { LineChart, ChevronRight, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TrendsStatusGrid } from "@/components/trends-status-grid";
import { TrendsChart } from "@/components/trends-chart";
import { TrendsLineChart } from "@/components/trends-line-chart";
import { PANELS } from "@/lib/report-presentation";
import {
  buildParameters,
  filterParameters,
  type StatusFilter,
  type TrendRow,
} from "@/lib/trends-presentation";

export function TrendsView({
  rows,
  selectedKey,
  onSelect,
  embedded = false,
}: {
  rows: TrendRow[];
  selectedKey?: string;
  onSelect: (key: string) => void;
  /** Inside another page (the doctor's patient view): no page title, person note or upload prompt. */
  embedded?: boolean;
}) {
  const [grouped, setGrouped] = useState(true);
  const [view, setView] = useState<"charts" | "table" | "parameters">("charts");
  const [panels, setPanels] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const allParameters = buildParameters(rows);
  const selected = allParameters.find((p) => p.key === selectedKey);
  const parameters = filterParameters(allParameters, panels, statusFilter).filter(
    (p) => !selected || p.key === selected.key,
  );
  const selectChart = (key: string) => {
    onSelect(key);
    setView("charts");
  };
  const groups = PANELS.map((panel) => ({
    name: panel,
    parameters: parameters.filter((p) => p.panel === panel),
  })).filter((g) => g.parameters.length);
  return (
    <div className="min-w-0 space-y-8">
      {!embedded && <h1 className="text-2xl font-semibold text-foreground">Trends</h1>}
      {!embedded && <PersonNote />}
      <div className="space-y-3 border-b border-border pb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-4">
          <div className="w-full space-y-2 sm:w-80">
            <label htmlFor="trend-parameter" className="font-medium">
              Parameter
            </label>
          <Select
            value={selected?.key ?? "all"}
            onValueChange={(key) => onSelect(key === "all" ? "" : key)}
          >
            <SelectTrigger id="trend-parameter" className="h-11 bg-card text-base">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-base">
                All parameters
              </SelectItem>
              {allParameters.map((p) => (
                <SelectItem key={p.key} value={p.key} className="text-base">
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          </div>
        <div
          className="grid w-full grid-cols-3 gap-1 sm:inline-flex sm:w-auto rounded-lg border border-border bg-card p-1"
          role="group"
          aria-label="View"
        >
          {(["charts", "table", "parameters"] as const).map((v) => (
            <Button
              key={v}
              variant={view === v ? "default" : "ghost"}
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className="h-9 px-3 text-base font-medium sm:px-4"
            >
              {v === "charts" ? "Charts" : v === "table" ? "Table" : "Parameter Trends"}
            </Button>
          ))}
        </div>
        </div>
        <div
          className={`flex h-11 items-center gap-3 ${view === "table" ? "" : "invisible"}`}
          aria-hidden={view !== "table"}
        >
          <Switch id="group-panels" checked={grouped} onCheckedChange={setGrouped} tabIndex={view === "table" ? 0 : -1} />
          <label htmlFor="group-panels" className="font-medium">
            Group by panel
          </label>
        </div>
      </div>
      {allParameters.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Panels">
            <span className="mr-1 font-medium">Panels</span>
            {PANELS.filter((p) => p !== "Other tests").map((panel) => {
              const on = panels.includes(panel);
              return (
                <Button
                  key={panel}
                  variant="outline"
                  aria-pressed={on}
                  onClick={() =>
                    setPanels(on ? panels.filter((p) => p !== panel) : [...panels, panel])
                  }
                  className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-primary bg-secondary font-medium text-primary" : "border-border bg-card text-muted-foreground"}`}
                >
                  {panel}
                </Button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Status">
            <span className="mr-1 font-medium">Status</span>
            {(
              [
                ["all", "All"],
                ["yellow", "Needs attention"],
                ["red", "Urgent"],
              ] as const
            ).map(([v, l]) => (
              <Button
                key={v}
                variant="ghost"
                aria-pressed={statusFilter === v}
                onClick={() => setStatusFilter(v)}
                className={`rounded-full border px-3 py-1.5 text-sm ${statusFilter === v ? "border-primary bg-secondary font-medium text-primary" : "border-border bg-card text-muted-foreground"}`}
              >
                {l}
              </Button>
            ))}
          </div>
        </div>
      )}
      {!allParameters.length ? (
        <div className="py-14 text-center">
          <LineChart className="mx-auto size-10 text-muted-foreground" aria-hidden />
          <p className="mt-4 font-medium">{embedded ? "No lab results shared yet" : "No reports yet"}</p>
          {!embedded && (
            <>
              <p className="mt-2 text-muted-foreground">
                Upload a lab report and your results will appear here after it is analysed.
              </p>
              <Button asChild size="lg" className="mt-6">
                <Link to="/upload">
                  <Upload aria-hidden />
                  Upload report
                </Link>
              </Button>
            </>
          )}
        </div>
      ) : !parameters.length ? (
        <div className="space-y-4 py-10 text-center">
          <p className="text-muted-foreground">No parameters match these filters</p>
          <Button
            variant="outline"
            onClick={() => {
              setPanels([]);
              setStatusFilter("all");
              onSelect("");
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : view === "table" ? (
        <TrendsStatusGrid parameters={parameters} grouped={grouped} onSelect={selectChart} />
      ) : view === "charts" ? (
        <TrendsLineChart
          key={selected?.key ?? "all"}
          parameters={parameters}
          single={Boolean(selected)}
        />
      ) : (
        <section className="space-y-6" aria-labelledby="parameter-charts-heading">
          <h2 id="parameter-charts-heading" className="text-xl font-semibold">
            Parameter trends
          </h2>
          {groups.map((group) => (
            <div key={group.name} className="space-y-3">
              <h3 className="font-medium text-primary">{group.name}</h3>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {group.parameters.map((parameter) => {
                  const latest = parameter.points.at(-1);
                  return (
                    <Button
                      key={parameter.key}
                      variant="outline"
                      className="block h-auto w-full min-w-0 whitespace-normal rounded-xl bg-card p-5 text-left shadow-card hover:bg-card"
                      onClick={() => selectChart(parameter.key)}
                      aria-label={`View ${parameter.name} trends`}
                    >
                      <span className="mb-4 flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block text-base font-semibold">{parameter.name}</span>
                          <span className="mt-1 block text-sm text-muted-foreground">
                            {latest?.unit || "Unit not provided"}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-xl font-semibold tabular-nums">
                            {latest?.value_numeric ?? latest?.value_raw ?? "Not provided"}
                          </span>
                          <ChevronRight className="size-4 text-primary" aria-hidden />
                        </span>
                      </span>
                      <TrendsChart parameter={parameter} compact />
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
