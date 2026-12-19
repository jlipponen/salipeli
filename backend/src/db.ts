import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DynamoDBDocumentClient, GetCommand, QueryCommand, PutCommand,
  type GetCommandOutput, type QueryCommandOutput
} from '@aws-sdk/lib-dynamodb'
import { setTimeout as delay } from 'node:timers/promises'
import type { Entry } from '../../shared/types'
import { HttpError } from './http'

export const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const table = process.env.TABLE_NAME
const board = { TableName: table, IndexName: 'board-score', ScanIndexForward: false }

function entry(row: NonNullable<GetCommandOutput['Item']>): Entry {
  return { nick: row.nick, charId: row.charId, score: row.score, ts: row.ts }
}

function get(nick_lower: string) {
  return db.send(new GetCommand({ TableName: table, Key: { nick_lower }, ConsistentRead: true }))
}

export async function best(nick: string) {
  const { Item } = await get(nick.toLowerCase())
  return Item ? entry(Item) : null
}

export async function top(limit: number) {
  const { Items } = await db.send(new QueryCommand({
    ...board, KeyConditionExpression: 'board = :b', ExpressionAttributeValues: { ':b': 'GLOBAL' }, Limit: limit
  }))
  return (Items ?? []).map(entry)
}

// Competition ranking: equal scores share a place. Count all pages, not just the top 50.
export async function rank(score: number) {
  let position = 1
  let cursor: QueryCommandOutput['LastEvaluatedKey']
  do {
    const page = await db.send(new QueryCommand({
      ...board, KeyConditionExpression: 'board = :b AND #score > :s',
      ExpressionAttributeNames: { '#score': 'score' },
      ExpressionAttributeValues: { ':b': 'GLOBAL', ':s': score },
      Select: 'COUNT', ExclusiveStartKey: cursor
    }))
    position += page.Count ?? 0
    cursor = page.LastEvaluatedKey
  } while (cursor)
  return position
}

// Nonce and rolling-hour metadata have no `board`, so never appear in the sparse index.
// Only change the best on improvement, but count every valid submission, even a tie.
export async function save(candidate: Entry & { version: string }, nonce: string) {
  const key = candidate.nick.toLowerCase()
  const attemptsKey = `#attempts#${key}`
  const now = candidate.ts
  try {
    await db.send(new PutCommand({
      TableName: table, Item: { nick_lower: `#spent#${nonce}`, ttl: now + 1801 },
      ConditionExpression: 'attribute_not_exists(nick_lower)'
    }))
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) throw new HttpError(401, 'already_used')
    throw error
  }

  // Compare-and-swap the window to avoid losing simultaneous attempts.
  for (let retry = 0; ; retry++) {
    const { Item: history } = await get(attemptsKey)
    const attempts: number[] = (history?.times ?? []).filter((time: number) => time > now - 3600)
    if (attempts.length >= 10) throw new HttpError(429, 'rate_limit')
    try {
      await db.send(new PutCommand({
        TableName: table, Item: { nick_lower: attemptsKey, times: [...attempts, now], revision: nonce, ttl: now + 3600 },
        ConditionExpression: history ? 'revision = :old' : 'attribute_not_exists(nick_lower)',
        ExpressionAttributeValues: history ? { ':old': history.revision } : undefined
      }))
      break
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException) || retry === 5) throw error
      await delay(10 * 2 ** retry + Math.random() * 10)
    }
  }
  try {
    await db.send(new PutCommand({
      TableName: table, Item: { nick_lower: key, board: 'GLOBAL', ...candidate },
      ConditionExpression: 'attribute_not_exists(nick_lower) OR #score < :s',
      ExpressionAttributeNames: { '#score': 'score' }, ExpressionAttributeValues: { ':s': candidate.score }
    }))
    return { stored: true, best: candidate.score }
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error
    const previous = await best(key)
    if (!previous) throw error
    return { stored: false, best: previous.score }
  }
}
