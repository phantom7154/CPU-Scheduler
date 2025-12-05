import React, { useState } from "react";
import axios from "axios";

type Process = {
  name: string;
  arrival: number;
  service: number;
};

type TimelineProcess = {
  name: string;
  cells: string[];
};

type TimelineData = {
  processes: TimelineProcess[];
  lastInstant: number;
};

type ParsedStatsRow = {
  label: string;
  values: string[];
  mean?: string;
};

type ParsedStats = {
  algorithm: string;
  headers: string[]; // process names
  rows: ParsedStatsRow[];
};

const parseStats = (stats: string, processCount: number): ParsedStats | null => {
  const lines = stats
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return null;

  const algorithm = lines[0].trim(); // e.g. "FCFS" / "RR-4"
  const body = lines.slice(1);

  let headers: string[] = [];
  const rows: ParsedStatsRow[] = [];

  const parseLine = (line: string): { label: string; parts: string[] } => {
    const pieces = line.split("|").map((p) => p.trim());
    // remove trailing empty pieces
    while (pieces.length && pieces[pieces.length - 1] === "") {
      pieces.pop();
    }
    const label = pieces[0] || "";
    const parts = pieces.slice(1);
    return { label, parts };
  };

  for (const line of body) {
    const { label, parts } = parseLine(line);

    if (label.startsWith("Process")) {
      // Process    |  P1  |  P2  |  P3  |
      headers = parts.slice(0, processCount);
    } else if (
      label.startsWith("Arrival") ||
      label.startsWith("Service") ||
      label.startsWith("Finish") ||
      label.startsWith("Turnaround") ||
      label.startsWith("NormTurn")
    ) {
      // For rows with a mean or extra column at the end, we treat last as "mean"
      let values = parts;
      let mean: string | undefined = undefined;

      if (
        label === "Service" ||
        label === "Turnaround" ||
        label === "NormTurn"
      ) {
        if (parts.length > processCount) {
          values = parts.slice(0, processCount);
          mean = parts[parts.length - 1];
        } else {
          values = parts.slice(0, processCount);
        }
      } else if (label === "Finish") {
        // 'Finish     |...|-----|', ignore last
        values = parts.slice(0, processCount);
      } else if (label === "Arrival") {
        values = parts.slice(0, processCount);
      }

      rows.push({ label, values, mean });
    }
  }

  if (!headers.length) {
    // Fallback in case we couldn't parse headers
    headers = Array.from({ length: processCount }, (_, i) => `P${i + 1}`);
  }

  return { algorithm, headers, rows };
};



function App() {
  const [algorithm, setAlgorithm] = useState<"1-" | "2-" | "3-">("1-"); // 1=FCFS, 2=RR, 3=SPN-like
  const [quantum, setQuantum] = useState<number>(4);
  const [lastInstant, setLastInstant] = useState<number>(20);

  const [processes, setProcesses] = useState<Process[]>([
    { name: "P1", arrival: 0, service: 5 },
    { name: "P2", arrival: 2, service: 3 },
  ]);

  const [statsOutput, setStatsOutput] = useState<string>("");
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [loading, setLoading] = useState(false);

  const parsedStats = React.useMemo(
    () => parseStats(statsOutput, processes.length),
    [statsOutput, processes.length]
  );

  const handleProcessChange = (
    index: number,
    field: keyof Process,
    value: string
  ) => {
    const updated = [...processes];
    if (field === "arrival" || field === "service") {
      (updated[index] as any)[field] = Number(value);
    } else {
      (updated[index] as any)[field] = value;
    }
    setProcesses(updated);
  };

  const addProcess = () => {
    setProcesses([
      ...processes,
      { name: `P${processes.length + 1}`, arrival: 0, service: 1 },
    ]);
  };

  const removeProcess = (index: number) => {
    setProcesses(processes.filter((_, i) => i !== index));
  };

  const runSimulation = async () => {
    try {
      setLoading(true);
      setStatsOutput("");
      setTimeline(null);

      let algorithmChunk: string = algorithm;
      if (algorithm === "2-") {
        algorithmChunk = `2-${quantum}`; // RR with quantum
      }

      const res = await axios.post("http://localhost:5000/run", {
        algorithmChunk,
        lastInstant,
        processes,
      });

      setStatsOutput(res.data.statsOutput || "");
      setTimeline(res.data.timeline || null);
    } catch (err: any) {
      console.error(err);
      setStatsOutput(
        err.response?.data?.error || err.message || "Something went wrong"
      );
    } finally {
      setLoading(false);
    }
  };

  const getCellClass = (cell: string) => {
    if (cell === "*") return "bg-emerald-500"; // running
    if (cell === ".") return "bg-slate-500/70"; // waiting
    return "bg-slate-800"; // idle/not used
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center p-6 gap-4">
      <h1 className="text-3xl font-bold mb-2">
        CPU Scheduler
      </h1>

      {/* Controls */}
      <div className="bg-slate-800 p-4 rounded-xl w-full max-w-4xl flex flex-col gap-3 shadow-lg">
        <div className="flex gap-4 flex-wrap">
          <div>
            <label className="block text-xs mb-1 uppercase tracking-wide">
              Algorithm
            </label>
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as any)}
              className="bg-slate-700 rounded px-2 py-1 text-sm"
            >
              <option value="1-">FCFS (1)</option>
              <option value="2-">Round Robin (2)</option>
              <option value="3-">SPN / SJF-like (3)</option>
            </select>
          </div>

          {algorithm === "2-" && (
            <div>
              <label className="block text-xs mb-1 uppercase tracking-wide">
                Quantum
              </label>
              <input
                type="number"
                value={quantum}
                min={1}
                onChange={(e) => setQuantum(Number(e.target.value))}
                className="bg-slate-700 rounded px-2 py-1 w-20 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs mb-1 uppercase tracking-wide">
              Last Instant
            </label>
            <input
              type="number"
              value={lastInstant}
              min={1}
              onChange={(e) => setLastInstant(Number(e.target.value))}
              className="bg-slate-700 rounded px-2 py-1 w-24 text-sm"
            />
          </div>
        </div>

        {/* Processes table */}
        <div className="mt-3">
          <div className="flex justify-between items-center mb-1">
            <span className="font-semibold text-sm">Processes</span>
            <button
              onClick={addProcess}
              className="bg-emerald-500 hover:bg-emerald-600 px-3 py-1 rounded text-xs font-semibold"
            >
              + Add process
            </button>
          </div>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-700">
                <th className="border border-slate-600 px-2 py-1">Name</th>
                <th className="border border-slate-600 px-2 py-1">Arrival</th>
                <th className="border border-slate-600 px-2 py-1">Service</th>
                <th className="border border-slate-600 px-2 py-1"></th>
              </tr>
            </thead>
            <tbody>
              {processes.map((p, i) => (
                <tr key={i}>
                  <td className="border border-slate-700 px-2 py-1">
                    <input
                      value={p.name}
                      onChange={(e) =>
                        handleProcessChange(i, "name", e.target.value)
                      }
                      className="bg-slate-800 rounded px-2 py-1 w-full"
                    />
                  </td>
                  <td className="border border-slate-700 px-2 py-1">
                    <input
                      type="number"
                      value={p.arrival}
                      onChange={(e) =>
                        handleProcessChange(i, "arrival", e.target.value)
                      }
                      className="bg-slate-800 rounded px-2 py-1 w-full"
                    />
                  </td>
                  <td className="border border-slate-700 px-2 py-1">
                    <input
                      type="number"
                      value={p.service}
                      onChange={(e) =>
                        handleProcessChange(i, "service", e.target.value)
                      }
                      className="bg-slate-800 rounded px-2 py-1 w-full"
                    />
                  </td>
                  <td className="border border-slate-700 px-2 py-1 text-center">
                    <button
                      onClick={() => removeProcess(i)}
                      className="text-red-400 text-xs"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button
          onClick={runSimulation}
          disabled={loading}
          className="mt-3 bg-blue-500 hover:bg-blue-600 disabled:bg-blue-800 px-4 py-2 rounded font-semibold text-sm"
        >
          {loading ? "Running..." : "Run Simulation"}
        </button>
      </div>

      {/* Stats (left) + Gantt (right) */}
      <div className="w-full max-w-5xl grid gap-3 md:grid-cols-2 mt-3">
        {/* LEFT: Stats */}
        <div className="bg-slate-800 p-4 rounded-xl shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-semibold text-sm">Statistics</h2>
            {parsedStats && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 text-[10px] font-medium border border-emerald-500/40">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {parsedStats.algorithm}
              </span>
            )}
          </div>

          {parsedStats ? (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-300">
                Process-wise arrival, service, finish, turnaround, and normalized
                turnaround times computed by the C++ core and visualized here.
              </p>

              <div className="bg-slate-900/80 border border-slate-700 rounded-lg overflow-auto max-h-80">
                <table className="min-w-full text-[11px]">
                  <thead className="bg-slate-800/80">
                    <tr>
                      <th className="px-2 py-1 text-left font-semibold text-slate-200 border-b border-slate-700">
                        Metric
                      </th>
                      {parsedStats.headers.map((h) => (
                        <th
                          key={h}
                          className="px-2 py-1 text-center font-semibold text-slate-200 border-b border-slate-700"
                        >
                          {h}
                        </th>
                      ))}
                      {parsedStats.rows.some((r) => r.mean !== undefined) && (
                        <th className="px-2 py-1 text-center font-semibold text-slate-200 border-b border-slate-700">
                          Mean
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {parsedStats.rows.map((row) => (
                      <tr key={row.label} className="odd:bg-slate-900 even:bg-slate-900/60">
                        <td className="px-2 py-1 border-b border-slate-800 font-medium text-slate-100">
                          {row.label}
                        </td>
                        {row.values.map((v, idx) => (
                          <td
                            key={idx}
                            className="px-2 py-1 border-b border-slate-800 text-center text-slate-100"
                          >
                            {v}
                          </td>
                        ))}
                        {parsedStats.rows.some((r) => r.mean !== undefined) && (
                          <td className="px-2 py-1 border-b border-slate-800 text-center text-emerald-300 font-semibold">
                            {row.mean ?? "—"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-1 text-[10px] text-slate-400">
                <span className="font-semibold">Tip:</span> The{" "}
                <code className="bg-slate-900 px-1 py-[1px] rounded">NormTurn</code>{" "}
                row shows fairness &amp; responsiveness. Lower mean is generally better.
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 mt-1">
              Run a simulation to see structured statistics here.
            </p>
          )}
        </div>



        {/* RIGHT: Gantt Chart */}
        <div className="bg-slate-800 p-4 rounded-xl shadow-lg">
          <h2 className="font-semibold mb-2 text-sm">Gantt Chart</h2>
          {timeline && timeline.processes.length > 0 ? (
            <div className="space-y-2 overflow-auto max-h-96 pr-2">
              {/* Time labels */}
              <div className="flex ml-16 text-[10px] text-slate-300">
                {Array.from({ length: timeline.lastInstant }).map((_, i) => (
                  <div key={i} className="w-5 text-center">
                    {i}
                  </div>
                ))}
              </div>
              {/* Rows */}
              {timeline.processes.map((p) => (
                <div key={p.name} className="flex items-center gap-2">
                  <div className="w-12 text-right text-xs font-semibold">
                    {p.name}
                  </div>
                  <div className="flex">
                    {p.cells.map((c, idx) => (
                      <div
                        key={idx}
                        className={`w-5 h-4 border border-slate-700 ${getCellClass(
                          c
                        )}`}
                        title={`${p.name} @ t=${idx} (${c})`}
                      />
                    ))}
                  </div>
                </div>
              ))}
              {/* Legend */}
              <div className="mt-3 text-[10px] text-slate-300 flex gap-3">
                <div className="flex items-center gap-1">
                  <span className="w-3 h-3 bg-emerald-500 inline-block border border-slate-700" />{" "}
                  Running (*)
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-3 h-3 bg-slate-500/70 inline-block border border-slate-700" />{" "}
                  Waiting (.)
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-3 h-3 bg-slate-800 inline-block border border-slate-700" />{" "}
                  Idle / not arrived
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Run a simulation to see the Gantt chart.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
