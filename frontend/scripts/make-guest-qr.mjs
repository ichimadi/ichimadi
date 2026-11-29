// 익명(게스트) 로그인 QR 생성기. 주소만 담으므로 비밀이 없고, 한 장을 모두가 쓴다.
// 사용법: npm run qr:guest -- --base-url <url> [--out-dir <폴더>]
// 서버에서 GUEST_ACCOUNTS_ENABLED=true일 때만 게스트 계정이 만들어진다. 꺼져 있으면 로그인 화면이 뜬다.
// 결과(기본 qr-guest/)는 폴더를 지우지 않고 guest.png, guest.html 두 파일만 덮어쓴다.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import QRCode from 'qrcode'
import { guestPayload, parseBaseUrl, posterHtml, QR_OPTIONS } from './guestQr.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({ options: { 'base-url': { type: 'string' }, 'out-dir': { type: 'string' } } })

let baseUrl
try {
  baseUrl = parseBaseUrl(values['base-url'])
} catch (e) {
  console.error(`오류: ${e.message}`)
  process.exit(1)
}

const outDir = values['out-dir'] ? resolve(values['out-dir']) : join(root, 'qr-guest')
const image = 'guest.png'
await mkdir(outDir, { recursive: true })
await QRCode.toFile(join(outDir, image), guestPayload(baseUrl), QR_OPTIONS)
await writeFile(join(outDir, 'guest.html'), posterHtml(baseUrl, image))
console.log(`익명 로그인 QR을 만들었습니다: ${join(outDir, 'guest.html')}`)
console.log(`QR에 담긴 주소: ${guestPayload(baseUrl)}`)
