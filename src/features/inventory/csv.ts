import type { ImportRow } from './types'

/**
 * Lee un archivo CSV de inventario. Acepta separador coma o punto y coma
 * (Excel en español guarda con punto y coma) y comillas dobles.
 * Columnas (en cualquier orden): serial, codigo_producto, codigo_tienda.
 */
/** lines[i] = número de línea del archivo (1 = títulos) de rows[i]. */
export type ParsedCsv = { rows: ImportRow[]; lines: number[]; error: string | null }

const HEADER_ALIASES: Record<keyof ImportRow, string[]> = {
  serial: ['serial', 'numero_serie', 'numero_de_serie', 'nro_serie', 'serie'],
  product_code: ['codigo_producto', 'product_code', 'producto', 'modelo', 'codigo_modelo'],
  store_code: ['codigo_tienda', 'store_code', 'tienda'],
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
}

export function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((v) => v.trim())
}

export function parseInventoryCsv(text: string): ParsedCsv {
  const lines = text
    .replace(/^﻿/, '')
    .split(/\r\n|\n|\r/)
    .map((content, i) => ({ content, number: i + 1 }))
    .filter((l) => l.content.replace(/[,;"\s]/g, '') !== '')
  if (lines.length < 2) {
    return { rows: [], lines: [], error: 'El archivo está vacío o solo tiene la fila de títulos.' }
  }

  const first = lines[0].content
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ','
  const headers = splitCsvLine(first, sep).map(normalizeHeader)
  const index = {} as Record<keyof ImportRow, number>
  for (const key of Object.keys(HEADER_ALIASES) as (keyof ImportRow)[]) {
    index[key] = headers.findIndex((h) => HEADER_ALIASES[key].includes(h))
    if (index[key] === -1) {
      return {
        rows: [],
        lines: [],
        error: 'Faltan columnas. La primera fila debe tener: serial, codigo_producto, codigo_tienda.',
      }
    }
  }

  const data = lines.slice(1)
  const rows = data.map(({ content }) => {
    const cells = splitCsvLine(content, sep)
    return {
      serial: cells[index.serial] ?? '',
      product_code: cells[index.product_code] ?? '',
      store_code: cells[index.store_code] ?? '',
    }
  })
  return { rows, lines: data.map((l) => l.number), error: null }
}

export const CSV_TEMPLATE = 'serial,codigo_producto,codigo_tienda\nEJEMPLO123456,CODIGO_MODELO,CODIGO_TIENDA\n'
