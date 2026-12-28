import type { CanvasNode } from '../../shared/board-types'
import { Btn } from './BoardControls'
import { nodeStyle } from './drawing'
import type { TextPatch } from './editingStyle'
import { allowsInline } from './textRuns'

const hues = ['黑色', '灰色', '白色', '紫色', '蓝色', '绿色', '黄色', '橙色', '红色']
const inks = ['#1F2329', '#8F959E', '#FFFFFF', '#9065E8', '#3370FF', '#34A853', '#E6AC00', '#FF8800', '#F54A45']
const light = ['transparent', '#FFFFFF', '#F2F3F5', '#E2D9FC', '#D7E5FF', '#8DDFA6', '#FFEF82', '#FBCB9D', '#FFD7D6']
const dark = ['#000000', '#BBBFC4', '#DEE0E3', '#7F3BF5', '#1F5FF7', '#237B39', '#FFE928', '#C35300', '#D91611']

type Props = { node: CanvasNode; patch: (value: TextPatch) => void }

export function TextColors({ node, patch }: Props) {
  return <TextPalette ink={nodeStyle(node).ink} highlight={allowsInline(node) ? node.highlight ?? 'transparent' : undefined}
    patch={patch} />
}

export function TextPalette({ ink, highlight, patch }: {
  ink: string; highlight?: string; patch: (value: { ink: string } | { highlight: string }) => void
}) {
  const foreground = ink.toUpperCase()
  const background = highlight === 'transparent' ? highlight : highlight?.toUpperCase()
  return <div className="wb-text-colors">
    <span>文字颜色</span>
    {inks.map((color, i) => <button key={color} style={{ color }} title={hues[i]} aria-label={hues[i]}
      aria-pressed={foreground === color} onClick={() => patch({ ink: color })}>A</button>)}
    {highlight !== undefined && <>
      <span>背景颜色</span>
      {[...light, ...dark].map((color, i) => {
        const title = ['无背景', '白色背景', '浅灰色背景', '浅紫色背景', '浅蓝色背景', '浅绿色背景',
          '浅黄色背景', '浅橙色背景', '浅红色背景'][i] ?? (i === 11 ? '银灰色' : hues[i - 9]) + '背景'
        return <button key={color} title={title} aria-label={title} className={i ? '' : 'wb-transparent'}
          style={{ backgroundColor: color }} aria-pressed={color === background}
          onClick={() => patch({ highlight: color })} />
      })}
    </>}
    <label title="自定义文字颜色">自定义文字颜色<input aria-label="自定义文字颜色" type="color"
      value={ink} onChange={e => patch({ ink: e.target.value })} /></label>
  </div>
}

export function Paragraph({ node, patch, link, table }: Props & { link?: () => void; table?: boolean }) {
  const style = nodeStyle(node)
  const shape = table || allowsInline(node) && node.shape !== 'text' && node.shape !== 'mind'
  return <div className="wb-paragraph">
    <div>
      <Btn icon="text" name="普通文本" active={!node.list} onClick={() => patch({ list: undefined })} />
      <Btn icon="numbered" name="有序列表" active={node.list === 'number'} onClick={() => patch({ list: 'number' })} />
      <Btn icon="list" name="无序列表" active={node.list === 'bullet'} onClick={() => patch({ list: 'bullet' })} />
      <Btn icon="quote" name="引用段落" active={node.list === 'quote'} onClick={() => patch({ list: 'quote' })} />
    </div>
    <div>
      <Btn name="加粗" title="加粗 (Ctrl + B)" icon="bold" active={style.bold} onClick={() => patch({ bold: !style.bold })} />
      <Btn name="删除线" icon="strike" active={style.strike} onClick={() => patch({ strike: !style.strike })} />
      <Btn name="下划线" icon="underline" active={style.underline} onClick={() => patch({ underline: !style.underline })} />
      <Btn name="倾斜" title="倾斜 (Ctrl + I)" icon="italic" active={style.italic} onClick={() => patch({ italic: !style.italic })} />
      {link && <Btn icon="share" name="添加链接" title="添加链接 (Ctrl + K)" disabled={!allowsInline(node) || node.type !== 'text' || !node.text} onClick={link} />}
    </div>
    <hr />
    <div>{(['left', 'center', 'right'] as const).map((align, i) =>
      <Btn key={align} name={['左对齐', '水平居中', '右对齐'][i]} active={style.align === align}
        icon={align === 'left' ? 'align' : align === 'center' ? 'alignCenter' : 'alignRight'} onClick={() => patch({ align })} />)}
    </div>
    {shape && <>
      <div>{(['top', 'middle', 'bottom'] as const).map((vertical, i) =>
        <Btn key={vertical} name={['顶部对齐', '垂直居中', '底部对齐'][i]} active={(node.vertical ?? 'middle') === vertical}
          icon={vertical} onClick={() => patch({ vertical })} />)}
      </div>
      <hr />
      <Btn icon="rotate" name="旋转文本" onClick={() => patch({ textAngle: ((node.textAngle ?? 0) + (table ? 270 : 90)) % 360 as CanvasNode['textAngle'] })}>旋转文本</Btn>
    </>}
  </div>
}
