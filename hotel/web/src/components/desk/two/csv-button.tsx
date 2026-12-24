"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

export type Cell = string | number;

/** Text that a spreadsheet could run as a formula gets an apostrophe. Numbers come from our own sums and stay numbers. */
function csvCell(value: Cell): string {
  if (typeof value === "number") return String(value);
  const text = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function CsvButton({ name, head, rows }: { name: string; head: string[]; rows: Cell[][] }) {
  const save = () => {
    // The byte order mark makes Excel read names in Indian scripts correctly.
    const url = URL.createObjectURL(new Blob(["\ufeff", [head, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <Button variant="outline" onClick={save} disabled={!rows.length}><Download />CSV</Button>;
}
