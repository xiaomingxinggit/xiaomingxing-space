import { describe, expect, it } from 'vitest'
import { colorAt, colorByKey, colorFromHex, colorHex, editHex } from '../src/canvas/colorModel'

describe('画板自定义颜色', () => {
  it('色相环六段和首尾红色对应 RGB，透明度独立于颜色', () => {
    const red = colorFromHex('#ff0000', 0)
    expect(red).toEqual({ hue: 0, saturation: 1, brightness: 1, opacity: 0 })
    const wheel = [0, 60, 120, 180, 240, 300, 360].map(hue => colorHex({ ...red, hue }))
    expect(wheel).toEqual(['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000'])
    for (const hex of ['#FF8800', '#34C724', '#14C0B6', '#3370FF', '#7F3BF5', '#DF58BA', '#808080', '#010203']) {
      expect(colorHex(colorFromHex(hex))).toBe(hex)
    }
  })

  it('灰阶保留上次色相，从无填充开始选色时以白色为起点', () => {
    const white = colorFromHex('transparent', undefined, 240)
    expect(colorHex(white)).toBe('#FFFFFF')
    expect(colorHex(colorAt(white, 'panel', 1, 0))).toBe('#0000FF')
    expect(colorFromHex('#000000', undefined, 115)).toMatchObject({ hue: 115, brightness: 0, saturation: 0 })
  })

  it('拖出面板时钳制到边缘，色相和透明度互不影响', () => {
    const red = colorFromHex('#ff0000', .8)
    expect(colorHex(colorAt(red, 'panel', .5, .5))).toBe('#804040')
    expect(colorHex(colorAt(red, 'panel', -1, -.1))).toBe('#FFFFFF')
    expect(colorHex(colorAt(red, 'panel', 2, 1.2))).toBe('#000000')
    expect(colorAt(red, 'hue', .5)).toEqual({ ...red, hue: 180 })
    expect(colorAt(red, 'opacity', -.2)).toEqual({ ...red, opacity: 0 })
    expect(colorAt(red, 'opacity', .637)).toEqual({ ...red, opacity: .64 })
    expect(colorAt(red, 'opacity', 1.3)).toEqual({ ...red, opacity: 1 })
  })

  it('左右键调整饱和度，上下键调整明度，滑条允许单步或大步调整', () => {
    const red = colorFromHex('#FF0000', .7)
    expect(colorByKey(red, 'panel', 'ArrowLeft')).toEqual({ ...red, saturation: .99 })
    expect(colorByKey(red, 'panel', 'ArrowDown')).toEqual({ ...red, brightness: .99 })
    expect(colorByKey(red, 'hue', 'ArrowRight')).toEqual({ ...red, hue: 1 })
    expect(colorByKey(red, 'hue', 'End')).toEqual({ ...red, hue: 360 })
    expect(colorByKey(red, 'opacity', 'PageDown')).toEqual({ ...red, opacity: .6 })
    expect(colorByKey(red, 'opacity', 'Home')).toEqual({ ...red, opacity: 0 })
    expect(colorByKey(red, 'panel', 'Tab')).toBeUndefined()
  })

  it('接受带井号、简写和粘贴的 HEX，RGB 只改对应通道', () => {
    expect(editHex('#3370FF', 'HEX', ' #aBc ')).toBe('#AABBCC')
    expect(editHex('#3370FF', 'HEX', '001afe')).toBe('#001AFE')
    expect(editHex('#3370FF', 'R', '0')).toBe('#0070FF')
    expect(editHex('#3370FF', 'G', '255')).toBe('#33FFFF')
    expect(editHex('#3370FF', 'B', '12')).toBe('#33700C')
  })

  it('未输入完整、格式错误和越界的通道不能写入画板', () => {
    for (const raw of ['', '#ab', '#12345', '#12345678', 'baNaNa']) {
      expect(editHex('#3370FF', 'HEX', raw)).toBeUndefined()
    }
    for (const raw of ['', '-1', '256', '1.5', '0x0', '1e2']) {
      expect(editHex('#3370FF', 'R', raw)).toBeUndefined()
    }
  })
})
