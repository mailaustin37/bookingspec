import { loadPyodide } from "./runtime/pyodide.mjs";
import { connect } from "./engine.mjs";
async function start() {
  const [py, bytes] = await Promise.all([
    loadPyodide({ indexURL: new URL("./runtime/", import.meta.url).href }),
    fetch("./runtime/engine.zip").then((r) => r.arrayBuffer()),
  ]);
  const compare = connect(py, new Uint8Array(bytes));
  self.onmessage = ({ data: { id, raw, dates, companion } }) => {
    try {
      const result = compare(raw, dates);
      if (companion) {
        result.companion = compare(companion);
        if (result.companion.error) throw new Error("Invalid second schedule");
      }
      self.postMessage({ id, ...result });
    } catch {
      self.postMessage({ id, error: "The check failed. Reset the example or check your input." });
    }
  };
  self.postMessage({ ready: true });
}
start().catch(() => self.postMessage({ failed: true }));
