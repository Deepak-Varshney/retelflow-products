import { Types } from "mongoose";
import type { IAttendanceMark } from "../models/attendanceSession.model";

/** Same numbers on every run, so the demo always looks the same. */
export function seededRandom(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(items: readonly T[]) => items[int(0, items.length - 1)];
  const shuffle = <T>(items: readonly T[]) => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { next, int, pick, shuffle };
}
export type Random = ReturnType<typeof seededRandom>;

export const id = () => new Types.ObjectId();
export const pad = (n: number, digits = 2) => String(n).padStart(digits, "0");
/** A moment on a calendar day, IST. */
export const at = (date: string, time = "10:30") => new Date(`${date}T${time}:00+05:30`);

export interface Lesson {
  section: number;
  teacher: number;
  subject: number;
}

/**
 * Gives every weekly lesson a slot so that no section and no teacher is in two places at once.
 * This is edge colouring of a bipartite graph, which always works while nobody has more lessons than there are slots.
 * Slots are then swapped between days to spread each subject over the week.
 */
export function buildTimetable(lessons: Lesson[], days: number, perDay: number, random: Random): { day: number; period: number }[] {
  const slots = days * perDay;
  const table = (count: number) => Array.from({ length: count }, () => new Array<number>(slots).fill(-1));
  const bySection = table(Math.max(...lessons.map((l) => l.section)) + 1);
  const byTeacher = table(Math.max(...lessons.map((l) => l.teacher)) + 1);
  const slotOf = new Array<number>(lessons.length).fill(-1);
  const put = (lesson: number, slot: number) => {
    slotOf[lesson] = slot;
    bySection[lessons[lesson].section][slot] = lesson;
    byTeacher[lessons[lesson].teacher][slot] = lesson;
  };
  const all = Array.from({ length: slots }, (_, i) => i);

  for (const lesson of random.shuffle(lessons.map((_, i) => i))) {
    const section = bySection[lessons[lesson].section];
    const teacher = byTeacher[lessons[lesson].teacher];
    const freeForSection = all.filter((s) => section[s] < 0);
    const freeForTeacher = all.filter((s) => teacher[s] < 0);
    if (!freeForSection.length || !freeForTeacher.length) throw new Error("The demo timetable has more lessons than periods");
    const both = freeForSection.filter((s) => teacher[s] < 0);
    if (both.length) {
      put(lesson, random.pick(both));
      continue;
    }
    // Swap slots a and b along the chain of lessons starting at the teacher, which frees slot a for both sides.
    const [a, b] = [freeForSection[0], freeForTeacher[0]];
    const chain: number[] = [];
    for (let current = teacher[a], slot = a, onTeacher = true; current >= 0; ) {
      chain.push(current);
      onTeacher = !onTeacher;
      slot = slot === a ? b : a;
      current = onTeacher ? byTeacher[lessons[current].teacher][slot] : bySection[lessons[current].section][slot];
    }
    const old = chain.map((l) => slotOf[l]);
    chain.forEach((l, i) => {
      bySection[lessons[l].section][old[i]] = -1;
      byTeacher[lessons[l].teacher][old[i]] = -1;
    });
    chain.forEach((l, i) => put(l, old[i] === a ? b : a));
    put(lesson, a);
  }

  const place = [...all];
  const repeats = (slotsOfDay: number[]) =>
    bySection.reduce((sum, row) => {
      const seen = new Map<number, number>();
      for (const slot of slotsOfDay) if (row[slot] >= 0) seen.set(lessons[row[slot]].subject, (seen.get(lessons[row[slot]].subject) ?? 0) + 1);
      return sum + [...seen.values()].reduce((s, n) => s + (n - 1) ** 2, 0);
    }, 0);
  // place[i] is the slot shown at position i; positions are grouped into days.
  const dayAt = (day: number) => place.slice(day * perDay, (day + 1) * perDay);
  for (let i = 0; i < 6000; i++) {
    const [x, y] = [random.int(0, slots - 1), random.int(0, slots - 1)];
    const [dx, dy] = [Math.floor(x / perDay), Math.floor(y / perDay)];
    if (dx === dy) continue;
    const before = repeats(dayAt(dx)) + repeats(dayAt(dy));
    [place[x], place[y]] = [place[y], place[x]];
    if (repeats(dayAt(dx)) + repeats(dayAt(dy)) > before) [place[x], place[y]] = [place[y], place[x]];
  }
  const position = new Map(place.map((slot, i) => [slot, i]));
  return slotOf.map((slot) => ({ day: Math.floor(position.get(slot)! / perDay) + 1, period: (position.get(slot)! % perDay) + 1 }));
}

/** About 93 in 100 present. The students in `short` miss every third day, which puts them under 75%. */
export function markDay(students: Types.ObjectId[], day: number, short: Set<string>, random: Random): IAttendanceMark[] {
  return students.map((student) => {
    const r = random.next();
    if (short.has(String(student))) return { student, status: day % 3 === 0 ? ("absent" as const) : ("present" as const), note: "" };
    const status = r < 0.045 ? ("absent" as const) : r < 0.06 ? ("leave" as const) : r < 0.085 ? ("late" as const) : ("present" as const);
    return { student, status, note: "" };
  });
}

/** Marks in steps of 0.5 around a student's usual level. */
export const scoreFor = (max: number, ability: number, random: Random) => Math.round(max * Math.min(1, Math.max(0.12, ability + (random.next() - 0.5) * 0.24)) * 2) / 2;

export const GIRLS = ["Aanya", "Aditi", "Anika", "Avni", "Bhavya", "Charvi", "Diya", "Eesha", "Gauri", "Hiral", "Inaya", "Ishita", "Jhanvi", "Kavya", "Kiara", "Lavanya", "Mahika", "Meher", "Naina", "Nitya", "Pihu", "Prisha", "Riya", "Saanvi", "Sara", "Tanvi", "Trisha", "Vanya", "Yamini", "Zoya"];
export const BOYS = ["Aarav", "Advait", "Arnav", "Ayaan", "Bhavesh", "Chirag", "Daksh", "Dev", "Eshan", "Gaurav", "Harsh", "Ishaan", "Jay", "Kabir", "Krish", "Lakshya", "Manan", "Mihir", "Naman", "Nikhil", "Om", "Pranav", "Rehan", "Rohan", "Samar", "Shaurya", "Tejas", "Uday", "Vihaan", "Yash"];
export const SURNAMES = ["Agrawal", "Bansal", "Bhatt", "Chauhan", "Dixit", "Gehlot", "Goyal", "Jain", "Joshi", "Khan", "Kothari", "Kumawat", "Mathur", "Meena", "Mehta", "Nair", "Pareek", "Purohit", "Rathore", "Saini", "Saxena", "Shekhawat", "Soni", "Tiwari", "Vyas", "Yadav"];
export const MOTHERS = ["Anjali", "Deepa", "Farah", "Geeta", "Hema", "Jyoti", "Kiran", "Lata", "Manju", "Neelam", "Pooja", "Rekha", "Seema", "Shalini", "Sunita", "Usha", "Vandana"];
export const FATHERS = ["Ajay", "Anil", "Dinesh", "Farhan", "Girish", "Hemant", "Jitendra", "Kamal", "Lokesh", "Manoj", "Naresh", "Pankaj", "Rajesh", "Sanjay", "Suresh", "Tarun", "Vinod"];
export const BLOOD_GROUPS = ["A+", "B+", "O+", "AB+", "A-", "B-", "O-"];

/** [title, author, category]. Mostly older classics, so nothing here advertises a publisher. */
export const BOOKS: [string, string, string][] = [
  ["Panchatantra Tales", "Traditional", "Stories"], ["Jataka Tales", "Traditional", "Stories"], ["Hitopadesha", "Narayana", "Stories"], ["Tales of Akbar and Birbal", "Traditional", "Stories"],
  ["Tenali Raman Stories", "Traditional", "Stories"], ["Vikram and Vetal", "Traditional", "Stories"], ["The Jungle Book", "Rudyard Kipling", "Fiction"], ["Kim", "Rudyard Kipling", "Fiction"],
  ["Gitanjali", "Rabindranath Tagore", "Poetry"], ["Kabuliwala and Other Stories", "Rabindranath Tagore", "Fiction"], ["The Post Office", "Rabindranath Tagore", "Drama"], ["Godan", "Munshi Premchand", "Hindi"],
  ["Nirmala", "Munshi Premchand", "Hindi"], ["Idgah and Other Stories", "Munshi Premchand", "Hindi"], ["Gaban", "Munshi Premchand", "Hindi"], ["Treasure Island", "R. L. Stevenson", "Fiction"],
  ["Black Beauty", "Anna Sewell", "Fiction"], ["Heidi", "Johanna Spyri", "Fiction"], ["Little Women", "Louisa May Alcott", "Fiction"], ["The Secret Garden", "F. H. Burnett", "Fiction"],
  ["A Little Princess", "F. H. Burnett", "Fiction"], ["Alice in Wonderland", "Lewis Carroll", "Fiction"], ["Around the World in Eighty Days", "Jules Verne", "Fiction"], ["Journey to the Centre of the Earth", "Jules Verne", "Fiction"],
  ["Gulliver's Travels", "Jonathan Swift", "Fiction"], ["Robinson Crusoe", "Daniel Defoe", "Fiction"], ["Oliver Twist", "Charles Dickens", "Fiction"], ["A Christmas Carol", "Charles Dickens", "Fiction"],
  ["Tom Sawyer", "Mark Twain", "Fiction"], ["The Time Machine", "H. G. Wells", "Science fiction"], ["Aesop's Fables", "Aesop", "Stories"], ["Grimms' Fairy Tales", "Brothers Grimm", "Stories"],
  ["Tales from Shakespeare", "Charles and Mary Lamb", "Drama"], ["My Experiments with Truth", "M. K. Gandhi", "Biography"], ["The Story of My Life", "Helen Keller", "Biography"], ["Leelavati Problems", "Bhaskaracharya", "Mathematics"],
  ["School Atlas", "Library edition", "Reference"], ["English Dictionary", "Library edition", "Reference"], ["Hindi Shabdkosh", "Library edition", "Reference"], ["Children's Encyclopedia", "Library edition", "Reference"],
];
