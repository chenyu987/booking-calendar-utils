// 这个回车是不是输入法拿去上屏的（中文输入法里打了拼音 / 英文字母，按回车把字母原样打出来）。
// 是的话它不是「提交」—— 建单弹窗里原来一按就建了一张空单（2026-12-01 用户反馈的）。
//
// 只看 isComposing 不够：Safari 先发 compositionend 再发 keydown，那一下 isComposing 已经是 false，
// 但 keyCode 还是 229（输入法占着键盘时浏览器统一报的值）。Chrome 两个都对。
export function isImeEnter(e: { key: string; isComposing?: boolean; keyCode?: number }): boolean {
  return e.key === "Enter" && (e.isComposing === true || e.keyCode === 229);
}
