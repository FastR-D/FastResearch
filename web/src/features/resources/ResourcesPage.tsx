import { Badge, Button, Card, CardBody, CardHeader, Divider, Toolbar } from '@fastrd/ui-react'
import { ArrowLeft, ArrowUpRight, BookOpen, Check, ExternalLink, Globe, Moon, Server, Sparkles, Sunrise, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useEffect } from 'react'
import { useColorMode } from '../../shared/auth/color-mode'
import { text as t } from '../../shared/copy'
import { BrandLink } from '../../shared/ui/BrandLink'
import './resources.css'

type Relay = {
  id: string
  name: string
  tag?: string
  domain: string
  href?: string
  Icon: LucideIcon
  notes?: string[]
  disclosure?: string
  pros?: string
  cons?: string
}

const purchaseChannels = [
  { name: 'priceai.cc', href: 'http://priceai.cc' },
  { name: 'openprice.cc', href: 'http://openprice.cc' },
]

const relays: Relay[] = [
  {
    id: 'hewei',
    name: t('resources.relay.hewei.name'),
    tag: t('resources.relay.hewei.tag'),
    domain: t('resources.relay.hewei.domain'),
    Icon: BookOpen,
    notes: [t('resources.relay.hewei.point1'), t('resources.relay.hewei.point2')],
    disclosure: t('resources.relay.hewei.disclosure'),
  },
  {
    id: 'coderelay',
    name: t('resources.relay.coderelay.name'),
    domain: t('resources.relay.coderelay.domain'),
    Icon: Server,
    pros: t('resources.relay.coderelay.pros'),
    cons: t('resources.relay.coderelay.cons'),
  },
  {
    id: 'dieqiyun',
    name: t('resources.relay.dieqiyun.name'),
    domain: t('resources.relay.dieqiyun.domain'),
    href: 'http://www.dieqiyun.top',
    Icon: Sparkles,
    pros: t('resources.relay.dieqiyun.pros'),
    cons: t('resources.relay.dieqiyun.cons'),
  },
]

export default function ResourcesPage() {
  const { dark, toggle } = useColorMode()

  useEffect(() => {
    document.title = t('resources.documentTitle')
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('resources.description'))
  }, [])

  return <div className="resources-page min-h-dvh bg-[var(--fastui-page)] font-[var(--fastui-font)] text-sm leading-6 text-[var(--fastui-text)]">
    <a href="#resources-content" className="fastui-link sr-only focus:not-sr-only">{t('workspace.skip')}</a>
    <header className="sticky top-0 z-20 border-b border-[var(--fastui-border)] bg-[var(--fastui-surface)]">
      <Toolbar label={t('resources.title')} className="min-h-14 !flex-nowrap !px-3 sm:!px-6" data-fastui-density="touch">
        <BrandLink href={import.meta.env.BASE_URL} className="min-w-0 !shrink" />
        <a href={import.meta.env.BASE_URL} className="fastui-link ml-auto inline-flex items-center gap-1 whitespace-nowrap"><ArrowLeft size={15} /><span>{t('resources.back')}</span></a>
        <Button variant="icon" onClick={toggle} aria-label={t(dark ? 'theme.light' : 'theme.dark')}>{dark ? <Sunrise size={18} /> : <Moon size={18} />}</Button>
      </Toolbar>
    </header>
    <main id="resources-content" className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-7 md:gap-10 md:px-8 md:py-10">
      <header className="resources-hero grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info"><Sparkles size={13} aria-hidden="true" />{t('resources.eyebrow')}</Badge>
          <Badge>{t('resources.documentLabel')}</Badge>
        </div>
        <div className="grid gap-2">
          <h1 className="fastui-heading text-2xl md:text-3xl">{t('resources.title')}</h1>
          <p className="max-w-2xl text-[var(--fastui-secondary)]">{t('resources.description')}</p>
        </div>
      </header>

      <section className="grid gap-4" aria-labelledby="resources-purchase-title">
        <div className="flex items-center gap-3">
          <span className="resources-index" aria-hidden="true">01</span>
          <h2 id="resources-purchase-title" className="fastui-heading text-lg md:text-xl">{t('resources.purchase.title')}</h2>
        </div>
        <Card>
          <CardHeader className="resources-intro">
            <span className="resources-icon"><Sparkles size={18} aria-hidden="true" /></span>
            <p>{t('resources.purchase.description')}</p>
          </CardHeader>
          <CardBody className="grid gap-3 sm:grid-cols-2">
            {purchaseChannels.map(channel => <a key={channel.name} className="fastui-card fastui-card--secondary resources-link-card" href={channel.href} target="_blank" rel="noreferrer">
              <span className="resources-icon resources-icon--small"><Globe size={16} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><strong className="resources-domain-name">{channel.name}</strong><small>{t('resources.purchase.hint')}</small></span>
              <ArrowUpRight size={16} className="resources-arrow" aria-hidden="true" />
            </a>)}
          </CardBody>
        </Card>
      </section>

      <Divider />

      <section className="grid gap-4" aria-labelledby="resources-relay-title">
        <div className="flex flex-wrap items-center gap-3">
          <span className="resources-index" aria-hidden="true">02</span>
          <h2 id="resources-relay-title" className="fastui-heading text-lg md:text-xl">{t('resources.relay.title')}</h2>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {relays.map(relay => {
            const Icon = relay.Icon
            return <Card key={relay.id} className="resources-relay-card">
              <CardHeader className="flex items-start gap-3">
                <span className="resources-icon"><Icon size={18} aria-hidden="true" /></span>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <h3 className="fastui-heading text-base">{relay.name}</h3>
                  {relay.tag && <Badge>{relay.tag}</Badge>}
                </div>
              </CardHeader>
              <CardBody className="grid content-start gap-4">
                {relay.href
                  ? <a className="resources-domain fastui-link" href={relay.href} target="_blank" rel="noreferrer"><Globe size={15} aria-hidden="true" /><span>{relay.domain}</span><ExternalLink size={13} aria-hidden="true" /></a>
                  : <span className="resources-domain"><Globe size={15} aria-hidden="true" /><span>{relay.domain}</span></span>}
                {relay.notes && <ul className="resources-notes">
                  {relay.notes.map((note, index) => <li key={note}>
                    <Check size={15} aria-hidden="true" />
                    <span>{note}{index === 0 && relay.disclosure && <strong className="resources-disclosure">{relay.disclosure}</strong>}</span>
                  </li>)}
                </ul>}
                {relay.pros && relay.cons && <dl className="resources-traits">
                  <div className="resources-trait">
                    <dt><Badge tone="success"><Check size={12} aria-hidden="true" />{t('resources.relay.pros')}</Badge></dt>
                    <dd>{relay.pros}</dd>
                  </div>
                  <div className="resources-trait">
                    <dt><Badge tone="warning"><TriangleAlert size={12} aria-hidden="true" />{t('resources.relay.cons')}</Badge></dt>
                    <dd>{relay.cons}</dd>
                  </div>
                </dl>}
              </CardBody>
            </Card>
          })}
        </div>
      </section>
    </main>
  </div>
}
