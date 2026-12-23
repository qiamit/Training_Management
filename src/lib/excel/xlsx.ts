import type { Cell, Row, SheetData } from "write-excel-file/universal-single-thread";

export type ExcelCell = Cell;
export type ExcelSheet = {
  name: string;
  /** The first row is the header row; it stays in view while scrolling. */
  rows: SheetData;
  /** Column widths, in characters. */
  widths: number[];
};

export function headerRow(titles: string[]): Row {
  return titles.map((value) => ({
    value,
    type: String,
    fontWeight: "bold",
    backgroundColor: "#f2f2f7",
    wrap: true,
    alignVertical: "center",
  }));
}

/** Loaded on demand, so pages without a download do not carry the library. */
export async function excelBlob(sheets: ExcelSheet[]): Promise<Blob> {
  const { default: writeExcelFile } = await import(
    "write-excel-file/universal-single-thread"
  );
  return writeExcelFile(
    sheets.map((sheet) => ({
      sheet: sheet.name,
      data: sheet.rows,
      columns: sheet.widths.map((width) => ({ width })),
      stickyRowsCount: 1,
    })),
  ).toBlob();
}
