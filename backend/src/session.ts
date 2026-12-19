import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import { endpoint, HttpError, json } from './http'

const ssm = new SSMClient({})
let key: string | undefined
async function sign(payload: string): Promise<string> {
  if (!key) {
    const { Parameter } = await ssm.send(new GetParameterCommand({
      Name: process.env.HMAC_PARAM, WithDecryption: true
    }))
    key = Parameter?.Value
  }
  if (!key) throw new Error('Missing signing key')
  return createHmac('sha256', key).update(payload).digest('base64url')
}

export const handler = endpoint(async () => {
  const started = Date.now()
  const payload = `${started}.${randomBytes(16).toString('hex')}`
  return json({ token: `${payload}.${await sign(payload)}`, startedAt: Math.floor(started / 1000) })
})

export async function checkSession(token: string, now: number) {
  if (typeof token !== 'string' || !/^\d{13}\.[0-9a-f]{32}\.[\w-]{43}$/.test(token)) {
    throw new HttpError(401, 'invalid_token')
  }
  const [started, nonce, signature] = token.split('.')
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(await sign(`${started}.${nonce}`)))) {
    throw new HttpError(401, 'invalid_token')
  }
  const elapsed = now - Number(started)
  if (elapsed < 60_000) throw new HttpError(400, 'too_early')
  if (elapsed > 1_800_000) throw new HttpError(401, 'expired')
  return { elapsed, nonce }
}
