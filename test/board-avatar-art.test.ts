import { describe, expect, it } from 'vitest'
import { avatarArt } from '../src/canvas/avatarArt'

describe('画板离线用户头像', () => {
  it('为已保存的画板保留两位编号，按外观即可找到对应的头像', () => {
    const byId = new Map(avatarArt.map(item => [item.id, item]))
    expect(byId.size).toBe(avatarArt.length)
    expect(new Set(avatarArt.map(item => item.name)).size).toBe(avatarArt.length)
    for (const { id, name, keywords } of avatarArt) {
      expect(id).toMatch(/^(?!00)[0-9]{2}$/)
      expect(name).toMatch(/\p{Script=Han}/u)
      expect(keywords.trim()).not.toBe('')
    }
    for (const [id, feature] of Object.entries({
      '01': '丸子头', '02': '卷发', '03': '圆眼镜', '04': '双丸子', '05': '耳机', '06': '短发', '07': '胡子', '08': '贝雷帽',
      '09': '马尾', '10': '针织帽', '11': '长卷发', '12': '方眼镜', '13': '双辫', '14': '棒球帽', '15': '金发', '16': '头巾',
      '17': '发带', '18': '墨镜', '19': '银发', '20': '络腮胡', '21': '齐刘海', '22': '卫衣', '23': '爆炸头', '24': '渔夫帽',
      '25': '长直发', '26': '寸头', '27': '发夹', '28': '耳麦', '29': '丝巾', '30': '小胡子', '31': '侧编发', '32': '挑染',
    })) {
      const item = byId.get(id)
      expect(item, id).toBeDefined()
      expect(item!.name + ' ' + item!.keywords, id).toContain(feature)
    }
  })

  it('每款头像都有多种颜色和独立轮廓，不能仅靠换色区分', () => {
    const contours = new Set<string>()
    for (const { layers, name } of avatarArt) {
      expect(new Set(layers.map(layer => layer.color)).size, name).toBeGreaterThanOrEqual(5)
      contours.add(layers.map(layer => layer.d).join(' '))
    }
    expect(contours.size).toBeGreaterThanOrEqual(32)
    expect(contours.size).toBe(avatarArt.length)
  })

  it('用可缩放的本地路径绘制，端点、控制点、椭圆和圆头描边均在 48 × 48 画框中', () => {
    const arity: Record<string, number> = { M: 2, L: 2, C: 6, Q: 4, A: 7, Z: 0 }
    for (const { layers, name } of avatarArt) for (const { d, color, stroke } of layers) {
      expect(color, name).toMatch(/^#[0-9A-F]{6}$/)
      expect(d, name).toMatch(/^M[MLCQAZ\d. ]+$/)
      if (stroke !== undefined) expect(stroke, name).toBeGreaterThan(0)
      const padding = (stroke ?? 0) / 2
      const points: number[] = []
      for (const [, command, args] of d.matchAll(/([MLCQAZ])([\d. ]*)/g)) {
        const values = args ? args.split(' ').map(Number) : []
        expect(values.length, name + ' ' + d).toBe(arity[command])
        if (command === 'A') {
          const [rx, ry, , largeArc, , x, y] = values
          // 椭圆用两个水平半弧拼接，其余短弧沿背景圆下缘闭合。
          if (largeArc) points.push((points.at(-2)! + x) / 2 - rx, (points.at(-2)! + x) / 2 + rx, y - ry, y + ry)
          points.push(x, y)
        } else points.push(...values)
      }
      expect(Math.min(...points) - padding, name).toBeGreaterThanOrEqual(0)
      expect(Math.max(...points) + padding, name).toBeLessThanOrEqual(48)
    }
  })
})
