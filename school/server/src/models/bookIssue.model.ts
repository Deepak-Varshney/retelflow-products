import { Schema, model, type Types } from "mongoose";

export const ISSUE_STATUSES = ["issued", "returned", "lost"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export const BORROWER_KINDS = ["student", "staff"] as const;
export type BorrowerKind = (typeof BORROWER_KINDS)[number];

export interface IBookIssue {
  org: Types.ObjectId;
  book: Types.ObjectId;
  borrowerKind: BorrowerKind;
  student: Types.ObjectId | null;
  staff: Types.ObjectId | null;
  borrowerId: Types.ObjectId;
  issuedOn: string;
  dueOn: string;
  returnedOn: string | null;
  status: IssueStatus;
  finePaise: number;
  finePaid: boolean;
}

const ref = Schema.Types.ObjectId;

const bookIssueSchema = new Schema<IBookIssue>(
  {
    org: { type: ref, ref: "Org", required: true, index: true },
    book: { type: ref, ref: "Book", required: true },
    borrowerKind: { type: String, enum: BORROWER_KINDS, required: true },
    student: { type: ref, ref: "Student", default: null },
    staff: { type: ref, ref: "Staff", default: null },
    borrowerId: { type: ref, required: true },
    issuedOn: { type: String, required: true },
    dueOn: { type: String, required: true },
    returnedOn: { type: String, default: null },
    status: { type: String, enum: ISSUE_STATUSES, default: "issued" },
    finePaise: { type: Number, default: 0 },
    finePaid: { type: Boolean, default: false },
  },
  { timestamps: true },
);
bookIssueSchema.index({ org: 1, book: 1, borrowerId: 1 }, { unique: true, partialFilterExpression: { status: "issued" } });
bookIssueSchema.index({ org: 1, status: 1, dueOn: 1 });
bookIssueSchema.index({ org: 1, borrowerId: 1 });

export default model<IBookIssue>("BookIssue", bookIssueSchema);
