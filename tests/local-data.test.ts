import assert from "node:assert/strict";
import { test } from "node:test";
import { readLocalFile, toLocalDataset } from "../lib/local-data";

test("imports quoted activities, preserves PIN codes and skips blank CSV rows", async () => {
  const csv = [
    "EnterpriseName,District,Pincode,Activities",
    'Example,Nashik,041234,"[{""Description"":""Testing, sampling""},{""Description"":""Testing, sampling""},{""Description"":""Machining""}]"',
    ",,,",
  ].join("\r\n");
  const result = await readLocalFile(new File([csv], "nashik.csv"));
  assert.deepEqual(result.fields, ["district", "activity"]);
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.rows[0].values.activity, ["Testing, sampling", "Machining"]);
  assert.equal(result.rows[0].cells[2], "041234");
});

test("aligns heterogeneous JSON records by column", async () => {
  const json = JSON.stringify({ records: [{ District: "Nashik" }, { State: "Maharashtra", District: "Pune" }] });
  const result = await readLocalFile(new File([json], "nashik.json"));
  assert.deepEqual(result.headers, ["District", "State"]);
  assert.deepEqual(result.rows.map((row) => row.cells), [["Nashik", ""], ["Pune", "Maharashtra"]]);
});

test("rejects unsupported formats and empty files", async () => {
  await assert.rejects(readLocalFile(new File(["test"], "nashik.xls")), /Choose a CSV/);
  assert.throws(() => toLocalDataset("empty", [["EnterpriseName"]]), /one data row/);
});
