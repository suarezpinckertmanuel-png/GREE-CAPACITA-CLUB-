import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="space-y-4 text-center">
      <h1 className="text-xl font-semibold">Página no encontrada</h1>
      <p className="text-sm text-slate-600">La dirección que abriste no existe.</p>
      <Link to="/" className="inline-block rounded-xl bg-gree-blue px-4 py-3 text-sm font-semibold text-white">
        Volver al inicio
      </Link>
    </div>
  )
}
