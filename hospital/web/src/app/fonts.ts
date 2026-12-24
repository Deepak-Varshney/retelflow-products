import { Atkinson_Hyperlegible_Next, Red_Hat_Display } from "next/font/google";

// Atkinson keeps 0/O and 1/l/I apart, which matters in doses and batch numbers.
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const display = Red_Hat_Display({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const fontVariables = `${body.variable} ${display.variable}`;
