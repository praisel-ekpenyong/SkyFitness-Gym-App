import Icon from '../../../src/components/Icon.tsx'
import { Button, Row, Segmented } from '../../../src/components/ui.tsx'

export const name = <Icon name="hammer" />
export const computedName = (open: boolean) => <Icon name={open ? 'minimize' : 'maximize'} />
export const savedName = (icon: string) => <Icon name={icon} />
export const rowIcon = (on: boolean) => <Row title="Push" icon={on ? 'star' : 'starEmpty'} />
export const buttonIcon = <Button trailingIcon="chevron">Go</Button>
export const optionIcon = <Segmented options={[{ value: 'a', icon: 'sunset' }]} value="a" onChange={() => {}} />
export const variant = <Button variant="secondary">Go</Button>
export const computedVariant = (danger: boolean) => <Button variant={danger ? 'danger' : 'warning'}>Go</Button>
export const size = <Button size="lg">Go</Button>
export const computedSize = (small: boolean) => <Button size={small ? 'xs' : 'md'}>Go</Button>
