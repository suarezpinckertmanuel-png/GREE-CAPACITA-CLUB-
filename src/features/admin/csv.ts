/** Exportación a CSV (y CSV para Excel) sin dependencias externas. */

export type CsvColumn<T> = { header: string; value: (row: T) => string | number | boolean | null | undefined }

/** Fecha de hoy en Bolivia (YYYY-MM-DD). */
export function todayLaPaz(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date())
}

/** Suma días a una fecha YYYY-MM-DD. */
export function shiftDate(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Inicio del día en Bolivia (UTC−4, sin horario de verano) como ISO. */
export function startOfDayLaPaz(day: string): string {
  return `${day}T00:00:00-04:00`
}

const dateTimeFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/La_Paz',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/** Fecha y hora de Bolivia, legible en Excel: 2026-12-15 14:05. */
export function csvDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  return dateTimeFmt.format(new Date(iso)).replace(', ', ' ')
}

/**
 * Arma el texto CSV.
 * excel = true: separador ";" y coma decimal (así lo abre Excel en español),
 * con marca BOM para que respete tildes y ñ.
 */
export function toCsv<T>(rows: T[], columns: CsvColumn<T>[], excel: boolean): string {
  const sep = excel ? ';' : ','
  const cell = (v: string | number | boolean | null | undefined): string => {
    if (v === null || v === undefined) return ''
    let s: string
    if (typeof v === 'number') s = excel ? String(v).replace('.', ',') : String(v)
    else if (typeof v === 'boolean') s = v ? 'sí' : 'no'
    else {
      s = v
      // Evita que Excel interprete el texto como fórmula.
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    }
    return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map((c) => cell(c.header)).join(sep)]
  for (const r of rows) lines.push(columns.map((c) => cell(c.value(r))).join(sep))
  return (excel ? '﻿' : '') + lines.join('\r\n') + '\r\n'
}

/** Descarga un texto como archivo en el teléfono o la computadora. */
export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Trae todas las filas de una consulta, de 1000 en 1000. */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  size = 1000,
): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < size) return out
  }
}
