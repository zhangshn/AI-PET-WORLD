import type { ReactNode } from 'react'
import { AdminShell } from '../ai-console/admin-shell'
import { LocalBackupShell } from './local-backup-shell'

export default function LocalBackupLayout({children}:{children:ReactNode}){
  return <AdminShell><LocalBackupShell>{children}</LocalBackupShell></AdminShell>
}
