import { apiData } from "@/api/base";
import type { AcademicSetup } from "@/lib/types";
import type { Option } from "./shared";

export const EMPTY_SETUP: AcademicSetup = { years: [], activeYear: null, programmes: [], levels: [], sections: [], subjects: [], scales: [] };

export const loadSetup = () => apiData<AcademicSetup>("/academics/setup", EMPTY_SETUP);

/** Sections running this year, for filters. */
export const sectionOptions = (setup: AcademicSetup): Option[] =>
  setup.sections.filter((s) => s.status === "active" && (!setup.activeYear || s.year._id === setup.activeYear._id)).map((s) => ({ value: s._id, label: s.label }));
