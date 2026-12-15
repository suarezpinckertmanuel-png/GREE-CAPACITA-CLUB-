import { Pencil, Plus, Power } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { btuFmt, PRODUCT_CODE_PATTERN, type Product } from './types'

/** Productos (modelos GREE). Se desactivan, no se borran. */
export function ProductsPanel({ products, onSaved }: { products: Product[]; onSaved: (p: Product) => void }) {
  const [editing, setEditing] = useState<Product | 'new' | null>(null)

  return (
    <div className="space-y-4">
      {editing ? (
        <ProductForm
          product={editing === 'new' ? null : editing}
          onSaved={(p) => {
            onSaved(p)
            setEditing(null)
          }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <Button variant="secondary" onClick={() => setEditing('new')}>
          <Plus className="size-5" aria-hidden />
          Nuevo producto
        </Button>
      )}
      {products.length === 0 && (
        <p className="py-8 text-center text-sm text-slate-500">
          Todavía no hay productos. Crea los modelos antes de cargar números de serie.
        </p>
      )}
      <ul className="space-y-3">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} onEdit={() => setEditing(p)} onUpdated={onSaved} />
        ))}
      </ul>
    </div>
  )
}

function ProductCard({
  product,
  onEdit,
  onUpdated,
}: {
  product: Product
  onEdit: () => void
  onUpdated: (p: Product) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('products')
      .update({ is_active: !product.is_active })
      .eq('id', product.id)
      .select('*')
      .single()
    setBusy(false)
    if (err) setError('No se pudo guardar el cambio.')
    else onUpdated(data)
  }

  return (
    <li className={cn('rounded-xl border border-slate-200 p-4', !product.is_active && 'bg-slate-50')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{product.name}</p>
          <p className="text-sm text-slate-600">
            <span className="font-mono">{product.code}</span> · {btuFmt.format(product.btu)} BTU
          </p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
            product.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700',
          )}
        >
          {product.is_active ? 'Activo' : 'Inactivo'}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="outline" className="py-2.5 text-sm" onClick={onEdit}>
          <Pencil className="size-4" aria-hidden />
          Editar
        </Button>
        <Button variant="outline" className="py-2.5 text-sm" loading={busy} onClick={() => void toggle()}>
          <Power className="size-4" aria-hidden />
          {product.is_active ? 'Desactivar' : 'Activar'}
        </Button>
      </div>
      <div className="mt-2">
        <ErrorAlert message={error} />
      </div>
    </li>
  )
}

function ProductForm({
  product,
  onSaved,
  onCancel,
}: {
  product: Product | null
  onSaved: (p: Product) => void
  onCancel: () => void
}) {
  const [code, setCode] = useState(product?.code ?? '')
  const [name, setName] = useState(product?.name ?? '')
  const [btu, setBtu] = useState(product ? String(product.btu) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cleanCode = code.trim().toUpperCase()
  const btuNumber = Number(btu.replace(/[.\s]/g, ''))
  const codeOk = PRODUCT_CODE_PATTERN.test(cleanCode)
  const btuOk = Number.isInteger(btuNumber) && btuNumber >= 1000 && btuNumber <= 1000000
  const valid = codeOk && btuOk && name.trim().length >= 2

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !valid) return
    setBusy(true)
    setError(null)
    const values = { code: cleanCode, name: name.trim(), btu: btuNumber }
    const query = product
      ? supabase.from('products').update(values).eq('id', product.id)
      : supabase.from('products').insert(values)
    const { data, error: err } = await query.select('*').single()
    setBusy(false)
    if (err) {
      setError(err.code === '23505' ? 'Ya existe un producto con ese código.' : 'No se pudo guardar el producto.')
      return
    }
    onSaved(data)
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gree-blue/30 p-4">
      <p className="font-semibold">{product ? 'Editar producto' : 'Nuevo producto'}</p>
      <Field
        id="product-code"
        label="Código del modelo"
        help="Como figura en la caja o la factura, ej. GWC12QC. Se usa en el archivo de inventario."
        error={code && !codeOk ? 'Solo letras, números y . _ / - (sin espacios).' : null}
      >
        <input
          id="product-code"
          className={cn(inputClass, 'font-mono uppercase')}
          value={code}
          maxLength={40}
          autoCapitalize="characters"
          onChange={(e) => setCode(e.target.value)}
        />
      </Field>
      <Field id="product-name" label="Nombre">
        <input
          id="product-name"
          className={inputClass}
          value={name}
          maxLength={160}
          placeholder="Ej. Split Inverter 12.000 BTU"
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field
        id="product-btu"
        label="Capacidad (BTU)"
        help="Los puntos se calcularán a partir de los BTU (Fase 8)."
        error={btu && !btuOk ? 'Ingresa un número entre 1.000 y 1.000.000.' : null}
      >
        <input
          id="product-btu"
          className={inputClass}
          inputMode="numeric"
          value={btu}
          onChange={(e) => setBtu(e.target.value)}
        />
      </Field>
      <ErrorAlert message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" variant="secondary" loading={busy} disabled={!valid}>
          Guardar
        </Button>
      </div>
    </form>
  )
}
