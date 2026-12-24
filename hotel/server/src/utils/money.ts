/** "₹2,340" or "₹2,340.50", for messages. */
export function rupees(amountPaise: number): string {
  const digits = amountPaise % 100 ? 2 : 0;
  return `₹${(amountPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** floor(a * b / c) without losing precision on large amounts. */
export const mulDiv = (a: number, b: number, c: number): number => (c ? Number((BigInt(a) * BigInt(b)) / BigInt(c)) : 0);

/** Splits a total by weight with largest remainder, so the shares add up exactly. */
export function share(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (!sum) return weights.map(() => 0);
  const shares = weights.map((w) => mulDiv(total, w, sum));
  const remainder = (i: number) => (BigInt(total) * BigInt(weights[i])) % BigInt(sum);
  let left = total - shares.reduce((s, v) => s + v, 0);
  const order = weights.map((_, i) => i).sort((a, b) => (remainder(b) > remainder(a) ? 1 : remainder(b) < remainder(a) ? -1 : a - b));
  for (const i of order) {
    if (left <= 0) break;
    shares[i] += 1;
    left -= 1;
  }
  return shares;
}

const ONES = "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(" ");
const TENS = "- - Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : "");
  const [size, name] = n >= 10_000_000 ? [10_000_000, "Crore"] : n >= 100_000 ? [100_000, "Lakh"] : n >= 1000 ? [1000, "Thousand"] : [100, "Hundred"];
  const rest = n % (size as number);
  return `${words(Math.floor(n / (size as number)))} ${name}${rest ? ` ${words(rest)}` : ""}`;
}

export function amountInWords(amountPaise: number): string {
  const rest = amountPaise % 100;
  return `Rupees ${words(Math.floor(amountPaise / 100))}${rest ? ` and ${words(rest)} Paise` : ""} Only`;
}
