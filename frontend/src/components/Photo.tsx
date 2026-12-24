import push from '../assets/photos/push.webp'
import pull from '../assets/photos/pull.webp'
import legs from '../assets/photos/legs.webp'
import core from '../assets/photos/core.webp'
import bar from '../assets/photos/bar.webp'
import rest from '../assets/photos/rest.webp'
import type { PhotoName } from './photo-for.ts'

const SOURCES: Record<PhotoName, string> = { push, pull, legs, core, bar, rest }

interface PhotoProps { name: PhotoName, lazy?: boolean }

export default function Photo({ name, lazy = false }: PhotoProps) {
  return <span className={'photo photo-' + name} aria-hidden="true">
    <img src={SOURCES[name]} alt="" decoding="async" loading={lazy ? 'lazy' : 'eager'} />
  </span>
}
