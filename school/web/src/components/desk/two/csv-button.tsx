"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

type Cell = string | number | null;

/** A spreadsheet runs text that starts with these as a formula, so it gets an apostrophe in front. */
const cell = (value: Cell) => {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = /^\s*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function CsvButton({ name, head, rows }: { name: string; head: string[]; rows: Cell[][] }) {
  const download = () => {
    const text = [head, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
    // The byte order mark makes Excel read Hindi names and the rupee sign correctly.
    const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <Button variant="outline" size="lg" onClick={download} disabled={!rows.length}><Download />Download CSV</Button>;
}
