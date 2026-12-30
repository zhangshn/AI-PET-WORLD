'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { backupPages } from './local-backup-navigation'
import styles from './local-backup.module.css'

export function LocalBackupShell({children}:{children:ReactNode}) {
  const pathname = usePathname()
  const page = backupPages.find(p=>p.href===pathname)
  return <main className={styles.page} id="page-content">
    {page&&<header className={styles.header}>
      <h1>{page.label}</h1>
      <span>{page.description}</span>
    </header>}
    {children}
  </main>
}
