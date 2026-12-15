import { useCallback, useEffect, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { ImportPanel } from '@/features/inventory/ImportPanel'
import { ProductsPanel } from '@/features/inventory/ProductsPanel'
import { SerialsPanel } from '@/features/inventory/SerialsPanel'
import type { Product, Store } from '@/features/inventory/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Tab = 'seriales' | 'productos' | 'importar'
const TABS: { id: Tab; label: string }[] = [
  { id: 'seriales', label: 'Números de serie' },
  { id: 'productos', label: 'Productos' },
  { id: 'importar', label: 'Importar CSV' },
]

async function fetchCatalog(): Promise<{ products: Product[]; stores: Store[] } | null> {
  if (!supabase) return null
  const [p, s] = await Promise.all([
    supabase.from('products').select('*').order('name'),
    supabase.from('stores').select('*').order('name'),
  ])
  return p.error || s.error ? null : { products: p.data, stores: s.data }
}

/** Panel Mainter: inventario (productos, números de serie e importación). */
export function AdminInventoryPage() {
  const [tab, setTab] = useState<Tab>('seriales')
  const [catalog, setCatalog] = useState<{ products: Product[]; stores: Store[] } | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [serialsKey, setSerialsKey] = useState(0)

  const load = useCallback(async () => {
    const result = await fetchCatalog()
    setLoadError(result === null)
    if (result) setCatalog(result)
  }, [])

  useEffect(() => {
    let active = true
    void fetchCatalog().then((result) => {
      if (!active) return
      setLoadError(result === null)
      if (result) setCatalog(result)
    })
    return () => {
      active = false
    }
  }, [])

  function productSaved(product: Product) {
    setCatalog((prev) => {
      if (!prev) return prev
      const exists = prev.products.some((p) => p.id === product.id)
      const products = exists
        ? prev.products.map((p) => (p.id === product.id ? product : p))
        : [...prev.products, product].sort((a, b) => a.name.localeCompare(b.name, 'es'))
      return { ...prev, products }
    })
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Inventario" subtitle="Productos GREE y números de serie por tienda." />

      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-2 text-sm font-medium',
              tab === t.id ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loadError && (
        <div className="space-y-3">
          <ErrorAlert message="No se pudo cargar el inventario." />
          <Button variant="outline" onClick={() => void load()}>
            Reintentar
          </Button>
        </div>
      )}
      {!catalog && !loadError && <Spinner />}
      {catalog && tab === 'seriales' && (
        <SerialsPanel key={serialsKey} products={catalog.products} stores={catalog.stores} />
      )}
      {catalog && tab === 'productos' && <ProductsPanel products={catalog.products} onSaved={productSaved} />}
      {catalog && tab === 'importar' && <ImportPanel onImported={() => setSerialsKey((k) => k + 1)} />}
    </div>
  )
}
