export const symbols = {
  系统表情: '👍 👏 ❤️ 💡 🔥 ✨ 🎯 🚀 ✅ ❓ ⚠️ 💬 😀 🥳 🤔 😅 👀 🌱 🌈 ⭐ 😄 😍 🙌 🤝 💪 🙏 💯 🎉 😐 😂 🤩 😎 😇 😭 😴 😡 🥰 💞 👋 👌 🥇 🏆'.split(' '),
  图标: '📌 📍 🏁 🚩 🎁 ⏰ 📆 ⏳ 💻 📱 📁 📎 📒 ✏️ 📐 🔍 🔑 🔒 💰 📊 📈 📉 🛠️ 🧩 ⚡ 💎 🏠 ☀️ ☁️ 🌙 🌻 🌲 🌍 🐾 🍀 🍎 ☕ 🎵 🛒 🎨 📷 🎬'.split(' '),
  符号: '✔ ✖ ● ◯ ■ □ ▲ △ ◆ ◇ ★ ☆ ♥ ♡ ➜ ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↔️ 🔄 ↩️ 🟡 🟠 🔴 🟢 🔵 🟣 ⚫ ⚪ ⛔ ❌ ❗ ❔ ➕ ➖ ✖️ ➗ ♾️ 📶'.split(' '),
}

export const projectColors = {
  红色: '#F54A45', 橙色: '#FF8800', 黄色: '#FFC60A', 绿色: '#34C724', 青色: '#14C0B6',
  蓝色: '#3370FF', 紫色: '#7F3BF5', 粉色: '#DF58BA', 天蓝色: '#2DBEFC', 灰色: '#8F959E',
}
const colors = Object.keys(projectColors)
export const projectSymbols: Record<string, string[]> = {
  优先级: Array.from('!012345678', level => '优先级 ' + level),
  标签: colors.map(color => '标签 ' + color),
  进度: Array.from({ length: 9 }, (_, i) => '进度 ' + i * 12.5 + '%'),
  旗帜: colors.map(color => '旗帜 ' + color),
}

const projectItems = new Set(Object.values(projectSymbols).flat())
export function isProjectSymbol(text: string): boolean {
  return projectItems.has(text)
}
