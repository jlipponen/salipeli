import { validNick } from '../../shared/nick'
import { best, rank, top } from './db'
import { endpoint, HttpError, json } from './http'

export const handler = endpoint(async ({ rawPath, queryStringParameters: query }) => {
  if (rawPath === '/api/scores/me') {
    const nick = query?.nick
    if (!nick || !validNick(nick)) throw new HttpError(400, 'invalid_nick')
    const record = await best(nick)
    if (!record) throw new HttpError(404, 'not_found')
    return json({ nick: record.nick, best: record.score, rank: await rank(record.score) })
  }
  const limit = query?.limit ?? '50'
  if (!/^[1-9]\d*$/.test(limit)) throw new HttpError(400, 'invalid_limit')
  const rows = await top(Math.min(Number(limit), 50))
  let place = 0
  const scores = rows.map((row, i) => {
    if (!i || rows[i - 1].score !== row.score) place = i + 1
    return { ...row, rank: place }
  })
  return json({ scores }, 200, 'public, max-age=15')
})
