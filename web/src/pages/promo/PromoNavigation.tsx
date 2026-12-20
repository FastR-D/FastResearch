import { Button } from '@fastrd/ui-react'
import { ArrowUpRight, BookOpen, ChevronDown, FlaskConical, Menu, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { text as t } from '../../shared/copy'
import { productHref, products, resourcesHref, workspaceHref, type Product } from '../../shared/products'
import { BrandLink } from '../../shared/ui/BrandLink'

type ChapterLink = { label: string; chapter: number }

export default function PromoNavigation({ product, chapters, active, onChapter }: {
  product?: Product
  chapters: ChapterLink[]
  active: number
  onChapter: (chapter: number, focus?: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const navigation = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    const closeFromOutside = (event: PointerEvent) => {
      if (!navigation.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeFromOutside)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeFromOutside)
    }
  }, [open])

  const chapterLinks = (inMenu = false) => chapters.map(({ label, chapter }) => (
    <a key={chapter} href={`#chapter-${chapter}`} aria-current={active === chapter ? 'location' : undefined} onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      onChapter(chapter, inMenu || event.detail === 0)
    }}>{label}</a>
  ))

  return <nav ref={navigation} className={`story-nav${chapters.length ? '' : ' story-nav--plain'}`} aria-label={t('promo.navigationAria')}>
    <div className="story-nav-inner">
      <BrandLink className="story-brand" href={import.meta.env.BASE_URL} name={product?.name} Icon={product?.Icon ?? FlaskConical} />
      {chapters.length > 0 && <div className="story-nav-links">{chapterLinks()}</div>}
      <div className="story-nav-actions">
        <a className="story-nav-workspace fastui-button fastui-button--secondary" href={workspaceHref}>
          {t('promo.navigation.workspace')}<ArrowUpRight size={15} aria-hidden="true" />
        </a>
        <a className="story-nav-resource fastui-button fastui-button--secondary" href={resourcesHref} aria-label={t('promo.navigation.resources')}>
          <BookOpen size={15} aria-hidden="true" /><span>{t('promo.navigation.resources')}</span>
        </a>
        <Button ref={trigger} variant="secondary" className="story-menu-toggle" aria-label={t(open ? 'promo.navigation.closeMenu' : 'promo.navigation.openMenu')} aria-controls="story-menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>
          <span>{t('promo.navigation.products')}</span>
          <ChevronDown className="story-menu-chevron" size={15} aria-hidden="true" />
          {open ? <X className="story-menu-mobile-icon" size={20} aria-hidden="true" /> : <Menu className="story-menu-mobile-icon" size={20} aria-hidden="true" />}
        </Button>
      </div>
    </div>
    <div id="story-menu" className="story-menu" hidden={!open}>
      {chapters.length > 0 && <div className="story-menu-chapters" role="group" aria-label={t('promo.navigation.sections')}>{chapterLinks(true)}</div>}
      <a className="story-menu-home" href={import.meta.env.BASE_URL} aria-current={product ? undefined : 'page'}>
        <FlaskConical size={18} aria-hidden="true" />{t('promo.navigation.home')}<ArrowUpRight size={15} aria-hidden="true" />
      </a>
      <div className="story-menu-products" role="group" aria-label={t('promo.directoryAria')}>
        {products.map(app => <a key={app.id} href={productHref(app.id)} aria-current={product?.id === app.id ? 'page' : undefined}>
          <span className="story-menu-icon"><app.Icon size={17} aria-hidden="true" /></span>
          <span><strong>{app.name}</strong><small>{app.category}</small></span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>)}
      </div>
    </div>
  </nav>
}
