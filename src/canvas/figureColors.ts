import type { Shape } from '../../shared/board-types'

export const paints = [
  ['无填充', 'transparent'], ['白色', '#FFFFFF'], ['浅灰色', '#EFF0F1'], ['浅紫色', '#ECE2FE'], ['浅蓝色', '#E1EAFF'],
  ['浅绿色', '#D9F5D6'], ['浅黄色', '#FFFFCC'], ['浅橙色', '#FEEAD2'], ['浅红色', '#FDE2E2'],
  ['黑色', '#1A1A1A'], ['深灰色', '#646A73'], ['灰色', '#BBBFC4'], ['紫色', '#935AF6'], ['蓝色', '#4E83FD'],
  ['绿色', '#62D256'], ['黄色', '#FFF258'], ['橙色', '#FFA53D'], ['红色', '#F76964'],
] as const

// 以浮条的浅色和对应实色为一对。括号只需要描边。
const defaults: Partial<Record<Shape, number>> = {
  round: 4, rect: 4, swallowArrow: 4, pentagonArrow: 4,
  diamond: 7, lightning: 7, cylinder: 5, parallelogram: 5,
  trapezoid: 8, triangle: 8, rightTriangle: 8,
  star: 3, pentagon: 3, octagon: 3, roundCallout: 3, cloudCallout: 3,
  capsule: 2, ellipse: 2, hexagon: 2, leftArrow: 2, rightArrow: 2,
  doubleArrow: 2, cloud: 2, plus: 2, cube: 2,
}

export function figureColors(shape: Shape) {
  if (shape === 'leftBrace' || shape === 'rightBrace') return { fill: 'transparent', color: '#000000' }
  const index = defaults[shape] ?? 4
  return { fill: paints[index][1], color: paints[index + 9][1] }
}
