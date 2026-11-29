import { Button, Toolbar } from '@fastrd/ui-react'
import { ArrowLeft, Moon, Sunrise } from 'lucide-react'
import { useEffect } from 'react'
import { useColorMode } from '../../shared/auth/color-mode'
import { text as t } from '../../shared/copy'
import { workspaceHref } from '../../shared/products'
import { BrandLink } from '../../shared/ui/BrandLink'
import { StatusDashboard } from './StatusDashboard'

export default function StatusPage() {
  const { dark, toggle } = useColorMode()
  useEffect(() => { document.title = t('status.documentTitle') }, [])
  return <div className="min-h-dvh bg-[var(--fastui-page)] text-[var(--fastui-text)] font-[var(--fastui-font)] text-sm leading-6">
    <a href="#status-content" className="fastui-link sr-only focus:not-sr-only">{t('workspace.skip')}</a>
    <header><Toolbar label={t('status.title')} className="min-h-14 !flex-nowrap !px-3 sm:!px-6" data-fastui-density="touch">
      <BrandLink href={import.meta.env.BASE_URL} className="min-w-0 !shrink" />
      <a href={workspaceHref} className="fastui-link ml-auto inline-flex items-center gap-1 whitespace-nowrap"><ArrowLeft size={15} /><span>{t('status.back')}</span></a>
      <Button variant="icon" onClick={toggle} aria-label={t(dark ? 'theme.light' : 'theme.dark')}>{dark ? <Sunrise size={18} /> : <Moon size={18} />}</Button>
    </Toolbar></header>
    <main id="status-content" className="mx-auto max-w-7xl p-4 md:p-8 grid gap-6"><div className="grid gap-2"><h1 className="fastui-heading text-2xl">{t('status.title')}</h1><p className="text-[var(--fastui-secondary)]">{t('status.description')}</p></div><StatusDashboard /></main>
  </div>
}
