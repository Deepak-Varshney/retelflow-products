import type { Types } from "mongoose";
import type { IEnquiry } from "../models/enquiry.model";
import Level from "../models/level.model";
import Student from "../models/student.model";
import { nameMap } from "./academics.service";
import { studentRefs, userNames } from "./refs.service";

type Id = Types.ObjectId;
type EnquiryDoc = IEnquiry & { _id: Id };

export async function enquiryRows(org: Id, docs: EnquiryDoc[]) {
  const [levels, people] = await Promise.all([Level.find({ org, _id: { $in: docs.flatMap((d) => d.level ?? []) } }, "name").lean().then(nameMap), userNames(org, docs.map((d) => d.assignedTo))]);
  return docs.map((d) => ({
    _id: d._id,
    number: d.number,
    studentName: d.studentName,
    guardianName: d.guardianName,
    phone: d.phone,
    level: levels.get(String(d.level)) ?? null,
    source: d.source,
    stage: d.stage,
    followUpOn: d.followUpOn,
    assignedTo: people.has(String(d.assignedTo)) ? { _id: d.assignedTo, name: people.get(String(d.assignedTo)) } : null,
    createdAt: d.createdAt,
  }));
}

export async function enquiryDetail(org: Id, doc: EnquiryDoc) {
  const [[row], student] = await Promise.all([enquiryRows(org, [doc]), Student.findOne({ org, enquiry: doc._id }, "_id").lean()]);
  const ref = student ? (await studentRefs(org, [student._id])).get(String(student._id)) : null;
  return {
    ...row,
    dob: doc.dob,
    gender: doc.gender,
    email: doc.email,
    address: doc.address,
    previousSchool: doc.previousSchool,
    lostReason: doc.lostReason,
    notes: [...doc.notes].reverse(),
    student: ref ?? null,
  };
}
