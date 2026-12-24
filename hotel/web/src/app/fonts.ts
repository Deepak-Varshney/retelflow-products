import { Figtree, Rokkitt } from "next/font/google";

const body = Figtree({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap" });
/** Headings and room numbers only. Money and tables stay in Figtree. */
const display = Rokkitt({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const fontVariables = `${body.variable} ${display.variable}`;
