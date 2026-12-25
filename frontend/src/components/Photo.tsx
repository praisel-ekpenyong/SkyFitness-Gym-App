import back from '../assets/photos/back.webp'
import barbell from '../assets/photos/barbell.webp'
import bench from '../assets/photos/bench.webp'
import calves from '../assets/photos/calves.webp'
import curl from '../assets/photos/curl.webp'
import deadlift from '../assets/photos/deadlift.webp'
import dumbbell from '../assets/photos/dumbbell.webp'
import legs from '../assets/photos/legs.webp'
import plank from '../assets/photos/plank.webp'
import proud from '../assets/photos/proud.webp'
import pulldown from '../assets/photos/pulldown.webp'
import pullup from '../assets/photos/pullup.webp'
import push from '../assets/photos/push.webp'
import pushdown from '../assets/photos/pushdown.webp'
import pushup from '../assets/photos/pushup.webp'
import rack from '../assets/photos/rack.webp'
import shoulders from '../assets/photos/shoulders.webp'
import situp from '../assets/photos/situp.webp'
import squat from '../assets/photos/squat.webp'
import treadmill from '../assets/photos/treadmill.webp'

const PHOTOS = {
  back, barbell, bench, calves, curl, deadlift, dumbbell, legs, plank, proud,
  pulldown, pullup, push, pushdown, pushup, rack, shoulders, situp, squat, treadmill,
}
export type PhotoName = keyof typeof PHOTOS

export const warmPhotos = () => Object.values(PHOTOS).forEach(src => { new Image().src = src })

interface PhotoProps { name: PhotoName, crop: string }

export default function Photo({ name, crop }: PhotoProps) {
  return <div className={'photo photo-' + crop} aria-hidden="true"><img src={PHOTOS[name]} alt="" decoding="async" /></div>
}
