// "COSC-1303" (progress report), "COSC1303" (transcript), or "cosc 1303" -> "COSC 1303",
// the catalog's form; "HIST-ELEC" (transfer credit) -> "HIST ELEC". Undefined if the
// text isn't a course code.
export function normalizeCourseCode(text: string): string | undefined {
  const parts = text.trim().match(/^([A-Za-z]+)[\s-]*(\d{3,4}|ELEC)$/i)
  return parts ? `${parts[1]} ${parts[2]}`.toUpperCase() : undefined
}
