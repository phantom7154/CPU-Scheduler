// backend/server.js
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const { exec } = require("child_process");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());

function buildInput(operation, algorithmChunk, lastInstant, processes) {
  // operation algorithm_chunk last_instant process_count
  let input = `${operation} ${algorithmChunk} ${lastInstant} ${processes.length}\n`;
  for (const p of processes) {
    input += `${p.name},${p.arrival},${p.service}\n`;
  }
  return input;
}

function runScheduler(operation, algorithmChunk, lastInstant, processes) {
  return new Promise((resolve, reject) => {
    const input = buildInput(operation, algorithmChunk, lastInstant, processes);
    const inputPath = path.join(__dirname, `input_${operation}.txt`);
    fs.writeFileSync(inputPath, input, "utf8");

    const exePath = path.join(__dirname, "scheduler.exe"); // Windows

    exec(`"${exePath}" < "${inputPath}"`, (error, stdout, stderr) => {
      if (error) {
        console.error(`Error running scheduler (${operation}):`, error);
        reject(stderr || error.message);
      } else {
        resolve(stdout);
      }
    });
  });
}

// Parse TRACE output into timeline structure
function parseTimeline(stdout, lastInstant) {
  const lines = stdout.split(/\r?\n/);
  const dashIndex = lines.findIndex((line) =>
    line.trim().startsWith("---")
  );

  if (dashIndex === -1) {
    return null; // didn't find timeline block
  }

  const startRow = dashIndex + 1;
  const afterFirstBlock = lines.slice(startRow);
  const endRelative = afterFirstBlock.findIndex((line) =>
    line.trim().startsWith("---")
  );
  const endRow =
    endRelative === -1 ? lines.length : startRow + endRelative;

  const processLines = lines.slice(startRow, endRow);

  const parsedProcesses = [];

  for (const line of processLines) {
    if (!line.trim()) continue;

    const parts = line.split("|");
    const left = parts[0].trim();
    if (!left) continue;

    const name = left.split(/\s+/)[0]; // P1, P2, etc.

    const cells = parts
      .slice(1) // skip name part
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.length > 0)
      .map((chunk) => chunk[0]); // '*', '.', or ' '

    parsedProcesses.push({ name, cells });
  }

  return {
    processes: parsedProcesses,
    lastInstant,
  };
}

app.post("/run", async (req, res) => {
  const { algorithmChunk, lastInstant, processes } = req.body;

  if (!algorithmChunk || !lastInstant || !processes) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  try {
    // 1) Run for stats
    const statsOutput = await runScheduler(
      "stats",
      algorithmChunk,
      lastInstant,
      processes
    );

    // 2) Run for trace (timeline)
    const traceOutput = await runScheduler(
      "trace",
      algorithmChunk,
      lastInstant,
      processes
    );

    const timeline = parseTimeline(traceOutput, lastInstant);

    res.json({
      statsOutput,
      timeline,
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

const PORT = 5000;
app.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
});
