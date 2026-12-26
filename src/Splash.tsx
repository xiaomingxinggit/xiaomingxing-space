import { useEffectEvent, useLayoutEffect, useRef } from 'react'
import { Icon } from './Icon'

// 将 SVG 中倾斜的椭圆轨道换算为相对卫星初始位置的位移。
const satellitePath = Array.from({ length: 80 }, (_, index) => {
  if (index === 0 || index === 79) return { transform: 'translate(0, 0)' }
  const angle = -.9 + index / 79 * Math.PI * 2
  const tilt = -26 * Math.PI / 180
  const x = 58 * Math.cos(angle)
  const y = 15 * Math.sin(angle)
  const dx = x * Math.cos(tilt) - y * Math.sin(tilt) - 36
  const dy = x * Math.sin(tilt) + y * Math.cos(tilt) + 32
  return { transform: `translate(${dx}px, ${dy}px)` }
})

function landingFrame(planet: Element): Keyframe {
  const target = document.getElementById('destination')?.getBoundingClientRect()
  if (!target?.width) return { transform: 'scale(.85)', opacity: 0 }

  const start = planet.getBoundingClientRect()
  const x = target.left - start.left + (target.width - start.width) / 2
  const y = target.top - start.top + (target.height - start.height) / 2
  return { transform: `translate(${x}px, ${y}px) scale(${target.width / start.width})`, opacity: 1 }
}

function play(splash: HTMLButtonElement, finish: () => void) {
  const planet = splash.querySelector('#planet')!
  const wordmark = splash.querySelector('#wordmark')!
  const target = landingFrame(planet)
  const animations: Animation[] = []
  function animate(element: Element, frames: Keyframe[], duration: number, delay = 0,
    easing = 'cubic-bezier(.24,.72,.23,1)', fill: FillMode = 'both') {
    const animation = element.animate(frames, { duration, delay, easing, fill })
    animations.push(animation)
    return animation
  }

  animate(planet, [
    { opacity: 0, transform: 'scale(.72)' },
    { opacity: 1, transform: 'scale(1.04)', offset: .68 },
    { opacity: 1, transform: 'scale(1)' },
  ], 520)
  animate(splash.querySelector('#satellite')!, satellitePath, 970, 120, 'cubic-bezier(.4,.1,.25,1)')
  animate(splash.querySelector('#sparkle')!, [
    { transform: 'scale(.4) rotate(-24deg)' },
    { transform: 'scale(1.16) rotate(4deg)', offset: .6 },
    { transform: 'scale(1)' },
  ], 580, 210)
  wordmark.querySelectorAll('strong span').forEach((letter, index) => {
    animate(letter, [
      { opacity: 0, transform: 'translateY(12px)', filter: 'blur(5px)' },
      { opacity: 1, transform: 'none', filter: 'blur(0px)' },
    ], 360, 290 + index * 28)
  })
  animate(wordmark.querySelector('i')!, [
    { clipPath: 'inset(0 100% 0 0)', opacity: .4 },
    { clipPath: 'inset(0 -5% 0 0)', opacity: 1 },
  ], 540, 640)

  const exit = 1320
  animate(wordmark, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)' }], 240, exit)
  animate(splash, [{ backgroundColor: 'var(--splash)' }, { backgroundColor: 'transparent' }], 440, exit + 130)
  const right = document.getElementById('right')
  const side = document.getElementById('side')
  if (right) animate(right, [
    { opacity: 0, transform: 'translateY(10px)' },
    { opacity: 1, transform: 'none' },
  ], 420, exit + 210)
  if (side) animate(side, [{ opacity: 0 }, { opacity: 1 }], 390, exit + 190)

  // 飞行动画只在离场后保留末帧，延迟期需保留星球的入场效果。
  const flight = animate(planet, [{ transform: 'scale(1)', opacity: 1 }, target],
    610, exit + 55, 'cubic-bezier(.64,0,.25,1)', 'forwards')
  flight.onfinish = finish
  return () => {
    flight.onfinish = null
    animations.forEach(animation => animation.cancel())
  }
}

export function Splash({ onFinish }: { onFinish: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  const finished = useRef(false)
  function finish() {
    if (finished.current) return
    finished.current = true
    onFinish()
  }
  const endPlayback = useEffectEvent(finish)

  useLayoutEffect(() => {
    const splash = button.current!
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches || !splash.animate) {
      endPlayback()
      return
    }

    splash.focus({ preventScroll: true })
    const stop = play(splash, endPlayback)
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        endPlayback()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    reduced.addEventListener('change', endPlayback)
    return () => {
      stop()
      window.removeEventListener('keydown', onKeyDown)
      reduced.removeEventListener('change', endPlayback)
    }
  }, [])

  return (
    <button type="button" ref={button} id="splash" aria-label="跳过开屏动画" onClick={finish}>
      <span className="intro-content">
        <svg id="planet" viewBox="0 -8 116 116" fill="none" aria-hidden="true">
          <g transform="rotate(-26 58 50)">
            <ellipse cx="58" cy="50" rx="58" ry="15" stroke="#2342b6" strokeWidth="2" />
            <circle cx="58" cy="50" r="39" fill="#3257e7" />
            <path d="M19 61Q58 69 97 61" stroke="#f8f8f5" strokeWidth="2.5" />
          </g>
          <path id="sparkle" d="M53 21Q55 41 74 42Q55 44 53 63Q51 44 32 42Q51 41 53 21Z" fill="#fff" />
          <circle id="satellite" cx="94" cy="18" r="6" fill="#ff752e" />
        </svg>
        <span id="wordmark">
          <strong>{Array.from('Xiaomingxing', (letter, index) => <span key={index}>{letter}</span>)}</strong>
          {' '}<i>Space</i>
        </span>
      </span>
      <span className="skip">跳过 <Icon name="right" /></span>
    </button>
  )
}
