import { CheckCircle2, Download, FileUp } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { supabase } from '@/lib/supabase'
import { CSV_TEMPLATE, parseInventoryCsv, type ParsedCsv } from './csv'
import { importErrorsByHint, type ImportResult, type InventoryImport } from './types'

const MAX_ROWS = 5000
const dateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' })

async function fetchHistory(): Promise<InventoryImport[] | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('inventory_imports')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(10)
  return error ? null : data
}

/** Importación masiva de números de serie desde un archivo CSV. */
export function ImportPanel({ onImported }: { onImported: () => void }) {
  const [fileName, setFileName] = useState<string | null>(null)
  const [parsed, setParsed] = useState<ParsedCsv | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ data: ImportResult; lines: number[] } | null>(null)
  const [history, setHistory] = useState<InventoryImport[] | null>(null)
  const [historyKey, setHistoryKey] = useState(0)

  useEffect(() => {
    let active = true
    void fetchHistory().then((h) => {
      if (active) setHistory(h)
    })
    return () => {
      active = false
    }
  }, [historyKey])

  const templateUrl = useMemo(
    () => URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' })),
    [],
  )
  useEffect(() => () => URL.revokeObjectURL(templateUrl), [templateUrl])

  async function onFile(file: File | undefined) {
    setResult(null)
    setError(null)
    setParsed(null)
    setFileName(file?.name ?? null)
    if (!file) return
    if (file.size > 2_000_000) {
      setError('El archivo es demasiado grande (máximo 2 MB).')
      return
    }
    const p = parseInventoryCsv(await file.text())
    if (p.error) setError(p.error)
    else if (p.rows.length > MAX_ROWS) setError(`El archivo tiene ${p.rows.length} filas. El máximo es ${MAX_ROWS}.`)
    else setParsed(p)
  }

  async function runImport() {
    if (!supabase || !parsed) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('admin_import_inventory', {
      p_rows: parsed.rows,
      p_file_name: fileName ?? undefined,
    })
    setBusy(false)
    if (err) {
      setError(importErrorsByHint[err.hint ?? ''] ?? 'No se pudo importar. Inténtalo de nuevo.')
      return
    }
    setResult({ data: data as ImportResult, lines: parsed.lines })
    setParsed(null)
    setHistoryKey((k) => k + 1)
    onImported()
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
        <p className="font-medium text-slate-900">Cómo preparar el archivo</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Columnas: <code>serial</code>, <code>codigo_producto</code>, <code>codigo_tienda</code>.
          </li>
          <li>Los productos y las tiendas deben existir y estar activos.</li>
          <li>
            En Excel: <em>Archivo › Guardar como › CSV</em>.
          </li>
        </ol>
        <a
          href={templateUrl}
          download="plantilla-inventario.csv"
          className="inline-flex items-center gap-1.5 font-medium text-gree-blue"
        >
          <Download className="size-4" aria-hidden />
          Descargar plantilla
        </a>
      </div>

      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-6 text-center">
        <FileUp className="size-7 text-gree-blue" aria-hidden />
        <span className="font-medium">{fileName ?? 'Elegir archivo CSV'}</span>
        <span className="text-xs text-slate-500">Máximo {MAX_ROWS.toLocaleString('es-BO')} filas</span>
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          aria-label="Archivo CSV de inventario"
          onChange={(e) => {
            void onFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>

      <ErrorAlert message={error} />

      {parsed && (
        <div className="space-y-3">
          <p className="text-sm text-slate-700">
            Vista previa · <strong>{parsed.rows.length}</strong> filas
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2">Fila</th>
                  <th className="px-3 py-2">Serial</th>
                  <th className="px-3 py-2">Producto</th>
                  <th className="px-3 py-2">Tienda</th>
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 5).map((r, i) => (
                  <tr key={parsed.lines[i]} className="border-t border-slate-100 font-mono">
                    <td className="px-3 py-2 font-sans text-slate-400">{parsed.lines[i]}</td>
                    <td className="px-3 py-2">{r.serial}</td>
                    <td className="px-3 py-2">{r.product_code}</td>
                    <td className="px-3 py-2">{r.store_code}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {parsed.rows.length > 5 && <p className="text-xs text-slate-500">…y {parsed.rows.length - 5} filas más.</p>}
          <Button variant="secondary" loading={busy} onClick={() => void runImport()}>
            Importar {parsed.rows.length} filas
          </Button>
          <p className="text-xs text-slate-500">
            El sistema revisa cada fila: guarda las correctas y te muestra las que tienen problemas.
          </p>
        </div>
      )}

      {result && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-4" role="status">
          <p className="flex items-center gap-2 font-semibold text-emerald-700">
            <CheckCircle2 className="size-5" aria-hidden />
            {result.data.rows_ok} de {result.data.rows_total} números de serie guardados
          </p>
          {result.data.errors.length > 0 && (
            <div>
              <p className="text-sm font-medium text-red-700">
                {result.data.errors.length} filas no se guardaron (corrígelas y vuelve a subir solo esas):
              </p>
              <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto text-xs">
                {result.data.errors.map((e) => (
                  <li key={e.row} className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
                    Fila {result.lines[e.row - 1] ?? e.row}
                    {e.serial && <span className="font-mono"> · {e.serial}</span>}: {e.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-900">Últimas importaciones</p>
        {history?.length === 0 && <p className="text-sm text-slate-500">Todavía no hay importaciones.</p>}
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {history?.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{h.file_name ?? 'Alta individual'}</span>
                <span className="block text-xs text-slate-500">{dateFmt.format(new Date(h.created_at))}</span>
              </span>
              <span className="shrink-0 text-xs">
                <span className="text-emerald-700">{h.rows_ok} ok</span>
                {h.rows_error > 0 && <span className="text-red-700"> · {h.rows_error} con error</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
