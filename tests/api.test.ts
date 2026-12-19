import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb'
import { GetCommand, QueryCommand, PutCommand, type GetCommandOutput } from '@aws-sdk/lib-dynamodb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handler as start } from '../backend/src/session'
import { handler as submit } from '../backend/src/post-score'
import { handler as lookup } from '../backend/src/get-scores'
import { validNick } from '../shared/nick'
import { scoreLimit } from '../shared/scoring'
import type { Lift, Submission } from '../shared/types'

// Keep the real SDK commands, but never send them to AWS. Simulate conditions before
// applying any writes, and force tiny count pages to catch partial rank queries.
const { send, parameter } = vi.hoisted(() => {
  vi.stubEnv('TABLE_NAME','test-scores')
  return { send: vi.fn(), parameter: vi.fn(() => ({ Parameter: { Value: 'unit-test-only' } })) }
})
vi.mock('@aws-sdk/client-ssm', async original => ({
  ...await original<typeof import('@aws-sdk/client-ssm')>(),
  SSMClient: class { send = parameter }
}))
vi.mock('@aws-sdk/lib-dynamodb', async original => ({
  ...await original<typeof import('@aws-sdk/lib-dynamodb')>(),
  DynamoDBDocumentClient: { from: () => ({ send }) }
}))

type Row = NonNullable<GetCommandOutput['Item']>
const rows = new Map<string, Row>()
function dynamo(command: GetCommand | PutCommand | QueryCommand) {
  expect(command.input.TableName).toBe('test-scores')
  if (command instanceof GetCommand) return { Item: rows.get(command.input.Key!.nick_lower) }
  if (command instanceof PutCommand) {
    const put = command.input
    const before = rows.get(put.Item!.nick_lower)
    const args = put.ExpressionAttributeValues
    let failed: boolean
    switch (put.ConditionExpression) {
      case 'attribute_not_exists(nick_lower)': failed = !!before; break
      case 'revision = :old': failed = before?.revision !== args![':old']; break
      case 'attribute_not_exists(nick_lower) OR #score < :s': failed = !!before && before.score >= args![':s']; break
      default: throw new Error('Missing write guard')
    }
    if (failed) throw new ConditionalCheckFailedException({ $metadata: {}, message: 'Conflict' })
    rows.set(put.Item!.nick_lower, put.Item!)
    return {}
  }
  const { IndexName, ScanIndexForward, ExpressionAttributeValues, Select, ExclusiveStartKey, Limit } = command.input
  expect(IndexName).toBe('board-score')
  expect(ScanIndexForward).toBe(false)
  const board = [...rows.values()].filter(row => row.board === ExpressionAttributeValues![':b'])
    .sort((a, b) => b.score - a.score)
  if (Select !== 'COUNT') return { Items: board.slice(0, Limit) }
  const count = board.filter(row => row.score > ExpressionAttributeValues![':s']).length
  const offset = ExclusiveStartKey?.offset ?? 0
  return { Count: Math.min(1, count - offset), LastEvaluatedKey: count > offset + 1 ? { offset: offset + 1 } : undefined }
}

let now: number
beforeEach(() => {
  rows.clear()
  send.mockReset().mockImplementation(dynamo)
  vi.stubEnv('ORIGIN_SECRET', headers['x-origin-verify'])
  vi.stubEnv('HMAC_PARAM', '/test/key')
  now = 1_800_000_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const lift: Lift = { kind: 'lift', exercise: 'squat', at: 5000, kg: 85, reps: 8, success: true, viewers: 0 }
const headers = { 'x-origin-verify': 'mock-origin' }
async function workout(wait = 60_000): Promise<Omit<Submission,'version'> & {version:string}> {
  const startedAt = Math.floor(now/1000)
  const session = await start({ headers, rawPath: '/api/session', isBase64Encoded: false })
  expect(session.headers['cache-control']).toBe('no-store')
  expect(JSON.parse(session.body).startedAt).toBe(startedAt)
  now += wait
  return { token: JSON.parse(session.body).token, version: '1.0.0', nick: 'Äiti_75', charId: 'tuula', sets: [lift], score: 75 }
}
const post = (data: unknown) => submit({ headers, rawPath: '/api/scores', isBase64Encoded: false, body: JSON.stringify(data) })
const get = (queryStringParameters: Record<string, string> = {}) => lookup({
  headers, rawPath: 'nick' in queryStringParameters ? '/api/scores/me' : '/api/scores', queryStringParameters, isBase64Encoded: false
})

describe('public nickname rules', () => {
  it('accepts Nordic letters, inside spaces and 3–12 characters', () => {
    for (const name of ['Tee', 'Åke Ö', 'Äiti_75', 'Voima-123456']) expect(validNick(name)).toBe(true)
  })
  it('rejects invalid, empty and padded names and common obscenities', () => {
    for (const name of ['xx', 'a'.repeat(13), '   ', '-_-', ' Esa', 'Pena\n', 'No!', 'Ülla', 'v1t_tU', 'PeR kele', 'f-u-c-k']) {
      expect(validNick(name)).toBe(false)
    }
  })
})

describe('session and replay checks', () => {
  it('rejects absent or incorrect origin verification on every Lambda before I/O', async () => {
    for (const handler of [start, submit, lookup]) {
      for (const headers of [{}, {'x-origin-verify':'other'}]) {
        expect((await handler({headers,rawPath:'/api/scores',isBase64Encoded:false})).statusCode).toBe(403)
      }
    }
    vi.stubEnv('ORIGIN_SECRET', undefined)
    expect((await start({headers:{},rawPath:'/api/session',isBase64Encoded:false})).statusCode).toBe(403)
    expect(send).not.toHaveBeenCalled()
  })

  it('decrypts the signing key once per warm runtime', async () => {
    await workout()
    await workout()
    expect(parameter).toHaveBeenCalledTimes(1)
    expect(parameter).toHaveBeenCalledWith(expect.objectContaining({ input: {Name:'/test/key', WithDecryption:true} }))
  })

  it('requires a signed token and 60 seconds to 30 minutes of wall time, inclusive', async () => {
    const early = await workout(59_999)
    expect((await post(early)).body).toContain('too_early')
    expect((await post({ ...early, token: early.token.replace(/^1/, '2') })).statusCode).toBe(401)
    expect((await post(await workout(1_800_001))).body).toContain('expired')
    expect(send).not.toHaveBeenCalled()
    expect((await post(await workout(1_800_000))).statusCode).toBe(200)
  })

  it('validates the body, score, character, nickname, energy and final animation before any I/O', async () => {
    const data = await workout()
    const bad = [
      { version: 2 }, { nick: 'no!' }, { charId: 'fake' }, { score: 76 }, { score: scoreLimit + 1 },
      { sets: [{ ...lift, success: false }], score: -34 },
      { sets: [], score: 0 }, { sets: [null] }, { sets: [{ ...lift, kg: 85.5 }] },
      { sets: [{ ...lift, at: 56_001 }] }, { sets: [{ ...lift, success: 1 }] },
      { sets: [lift, lift] }, { sets: Array.from({ length: 15 }, (_, i) => ({ ...lift, at: i * 4000 })) }
    ]
    for (const patch of bad) expect((await post({ ...data, ...patch })).statusCode).toBe(400)
    expect((await submit({ headers, rawPath: '/api/scores', body: '{', isBase64Encoded: false })).statusCode).toBe(400)
    expect(send).not.toHaveBeenCalled()
    const body = Buffer.from(JSON.stringify(data)).toString('base64')
    expect((await submit({ headers, rawPath: '/api/scores', body, isBase64Encoded: true })).statusCode).toBe(200)
  })
})

describe('global scores', () => {
  it('consumes a session once and keeps a case-insensitive best, not the latest submission', async () => {
    const data = await workout()
    const expected = { best: 75, rank: 1 }
    expect(JSON.parse((await post(data)).body)).toEqual({...expected, stored:true})
    expect(rows.get('äiti_75')).toEqual({nick_lower:'äiti_75',nick:data.nick,board:'GLOBAL',score:75,charId:'tuula',ts:now/1000,version:data.version})
    expect((await post({ ...data, nick: 'Toinen' })).statusCode).toBe(401)
    const lower = { ...await workout(), nick: 'äiti_75', sets: [{ ...lift, reps: 4 }], score: 37 }
    expect(JSON.parse((await post(lower)).body)).toEqual({...expected, stored:false})
    expect(JSON.parse((await get({ nick: 'ÄITI_75' })).body)).toEqual({...expected, nick:data.nick})
    expect((await get({ nick: 'Toinen' })).statusCode).toBe(404)
    const better = { ...await workout(), sets: [{ ...lift, reps: 10 }], score: 94 }
    expect(JSON.parse((await post(better)).body).best).toBe(94)
  })

  it('paginates ranks, ties on equal scores and caches only the bounded public list', async () => {
    for (const [nick, score] of [['Max', 150], ['Mid', 90], ['Tie', 75]] as const) {
      rows.set(nick.toLowerCase(), { nick, score, charId: 'make', ts: now, board: 'GLOBAL' })
    }
    expect(JSON.parse((await post(await workout())).body).rank).toBe(3)
    const list = await get({ limit: '2' })
    expect(JSON.parse(list.body).scores.map((row: Row) => row.nick)).toEqual(['Max', 'Mid'])
    expect(list.headers['cache-control']).toBe('public, max-age=15')
    expect((await get({ nick: 'Tie' })).headers['cache-control']).toBe('no-store')
    expect(JSON.parse((await get({ limit: '51' })).body).scores.map((row:Row)=>row.rank)).toEqual([1,2,3,3])
    expect(send.mock.lastCall![0].input.Limit).toBe(50)
    expect((await get({ limit: '0' })).statusCode).toBe(400)
    expect((await get({ nick: '!' })).statusCode).toBe(400)
  })

  it('counts ties across a rolling hour, resolving simultaneous submissions atomically', async () => {
    now += 55 * 60_000 // Cross a clock-hour boundary without resetting the rolling limit.
    const sessions = await Promise.all([workout(), workout()])
    expect((await Promise.all(sessions.map(post))).map(r => r.statusCode)).toEqual([200, 200])
    for (let i = 2; i < 10; i++) expect((await post(await workout())).statusCode).toBe(200)
    expect((await post({ ...await workout(), nick: 'äiti_75' })).statusCode).toBe(429)
    expect((await post({ ...await workout(), nick: 'Muu' })).statusCode).toBe(200)
    now += 3_600_000
    expect((await post(await workout())).statusCode).toBe(200)
  })

  it('returns a non-cacheable JSON error on storage failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    send.mockRejectedValueOnce(new Error('Private data'))
    const response = await get()
    expect(response.statusCode).toBe(503)
    expect(JSON.parse(response.body)).toEqual({ error: 'unavailable' })
    expect(response.headers['cache-control']).toBe('no-store')
  })
})
