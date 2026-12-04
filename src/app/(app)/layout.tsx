import { redirect } from 'next/navigation'
import { createServerClient } from '@lib/supabase/server'
import { Sidebar } from '@shared/components/Sidebar'
import { Topbar } from '@shared/components/Topbar'
import { SidebarProvider } from '@shared/components/SidebarContext'
import { MainShell } from '@shared/components/MainShell'

/**
 * Layout protegido. El middleware redirige antes de llegar aquí,
 * pero hacemos una segunda verificación server-side por seguridad.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  return (
    <SidebarProvider>
      <div className="flex h-screen overflow-hidden bg-gray-50">
        <Sidebar />
        <div className="flex flex-1 flex-col overflow-hidden min-w-0">
          <Topbar userEmail={user.email} userAvatarUrl={user.user_metadata?.avatar_url} />
          <MainShell>
            {children}
          </MainShell>
        </div>
      </div>
    </SidebarProvider>
  )
}
