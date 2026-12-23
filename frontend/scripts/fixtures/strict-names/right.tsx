import Icon, { ICON_NAMES } from '../../../src/components/Icon.tsx'
import { Button, Row } from '../../../src/components/ui.tsx'
import { glyphOf } from '../../../src/lib/glyphs.ts'

export const alias = <Icon name="settings" />
export const computed = (open: boolean) => <Icon name={open ? 'minimize' : 'expand'} />
export const saved = (icon: string) => <Row title="Push" icon={glyphOf(icon, ICON_NAMES)} />
export const button = (danger: boolean) => <Button variant={danger ? 'danger' : 'ghost'} size="sm" trailingIcon="chevronRight">Go</Button>
