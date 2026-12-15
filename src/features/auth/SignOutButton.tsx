import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useAuth } from './useAuth'

export function SignOutButton() {
  const { signOut } = useAuth()
  const [busy, setBusy] = useState(false)
  return (
    <Button
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true)
        await signOut()
        setBusy(false)
      }}
    >
      <LogOut className="size-5" aria-hidden />
      Cerrar sesión
    </Button>
  )
}
