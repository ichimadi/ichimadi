// 익명(게스트) 로그인 QR. 아이디·비밀번호가 없다: 주소만 담으므로 비밀이 없고, 한 장을 모두가 쓴다.
// 앱은 해시(#login=…)가 없는 첫 접속을 게스트 시작으로 읽는다 (src/core/session.ts의 startMode).
import { JA } from '../src/i18n.ts'

/** QR 이미지 설정. 짧은 주소라 칸이 커서 멀리서도 읽힌다. 여백 4칸은 QR 규격의 조용한 영역 */
export const QR_OPTIONS = { errorCorrectionLevel: 'Q', margin: 4, width: 1024 } as const

/** --base-url을 확인해 끝의 /를 뗀다. 틀리면 Error를 던진다 (CLI가 메시지를 보여 준다) */
export function parseBaseUrl(raw: string | undefined): string {
  if (!raw) throw new Error('--base-url이 필요합니다. 예: npm run qr:guest -- --base-url https://ichimadi.example.com')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`--base-url이 올바른 URL이 아닙니다: ${raw}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`--base-url은 http:// 또는 https://로 시작해야 합니다: ${raw}`)
  if (url.username || url.password) throw new Error(`--base-url에 사용자 정보(user:password@)를 넣지 마세요: ${raw}`)
  if (raw.includes('?') || raw.includes('#')) throw new Error(`--base-url에 ?나 #를 넣지 마세요: ${raw}`)
  return raw.replace(/\/+$/, '')
}

/** QR에 담는 주소. 해시가 없으므로 앱은 카드도 저장된 로그인도 없는 첫 접속으로 읽는다 */
export const guestPayload = (baseUrl: string): string => `${baseUrl}/`

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

/** A4 한 장짜리 포스터. 일본어 문구는 초안이라 검수가 필요하다 */
export function posterHtml(baseUrl: string, imageFile: string): string {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${escapeHtml(JA.appName)} はじめるQR</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Hiragino Sans", "Yu Gothic", sans-serif; color: #000; background: #fff; }
  main { width: 186mm; height: 273mm; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7mm; text-align: center; }
  h1 { margin: 0; font-size: 40pt; letter-spacing: 0.04em; }
  .tagline { margin: 0; font-size: 16pt; }
  img { width: 110mm; height: 110mm; image-rendering: pixelated; }
  .cta { margin: 0; font-size: 24pt; font-weight: bold; }
  .note { margin: 0; font-size: 14pt; }
  .note small { display: block; margin-top: 2mm; font-size: 11pt; color: #444; }
  .url { margin: 0; font-size: 11pt; color: #444; }
  .url code { display: block; margin-top: 1mm; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 14pt; color: #000; }
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(JA.appName)}</h1>
  <p class="tagline">${escapeHtml(JA.tagline)}</p>
  <img src="${escapeHtml(imageFile)}" alt="QRコード">
  <p class="cta">カメラで読み取ってはじめよう</p>
  <p class="note">スマホの標準カメラで読み取ってください<small>LINEなどのアプリ内リーダーでは、うまく動かないことがあります</small></p>
  <p class="url">読み取れないときは、このアドレスを開いてください<code>${escapeHtml(baseUrl)}</code></p>
</main>
</body>
</html>
`
}
