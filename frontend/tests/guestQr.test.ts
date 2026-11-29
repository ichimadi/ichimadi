// 익명(게스트) 로그인 QR 생성기: 주소 확인, QR에 담기는 주소, 포스터, CLI
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { guestPayload, parseBaseUrl, posterHtml, QR_OPTIONS } from '../scripts/guestQr.ts'
import { parseLoginHash } from '../src/core/loginHash.ts'
import { startMode } from '../src/core/session.ts'

const frontend = fileURLToPath(new URL('..', import.meta.url))
const cli = join(frontend, 'scripts', 'make-guest-qr.mjs')

test('base-url: 끝의 /를 떼고 http(s)만 받는다', () => {
  assert.equal(parseBaseUrl('https://34-47-91-94.sslip.io'), 'https://34-47-91-94.sslip.io')
  assert.equal(parseBaseUrl('https://x.example///'), 'https://x.example')
  assert.equal(parseBaseUrl('http://localhost:5173/'), 'http://localhost:5173')
  assert.equal(parseBaseUrl('https://x.example/app/'), 'https://x.example/app')
})

test('base-url: 없거나 틀리거나 ?·#·사용자 정보가 있으면 거절한다', () => {
  for (const bad of [undefined, '', 'not a url', 'ftp://x.example', 'https://x.example/?a=1', 'https://x.example/#login=a.b', 'https://x.example/#', 'https://user:pw@x.example']) {
    assert.throws(() => parseBaseUrl(bad), Error, String(bad))
  }
})

test('QR에는 주소만 담긴다: 비밀번호도 해시도 없고, 앱은 카드 없는 첫 접속으로 읽어 게스트로 시작한다', () => {
  const payload = guestPayload('https://34-47-91-94.sslip.io')
  assert.equal(payload, 'https://34-47-91-94.sslip.io/')
  assert.ok(!payload.includes('login=') && !payload.includes('#'))
  const hash = new URL(payload).hash
  assert.deepEqual(parseLoginHash(hash), { kind: 'none' })
  assert.equal(startMode(parseLoginHash(hash), null, true), 'guest')
  // 서버가 게스트를 막아 두면 로그인 화면, 이미 저장된 로그인이 있으면 그 계정으로 이어서
  assert.equal(startMode(parseLoginHash(hash), null, false), 'login')
  assert.equal(startMode(parseLoginHash(hash), 'guest-0a1b2c3d4e5f', true), 'resume')
})

test('포스터: 일본어 문구와 주소가 들어가고 HTML 특수문자는 이스케이프된다', () => {
  const html = posterHtml('https://x.example/a&b', 'guest.png')
  assert.ok(html.includes('lang="ja"') && html.includes('src="guest.png"'))
  assert.ok(html.includes('カメラで読み取ってはじめよう') && html.includes('標準カメラ'))
  assert.ok(html.includes('https://x.example/a&amp;b') && !html.includes('a&b'))
  assert.ok(!html.includes('login='))
})

test('CLI: 폴더에 PNG와 포스터를 만들고, QR 이미지는 guestPayload를 같은 설정으로 만든 것과 같다', async () => {
  const out = mkdtempSync(join(tmpdir(), 'qr-guest-'))
  try {
    const stdout = execFileSync(process.execPath, [cli, '--base-url', 'https://x.example/', '--out-dir', out], { cwd: frontend, encoding: 'utf8' })
    assert.ok(stdout.includes('https://x.example/'))
    assert.deepEqual(readdirSync(out).sort(), ['guest.html', 'guest.png'])
    const png = readFileSync(join(out, 'guest.png'))
    assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47])
    assert.ok(png.equals(await QRCode.toBuffer(guestPayload('https://x.example'), QR_OPTIONS)))
    assert.ok(readFileSync(join(out, 'guest.html'), 'utf8').includes('https://x.example'))
    // 다시 실행해도 폴더를 지우지 않고 같은 결과로 덮어쓴다
    execFileSync(process.execPath, [cli, '--base-url', 'https://x.example', '--out-dir', out], { cwd: frontend })
    assert.deepEqual(readdirSync(out).sort(), ['guest.html', 'guest.png'])
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})

test('CLI: 주소가 틀리면 아무것도 만들지 않고 오류로 끝난다', () => {
  const out = mkdtempSync(join(tmpdir(), 'qr-guest-'))
  try {
    for (const args of [[], ['--base-url', 'https://x.example/#login=a.b']]) {
      assert.throws(() => execFileSync(process.execPath, [cli, ...args, '--out-dir', out], { cwd: frontend, stdio: 'pipe' }), (e: Error & { status?: number; stderr?: Buffer }) => {
        assert.equal(e.status, 1)
        assert.ok(String(e.stderr).includes('오류'))
        return true
      })
    }
    assert.deepEqual(readdirSync(out), [])
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})
