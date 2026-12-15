import { RouterProvider } from 'react-router'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { MyProfileProvider } from '@/features/profile/MyProfileProvider'
import { UpdatePrompt } from '@/pwa/UpdatePrompt'
import { router } from './router'

export function App() {
  return (
    <AuthProvider>
      <MyProfileProvider>
        <RouterProvider router={router} />
        <UpdatePrompt />
      </MyProfileProvider>
    </AuthProvider>
  )
}
