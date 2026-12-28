type Layer = { d: string; color: string; stroke?: number }
type Avatar = { id: string; name: string; keywords: string; layers: Layer[] }

const fill = (color: string, d: string): Layer => ({ color, d })
const line = (color: string, stroke: number, d: string): Layer => ({ color, stroke, d })
function oval(x: number, y: number, rx: number, ry = rx) {
  const arc = 'A' + rx + ' ' + ry + ' 0 1 1 '
  return 'M' + (x - rx) + ' ' + y + arc + (x + rx) + ' ' + y + arc + (x - rx) + ' ' + y + 'Z'
}

// 肤色、阴影、脸颊。统一色阶便于在小图中分清耳朵、下颌和脖颈。
const tones = {
  pearl: ['#FFE0C8', '#EEA890', '#FFAE9B'],
  peach: ['#FFC7A1', '#E28A74', '#FF987F'],
  honey: ['#F1AE76', '#CB7457', '#EA8260'],
  bronze: ['#D7895D', '#AF5543', '#CC634B'],
  maple: ['#AF633F', '#843D31', '#C55444'],
  cocoa: ['#945036', '#682E27', '#B74439'],
}
const ink = '#222034', navy = '#262540', plum = '#4A2840', brown = '#723A32'
const cream = '#FFF6DD', gold = '#FFD05C', coral = '#F55759', indigo = '#4251C7'
const faces = {
  soft: 'M13.5 20C13.5 13 17 10 24 10C31 10 34.5 13 34.5 20L34 25C33 31 27 34 24 34C21 34 15 31 14 25Z',
  round: 'M13 21C13 14 17 10 24 10C31 10 35 14 35 21L35 24C35 30 30 33.5 24 33.5C18 33.5 13 30 13 24Z',
  square: 'M13.5 19Q13 10 24 10Q35 10 34.5 19L34 26C33.5 31 30 34 24 34C18 34 14.5 31 14 26Z',
}
const eyes = 'M19.5 22L19.5 22.8M28.5 22L28.5 22.8'
const happyEyes = 'M18 22.8Q19.5 20.5 21 22.8M27 22.8Q28.5 20.5 30 22.8'
const smile = line('#702B37', 1.25, 'M21.75 27.7Q24 30 26.25 27.7')
const grin = [
  fill('#7F2B39', 'M20.5 27L27.5 27C27 32.2 21 32.2 20.5 27Z'),
  fill('#FFFFFF', 'M20.9 27L27.1 27Q27 28.5 25.5 28.5L22.5 28.5Q21 28.5 20.9 27Z'),
]
const expressions = {
  smile: [line(ink, 2, eyes), smile],
  serene: [line(ink, 1.4, happyEyes), smile],
  wink: [line(ink, 2, 'M19.5 22L19.5 22.8'), line(ink, 1.4, 'M27 22.8Q28.5 20.5 30.3 22.8'), ...grin],
  laugh: [line(ink, 1.4, happyEyes), ...grin],
  grin: [line(ink, 2, eyes), ...grin],
  cool: [line(ink, 2, eyes), line('#602432', 1.25, 'M22 28.5Q24.5 29.2 26.5 27.5')],
}
const outfits = {
  tee: [],
  collar: [fill(cream, 'M19 35L24 39L20 42L16 36ZM29 35L24 39L28 42L32 36Z')],
  stripes: [line(cream, 2, 'M12 41L36 41M16 45L32 45')],
  denim: [
    fill(indigo, 'M14 37.2L17.5 36L18 41L30 41L30.5 36L34 37.2L33.5 46A24 24 0 0 1 14.5 46Z'),
    fill(gold, oval(16.5, 42.5, 1) + oval(31.5, 42.5, 1)),
  ],
  hoodie: [
    line(cream, 1.2, 'M20 40L20 44M28 40L28 45'),
    line(cream, 1.4, 'M16 36.5Q17.5 40 24 40Q30.5 40 32 36.5'),
  ],
  jacket: [
    fill(cream, 'M17 36Q24 43 31 36L27.5 47.74A24 24 0 0 1 20.5 47.74Z'),
    line(cream, 1, 'M15 37L19 45M33 37L29 45'),
  ],
  scarf: [
    fill('#CF4342', 'M28 38L33 38L35 45Q32.5 46.4 30 47Z'),
    fill(coral, 'M14 36Q14 33 17 34Q24 37 31 34Q34 33 34 36L34 38Q24 43 14 38Z'),
    line('#FF9883', 1.2, 'M17 36.5Q22 39 29 37'),
  ],
}

type Portrait = {
  skin: keyof typeof tones
  shape?: keyof typeof faces
  expression: keyof typeof expressions
  shirt: string
  outfit?: keyof typeof outfits
  back: Layer[]
  front: Layer[]
}

function portrait(id: string, name: string, tags: string, background: string, person: Portrait): Avatar {
  const { skin, shape = 'soft', expression, shirt, outfit = 'tee', back, front } = person
  const [base, shade, blush] = tones[skin]
  return {
    id, name, keywords: '用户 头像 人物 avatar ' + tags,
    layers: [
      fill(background, oval(24, 24, 24)),
      ...back,
      // 肩线沿底圆闭合，SVG 和 Path2D 都不需要额外裁剪。
      fill(shirt, 'M9.6 43.2Q12 35 24 35Q36 35 38.4 43.2A24 24 0 0 1 9.6 43.2Z'),
      fill(base, 'M20.5 30L27.5 30L27.5 35.5Q27 39 24 39Q21 39 20.5 35.5Z'),
      fill(shade, 'M20.5 31L27.5 31L27.5 34Q24 36.5 20.5 35Z'),
      ...outfits[outfit],
      fill(base, oval(13, 23.5, 2.75, 3.25) + oval(35, 23.5, 2.75, 3.25)),
      fill(shade, oval(13, 23.75, 1.25, 1.5) + oval(35, 23.75, 1.25, 1.5)),
      fill(base, faces[shape]),
      fill(blush, oval(17.5, 25.5, 2, 1) + oval(30.5, 25.5, 2, 1)),
      line(shade, 1.15, 'M24 22.75L23.2 25Q23 25.5 24.5 25.5'),
      shape === 'square'
        ? line(ink, 1.4, 'M17.5 18.2L21 18.5M27 18.5L30.5 18.2')
        : line(skin === 'cocoa' || skin === 'maple' ? ink : '#56303A', 1.15, 'M17.5 18.7Q19 17.5 21 18.3M27 18.3Q29 17.5 30.5 18.7'),
      ...expressions[expression],
      ...front,
    ],
  }
}

const crop = (color: string) => fill(color, oval(24, 18.5, 12.5, 12))
const long = (color: string) => fill(color, 'M10.5 20C10.5 2 37.5 2 37.5 20Q37.5 31 41 36Q35 40 24 38Q13 40 7 36Q10.5 31 10.5 20Z')
const part = (color: string) => fill(color, 'M11.8 20.5Q10.5 7 24 7Q37.5 7 36.2 20.5L34.5 21Q31 19 29 13C24 17 19 18 14 18L13.5 22Z')
const fringe = (color: string) => fill(color, 'M11 19C11 2 37 2 37 19L34.5 22L33 15.5L31.5 17L23.5 17L23 13.5L22 17L15 17L13.5 23Z')
const sweep = (color: string) => fill(color, 'M11.5 20.5L10 14Q9 10 13 8Q11 7 11 5Q18 7.5 23 5Q31 2 33 9Q40 10 36 20.5L34 22Q33 15 31 14C23 18 18 15 15 14L14 22Z')
const curls = (color: string) => fill(color, 'M13.5 22C7 20 8 13 12 13Q10 7 17 7Q20 1 26 5C30 3 34 6 34 9C40 9 41 17 36 19L34.5 23L33 16Q29 18.5 27 14Q24 18.5 20 14Q16 18.5 14.5 16Z')
const waves = (color: string) => fill(color, 'M10 19C7 8 18 3 24 6C33 3 40 11 38 18Q43 23 39 27Q44 32 39 36C36 41 30 36 24 37C16 36 12 41 8 35Q5 31 9 27Q4 23 10 19Z')
const studs = fill(cream, oval(12.5, 26.5, 1.25) + oval(35.5, 26.5, 1.25))
const hoops = line(gold, 1.35, oval(12.5, 28.5, 2, 2.5) + oval(35.5, 28.5, 2, 2.5))
const freckles = fill('#AD5244', oval(17, 24.5, .5) + oval(19, 25.5, .5) + oval(21, 24.5, .5)
  + oval(27, 24.5, .5) + oval(29, 25.5, .5) + oval(31, 24.5, .5))
const glasses = (color: string) => line(color, 1.25, oval(19, 22.75, 3.5, 3.25) + oval(29, 22.75, 3.5, 3.25)
  + 'M22.5 22L25.5 22M13 21.5L15.5 22M32.5 22L35 21.5')
const frames = (color: string) => line(color, 1.2, 'M15 20L22.5 20L22.5 23Q22.5 26 19 26Q15 26 15 23ZM25.5 20L33 20L33 23Q33 26 29 26Q25.5 26 25.5 23ZM22.5 21.5L25.5 21.5M13 21L15 21M33 21L35 21')
const headphones = (color: string) => [
  line(color, 2, 'M9.5 23C9.5 1 38.5 1 38.5 23'),
  line(ink, 5, 'M11.5 21L11.5 26M36.5 21L36.5 26'),
  line(color, 4, 'M9.5 21.5L9.5 25.5M38.5 21.5L38.5 25.5'),
]
const beard = (color: string) => fill(color, 'M13.5 21L15 23.5Q16 27 19 28Q24 24.3 29 28Q32 27 33 23.5L34.5 21L34 27Q33 35 24 35Q15 35 14 27ZM20.5 28Q24 33.5 27.5 28Q24 26 20.5 28Z')
const braid = (x: number) => oval(x, 28, 3, 3.25) + oval(x, 32, 2.75, 3) + oval(x, 36, 2.5, 2.75)
const flower = (color: string) => [
  fill(color, oval(13.5, 14, 1.75) + oval(16.5, 14, 1.75) + oval(15, 11.75, 1.75) + oval(15, 16, 1.75)),
  fill(gold, oval(15, 14, 1.25)),
]

// 编号写入画板文件，与陈列顺序无关。
export const avatarArt: Avatar[] = [
  portrait('01', '晴蓝丸子头', '女生 黑发 发髻 耳钉 蓝色 微笑', '#9AD8FA', {
    skin: 'peach', expression: 'smile', shirt: '#EE5751', outfit: 'collar',
    back: [
      fill(navy, oval(23, 7.5, 6.25, 5.5)), line('#514C70', 1.4, 'M19.5 6.5Q21 4 24 4.5'),
      line(coral, 1.75, 'M18 8Q22 5.5 28 6.5'), crop(navy),
    ],
    front: [part(navy), line('#514C70', 1.4, 'M15 14Q17 10 23 10'), studs],
  }),
  portrait('02', '橘子卷发', '男生 短发 深肤色 卫衣 橙色 笑脸', '#FFBE72', {
    skin: 'maple', shape: 'square', expression: 'grin', shirt: '#138F87', outfit: 'hoodie',
    back: [crop(ink)],
    front: [curls(ink), line('#544058', 1.6, 'M14.5 11Q15 9 17 10M20 8Q22 6 24 8M28 8Q30 7 31 9')],
  }),
  portrait('03', '薄荷圆眼镜', '男生 棕发 短发 眼镜 西装 绿色', '#91E4CA', {
    skin: 'pearl', expression: 'smile', shirt: indigo, outfit: 'jacket',
    back: [crop('#91422F')],
    front: [sweep('#91422F'), line('#CD6640', 1.6, 'M15 10Q19 12 26 8'), glasses(ink)],
  }),
  portrait('04', '樱桃双丸子', '女生 发髻 双丸子头 眨眼 粉色 背带裤', '#FFB5CF', {
    skin: 'honey', shape: 'round', expression: 'wink', shirt: gold, outfit: 'denim',
    back: [
      fill(plum, oval(13, 11, 6) + oval(35, 11, 6)),
      line(coral, 1.75, 'M17 8Q14 9 12.5 13M31 8Q34 9 35.5 13'), crop(plum),
    ],
    front: [fringe(plum), line('#8D4A60', 1.5, 'M16 13Q18 10 21 10M29 10Q31 11 32 13'), studs],
  }),
  portrait('05', '星夜耳机', '男生 音乐 银发 短发 蓝色 黑色', '#B7B1FA', {
    skin: 'bronze', shape: 'square', expression: 'serene', shirt: navy, outfit: 'hoodie',
    back: [crop(navy)],
    front: [
      fill('#EAE9FF', 'M10.5 17Q9 7 19 7Q22 3 28 5L26 7Q35 4 37 15L32 12Q29 17 22 17L24 14Q16 18 10.5 17Z'),
      line('#BEBBDF', 1.4, 'M17 14Q23 13 26 9'), ...headphones('#4566F3'),
    ],
  }),
  portrait('06', '杏色短发', '女生 波波头 棕发 条纹 发夹 雀斑 黄色', '#FFE298', {
    skin: 'pearl', shape: 'round', expression: 'smile', shirt: '#258996', outfit: 'stripes',
    back: [fill(brown, 'M10 17C10 2 38 2 38 17L39 29Q39 33 32 32L16 32Q9 33 9 29Z')],
    front: [part(brown), line(gold, 1.8, 'M31.5 14L34.5 12.5M32.5 16.5L35.5 15'), freckles],
  }),
  portrait('07', '青柠胡子', '男士 黑发 短发 胡须 深肤色 绿色', '#C5E783', {
    skin: 'cocoa', shape: 'square', expression: 'grin', shirt: '#F76846', outfit: 'jacket',
    back: [crop(ink)],
    front: [
      fill(ink, 'M11.5 21Q10 6 22 6Q37 5 36.5 21L34 23L32 13Q24 16 16 13L14 23Z'),
      line('#584252', 1.6, 'M15 12Q17 9 22 9'), beard(ink),
    ],
  }),
  portrait('08', '海盐贝雷帽', '女生 蓝发 帽子 长发 耳环 紫色', '#C4BEFF', {
    skin: 'peach', expression: 'cool', shirt: '#7046AD',
    back: [long('#174559')],
    front: [
      fringe('#174559'), hoops,
      line(cream, 2.5, 'M28 4L29 6'),
      fill(cream, 'M10.5 16C2 12 13 6 24 5C36 3 44 11 36 13L35 15Q21 13 11 18Z'),
      line('#F1C486', 1.4, 'M11.5 15Q21 11 33 12'),
    ],
  }),
  portrait('09', '落日马尾', '女生 高马尾 黑发 围巾 橙色 大笑', '#FFAC81', {
    skin: 'bronze', shape: 'round', expression: 'laugh', shirt: '#5639A2', outfit: 'scarf',
    back: [
      fill(navy, 'M28 9C35 1 43 12 42 18Q41 24 44 29Q38 33 34 27L29 15Z'),
      line(gold, 2.5, 'M30.5 7L36 13'), crop(navy),
    ],
    front: [
      fill(navy, 'M11.5 20Q11 9 23 7Q36 5 36.5 20L34.5 22L32 13Q29 18 23 17L25 14Q20 18 15 17L13.5 22Z'),
      line('#52527D', 1.5, 'M17 13Q20 9.5 25 10M37 11Q39 13 39 16'), studs,
    ],
  }),
  portrait('10', '森绿针织帽', '男生 雀斑 毛线帽 帽子 绿色 夹克', '#B9E5E1', {
    skin: 'peach', expression: 'cool', shirt: '#175457', outfit: 'jacket',
    back: [crop(brown)],
    front: [
      freckles, fill('#168278', 'M10 16Q10 4 24 4Q38 4 38 16Z'),
      line('#37A797', 1.4, 'M15 13Q15 9 18 7M21 13L22 6M27 13L26 6M33 13Q33 9 30 7'),
      line('#2BAE93', 5, 'M11.5 15L36.5 15'), fill(cream, 'M29 12.5L34 12.5L34 17.5L29 17.5Z'),
      line('#168278', 1.3, 'M31.5 14L31.5 16'),
    ],
  }),
  portrait('11', '紫藤长卷发', '女生 紫发 波浪 卷发 耳环 深肤色 黄色', '#FFDA76', {
    skin: 'maple', expression: 'grin', shirt: '#2E667E', outfit: 'collar',
    back: [waves('#593777')],
    front: [
      fill('#593777', 'M11 19Q8 6 24 6Q38 5 37 20L34.5 22Q31 20 30 13Q23 19 17 15Q17 19 13 20Z'),
      line('#8D5DAE', 1.8, 'M11.5 17Q13 11 19 11Q24 12 26 9M34 12Q36 13 35 16M10 31Q9 32 11 34'), hoops,
    ],
  }),
  portrait('12', '雾蓝方眼镜', '男士 银发 灰发 眼镜 蓝色 正装', '#A7D3F4', {
    skin: 'honey', shape: 'square', expression: 'smile', shirt: '#2D4666', outfit: 'collar',
    back: [crop('#949CB0')],
    front: [
      fill('#E8ECF4', 'M11.5 18Q9 11 16 9Q22 3 31 7Q34 9 37.5 8Q36 16 27 15L17 14L13.5 21Z'),
      line('#B6C3D7', 1.6, 'M15 14Q18 10 22 10Q28 9 31 11'), frames('#233D5D'),
      fill('#F6584A', 'M22.5 38L25.5 38L26.5 40L25.5 41.5L26.5 47.86Q24 48 21.5 47.86L22.5 41.5L21.5 40Z'),
    ],
  }),
  portrait('13', '可可双辫', '女生 辫子 麻花辫 棕发 雀斑 粉色', '#F9C0BF', {
    skin: 'pearl', shape: 'round', expression: 'serene', shirt: '#E6494B', outfit: 'stripes',
    back: [crop(brown), fill(brown, braid(11.5) + braid(36.5))],
    front: [
      fill(brown, 'M11 20Q10 6 24 7Q38 6 37 20L34 22L33 17Q26 16 24 12Q22 16 15 17L14 22Z'),
      line('#AB5940', 1.6, 'M14 14Q16 10 20 10M28 10Q32 10 34 14'),
      line(gold, 2, 'M9.5 34L13 34.5M38.5 34L35 34.5'), freckles,
    ],
  }),
  portrait('14', '橘红棒球帽', '男生 运动 鸭舌帽 帽子 眨眼 红色 蓝色', '#96DCF4', {
    skin: 'honey', shape: 'square', expression: 'wink', shirt: '#E3413D', outfit: 'hoodie',
    back: [crop(navy)],
    front: [
      fill('#EB433A', 'M10.5 17Q10 6 22 5Q35 3 38 15Q25 14 10.5 17Z'),
      line('#AF2C3E', 1.3, 'M15 14Q16 8 20 6'),
      fill('#FF6F3F', 'M11 16Q21 11 35 12Q41 12 42 15Q42 18 36 17Q24 15 11 17Z'),
      line(cream, 1.5, 'M25 10L27.5 7.5L30 10'),
    ],
  }),
  portrait('15', '浅金短发', '女生 金发 短卷发 耳环 绿色 背带裤', '#9ADDB5', {
    skin: 'pearl', expression: 'smile', shirt: cream, outfit: 'denim',
    back: [crop('#FFB635')],
    front: [
      fill('#FFB635', 'M11.5 21Q7 17 9 13L12 13C10 6 17 4 22 6Q27 2 33 7L32 8Q39 8 38 17L34.5 21L33 16Q29 17 27 13Q24 18 18 17L20 14Q16 16 14 16L13 22Z'),
      line('#FFDD7E', 1.8, 'M14.5 12Q16 8 21 9M24 8Q28 6 31 10'),
      fill('#EC504B', oval(12.5, 27, 1.5) + oval(35.5, 27, 1.5)),
    ],
  }),
  portrait('16', '丁香头巾', '女士 紫色 头饰 微笑 长袍', '#FFD6A0', {
    skin: 'bronze', expression: 'smile', shirt: '#6433A2',
    back: [fill('#6541A5', 'M9 20C9 0 39 0 39 20Q39 30 42 37L36 40Q24 35 12 40L6 37Q9 30 9 20Z')],
    front: [
      fill('#9368D8', 'M9 22Q8 6 24 5Q40 6 39 22L40 35L35 41L27 46L10 39ZM24 34Q34 32 34 22Q33 16 24 13Q15 16 14 22Q14 32 24 34Z'),
      line('#C5A2EF', 1.5, 'M12 22Q12 15 23 11M12 30Q16 36 24 37Q30 38 33 40'),
      fill(gold, oval(34.5, 31.5, 1.5)),
    ],
  }),
  portrait('17', '奶油发带', '女生 卷发 运动 白色 头带 耳环', '#F5ADAC', {
    skin: 'cocoa', expression: 'grin', shirt: '#C03652', outfit: 'stripes',
    back: [crop(ink)],
    front: [
      curls(ink), line('#56435D', 1.5, 'M15 11Q16 8 19 10M23 8Q26 6 28 8'),
      fill(cream, 'M10 14Q24 9 38 14L37 18Q24 14 11 18Z'),
      line('#F05B5A', 1.2, 'M11 15.5Q24 11.5 37 15.5'), hoops,
    ],
  }),
  portrait('18', '松石墨镜', '男生 太阳镜 眼镜 背头 黑发 青色', '#74DCCD', {
    skin: 'honey', shape: 'square', expression: 'cool', shirt: '#2A456D', outfit: 'collar',
    back: [crop(ink)],
    front: [
      sweep(ink), line('#484461', 1.5, 'M14 9Q17 12 24 9M21 12Q26 12 30 8'),
      fill(navy, 'M13 19.5L35 19.5L34 22L33.5 22Q33.5 26.5 29.5 26.5Q25.5 26.5 25 22L23 22Q22.5 26.5 18.5 26.5Q14.5 26.5 14.5 22L14 22Z'),
      line('#6294BE', 1.3, 'M16.5 23.5L19 21M27.5 23.5L30 21'),
    ],
  }),
  portrait('19', '银发花簪', '女士 奶奶 白发 发髻 花朵 眼镜 紫色', '#BED9F9', {
    skin: 'peach', shape: 'round', expression: 'serene', shirt: '#735598', outfit: 'collar',
    back: [fill('#AEB1C9', oval(26.5, 7.5, 6, 5)), crop('#AEB1C9')],
    front: [
      part('#FAF4E8'), line('#CBCEE0', 1.5, 'M16 15Q20 15 25 10M28 10Q32 10 33.5 15'),
      ...flower('#F26079'), glasses('#7F455C'), studs,
    ],
  }),
  portrait('20', '松果络腮胡', '男士 红发 棕发 胡子 夹克 蓝色', '#94CFDD', {
    skin: 'pearl', shape: 'square', expression: 'smile', shirt: '#277367', outfit: 'jacket',
    back: [crop('#A44A26')],
    front: [
      sweep('#A44A26'), line('#D87134', 1.7, 'M17 11Q21 12 26 8'), beard('#A44A26'),
      line('#C86532', 1.3, 'M16 27Q16.5 30 19 31M32 27Q31.5 30 29 31'),
    ],
  }),
  portrait('21', '桃粉齐刘海', '女生 粉发 波波头 短发 发夹 星星', '#C6C2FF', {
    skin: 'pearl', shape: 'round', expression: 'grin', shirt: '#552D7C', outfit: 'stripes',
    back: [fill('#C8386C', 'M10 20C9 2 39 2 38 20Q38 27 41 30Q35 34 24 31Q13 34 7 30Q10 27 10 20Z')],
    front: [
      fringe('#F05D88'), line('#FF97A7', 1.8, 'M15 13Q17 9 22 9'),
      fill(gold, 'M33 9L34.4 11.6L37.5 12L35 14L35.8 17L33 15.5L30.2 17L31 14L28.5 12L31.6 11.6Z'), studs,
    ],
  }),
  portrait('22', '湖蓝卫衣', '男生 连帽衫 帽子 短发 蓝色 微笑', '#B5E8FD', {
    skin: 'bronze', shape: 'round', expression: 'smile', shirt: '#2A67D8',
    back: [fill('#22429D', oval(24, 22, 16, 17)), crop(ink)],
    front: [
      fringe(ink),
      fill('#2A67D8', 'M7 22C7 10 15 4 24 4Q41 4 41 22L39 34L32 39Q28 39 26 42L22 42Q20 39 16 39L9 34ZM24 38C30 34 37 32 37 21C37 6 11 6 11 21C11 32 18 34 24 38Z'),
      line('#649DFF', 1.6, 'M10 24Q9 16 14 12M38 24Q39 16 34 12'),
      line(cream, 1.2, 'M20 39L20 45M28 39L28 45'),
    ],
  }),
  portrait('23', '云朵爆炸头', '女生 卷发 圆眼镜 白色 深肤色 大笑', '#FAD068', {
    skin: 'maple', shape: 'round', expression: 'laugh', shirt: '#E7573F',
    back: [
      fill(plum, 'M7 18Q5 12 12 10Q13 5 20 6Q24 1 29 6Q36 4 37 10Q44 12 41 19Q46 24 41 28Q42 35 34 35L14 35Q6 35 7 28Q2 24 7 18Z'),
    ],
    front: [
      curls(plum), line('#734460', 1.8, 'M10 15Q11 12 14 13M17 10Q19 7 22 9M30 10Q33 8 35 12'),
      glasses(cream), studs,
    ],
  }),
  portrait('24', '麦芽渔夫帽', '女生 帽子 黄色 棕发 长发 雀斑', '#A0DEC0', {
    skin: 'peach', expression: 'smile', shirt: '#31806D', outfit: 'stripes',
    back: [long('#9E492F')],
    front: [
      part('#9E492F'), freckles,
      fill('#FDCA56', 'M9 16L14.5 7Q24 3 33.5 7L39 16Z'),
      fill('#C97637', 'M11 13Q24 9 37 13L38 16Q24 13 10 16Z'),
      fill('#FFE08A', 'M6 18L10 14Q24 10 38 14L42 18Q42 20 39 19Q24 15 9 19Q6 20 6 18Z'),
      line('#EDA935', 1.3, 'M11 16.5Q24 13.2 37 16.5'),
    ],
  }),
  portrait('25', '靛蓝长直发', '女生 蓝发 花朵 发夹 长发 黄色', '#F8CE8F', {
    skin: 'honey', expression: 'serene', shirt: '#F66E55', outfit: 'collar',
    back: [long('#2D315F')],
    front: [
      part('#2D315F'),
      fill('#2D315F', 'M11 17L15 16Q13.5 26 16 36L10 33L10 22ZM37 17L33 16Q34.5 26 32 36L38 33L38 22Z'),
      line('#50549A', 1.7, 'M21 12Q25 11 27 9M32 12Q36 15 36 22'),
      ...flower(cream),
    ],
  }),
  portrait('26', '赤茶寸头', '男生 平头 短发 耳钉 红发 运动', '#9BDAD8', {
    skin: 'maple', shape: 'square', expression: 'grin', shirt: '#253A76', outfit: 'stripes',
    back: [crop('#6C2A25')],
    front: [
      fill('#93382C', 'M11.5 20Q10.5 6 24 6Q37.5 6 36.5 20L34 21L33.5 15L31 15L31 13.5L17 13.5L17 15L14.5 15L14 21Z'),
      line('#EAA47D', 1.3, 'M31.5 13.5L35 12M33 15L36 14'),
      fill(gold, oval(12, 26.5, 1.25)),
    ],
  }),
  portrait('27', '青苹果发夹', '女生 绿发 短发 黄色 发卡 雀斑 眨眼', '#C8E998', {
    skin: 'peach', shape: 'round', expression: 'wink', shirt: '#FFD251', outfit: 'denim',
    back: [fill('#1E5958', 'M10 19C8 3 40 3 38 19Q39 24 41 27Q36 32 24 31Q12 32 7 27Q10 24 10 19Z')],
    front: [
      fill('#208075', 'M11 21Q6 10 19 8L17 5Q22 4 24 6Q33 3 37 14L34 22L32 15Q27 18 21 15L19 17L15 16L13 22Z'),
      line('#5FB398', 1.8, 'M22 9Q26 8 29 10'), freckles,
      line(gold, 2.2, 'M12.5 13L17 15M13.5 16L16 12'), studs,
    ],
  }),
  portrait('28', '柠檬耳麦', '男生 客服 耳机 麦克风 音乐 黄色', '#ACE8FF', {
    skin: 'pearl', shape: 'square', expression: 'grin', shirt: '#3E60D5', outfit: 'collar',
    back: [crop(navy)],
    front: [
      part(navy), line('#554E7A', 1.5, 'M16 14Q18 11 23 11'),
      ...headphones(gold), line(ink, 1.3, 'M38 26Q38 31 31 31'), line(ink, 3, 'M29.5 31L31.5 31'),
    ],
  }),
  portrait('29', '珊瑚丝巾', '女生 红色 蝴蝶结 发带 卷发 耳环', '#FFC5D7', {
    skin: 'bronze', expression: 'laugh', shirt: '#E5474D', outfit: 'stripes',
    back: [waves('#4D2B39')],
    front: [
      curls('#4D2B39'), hoops,
      line('#F24950', 3, 'M10.5 16Q16 6 33.5 9'),
      fill('#F24950', 'M31 10Q23 9 25 3Q32 3 32 9Q36 4 40 9Q37 14 32 11Z'),
      fill(cream, oval(14, 12.5, .8) + oval(20, 9.5, .8) + oval(26, 8.5, .8)
        + oval(28, 6, .8) + oval(36, 9, .8)),
      fill('#C72043', oval(31.5, 9.5, 2)),
    ],
  }),
  portrait('30', '灰白小胡子', '男士 爷爷 银发 白发 胡须 眼镜 方眼镜', '#ACC8DB', {
    skin: 'honey', shape: 'square', expression: 'serene', shirt: '#466078', outfit: 'scarf',
    back: [crop('#F4F0E7')],
    front: [
      part('#F4F0E7'), line('#C2BBC6', 1.5, 'M16 14Q20 10 24 10M32 12Q34 13 34 15'),
      frames('#51435B'),
      fill('#FAF7F2', 'M24 27Q28 25 30 29Q27 30 24 28Q21 30 18 29Q20 25 24 27Z'),
    ],
  }),
  portrait('31', '栗色侧编发', '女生 长发 麻花辫 辫子 棕发 耳环 微笑', '#B5D8FF', {
    skin: 'peach', expression: 'smile', shirt: '#754BB9', outfit: 'collar',
    back: [crop(brown)],
    front: [
      part(brown), line('#A45542', 1.6, 'M16 14Q20 10 25 10'),
      fill(brown, braid(35) + oval(33.5, 39.75, 2.5, 3.25)),
      line('#A45542', 1.3, 'M34 31L36 32.5M34 34.5L36 36'),
      line(gold, 2, 'M32 37L36 38.5'), studs,
    ],
  }),
  portrait('32', '薄荷挑染', '男生 短发 绿发 侧分 耳环 黑色', '#D6BEF5', {
    skin: 'honey', shape: 'square', expression: 'cool', shirt: navy, outfit: 'jacket',
    back: [crop(ink)],
    front: [
      sweep(ink),
      fill('#32C5A9', 'M10 12Q14 15 22 10Q28 6 32 10Q28 10 24 14Q18 19 10 12Z'),
      line('#90F1D6', 1.2, 'M17 14Q20 14 25 11'),
      line(gold, 1.3, oval(35.5, 27.5, 1.5, 2)),
    ],
  }),
]
