import { useRef, useState } from 'react'
import { BoardIcon } from './BoardIcon'
import './help.css'

const sections: Record<string, string[][]> = {
  常用操作: [
    ['插入图形', '双击空白处'], ['编辑文字或打开附件', '双击元素'], ['上传附件', '拖入或粘贴'], ['裁剪图片', '选中图片后按 Enter'],
    ['撤销', 'Ctrl + Z'], ['重做', 'Ctrl + Y 或 Ctrl + Shift + Z'], ['立即保存', 'Ctrl + S'],
    ['查找和替换', 'Ctrl + F'], ['确认输入', 'Ctrl + Enter'], ['取消当前操作', 'Esc'], ['打开快捷键', '?'],
  ],
  绘图工具: [
    ['选择', 'V'], ['更多图形', 'M'], ['素材库', 'Alt + M'], ['圆角矩形', 'R'], ['矩形', 'S'], ['椭圆', 'O'], ['菱形', 'D'],
    ['文字', 'T'], ['便签', 'N'], ['折线箭头', 'A'], ['直线', 'L'], ['分区', 'Shift + S'],
    ['画笔', 'P'], ['荧光笔', 'Shift + P'], ['橡皮擦', 'E'],
    ['向右续写便签', '编辑便签时按 Tab'], ['添加相邻便签', '单击便签旁的加号'],
    ['创建相连的图形', '单击图形旁的圆点'], ['连接或选择新图形', '拖动圆点'],
    ['调整工具顺序', '拖动工具或 Alt + ↑ / ↓'],
  ],
  选择与编辑: [
    ['全选', 'Ctrl + A'], ['多选', '框选或 Shift + 单击'], ['反向框选', 'Shift + 框选'], ['精准框选', 'Ctrl + 框选'],
    ['进入组合', 'Enter 或 Ctrl + 单击成员'], ['返回组合', 'Shift + Enter'], ['组合', 'Ctrl + G'],
    ['取消组合', 'Ctrl + Shift + G'], ['整理所选图形', 'Ctrl + Alt + T'], ['锁定或解锁', 'Ctrl + Alt + L'],
    ['复制', 'Ctrl + C'], ['剪切', 'Ctrl + X'], ['粘贴', 'Ctrl + V'], ['创建副本', 'Ctrl + D 或 Alt + 拖动'],
    ['复制为图片', 'Ctrl + Shift + C'], ['复制样式', 'Ctrl + Alt + C'], ['粘贴样式', 'Ctrl + Alt + V'],
    ['添加链接', 'Ctrl + K'], ['删除选中内容', 'Delete 或 Backspace'],
  ],
  排列与对齐: [
    ['移动 1 像素', '方向键'], ['移动 10 像素', 'Shift + 方向键'],
    ['限制方向或等比缩放', 'Shift + 拖动'], ['暂时关闭吸附', 'Ctrl + 拖动'],
    ['水平翻转', 'Shift + H'], ['垂直翻转', 'Shift + V'], ['左对齐', 'Alt + A'], ['右对齐', 'Alt + D'],
    ['顶部对齐', 'Alt + W'], ['底部对齐', 'Alt + S'], ['居中对齐', 'Alt + H'], ['垂直居中', 'Alt + V'],
    ['水平平均分布', 'Alt + Ctrl + Shift + H'], ['垂直均匀分布', 'Alt + Ctrl + Shift + V'],
    ['置于顶层', 'Ctrl + ]'], ['置于底层', 'Ctrl + ['], ['上移一层', 'Ctrl + Alt + ]'], ['下移一层', 'Ctrl + Alt + ['],
  ],
  文本格式: [
    ['加粗', 'Ctrl + B'], ['倾斜', 'Ctrl + I'], ['下划线', 'Ctrl + U'], ['删除线', 'Ctrl + Shift + X'],
    ['增大字号', 'Alt + Shift + >'], ['减小字号', 'Alt + Shift + <'], ['左对齐', 'Ctrl + Shift + L'],
    ['居中', 'Ctrl + Shift + E'], ['右对齐', 'Ctrl + Shift + R'], ['有序列表', 'Ctrl + Shift + 7'],
    ['无序列表', 'Ctrl + Shift + 8'], ['引用段落', 'Ctrl + Shift + >'],
  ],
  思维导图: [
    ['添加子节点', 'Tab'], ['添加兄弟节点', 'Enter'], ['添加父节点', 'Shift + Tab'], ['编辑描述', 'Shift + Enter'],
    ['编辑主题', '空格'], ['展开或收起子节点', 'Alt + .'], ['展开或收起整棵导图', 'Ctrl + Alt + Shift + C'],
  ],
  视图: [
    ['手型工具', 'H'], ['平移', '空格 + 拖动、中键或右键拖动'], ['缩放', '滚轮或双指缩放'], ['放大或缩小', '+ 或 −'],
    ['画布全览', 'Shift + 1'], ['选区全览', 'Shift + 2'], ['缩放至 100%', 'Ctrl + 0'], ['切换全屏', 'Ctrl + Enter'],
    ['显示或隐藏工具栏', 'Ctrl + \\'], ['显示或隐藏网格', 'Shift + G'], ['开关快捷创建', 'Shift + Q'],
  ],
}

const normalize = (value: string) => value.toLowerCase().replace(/[\s+]+/g, '')
export function BoardHelp({ close }: { close: () => void }) {
  const scroll = useRef<HTMLDivElement>(null)
  const [search, query] = useState('')
  const match = normalize(search)
  const contents = Object.entries(sections).flatMap(([name, rows]) => {
    const list = match ? rows.filter(row => normalize([name, ...row].join(' ')).includes(match)) : rows
    return list.length ? [<section key={name}>
      <h3><button onClick={e => e.currentTarget.scrollIntoView({ block: 'start' })}>{name}</button></h3>
      <dl>{list.map(([action, keys]) => <div key={action}>
        <dt>{action}</dt><dd><kbd>{keys}</kbd></dd>
      </div>)}</dl>
    </section>] : []
  })
  return <>
    <div className="wb-help-shade" aria-hidden="true" onClick={close} />
    <aside className="wb-help" aria-label="画板快捷键" role="dialog" data-popup="">
      <header><h2>快捷键</h2><button aria-label="关闭" onClick={close}><BoardIcon name="close" /></button></header>
      <label><BoardIcon name="search" />
        <input type="search" placeholder="搜索快捷键" aria-label="搜索快捷键" value={search}
          onChange={e => { query(e.target.value); scroll.current?.scrollTo(0, 0) }}
          onKeyDown={e => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); close() }
          }} />
      </label>
      <div className="wb-help-body" ref={scroll}>
        {contents.length ? contents : <p>没有匹配的快捷键</p>}
      </div>
    </aside>
  </>
}
