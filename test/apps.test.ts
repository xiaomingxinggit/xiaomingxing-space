import { expect, it, vi } from 'vitest'
import type { Project } from '../shared/projects'
import type { Note } from '../shared/vault'
import { attachmentOutput, tools } from '../src/apps/registry'

const home = { title: '摄影', path: '03_Projects/摄影/项目主页.md', version: 'a', readOnly: false } as Note
const project = { home, dir: '03_Projects/摄影', closed: false } as Project

it('应用来自显式注册表，首次启动不从资产库加载工具或生成样例', () => {
  expect(tools).toEqual([])
})

it('工具只拿到输出接口，公共与项目附件都使用已有上传，离线或旧项目不能回退到公共目录', async () => {
  const upload = vi.fn(async () => true)
  const files = [new File(['结果'], '输出.txt')]
  const output = attachmentOutput(upload, [project], false)
  expect(Object.keys(output).sort()).toEqual(['canSave', 'save'])
  expect(await output.save(files)).toBe(true)
  expect(upload).toHaveBeenCalledWith(files, undefined)
  const toProject = attachmentOutput(upload, [project], false, home)
  expect(await toProject.save(files)).toBe(true)
  expect(upload).toHaveBeenCalledWith(files, home)
  for (const inactive of [
    attachmentOutput(upload, [], false, home),
    attachmentOutput(upload, [project], true),
    attachmentOutput(upload, [project], false, { ...home, version: 'old' }),
    attachmentOutput(upload, [{ ...project, closed: true }], false, home),
    attachmentOutput(upload, [{ ...project, home: { ...home, readOnly: true } }], false, home),
  ]) {
    expect(inactive.canSave).toBe(false)
    expect(await inactive.save(files)).toBe(false)
  }
  expect(await output.save([new File(['x'], '误写.md')])).toBe(false)
  expect(await output.save([])).toBe(false)
  expect(upload).toHaveBeenCalledTimes(2)
})
