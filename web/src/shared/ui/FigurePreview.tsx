import { Badge, Card, CardBody, CardHeader } from '@fastrd/ui-react'
import { ChartNoAxesCombined } from 'lucide-react'
import { text as t } from '../copy'

// A labelled illustration, not a screenshot or a claim about a user's project.
export function FigurePreview() {
  return <Card className="min-w-0 overflow-hidden">
    <CardHeader className="flex flex-wrap items-center justify-between gap-3">
      <span className="flex items-center gap-2 font-semibold"><ChartNoAxesCombined size={18} aria-hidden="true" />{t('products.figure.name')}</span>
      <Badge>{t('figure.preview.label')}</Badge>
    </CardHeader>
    <CardBody>
      <svg className="block w-full h-auto" viewBox="0 0 560 330" role="img" aria-label={t('figure.preview.alt')}>
        <rect x="1" y="1" width="558" height="328" rx="12" fill="var(--fastui-page)" />
        <g fill="none" stroke="var(--fastui-border)">
          {[50, 100, 150, 200, 250, 300].map(y => <path key={y} d={`M20 ${y} H540`} />)}
          {[40, 100, 160, 220, 280, 340, 400, 460, 520].map(x => <path key={x} d={`M${x} 20 V310`} />)}
        </g>
        <g fill="none" stroke="var(--fastui-primary)" strokeWidth="2">
          <path d="M172 106 H216 Q230 106 230 120 V168 H260 M172 230 H216 Q230 230 230 216 V168 M384 168 H416" />
          <path d="m253 162 7 6-7 6 M409 162 l7 6-7 6" />
        </g>
        <g fill="var(--fastui-surface)" stroke="var(--fastui-border)">
          <rect x="30" y="64" width="142" height="84" rx="12" />
          <rect x="30" y="188" width="142" height="84" rx="12" />
          <rect x="260" y="126" width="124" height="84" rx="12" fill="var(--fastui-selected)" stroke="var(--fastui-primary)" />
          <rect x="416" y="82" width="114" height="172" rx="12" />
        </g>
        <g fontFamily="var(--fastui-font)" fontSize="16" textAnchor="middle" fill="var(--fastui-text)">
          <text x="101" y="102">{t('figure.preview.input')}</text>
          <text x="101" y="226">{t('figure.preview.context')}</text>
          <text x="322" y="174">{t('figure.preview.method')}</text>
          <text x="473" y="112">{t('figure.preview.output')}</text>
        </g>
        <g stroke="var(--fastui-secondary)" strokeWidth="3" strokeLinecap="round"><path d="M65 122 H137 M65 246 H137" /></g>
        <path d="M436 220 H512 M436 220 V142" fill="none" stroke="var(--fastui-secondary)" />
        <g fill="var(--fastui-primary)"><rect x="446" y="184" width="13" height="36" rx="3" /><rect x="467" y="164" width="13" height="56" rx="3" /><rect x="488" y="142" width="13" height="78" rx="3" /></g>
      </svg>
      <p className="mt-4 text-sm leading-6 text-[var(--fastui-secondary)]">{t('figure.preview.caption')}</p>
    </CardBody>
  </Card>
}
