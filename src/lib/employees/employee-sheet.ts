import type { Profile } from "../firebase/types";
import { excelBlob, headerRow } from "../excel/xlsx";

/** Reads and checks an organization's employee sheet. The file never leaves the browser. */

export const MAX_SHEET_ROWS = 500;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const COLUMNS = [
  {
    key: "employeeCode",
    title: "Employee ID",
    max: 128,
    aliases: ["employeeid", "employeecode", "empid", "empcode", "staffid", "id"],
  },
  {
    key: "fullName",
    title: "Employee Name",
    max: 255,
    aliases: ["employeename", "empname", "fullname", "name"],
  },
  {
    key: "designation",
    title: "Designation",
    max: 255,
    aliases: ["designation", "employeedesignation", "jobtitle", "position"],
  },
  {
    key: "department",
    title: "Department",
    max: 255,
    aliases: ["department", "employeedepartment", "dept"],
  },
  {
    key: "email",
    title: "Email",
    max: 255,
    aliases: ["email", "emailid", "emailaddress", "employeeemail", "employeeemailid"],
  },
  {
    key: "mobile",
    title: "Mobile",
    max: 64,
    aliases: [
      "mobile",
      "mobileno",
      "mobilenumber",
      "employeemobile",
      "phone",
      "phoneno",
      "phonenumber",
      "contactno",
      "contactnumber",
    ],
  },
] as const;

type ColumnKey = (typeof COLUMNS)[number]["key"];
export type EmployeeDetails = Record<ColumnKey, string>;

export type EmployeeRow = EmployeeDetails & {
  /** Row number as shown in Excel. */
  rowNumber: number;
  status: "ready" | "skip" | "fix";
  /** Why the row is skipped or what to correct. */
  notes: string[];
};

type SheetRows = unknown[][];

export async function readEmployeeFile(file: File): Promise<SheetRows[]> {
  const name = file.name.toLowerCase();
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("This file is larger than 5 MB. Keep only the employee list in it.");
  }
  if (name.endsWith(".csv")) return [parseCsv(decodeText(await file.arrayBuffer()))];
  if (!name.endsWith(".xlsx")) {
    throw new Error("Choose an Excel file (.xlsx) or a CSV file. Save an older .xls file as .xlsx first.");
  }
  const { default: readExcelFile } = await import(
    "read-excel-file/universal-single-thread"
  );
  try {
    return (await readExcelFile(await file.arrayBuffer())).map((s) => s.data);
  } catch {
    throw new Error("This file could not be read. Check that it opens in Excel and has no password.");
  }
}

function decodeText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Excel on Windows saves plain "CSV" in the Windows character set.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = [",", ";", "\t"].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell.replace(/\r$/, "")]);
  return rows;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).replace(/\s+/g, " ").trim();
}

function findColumns(row: unknown[]): Map<ColumnKey, number> {
  const found = new Map<ColumnKey, number>();
  row.forEach((cell, index) => {
    const title = cellText(cell).toLowerCase().replace(/[^a-z]/g, "");
    const column = COLUMNS.find((c) => (c.aliases as readonly string[]).includes(title));
    if (column && !found.has(column.key)) found.set(column.key, index);
  });
  return found;
}

/** Finds the employee table in the file and checks every row against it and the people already added. */
export function checkEmployeeSheets(
  sheets: SheetRows[],
  existing: Array<Pick<Profile, "email" | "employee_code" | "full_name">>,
): EmployeeRow[] {
  for (const rows of sheets) {
    // A title or company name may sit above the header row.
    for (let h = 0; h < Math.min(rows.length, 15); h += 1) {
      const columns = findColumns(rows[h]);
      if (columns.has("email") && columns.has("fullName")) {
        return checkRows(rows, h, columns, existing);
      }
    }
  }
  throw new Error(
    'No employee list found. The sheet needs a header row with at least "Employee Name" and "Email".',
  );
}

function checkRows(
  rows: SheetRows,
  headerIndex: number,
  columns: Map<ColumnKey, number>,
  existing: Array<Pick<Profile, "email" | "employee_code" | "full_name">>,
): EmployeeRow[] {
  const people: EmployeeRow[] = [];
  for (let i = headerIndex + 1; i < rows.length; i += 1) {
    const details = Object.fromEntries(
      COLUMNS.map(({ key }) => {
        const index = columns.get(key);
        return [key, index === undefined ? "" : cellText(rows[i][index])];
      }),
    ) as EmployeeDetails;
    if (Object.values(details).every((v) => v === "")) continue;
    details.email = details.email.toLowerCase();
    people.push({ ...details, rowNumber: i + 1, status: "ready", notes: [] });
  }
  if (people.length === 0) throw new Error("The sheet has no employees below the header row.");
  if (people.length > MAX_SHEET_ROWS) {
    throw new Error(
      `The sheet has ${people.length} employees. Add at most ${MAX_SHEET_ROWS} at a time.`,
    );
  }

  const existingEmails = new Set(
    existing.map((p) => p.email?.trim().toLowerCase()).filter(Boolean),
  );
  const ownerOfCode = new Map(
    existing
      .filter((p) => p.employee_code?.trim())
      .map((p) => [p.employee_code!.trim().toLowerCase(), p.full_name || p.email || "someone else"]),
  );

  const seen = new Set<string>();
  for (const p of people) {
    const content = COLUMNS.map(({ key }) => p[key].toLowerCase()).join("\n");
    if (p.email && existingEmails.has(p.email)) {
      p.status = "skip";
      p.notes.push("Already in your employee list.");
    } else if (seen.has(content)) {
      p.status = "skip";
      p.notes.push("Same as an earlier row.");
    }
    seen.add(content);
  }

  const active = people.filter((p) => p.status !== "skip");
  const rowsByEmail = groupRows(active, (p) => p.email);
  const rowsByCode = groupRows(active, (p) => p.employeeCode.toLowerCase());
  for (const p of active) {
    const others = (group: number[] | undefined) =>
      (group ?? []).filter((n) => n !== p.rowNumber).join(", ");

    if (!p.fullName) p.notes.push("Employee name is missing.");
    if (!p.email) p.notes.push("Email is missing.");
    else if (!/^[^\s@,;<>()"']+@[^\s@,;<>()"']+\.[a-z]{2,}$/.test(p.email)) {
      p.notes.push("Email is not valid.");
    }
    if (p.mobile && !isMobile(p.mobile)) p.notes.push("Mobile number is not valid.");
    for (const { key, title, max } of COLUMNS) {
      if (p[key].length > max) p.notes.push(`${title} is too long.`);
    }

    const sameEmail = others(rowsByEmail.get(p.email));
    if (sameEmail) p.notes.push(`Same email as row ${sameEmail}.`);
    const code = p.employeeCode.toLowerCase();
    const sameCode = others(rowsByCode.get(code));
    if (sameCode) p.notes.push(`Same employee ID as row ${sameCode}.`);
    const owner = ownerOfCode.get(code);
    if (owner) p.notes.push(`Employee ID already belongs to ${owner}.`);

    if (p.notes.length > 0) p.status = "fix";
  }
  return people;
}

function groupRows(
  people: EmployeeRow[],
  keyOf: (p: EmployeeRow) => string,
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  for (const p of people) {
    const key = keyOf(p);
    if (key) groups.set(key, [...(groups.get(key) ?? []), p.rowNumber]);
  }
  return groups;
}

function isMobile(value: string): boolean {
  // Letters also catch numbers Excel shortened, such as 9.87654E+09.
  if (!/^\+?[\d\s().-]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, "").length;
  return digits >= 10 && digits <= 15;
}

export function employeeTemplate(): Promise<Blob> {
  // Text cells keep leading zeros and the + of a mobile number.
  const blankRow = COLUMNS.map(() => ({ value: "", type: String, format: "@" }));
  return excelBlob([
    {
      name: "Employees",
      rows: [
        headerRow(COLUMNS.map((c) => c.title)),
        ...Array.from({ length: MAX_SHEET_ROWS }, () => blankRow),
      ],
      widths: [16, 28, 24, 22, 34, 20],
    },
  ]);
}
